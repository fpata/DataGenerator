import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSchemaInput } from '../src/parser/ddlParser.js';
import { generateSchemaExcelTemplate, parseExcelSchemaBuffer } from '../src/parser/excelSchemaParser.js';
import { parseConnectionFile } from '../src/parser/connectionParser.js';
import { introspectDatabase } from '../src/introspector/dbIntrospector.js';
import { generateAnsiSql } from '../src/generator/ansiSqlGenerator.js';
import { analyzeTableRelationships } from '../src/generator/relationshipValidator.js';
import { SAMPLE_SCHEMAS, ensureSampleSqliteDb } from '../src/samples/sampleSchemas.js';
import { Readable } from 'node:stream';
import { createAppServer } from '../src/server.js';
import { isPrivateOrLocalHost } from '../src/security.js';
import { DatabaseSync } from 'node:sqlite';
import {
  seedDictionaryDb,
  dictionaryCache,
  loadDictionariesForTables
} from '../src/generator/dictionaryStore.js';
import {
  enrichUnknownColumnsWithGemini,
  parseNaturalLanguageRulesWithGemini,
  resetAiQuotaForTests
} from '../src/ai/geminiService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

describe('DDL & JSON Schema Parser', () => {
  it('parses E-Commerce ANSI SQL schema with FKs and CHECK constraints', () => {
    const tables = parseSchemaInput(SAMPLE_SCHEMAS.ecommerce.ddl);
    assert.equal(tables.length, 5);

    const orders = tables.find(t => t.name === 'customer_orders');
    assert.ok(orders);
    const statusCol = orders.columns.find(c => c.name === 'status');
    assert.deepEqual(statusCol.enumValues, ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED']);
  });

  it('parses Oracle DDL (VARCHAR2, NUMBER, self-referencing FK)', () => {
    const tables = parseSchemaInput(SAMPLE_SCHEMAS.hr.ddl);
    assert.equal(tables.length, 2);

    const employees = tables.find(t => t.name === 'employees');
    const salaryCol = employees.columns.find(c => c.name === 'salary');
    assert.equal(salaryCol.category, 'decimal');
    assert.equal(salaryCol.min, 40000);
    assert.equal(salaryCol.max, 250000);

    const isFullTime = employees.columns.find(c => c.name === 'is_full_time');
    assert.equal(isFullTime.category, 'boolean');

    const mgrFk = employees.foreignKeys.find(fk => fk.column === 'manager_id');
    assert.equal(mgrFk.refTable, 'employees');
  });

  it('parses SQL Server T-SQL DDL ([dbo].[table], IDENTITY, BIT, NVARCHAR, DATETIME2)', () => {
    const tables = parseSchemaInput(SAMPLE_SCHEMAS.banking.ddl);
    assert.equal(tables.length, 3);

    const accounts = tables.find(t => t.name === 'accounts');
    assert.ok(accounts);
    const frozenCol = accounts.columns.find(c => c.name === 'is_frozen');
    assert.equal(frozenCol.category, 'boolean');
    const idCol = accounts.columns.find(c => c.name === 'account_id');
    assert.equal(idCol.isAutoIncrement, true);
  });

  it('parses SSMS T-SQL with bracketed types ([int], [nvarchar](200), [datetime2](7)), UNIQUE NONCLUSTERED, and ALTER TABLE WITH CHECK ADD FOREIGN KEY', () => {
    const ssmsDdl = `
      SET ANSI_NULLS ON
      GO
      CREATE TABLE [dbo].[user](
        [ID] [int] IDENTITY(1,1) NOT NULL,
        [FirstName] [nvarchar](50) NOT NULL,
        [LastName] [nvarchar](50) NOT NULL,
        [CreatedDate] [datetime2](7) NOT NULL,
        [IsActive] [tinyint] NULL,
       CONSTRAINT [PK_User] PRIMARY KEY CLUSTERED ([ID] ASC) WITH (STATISTICS_NORECOMPUTE = OFF) ON [PRIMARY]
      ) ON [PRIMARY]
      GO
      CREATE TABLE [dbo].[address](
        [ID] [int] IDENTITY(1,1) NOT NULL,
        [PermAddress1] [nvarchar](200) NULL,
        [PermCity] [nvarchar](45) NULL,
        [PermCountry] [nvarchar](45) NULL,
        [PermZipCode] [nvarchar](45) NULL,
        [UserID] [int] NULL,
        [CreatedDate] [datetime2](7) NOT NULL,
        [ModifiedDate] [datetime2](7) NOT NULL,
        [IsActive] [tinyint] NULL,
       CONSTRAINT [PK_Address] PRIMARY KEY CLUSTERED ([ID] ASC) ON [PRIMARY],
       CONSTRAINT [UQ_Address_UserID] UNIQUE NONCLUSTERED ([UserID] ASC) ON [PRIMARY]
      ) ON [PRIMARY]
      GO
      ALTER TABLE [dbo].[address]  WITH CHECK ADD  CONSTRAINT [FK_Address_User] FOREIGN KEY([UserID])
      REFERENCES [dbo].[user] ([ID])
      ON DELETE SET NULL
      GO
    `;
    const tables = parseSchemaInput(ssmsDdl);
    assert.equal(tables.length, 2);

    const addr = tables.find(t => t.name === 'address');
    assert.equal(addr.columns.length, 9);
    assert.equal(addr.columns.find(c => c.name === 'UserID').isUnique, true);
    assert.equal(addr.foreignKeys.length, 1);
    assert.equal(addr.foreignKeys[0].refTable, 'user');

    const gen = generateAnsiSql(tables, { rowsPerTable: 5, seed: 42 });
    assert.equal(gen.sqliteValidation.verified, true, `SSMS SQLite verification failed: ${gen.sqliteValidation.error}`);
    const addrInsert = gen.sql.split('\n').find(l => l.startsWith('INSERT INTO address '));
    assert.ok(addrInsert && addrInsert.includes('PermAddress1') && addrInsert.includes('UserID'));
  });

  it('parses JSON schema format', () => {
    const jsonSchema = JSON.stringify({
      tables: [
        {
          name: 'users',
          columns: [
            { name: 'id', type: 'INTEGER', primaryKey: true },
            { name: 'email', type: 'VARCHAR(100)', unique: true, notNull: true }
          ]
        }
      ]
    });
    const tables = parseSchemaInput(jsonSchema);
    assert.equal(tables.length, 1);
    assert.equal(tables[0].columns[1].isUnique, true);
  });
});

describe('Connection String File Parser & SQLite Introspection', () => {
  it('parses .env, JSON, ADO.NET SQL Server, MySQL URI, and Oracle EZCONNECT', () => {
    const envParsed = parseConnectionFile('DATABASE_URL=sqlite://./samples/ecommerce.sqlite');
    assert.equal(envParsed.dialect, 'sqlite');
    assert.equal(envParsed.filePath, './samples/ecommerce.sqlite');

    const mysqlParsed = parseConnectionFile('mysql://admin:secret@db.internal:3306/shop');
    assert.equal(mysqlParsed.dialect, 'mysql');
    assert.equal(mysqlParsed.database, 'shop');

    const mssqlParsed = parseConnectionFile('Server=sql01,1433;Database=Finance;User Id=sa;Password=pw;');
    assert.equal(mssqlParsed.dialect, 'sqlserver');
    assert.equal(mssqlParsed.database, 'Finance');

    const sqlexpressParsed = parseConnectionFile('Data Source=FPVM111\\SQLEXPRESS;Persist Security Info=False;User ID=sa;Password=pw');
    assert.equal(sqlexpressParsed.dialect, 'sqlserver');
    assert.equal(sqlexpressParsed.host, 'FPVM111');
    assert.equal(sqlexpressParsed.instanceName, 'SQLEXPRESS');
    assert.equal(sqlexpressParsed.port, null);
    assert.equal(sqlexpressParsed.user, 'sa');
    assert.equal(sqlexpressParsed.database, '');

    const mysqlAdoParsed = parseConnectionFile('Server=127.0.0.1:3306;Database=relief;Uid=clinicmanager;Pwd=secret;');
    assert.equal(mysqlAdoParsed.dialect, 'mysql');
    assert.equal(mysqlAdoParsed.host, '127.0.0.1');
    assert.equal(mysqlAdoParsed.port, 3306);
    assert.equal(mysqlAdoParsed.database, 'relief');
    assert.equal(mysqlAdoParsed.user, 'clinicmanager');

    const oracleParsed = parseConnectionFile('scott/tiger@ora-host:1521/ORCLPDB1');
    assert.equal(oracleParsed.dialect, 'oracle');
    assert.equal(oracleParsed.database, 'ORCLPDB1');

    const jsonParsed = parseConnectionFile(JSON.stringify({ connectionString: 'oracle://hr:hr@localhost:1521/XE' }));
    assert.equal(jsonParsed.dialect, 'oracle');
  });

  it('introspects the sample SQLite database via connection.env', async () => {
    const { envContent } = ensureSampleSqliteDb(PROJECT_ROOT);
    const connConfig = parseConnectionFile(envContent);
    const result = await introspectDatabase(connConfig, PROJECT_ROOT);

    assert.equal(result.dialect, 'sqlite');
    assert.equal(result.tables.length, 5);
  });
});

describe('Cross-DB ANSI SQL Generator & Live SQLite Verification', () => {
  it('generates valid single-row ANSI SQL passing live SQLite FK verification for all 3 sample schemas', () => {
    for (const [key, sample] of Object.entries(SAMPLE_SCHEMAS)) {
      const tables = parseSchemaInput(sample.ddl);
      const gen = generateAnsiSql(tables, { rowsPerTable: 6, seed: 123 });

      assert.equal(gen.sqliteValidation.verified, true, `Sample ${key} failed SQLite verification: ${gen.sqliteValidation.error}`);
      assert.equal(gen.sqliteValidation.executedStatements, tables.length * 6);

      // Verify single-row ANSI INSERTs (no multi-row VALUES (...), (...))
      const insertLines = gen.sql.split('\n').filter(l => l.startsWith('INSERT INTO '));
      assert.equal(insertLines.length, tables.length * 6);
      for (const line of insertLines) {
        assert.ok(line.endsWith(');'), `Expected statement to end with ');': ${line}`);
        assert.ok(!/\bTRUE\b|\bFALSE\b/.test(line), `Booleans must use 1/0 for Oracle/SQL Server compatibility: ${line}`);
      }

      // Check all 4 database engines are reported
      assert.ok(gen.compatibility.sqlite);
      assert.ok(gen.compatibility.mysql);
      assert.ok(gen.compatibility.sqlserver);
      assert.ok(gen.compatibility.oracle);

      // Check per-table standalone SQL map is generated for every included table
      for (const t of tables) {
        assert.ok(gen.tableSql[t.name], `Missing per-table SQL for ${t.name}`);
        assert.ok(gen.tableSql[t.name].includes(`INSERT INTO ${t.name} `));
        assert.ok(gen.tableSql[t.name].endsWith('COMMIT;'));
      }
    }
  });

  it('is deterministic when given the same seed', () => {
    const tables = parseSchemaInput(SAMPLE_SCHEMAS.ecommerce.ddl);
    const run1 = generateAnsiSql(tables, { rowsPerTable: 5, seed: 999, includeComments: false });
    const run2 = generateAnsiSql(tables, { rowsPerTable: 5, seed: 999, includeComments: false });
    assert.equal(run1.sql, run2.sql);
  });

  it('generates 50,000+ rows with guaranteed uniqueness and live SQLite FK verification', () => {
    const tables = parseSchemaInput(SAMPLE_SCHEMAS.ecommerce.ddl);
    const start = performance.now();
    // 50,000 customers + 1,000 categories + 2,000 products + 2,000 orders + 2,000 order_items = 57,000 rows
    const gen = generateAnsiSql(tables, {
      rowsPerTable: 2000,
      tableRowCounts: { customers: 50000, categories: 1000 },
      seed: 2026
    });
    const elapsedMs = performance.now() - start;

    assert.equal(gen.stats.totalRows, 57000);
    assert.equal(gen.stats.tableRowSummary.customers, 50000);
    assert.equal(gen.previewData.customers.length, 100);
    assert.equal(
      gen.sqliteValidation.verified,
      true,
      `57,000-row SQLite verification failed: ${gen.sqliteValidation.error}`
    );
    assert.equal(gen.sqliteValidation.executedStatements, 57000);
    assert.ok(elapsedMs < 15000, `Expected 57,000 rows to generate & verify in <15s, took ${elapsedMs.toFixed(0)}ms`);
  });
});

describe('Table Relationship Validation & Enforcement', () => {
  it('detects missing parent tables, missing columns, and FK type mismatches', () => {
    const brokenDdl = `
      CREATE TABLE parents (
        id INTEGER PRIMARY KEY,
        code VARCHAR(20)
      );
      CREATE TABLE children (
        child_id INTEGER PRIMARY KEY,
        parent_id VARCHAR(20) REFERENCES parents(id),
        ghost_id INTEGER REFERENCES non_existent_table(id),
        bad_ref INTEGER REFERENCES parents(missing_col)
      );
    `;
    const tables = parseSchemaInput(brokenDdl);
    const report = analyzeTableRelationships(tables);

    assert.equal(report.summary.errorCount, 2);
    assert.equal(report.summary.warningCount, 1);
    assert.ok(report.issues.some(i => i.message.includes('Type mismatch')));
    assert.ok(report.issues.some(i => i.message.includes('does not exist')));
    assert.ok(report.issues.some(i => i.message.includes('missing_col')));
  });

  it('enforces composite foreign keys and M:N junction composite primary keys', () => {
    const ddl = `
      CREATE TABLE tenants (
        org_id INTEGER NOT NULL,
        dept_id INTEGER NOT NULL,
        name VARCHAR(60) NOT NULL,
        PRIMARY KEY (org_id, dept_id)
      );
      CREATE TABLE tenant_members (
        member_id INTEGER PRIMARY KEY,
        org_id INTEGER NOT NULL,
        dept_id INTEGER NOT NULL,
        email VARCHAR(100) NOT NULL UNIQUE,
        FOREIGN KEY (org_id, dept_id) REFERENCES tenants(org_id, dept_id)
      );
      CREATE TABLE courses (
        course_id INTEGER PRIMARY KEY,
        title VARCHAR(80) NOT NULL
      );
      CREATE TABLE enrollments (
        member_id INTEGER NOT NULL,
        course_id INTEGER NOT NULL,
        enrolled_on DATE NOT NULL,
        PRIMARY KEY (member_id, course_id),
        FOREIGN KEY (member_id) REFERENCES tenant_members(member_id),
        FOREIGN KEY (course_id) REFERENCES courses(course_id)
      );
    `;
    const tables = parseSchemaInput(ddl);
    const gen = generateAnsiSql(tables, { rowsPerTable: 10, seed: 55 });

    assert.equal(gen.sqliteValidation.verified, true, `Composite FK/PK failed: ${gen.sqliteValidation.error}`);
    const compFk = gen.relationships.items.find(r => r.isComposite);
    assert.ok(compFk, 'Expected composite FK to be detected');
    const junction = gen.relationships.items.find(r => r.cardinality === 'M:N (Junction)');
    assert.ok(junction, 'Expected M:N junction table relationship to be detected');
  });

  it('caps 1:1 UNIQUE foreign key child rows to parent row count', () => {
    const ddl = `
      CREATE TABLE users (
        user_id INTEGER PRIMARY KEY,
        email VARCHAR(100) NOT NULL UNIQUE
      );
      CREATE TABLE user_profiles (
        profile_id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL UNIQUE,
        bio VARCHAR(200),
        FOREIGN KEY (user_id) REFERENCES users(user_id)
      );
    `;
    const tables = parseSchemaInput(ddl);
    const gen = generateAnsiSql(tables, {
      rowsPerTable: 10,
      tableRowCounts: { users: 5, user_profiles: 12 },
      seed: 11
    });

    assert.equal(gen.stats.tableRowSummary.users, 5);
    assert.equal(gen.stats.tableRowSummary.user_profiles, 5);
    assert.equal(gen.sqliteValidation.verified, true, `1:1 UNIQUE FK failed: ${gen.sqliteValidation.error}`);
  });

  it('resolves circular FK dependencies via deferred ANSI UPDATE statements', () => {
    const cyclicDdl = `
      CREATE TABLE departments (
        dept_id INTEGER PRIMARY KEY,
        dept_name VARCHAR(60) NOT NULL,
        head_emp_id INTEGER,
        FOREIGN KEY (head_emp_id) REFERENCES employees(emp_id)
      );
      CREATE TABLE employees (
        emp_id INTEGER PRIMARY KEY,
        dept_id INTEGER NOT NULL,
        first_name VARCHAR(50) NOT NULL,
        FOREIGN KEY (dept_id) REFERENCES departments(dept_id)
      );
    `;
    const tables = parseSchemaInput(cyclicDdl);
    const gen = generateAnsiSql(tables, { rowsPerTable: 6, seed: 77 });

    assert.equal(gen.stats.hasCycle, true);
    assert.ok(gen.sql.includes('UPDATE '), 'Expected deferred ANSI UPDATE statements to resolve cycle');
    assert.equal(gen.sqliteValidation.verified, true, `Circular FK resolution failed: ${gen.sqliteValidation.error}`);
  });

  it('infers and enforces implicit relationships when FOREIGN KEY DDL is omitted', () => {
    const implicitDdl = `
      CREATE TABLE accounts (
        account_id INTEGER PRIMARY KEY,
        customer_name VARCHAR(80) NOT NULL
      );
      CREATE TABLE invoices (
        invoice_id INTEGER PRIMARY KEY,
        account_id INTEGER NOT NULL,
        amount DECIMAL(10, 2) NOT NULL
      );
    `;
    const tables = parseSchemaInput(implicitDdl);
    const gen = generateAnsiSql(tables, { rowsPerTable: 5, seed: 99, enforceInferredRelationships: true });

    assert.equal(gen.relationships.summary.inferredCount, 1);
    const parentIds = new Set(gen.previewData.accounts.map(r => r.account_id));
    for (const inv of gen.previewData.invoices) {
      assert.ok(parentIds.has(inv.account_id), `Inferred FK value ${inv.account_id} not found in parent accounts`);
    }
  });

  it('supports custom per-table record counts and excluding specific tables', () => {
    const tables = parseSchemaInput(SAMPLE_SCHEMAS.ecommerce.ddl);
    const gen = generateAnsiSql(tables, {
      rowsPerTable: 5,
      tableRowCounts: { customers: 8, products: 12 },
      excludedTables: ['order_items', 'categories'],
      seed: 42
    });

    assert.equal(gen.stats.tableCount, 3);
    assert.deepEqual(gen.stats.excludedTables.sort(), ['categories', 'order_items']);
    assert.equal(gen.stats.tableRowSummary.customers, 8);
    assert.equal(gen.stats.tableRowSummary.products, 12);
    assert.equal(gen.stats.tableRowSummary.customer_orders, 5);
    assert.equal(gen.stats.totalRows, 25);
    assert.ok(!gen.sql.includes('INSERT INTO order_items'));
    assert.ok(!gen.sql.includes('INSERT INTO categories'));
    assert.ok(gen.sql.includes('Excluded tables (2):'));
    // products references excluded categories -> should warn cleanly, not error
    assert.ok(gen.relationships.issues.some(i => i.message.includes('excluded from generation')));
    assert.equal(gen.sqliteValidation.verified, true);

    // Excluding all tables should throw a clear error
    assert.throws(
      () => generateAnsiSql(tables, { excludedTables: tables.map(t => t.name) }),
      /All tables are excluded/
    );
  });

  it('parses inline & ALTER TABLE defaults and coerces IsActive true/false to 1/0', () => {
    const ddl = `
      CREATE TABLE [dbo].[config](
        [ID] [int] IDENTITY(1,1) NOT NULL,
        [pageSize] [int] NOT NULL DEFAULT 25,
        [Currency] [nvarchar](10) DEFAULT 'USD',
        [CreatedDate] [datetime2](7) NOT NULL,
        [IsActive] [tinyint] NULL,
        CONSTRAINT [PK_Config] PRIMARY KEY CLUSTERED ([ID] ASC)
      )
      GO
      ALTER TABLE [dbo].[config] ADD DEFAULT ((1)) FOR [IsActive]
      GO
      ALTER TABLE [dbo].[config] ADD DEFAULT (getdate()) FOR [CreatedDate]
      GO
    `;
    const tables = parseSchemaInput(ddl);
    const cfg = tables[0];
    assert.equal(cfg.columns.find(c => c.name === 'pageSize').defaultValue.value, 25);
    assert.equal(cfg.columns.find(c => c.name === 'Currency').defaultValue.value, 'USD');
    assert.equal(cfg.columns.find(c => c.name === 'IsActive').defaultValue.value, 1);
    assert.equal(cfg.columns.find(c => c.name === 'CreatedDate').defaultValue.isExpression, true);

    // 1. With schema defaults enabled
    const genSchemaDef = generateAnsiSql(tables, { rowsPerTable: 4, seed: 1, useSchemaDefaults: true });
    for (const row of genSchemaDef.previewData.config) {
      assert.equal(row.pageSize, 25);
      assert.equal(row.Currency, 'USD');
      assert.equal(row.IsActive, 1);
      assert.match(row.CreatedDate, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    }

    // 2. With user columnDefaults overriding IsActive to 'false' -> 0 and Currency to 'EUR'
    const genUserDef = generateAnsiSql(tables, {
      rowsPerTable: 4,
      seed: 1,
      columnDefaults: { 'config.IsActive': 'false', 'config.Currency': 'EUR' }
    });
    for (const row of genUserDef.previewData.config) {
      assert.equal(row.IsActive, 0);
      assert.equal(row.Currency, 'EUR');
    }

    // 3. With schema defaults disabled -> IsActive is strictly 0 or 1
    const genRand = generateAnsiSql(tables, { rowsPerTable: 20, seed: 7, useSchemaDefaults: false, nullProbability: 0 });
    for (const row of genRand.previewData.config) {
      assert.ok(row.IsActive === 0 || row.IsActive === 1, `Expected 0 or 1, got ${row.IsActive}`);
    }
    assert.equal(genRand.sqliteValidation.verified, true);
  });

  it('enforces custom numeric, date, timestamp, time, and global date ranges', () => {
    const ddl = `
      CREATE TABLE metrics (
        id INTEGER PRIMARY KEY,
        age INTEGER NOT NULL,
        price DECIMAL(10, 2) NOT NULL,
        event_date DATE NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        check_in TIME NOT NULL,
        updated_at TIMESTAMP NOT NULL
      );
    `;
    const tables = parseSchemaInput(ddl);
    const gen = generateAnsiSql(tables, {
      rowsPerTable: 40,
      seed: 101,
      nullProbability: 0,
      dateRange: { min: '2025-01-01', max: '2025-01-31' },
      columnRanges: {
        'metrics.age': { min: 25, max: 35 },
        'metrics.price': { min: 10.5, max: 20.5 },
        'metrics.event_date': { min: '2024-06-01', max: '2024-06-15' },
        'metrics.created_at': { min: '2024-03-01', max: '2024-03-10' },
        'metrics.check_in': { min: '09:00', max: '11:30' }
      }
    });

    assert.equal(gen.sqliteValidation.verified, true);
    for (const row of gen.previewData.metrics) {
      assert.ok(row.age >= 25 && row.age <= 35, `age out of range: ${row.age}`);
      assert.ok(row.price >= 10.5 && row.price <= 20.5, `price out of range: ${row.price}`);
      assert.ok(row.event_date >= '2024-06-01' && row.event_date <= '2024-06-15', `event_date out of range: ${row.event_date}`);
      assert.ok(row.created_at >= '2024-03-01 00:00:00' && row.created_at <= '2024-03-10 23:59:59', `created_at out of range: ${row.created_at}`);
      assert.ok(row.check_in >= '09:00:00' && row.check_in <= '11:30:00', `check_in out of range: ${row.check_in}`);
      // updated_at uses global dateRange
      assert.ok(row.updated_at >= '2025-01-01 00:00:00' && row.updated_at <= '2025-01-31 23:59:59', `updated_at out of global range: ${row.updated_at}`);
    }
  });

  it('generates exact character lengths for string/varchar columns (including UNIQUE)', () => {
    const ddl = `
      CREATE TABLE profiles (
        id INTEGER PRIMARY KEY,
        short_code VARCHAR(20) NOT NULL UNIQUE,
        display_name NVARCHAR(100) NOT NULL,
        bio TEXT NOT NULL
      );
    `;
    const tables = parseSchemaInput(ddl);
    const gen = generateAnsiSql(tables, {
      rowsPerTable: 30,
      seed: 123,
      nullProbability: 0,
      columnLengths: {
        'profiles.short_code': 8,
        'profiles.display_name': 25,
        'profiles.bio': 120
      }
    });

    assert.equal(gen.sqliteValidation.verified, true);
    const seenCodes = new Set();
    for (const row of gen.previewData.profiles) {
      assert.equal(row.short_code.length, 8, `Expected short_code length 8, got "${row.short_code}" (${row.short_code.length})`);
      assert.equal(row.display_name.length, 25, `Expected display_name length 25, got "${row.display_name}" (${row.display_name.length})`);
      assert.equal(row.bio.length, 120, `Expected bio length 120, got length ${row.bio.length}`);
      seenCodes.add(row.short_code);
    }
    assert.equal(seenCodes.size, 30, 'Expected all 30 UNIQUE short_code values to be distinct');
  });

  it('generates valid 2-letter and 3-letter ISO country codes', () => {
    const ddl = `
      CREATE TABLE locations (
        id INTEGER PRIMARY KEY,
        country_code_2 CHAR(2) NOT NULL,
        country_code_3 CHAR(3) NOT NULL,
        country_code_flex VARCHAR(10) NOT NULL,
        country_override VARCHAR(10) NOT NULL
      );
    `;
    const tables = parseSchemaInput(ddl);
    const gen = generateAnsiSql(tables, {
      rowsPerTable: 30,
      seed: 42,
      nullProbability: 0,
      columnLengths: { 'locations.country_override': 3 }
    });

    assert.equal(gen.sqliteValidation.verified, true);
    for (const row of gen.previewData.locations) {
      assert.match(row.country_code_2, /^[A-Z]{2}$/);
      assert.match(row.country_code_3, /^[A-Z]{3}$/);
      assert.match(row.country_code_flex, /^[A-Z]{2,3}$/);
      assert.match(row.country_override, /^[A-Z]{3}$/);
    }
  });
});

function invokeServer(server, method, url, bodyObj = null, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const bodyStr = bodyObj ? JSON.stringify(bodyObj) : '';
    const req = Readable.from(bodyStr ? [Buffer.from(bodyStr, 'utf8')] : []);
    req.method = method;
    req.url = url;
    req.headers = { host: 'localhost:3000', 'content-type': 'application/json', ...extraHeaders };

    const chunks = [];
    const res = {
      statusCode: 200,
      headers: {},
      headersSent: false,
      writeHead(code, headers = {}) {
        this.statusCode = code;
        this.headers = headers;
        this.headersSent = true;
      },
      write(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      },
      once() {},
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        const buf = Buffer.concat(chunks);
        const raw = buf.toString('utf8');
        resolve({
          status: this.statusCode,
          headers: this.headers,
          buffer: buf,
          text: raw,
          json: () => JSON.parse(raw)
        });
      }
    };

    try {
      server.emit('request', req, res);
    } catch (err) {
      reject(err);
    }
  });
}

