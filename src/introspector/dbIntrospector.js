import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizeDataType, parseSchemaInput, parseDefaultExpression } from '../parser/ddlParser.js';

async function tryDynamicImport(pkgName) {
  try {
    return await import(pkgName);
  } catch {
    const err = new Error(
      `Optional driver "${pkgName}" is not installed. Run "npm install ${pkgName}" in the project directory to introspect live ${pkgName} databases, or upload the exported SQL DDL schema instead.`
    );
    err.code = 'DRIVER_NOT_INSTALLED';
    throw err;
  }
}

function introspectSqlite(config, baseDir) {
  let dbPath = config.filePath;
  if (!dbPath) {
    throw new Error('SQLite connection string is missing a database file path.');
  }
  if (!path.isAbsolute(dbPath)) {
    dbPath = path.resolve(baseDir, dbPath);
  }
  if (!fs.existsSync(dbPath)) {
    throw new Error(`SQLite database file not found: ${dbPath}`);
  }

  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const tableRows = db
      .prepare(
        `SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
      )
      .all();

    if (tableRows.length === 0) {
      throw new Error('No user tables found in the SQLite database.');
    }

    // Parse full DDL from sqlite_master first so CHECK / UNIQUE / inline constraints are preserved
    const ddlCombined = tableRows.map(r => (r.sql ? `${r.sql};` : '')).join('\n');
    let parsedFromDdl = [];
    try {
      parsedFromDdl = parseSchemaInput(ddlCombined);
    } catch {
      parsedFromDdl = [];
    }
    const ddlMap = new Map(parsedFromDdl.map(t => [t.name.toLowerCase(), t]));

    const tables = tableRows.map(({ name }) => {
      const colsInfo = db.prepare(`PRAGMA table_info("${name.replace(/"/g, '""')}")`).all();
      const fkInfo = db.prepare(`PRAGMA foreign_key_list("${name.replace(/"/g, '""')}")`).all();
      const ddlTable = ddlMap.get(name.toLowerCase());

      const foreignKeys = fkInfo.map(fk => ({
        column: fk.from,
        refTable: fk.table,
        refColumn: fk.to || 'id'
      }));

      const columns = colsInfo.map(ci => {
        const typeInfo = normalizeDataType(ci.type || 'TEXT');
        const ddlCol = ddlTable?.columns.find(c => c.name.toLowerCase() === ci.name.toLowerCase());
        const fk = foreignKeys.find(f => f.column.toLowerCase() === ci.name.toLowerCase());
        const isPrimaryKey = ci.pk > 0;

        return {
          name: ci.name,
          rawType: ci.type || 'TEXT',
          category: typeInfo.category,
          length: ddlCol?.length ?? typeInfo.length,
          precision: ddlCol?.precision ?? typeInfo.precision,
          scale: ddlCol?.scale ?? typeInfo.scale,
          enumValues: ddlCol?.enumValues || typeInfo.enumValues || null,
          min: ddlCol?.min ?? null,
          max: ddlCol?.max ?? null,
          defaultValue: ddlCol?.defaultValue ?? (ci.dflt_value !== null && ci.dflt_value !== undefined ? parseDefaultExpression(String(ci.dflt_value), typeInfo.category) : null),
          isPrimaryKey,
          isAutoIncrement: ddlCol?.isAutoIncrement || (isPrimaryKey && typeInfo.category === 'integer'),
          nullable: !isPrimaryKey && ci.notnull === 0,
          isUnique: isPrimaryKey || Boolean(ddlCol?.isUnique),
          foreignKey: fk ? { refTable: fk.refTable, refColumn: fk.refColumn } : null
        };
      });

      return {
        name,
        columns,
        primaryKeys: columns.filter(c => c.isPrimaryKey).map(c => c.name),
        foreignKeys
      };
    });

    return {
      dialect: 'sqlite',
      source: dbPath,
      tables
    };
  } finally {
    db.close();
  }
}