describe('HTTP Server End-to-End API', () => {
  it('serves config, samples, parses schema, introspects connection file, and generates ANSI SQL', async () => {
    const server = createAppServer();

    const cfgRes = await invokeServer(server, 'GET', '/api/config');
    assert.equal(cfgRes.status, 200);
    const cfgJson = cfgRes.json();
    assert.ok(cfgJson.maxRowsPerTable >= 50000);
    assert.equal(typeof cfgJson.defaultRowsPerTable, 'number');
    assert.equal(typeof cfgJson.maxDisplaySqlLines, 'number');

    const samplesRes = await invokeServer(server, 'GET', '/api/samples');
    assert.equal(samplesRes.status, 200);
    const samplesJson = samplesRes.json();
    assert.ok(samplesJson.schemas.ecommerce);
    assert.ok(samplesJson.sampleConnectionFile.content.includes('sqlite://'));

    const connRes = await invokeServer(server, 'POST', '/api/parse-connection', {
      connectionContent: samplesJson.sampleConnectionFile.content
    });
    assert.equal(connRes.status, 200);
    const connJson = connRes.json();
    assert.equal(connJson.tables.length, 5);

    const genRes = await invokeServer(server, 'POST', '/api/generate', {
      tables: connJson.tables,
      options: { rowsPerTable: 4, seed: 7 }
    });
    assert.equal(genRes.status, 200);
    const genJson = genRes.json();
    assert.equal(genJson.stats.totalRows, 20);
    assert.equal(genJson.sqliteValidation.verified, true);
  });

  it('streams SQL and CSV downloads for all tables and individual tables', async () => {
    const server = createAppServer();
    const tables = parseSchemaInput(SAMPLE_SCHEMAS.ecommerce.ddl);

    // Stream SQL for a single table
    const sqlRes = await invokeServer(server, 'POST', '/api/download-sql', {
      tables,
      targetTable: 'customers',
      options: { rowsPerTable: 5, seed: 42 }
    });
    assert.equal(sqlRes.status, 200);
    assert.ok(sqlRes.headers['Content-Disposition'].includes('dummy_data_customers.sql'));
    const sqlLines = sqlRes.text.split('\n').filter(l => l.startsWith('INSERT INTO '));
    assert.equal(sqlLines.length, 5);
    assert.ok(sqlLines.every(l => l.startsWith('INSERT INTO customers ')));

    // Stream CSV for a single table
    const csvRes = await invokeServer(server, 'POST', '/api/download-csv', {
      tables,
      targetTable: 'customers',
      options: { rowsPerTable: 4, seed: 42 }
    });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers['Content-Disposition'].includes('dummy_data_customers.csv'));
    const csvLines = csvRes.text.trim().split('\n');
    assert.equal(csvLines.length, 5); // 1 header + 4 rows
    assert.ok(csvLines[0].includes('customer_id,first_name,last_name,email'));
  });

  it('enforces Basic Auth, rate limiting, and SSRF / remote DB guardrails', async () => {
    assert.equal(isPrivateOrLocalHost('127.0.0.1'), true);
    assert.equal(isPrivateOrLocalHost('169.254.169.254'), true);
    assert.equal(isPrivateOrLocalHost('10.0.1.5'), true);
    assert.equal(isPrivateOrLocalHost('192.168.1.10'), true);
    assert.equal(isPrivateOrLocalHost('db.example.com'), false);

    // 1. Basic Auth + SSRF block
    const authServer = createAppServer({
      authUsername: 'admin',
      authPassword: 'secret',
      blockPrivateDbHosts: true,
      allowRemoteDbIntrospection: true
    });

    // Health endpoint stays accessible without auth
    const healthRes = await invokeServer(authServer, 'GET', '/api/health');
    assert.equal(healthRes.status, 200);

    // Unauthenticated API call -> 401
    const unauthRes = await invokeServer(authServer, 'GET', '/api/config');
    assert.equal(unauthRes.status, 401);

    // Authenticated API call -> 200
    const authHeader = 'Basic ' + Buffer.from('admin:secret').toString('base64');
    const okRes = await invokeServer(authServer, 'GET', '/api/config', null, { authorization: authHeader });
    assert.equal(okRes.status, 200);

    // Private IP SSRF blocked -> 403
    const ssrfRes = await invokeServer(
      authServer,
      'POST',
      '/api/parse-connection',
      { connectionContent: 'mysql://u:p@169.254.169.254:3306/db' },
      { authorization: authHeader }
    );
    assert.equal(ssrfRes.status, 403);

    // 2. Remote DB disabled -> 403
    const noRemoteServer = createAppServer({ allowRemoteDbIntrospection: false });
    const remoteRes = await invokeServer(noRemoteServer, 'POST', '/api/parse-connection', {
      connectionContent: 'mysql://u:p@db.example.com:3306/db'
    });
    assert.equal(remoteRes.status, 403);

    // 3. Rate limiting -> 429 after max requests
    const rlServer = createAppServer({ rateLimitWindowMs: 60000, rateLimitMaxRequests: 2 });
    assert.equal((await invokeServer(rlServer, 'GET', '/api/config')).status, 200);
    assert.equal((await invokeServer(rlServer, 'GET', '/api/config')).status, 200);
    assert.equal((await invokeServer(rlServer, 'GET', '/api/config')).status, 429);
  });

  it('moves generated dummy data directly into a connected SQLite database via /api/load-database', async () => {
    const tmpDbPath = path.join(os.tmpdir(), `datagenerator_load_test_${Date.now()}.sqlite`);
    const initDb = new DatabaseSync(tmpDbPath);
    try {
      initDb.exec('PRAGMA foreign_keys = ON;');
      initDb.exec(SAMPLE_SCHEMAS.ecommerce.ddl);
    } finally {
      initDb.close();
    }

    try {
      const server = createAppServer({ allowDirectDbLoad: true });
      const connStr = `DATABASE_URL=sqlite://${tmpDbPath.replace(/\\/g, '/')}`;

      const loadRes = await invokeServer(server, 'POST', '/api/load-database', {
        connectionContent: connStr,
        options: { rowsPerTable: 6, seed: 77 }
      });
      assert.equal(loadRes.status, 200, `Expected 200, got ${loadRes.status}: ${loadRes.text}`);
      const payload = loadRes.json();
      assert.equal(payload.dialect, 'sqlite');
      assert.equal(payload.tableCount, 5);
      assert.equal(payload.totalRows, 30);

      // Verify rows actually exist in the SQLite database
      const checkDb = new DatabaseSync(tmpDbPath, { readOnly: true });
      try {
        assert.equal(checkDb.prepare('SELECT COUNT(*) AS cnt FROM customers').get().cnt, 6);
        assert.equal(checkDb.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt, 6);
        assert.equal(checkDb.prepare('SELECT COUNT(*) AS cnt FROM order_items').get().cnt, 6);
      } finally {
        checkDb.close();
      }

      // Verify ALLOW_DIRECT_DB_LOAD=false blocks direct DB loading with 403
      const blockedServer = createAppServer({ allowDirectDbLoad: false });
      const blockedRes = await invokeServer(blockedServer, 'POST', '/api/load-database', {
        connectionContent: connStr,
        options: { rowsPerTable: 2 }
      });
      assert.equal(blockedRes.status, 403);
    } finally {
      if (fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
    }
  });
});

describe('SQLite Dictionary Store (INTEGER PRIMARY KEY & Lazy Loading)', () => {
  it('seeds tables upfront with INTEGER PRIMARY KEY and lazy-loads only needed categories', () => {
    const { dbPath } = seedDictionaryDb();
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const dictCols = db.prepare('PRAGMA table_info("dictionaries")').all();
      const dictPk = dictCols.find(c => c.name === 'id');
      assert.equal(dictPk.type, 'INTEGER');
      assert.equal(dictPk.pk, 1);

      const locCols = db.prepare('PRAGMA table_info("locations")').all();
      const locPk = locCols.find(c => c.name === 'id');
      assert.equal(locPk.type, 'INTEGER');
      assert.equal(locPk.pk, 1);

      const fullNameCount = db.prepare("SELECT COUNT(*) AS cnt FROM dictionaries WHERE category = 'full_name'").get().cnt;
      const addressCount = db.prepare("SELECT COUNT(*) AS cnt FROM dictionaries WHERE category = 'address'").get().cnt;
      const companyCount = db.prepare("SELECT COUNT(*) AS cnt FROM dictionaries WHERE category = 'company'").get().cnt;
      const compAddrCount = db.prepare("SELECT COUNT(*) AS cnt FROM dictionaries WHERE category = 'company_address'").get().cnt;
      const industryCount = db.prepare("SELECT COUNT(*) AS cnt FROM dictionaries WHERE category = 'industry'").get().cnt;
      assert.ok(fullNameCount >= 10000, `Expected >= 10,000 full_name rows, got ${fullNameCount}`);
      assert.ok(addressCount >= 10000, `Expected >= 10,000 address rows, got ${addressCount}`);
      assert.ok(companyCount >= 2500, `Expected >= 2,500 company rows, got ${companyCount}`);
      assert.ok(compAddrCount >= 2500, `Expected >= 2,500 company_address rows, got ${compAddrCount}`);
      assert.ok(industryCount >= 40, `Expected >= 40 industry rows, got ${industryCount}`);
    } finally {
      db.close();
    }

    // Clear cache and test lazy loading for a healthcare-only schema
    dictionaryCache.clear();
    const clinicTables = parseSchemaInput(`
      CREATE TABLE clinic_notes (
        id INTEGER PRIMARY KEY,
        diagnosis VARCHAR(100) NOT NULL,
        blood_type VARCHAR(10) NOT NULL
      );
    `);
    const dict = loadDictionariesForTables(clinicTables);
    assert.ok(Array.isArray(dict.diagnosis) && dict.diagnosis.length > 0);
    assert.ok(Array.isArray(dict.blood_type) && dict.blood_type.length > 0);

    // Unneeded categories like 'locations' or 'company' must NOT be loaded
    const loadedKeys = dictionaryCache.getLoadedCategoryKeys();
    assert.ok(loadedKeys.some(k => k.endsWith(':diagnosis')));
    assert.ok(loadedKeys.some(k => k.endsWith(':blood_type')));
    assert.ok(!loadedKeys.some(k => k.endsWith(':locations')));
    assert.ok(!loadedKeys.some(k => k.endsWith(':company')));

    // Verify hotPoolSize sampling via INTEGER PRIMARY KEY bounds
    dictionaryCache.clear();
    const sampled = dictionaryCache.loadCategories(['first_name'], { hotPoolSize: 50 });
    assert.equal(sampled.first_name.length, 50);

    // Verify generated SQL uses healthcare dictionary values
    const gen = generateAnsiSql(clinicTables, { rowsPerTable: 5, seed: 42, nullProbability: 0 });
    assert.equal(gen.sqliteValidation.verified, true);
    for (const row of gen.previewData.clinic_notes) {
      assert.ok(!row.diagnosis.startsWith('diagnosis_'));
      assert.match(row.blood_type, /^(A|B|AB|O)[+-]$/);
    }
  });
});