async function introspectMysql(config) {
  const mysql = await tryDynamicImport('mysql2/promise');
  const conn = await mysql.createConnection({
    host: config.host,
    port: config.port || 3306,
    user: config.user,
    password: config.password,
    database: config.database
  });
  try {
    const [cols] = await conn.execute(
      `SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY, EXTRA
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ?
       ORDER BY TABLE_NAME, ORDINAL_POSITION`,
      [config.database]
    );
    const [fks] = await conn.execute(
      `SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
       FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL`,
      [config.database]
    );

    const tableMap = new Map();
    for (const row of cols) {
      if (!tableMap.has(row.TABLE_NAME)) {
        tableMap.set(row.TABLE_NAME, { name: row.TABLE_NAME, columns: [], primaryKeys: [], foreignKeys: [] });
      }
      const t = tableMap.get(row.TABLE_NAME);
      const typeInfo = normalizeDataType(row.COLUMN_TYPE);
      const isPrimaryKey = row.COLUMN_KEY === 'PRI';
      const fkRow = fks.find(f => f.TABLE_NAME === row.TABLE_NAME && f.COLUMN_NAME === row.COLUMN_NAME);

      const col = {
        name: row.COLUMN_NAME,
        rawType: row.COLUMN_TYPE,
        category: typeInfo.category,
        length: typeInfo.length,
        precision: typeInfo.precision,
        scale: typeInfo.scale,
        enumValues: typeInfo.enumValues,
        min: null,
        max: null,
        isPrimaryKey,
        isAutoIncrement: /auto_increment/i.test(row.EXTRA || ''),
        nullable: !isPrimaryKey && row.IS_NULLABLE === 'YES',
        isUnique: isPrimaryKey || row.COLUMN_KEY === 'UNI',
        foreignKey: fkRow
          ? { refTable: fkRow.REFERENCED_TABLE_NAME, refColumn: fkRow.REFERENCED_COLUMN_NAME }
          : null
      };
      t.columns.push(col);
      if (isPrimaryKey) t.primaryKeys.push(col.name);
      if (col.foreignKey) {
        t.foreignKeys.push({ column: col.name, ...col.foreignKey });
      }
    }

    return { dialect: 'mysql', source: `${config.host}/${config.database}`, tables: Array.from(tableMap.values()) };
  } finally {
    await conn.end();
  }
}