describe('Gemini AI Enrichment, SQLite Caching & Natural-Language Rules', () => {
  it('enriches unknown columns once via Gemini, caches in SQLite (0 calls on repeat), parses rules, and enforces daily quota', async () => {
    const tmpDictDb = path.join(os.tmpdir(), `datagenerator_ai_dict_${Date.now()}.sqlite`);
    seedDictionaryDb(tmpDictDb, { reset: true });
    resetAiQuotaForTests();

    try {
      const tables = parseSchemaInput(`
        CREATE TABLE dental_visits (
          id INTEGER PRIMARY KEY,
          chief_complaint VARCHAR(120) NOT NULL,
          tooth_quadrant VARCHAR(40) NOT NULL,
          estimated_cost DECIMAL(10, 2) NOT NULL
        );
      `);

      let fetchCalls = 0;
      const mockFetch = async (_url, init) => {
        fetchCalls++;
        const body = JSON.parse(init.body);
        const promptText = body.contents[0].parts[0].text;
        const jsonReply = promptText.includes('User instruction:')
          ? {
              columnRanges: { 'dental_visits.estimated_cost': { min: 150, max: 450 } },
              rowsPerTable: 8
            }
          : {
              chief_complaint: ['Severe molar pain', 'Sensitivity to cold', 'Chipped incisor'],
              tooth_quadrant: ['Upper Right', 'Upper Left', 'Lower Right', 'Lower Left']
            };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: JSON.stringify(jsonReply) }] } }]
          })
        };
      };

      const aiConfig = { geminiApiKey: 'test-key', geminiModel: 'gemini-2.5-flash-lite', maxCallsPerDay: 2, valuesPerColumn: 5 };

      // 1. First enrichment calls Gemini once and caches values in SQLite
      const first = await enrichUnknownColumnsWithGemini(tables, { aiConfig, fetchFn: mockFetch, dbPath: tmpDictDb });
      assert.equal(first.apiCallMade, true);
      assert.equal(fetchCalls, 1);
      assert.equal(first.enrichedColumns.chief_complaint, 3);
      assert.equal(first.enrichedColumns.tooth_quadrant, 4);

      // 2. Second enrichment on same schema uses SQLite cache -> 0 Gemini API calls!
      const second = await enrichUnknownColumnsWithGemini(tables, { aiConfig, fetchFn: mockFetch, dbPath: tmpDictDb });
      assert.equal(second.apiCallMade, false);
      assert.equal(fetchCalls, 1);
      assert.equal(second.alreadyCached.length, 2);

      // 3. Natural-language rules parsing (consumes 2nd and final daily call)
      const rulesRes = await parseNaturalLanguageRulesWithGemini(
        'Set estimated_cost between 150 and 450 and generate 8 rows',
        tables,
        { aiConfig, fetchFn: mockFetch }
      );
      assert.equal(rulesRes.rules.rowsPerTable, 8);
      assert.deepEqual(rulesRes.rules.columnRanges['dental_visits.estimated_cost'], { min: 150, max: 450 });
      assert.equal(rulesRes.quota.remainingToday, 0);

      // 4. Exceeding daily quota throws 429 AI_QUOTA_EXCEEDED
      await assert.rejects(
        () => parseNaturalLanguageRulesWithGemini('Set rows to 5', tables, { aiConfig, fetchFn: mockFetch }),
        err => err.code === 'AI_QUOTA_EXCEEDED' && err.statusCode === 429
      );

      // 5. Missing GEMINI_API_KEY throws AI_NOT_CONFIGURED
      await assert.rejects(
        () => parseNaturalLanguageRulesWithGemini('Set rows to 5', tables, { aiConfig: { geminiApiKey: '' }, fetchFn: mockFetch }),
        err => err.code === 'AI_NOT_CONFIGURED'
      );
    } finally {
      resetAiQuotaForTests();
      if (fs.existsSync(tmpDictDb)) fs.unlinkSync(tmpDictDb);
    }
  });
});