async function introspectSqlServer(config) {
  const mssql = await tryDynamicImport('mssql');
  const mssqlOpts = {
    server: config.host,
    user: config.user,
    password: config.password,
    options: { encrypt: false, trustServerCertificate: true }
  };
  if (config.database) {
    mssqlOpts.database = config.database;
  }
  if (config.port) {
    mssqlOpts.port = config.port;
  } else if (config.instanceName) {
    mssqlOpts.options.instanceName = config.instanceName;
  } else {
    mssqlOpts.port = 1433;
  }
  const pool = await mssql.default.connect(mssqlOpts);
  try {
    const colsRes = await pool.request().query(`
      SELECT c.TABLE_NAME, c.COLUMN_NAME, c.DATA_TYPE, c.CHARACTER_MAXIMUM_LENGTH,
             c.NUMERIC_PRECISION, c.NUMERIC_SCALE, c.IS_NULLABLE,
             CAST(ISNULL(sc.is_identity, 0) AS INT) AS IS_IDENTITY
      FROM INFORMATION_SCHEMA.COLUMNS c
      JOIN INFORMATION_SCHEMA.TABLES t ON c.TABLE_NAME = t.TABLE_NAME AND c.TABLE_SCHEMA = t.TABLE_SCHEMA
      LEFT JOIN sys.schemas ss ON ss.name = c.TABLE_SCHEMA
      LEFT JOIN sys.tables st ON st.name = c.TABLE_NAME AND st.schema_id = ss.schema_id
      LEFT JOIN sys.columns sc ON sc.object_id = st.object_id AND sc.name = c.COLUMN_NAME
      WHERE t.TABLE_TYPE = 'BASE TABLE'
      ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION
    `);
    const pkRes = await pool.request().query(`
      SELECT ku.TABLE_NAME, ku.COLUMN_NAME
      FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
      JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE ku ON tc.CONSTRAINT_NAME = ku.CONSTRAINT_NAME
      WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
    `);
    const uniqueRes = await pool.request().query(`
      SELECT t.name AS TABLE_NAME, c.name AS COLUMN_NAME
      FROM sys.indexes i
      JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id AND ic.is_included_column = 0
      JOIN sys.tables t ON i.object_id = t.object_id
      JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
      WHERE i.is_unique = 1 AND i.is_primary_key = 0
        AND (
          SELECT COUNT(*)
          FROM sys.index_columns ic2
          WHERE ic2.object_id = i.object_id AND ic2.index_id = i.index_id AND ic2.is_included_column = 0
        ) = 1
    `);
    const fkRes = await pool.request().query(`
      SELECT tp.name AS TABLE_NAME, cp.name AS COLUMN_NAME, tr.name AS REF_TABLE, cr.name AS REF_COLUMN
      FROM sys.foreign_keys fk
      JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
      JOIN sys.tables tp ON fkc.parent_object_id = tp.object_id
      JOIN sys.columns cp ON fkc.parent_object_id = cp.object_id AND fkc.parent_column_id = cp.column_id
      JOIN sys.tables tr ON fkc.referenced_object_id = tr.object_id
      JOIN sys.columns cr ON fkc.referenced_object_id = cr.object_id AND fkc.referenced_column_id = cr.column_id
    `);

    const pkSet = new Set(pkRes.recordset.map(r => `${r.TABLE_NAME}.${r.COLUMN_NAME}`.toLowerCase()));
    const uniqueSet = new Set((uniqueRes.recordset || []).map(r => `${r.TABLE_NAME}.${r.COLUMN_NAME}`.toLowerCase()));
    const tableMap = new Map();

    for (const row of colsRes.recordset) {
      if (!tableMap.has(row.TABLE_NAME)) {
        tableMap.set(row.TABLE_NAME, { name: row.TABLE_NAME, columns: [], primaryKeys: [], foreignKeys: [] });
      }
      const t = tableMap.get(row.TABLE_NAME);
      const rawType = row.CHARACTER_MAXIMUM_LENGTH > 0
        ? `${row.DATA_TYPE}(${row.CHARACTER_MAXIMUM_LENGTH})`
        : row.NUMERIC_SCALE > 0
          ? `${row.DATA_TYPE}(${row.NUMERIC_PRECISION},${row.NUMERIC_SCALE})`
          : row.DATA_TYPE;
      const typeInfo = normalizeDataType(rawType);
      const isPrimaryKey = pkSet.has(`${row.TABLE_NAME}.${row.COLUMN_NAME}`.toLowerCase());
      const fkRow = fkRes.recordset.find(f => f.TABLE_NAME === row.TABLE_NAME && f.COLUMN_NAME === row.COLUMN_NAME);

      const col = {
        name: row.COLUMN_NAME,
        rawType,
        category: typeInfo.category,
        length: typeInfo.length,
        precision: typeInfo.precision,
        scale: typeInfo.scale,
        enumValues: null,
        min: null,
        max: null,
        isPrimaryKey,
        isAutoIncrement: row.IS_IDENTITY === 1,
        nullable: !isPrimaryKey && row.IS_NULLABLE === 'YES',
        isUnique: isPrimaryKey || uniqueSet.has(`${row.TABLE_NAME}.${row.COLUMN_NAME}`.toLowerCase()),
        foreignKey: fkRow ? { refTable: fkRow.REF_TABLE, refColumn: fkRow.REF_COLUMN } : null
      };
      t.columns.push(col);
      if (isPrimaryKey) t.primaryKeys.push(col.name);
      if (col.foreignKey) t.foreignKeys.push({ column: col.name, ...col.foreignKey });
    }

    const serverLabel = config.instanceName ? `${config.host}\\${config.instanceName}` : config.host;
    return { dialect: 'sqlserver', source: `${serverLabel}/${config.database || 'default'}`, tables: Array.from(tableMap.values()) };
  } finally {
    await pool.close();
  }
}

async function introspectOracle(config) {
  const oracledb = await tryDynamicImport('oracledb');
  const conn = await oracledb.default.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port || 1521}/${config.database}`
  });
  try {
    const colsRes = await conn.execute(
      `SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, DATA_LENGTH, DATA_PRECISION, DATA_SCALE, NULLABLE
       FROM USER_TAB_COLUMNS ORDER BY TABLE_NAME, COLUMN_ID`
    );
    const pkRes = await conn.execute(
      `SELECT cols.TABLE_NAME, cols.COLUMN_NAME
       FROM USER_CONSTRAINTS cons
       JOIN USER_CONS_COLUMNS cols ON cons.CONSTRAINT_NAME = cols.CONSTRAINT_NAME
       WHERE cons.CONSTRAINT_TYPE = 'P'`
    );
    const fkRes = await conn.execute(
      `SELECT a.TABLE_NAME, a.COLUMN_NAME, c_pk.TABLE_NAME AS REF_TABLE, b.COLUMN_NAME AS REF_COLUMN
       FROM USER_CONS_COLUMNS a
       JOIN USER_CONSTRAINTS c ON a.CONSTRAINT_NAME = c.CONSTRAINT_NAME
       JOIN USER_CONSTRAINTS c_pk ON c.R_CONSTRAINT_NAME = c_pk.CONSTRAINT_NAME
       JOIN USER_CONS_COLUMNS b ON c_pk.CONSTRAINT_NAME = b.CONSTRAINT_NAME AND a.POSITION = b.POSITION
       WHERE c.CONSTRAINT_TYPE = 'R'`
    );

    const pkSet = new Set(pkRes.rows.map(r => `${r[0]}.${r[1]}`.toLowerCase()));
    const tableMap = new Map();

    for (const [tableName, colName, dataType, dataLen, prec, scale, nullable] of colsRes.rows) {
      if (!tableMap.has(tableName)) {
        tableMap.set(tableName, { name: tableName, columns: [], primaryKeys: [], foreignKeys: [] });
      }
      const t = tableMap.get(tableName);
      const rawType = prec
        ? `${dataType}(${prec}${scale ? `,${scale}` : ''})`
        : dataLen && /CHAR/i.test(dataType)
          ? `${dataType}(${dataLen})`
          : dataType;
      const typeInfo = normalizeDataType(rawType);
      const isPrimaryKey = pkSet.has(`${tableName}.${colName}`.toLowerCase());
      const fkRow = fkRes.rows.find(r => r[0] === tableName && r[1] === colName);

      const col = {
        name: colName,
        rawType,
        category: typeInfo.category,
        length: typeInfo.length,
        precision: typeInfo.precision,
        scale: typeInfo.scale,
        enumValues: null,
        min: null,
        max: null,
        isPrimaryKey,
        isAutoIncrement: false,
        nullable: !isPrimaryKey && nullable === 'Y',
        isUnique: isPrimaryKey,
        foreignKey: fkRow ? { refTable: fkRow[2], refColumn: fkRow[3] } : null
      };
      t.columns.push(col);
      if (isPrimaryKey) t.primaryKeys.push(col.name);
      if (col.foreignKey) t.foreignKeys.push({ column: col.name, ...col.foreignKey });
    }

    return { dialect: 'oracle', source: `${config.host}/${config.database}`, tables: Array.from(tableMap.values()) };
  } finally {
    await conn.close();
  }
}

export async function introspectDatabase(config, baseDir = process.cwd()) {
  switch (config.dialect) {
    case 'sqlite':
      return introspectSqlite(config, baseDir);
    case 'mysql':
      return introspectMysql(config);
    case 'sqlserver':
      return introspectSqlServer(config);
    case 'oracle':
      return introspectOracle(config);
    default:
      throw new Error(`Live introspection is not supported for dialect "${config.dialect}". Supported: sqlite, mysql, sqlserver, oracle.`);
  }
}