describe('Excel Template Generation & Schema Upload', () => {
  it('downloads .xlsx template, re-uploads it via /api/parse-excel-schema, and generates verified ANSI SQL', async () => {
    const server = createAppServer();

    // 1. Download template from GET /api/excel-template
    const tplRes = await invokeServer(server, 'GET', '/api/excel-template');
    assert.equal(tplRes.status, 200);
    assert.ok(tplRes.headers['Content-Disposition'].includes('schema_template.xlsx'));
    assert.ok(tplRes.buffer.length > 1000, 'Expected non-empty .xlsx buffer');
    // ZIP magic bytes PK\x03\x04
    assert.equal(tplRes.buffer[0], 0x50);
    assert.equal(tplRes.buffer[1], 0x4b);

    // 2. Re-upload template to POST /api/parse-excel-schema
    const uploadRes = await invokeServer(server, 'POST', '/api/parse-excel-schema', {
      filename: 'schema_template.xlsx',
      fileBase64: tplRes.buffer.toString('base64')
    });
    assert.equal(uploadRes.status, 200, `Expected 200, got ${uploadRes.status}: ${uploadRes.text}`);
    const parsed = uploadRes.json();
    assert.equal(parsed.tables.length, 2);
    assert.deepEqual(parsed.insertionOrder, ['customers', 'orders']);
    assert.equal(parsed.rowCount, 10);
    assert.equal(parsed.sheetName, 'Schema');
    assert.equal(parsed.relationships.summary.explicitCount, 1);
    assert.ok(parsed.ddl.includes('CREATE TABLE customers'));
    assert.ok(parsed.ddl.includes('FOREIGN KEY (customer_id) REFERENCES customers(customer_id)'));

    // 3. Generate ANSI SQL from parsed Excel tables and verify live in SQLite
    const gen = generateAnsiSql(parsed.tables, { rowsPerTable: 5, seed: 42 });
    assert.equal(gen.sqliteValidation.verified, true);
    assert.equal(gen.stats.totalRows, 10);

    // 4. Reject invalid/corrupt Excel content with 400
    const badRes = await invokeServer(server, 'POST', '/api/parse-excel-schema', {
      filename: 'bad.xlsx',
      fileBase64: Buffer.from('not a valid excel file').toString('base64')
    });
    assert.equal(badRes.status, 400);
  });

  it('directly parses template buffer via parseExcelSchemaBuffer', async () => {
    const buf = await generateSchemaExcelTemplate();
    const res = await parseExcelSchemaBuffer(buf);
    assert.equal(res.tables.length, 2);
    assert.equal(res.rowCount, 10);
  });
});
