import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { generateAnsiSql } from '../generator/ansiSqlGenerator.js';

async function tryDynamicImport(pkgName) {
  try {
    return await import(pkgName);
  } catch {
    const err = new Error(
      `Optional driver "${pkgName}" is not installed. Run "npm install ${pkgName}" in the project directory to load data directly into ${pkgName}, or download the .sql file instead.`
    );
    err.code = 'DRIVER_NOT_INSTALLED';
    throw err;
  }
}

function extractExecutableStatements(sqlText) {
  return sqlText
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('--') && l.toUpperCase() !== 'COMMIT;');
}

function loadIntoSqlite(connConfig, statements, baseDir) {
  let dbPath = connConfig.filePath;
  if (!dbPath) {
    throw new Error('SQLite connection string is missing a database file path.');
  }
  if (!path.isAbsolute(dbPath)) {
    dbPath = path.resolve(baseDir, dbPath);
  }
  if (!fs.existsSync(dbPath)) {
    throw new Error(`SQLite database file not found: ${dbPath}`);
  }

  const db = new DatabaseSync(dbPath);
  try {
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec('BEGIN;');
    const chunkSize = config.generator.sqliteValidationChunkSize || 1000;
    for (let i = 0; i < statements.length; i += chunkSize) {
      db.exec(statements.slice(i, i + chunkSize).join('\n'));
    }
    db.exec('COMMIT;');
    return { source: dbPath, executedStatements: statements.length };
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    throw new Error(`SQLite insert failed (transaction rolled back): ${err.message}`);
  } finally {
    db.close();
  }
}

async function loadIntoMysql(connConfig, statements) {
  const mysql = await tryDynamicImport('mysql2/promise');
  const conn = await mysql.createConnection({
    host: connConfig.host,
    port: connConfig.port || 3306,
    user: connConfig.user,
    password: connConfig.password,
    database: connConfig.database
  });
  try {
    // Enable ANSI_QUOTES so double-quoted ANSI identifiers (e.g. "Procedure", "user") work safely in MySQL
    await conn.query("SET SESSION sql_mode = CONCAT_WS(',', NULLIF(@@sql_mode, ''), 'ANSI_QUOTES')");
    await conn.beginTransaction();
    for (const stmt of statements) {
      await conn.query(stmt);
    }
    await conn.commit();
    const serverLabel = connConfig.instanceName ? `${connConfig.host}\\${connConfig.instanceName}` : connConfig.host;
    return { source: `${serverLabel}/${connConfig.database || 'default'}`, executedStatements: statements.length };
  } catch (err) {
    try { await conn.rollback(); } catch { /* ignore */ }
    throw new Error(`MySQL insert failed (transaction rolled back): ${err.message}`);
  } finally {
    await conn.end();
  }
}

async function loadIntoSqlServer(connConfig, statements, orderedTables) {
  const mssql = await tryDynamicImport('mssql');
  const mssqlOpts = {
    server: connConfig.host,
    user: connConfig.user,
    password: connConfig.password,
    options: { encrypt: false, trustServerCertificate: true }
  };
  if (connConfig.database) {
    mssqlOpts.database = connConfig.database;
  }
  if (connConfig.port) {
    mssqlOpts.port = connConfig.port;
  } else if (connConfig.instanceName) {
    mssqlOpts.options.instanceName = connConfig.instanceName;
  } else {
    mssqlOpts.port = 1433;
  }
  const pool = await mssql.default.connect(mssqlOpts);

  const quoteBracket = (name) => `[${String(name).replace(/\]/g, ']]')}]`;

  // Query live SQL Server metadata for tables with IDENTITY columns (handles reserved names, custom schemas,
  // and schemas uploaded from DDL/Excel where isAutoIncrement may not have been populated).
  const identityTableMap = new Map();
  for (const t of orderedTables) {
    if (t.columns.some(c => c.isAutoIncrement)) {
      identityTableMap.set(t.name.toLowerCase(), quoteBracket(t.name));
    }
  }
  try {
    const idRes = await pool.request().query(`
      SELECT DISTINCT s.name AS TABLE_SCHEMA, t.name AS TABLE_NAME
      FROM sys.columns c
      JOIN sys.tables t ON c.object_id = t.object_id
      JOIN sys.schemas s ON t.schema_id = s.schema_id
      WHERE c.is_identity = 1
    `);
    for (const row of idRes.recordset || []) {
      identityTableMap.set(
        row.TABLE_NAME.toLowerCase(),
        `${quoteBracket(row.TABLE_SCHEMA)}.${quoteBracket(row.TABLE_NAME)}`
      );
    }
  } catch {
    // Fall back to orderedTables metadata if sys.* catalog views are restricted
  }

  const tx = new mssql.default.Transaction(pool);
  try {
    await tx.begin();
    let currentIdentityTable = null;

    const disableIdentityIfActive = async () => {
      if (currentIdentityTable) {
        const target = identityTableMap.get(currentIdentityTable.toLowerCase()) || quoteBracket(currentIdentityTable);
        const req = new mssql.default.Request(tx);
        await req.batch(`SET IDENTITY_INSERT ${target} OFF;`);
        currentIdentityTable = null;
      }
    };

    for (const stmt of statements) {
      const insMatch = stmt.match(/^INSERT\s+INTO\s+(?:(?:"[^"]+"|\[[^\]]+\]|[A-Za-z0-9_$]+)\.)?(?:"([^"]+)"|\[([^\]]+)\]|([A-Za-z0-9_$]+))\s*\(/i);
      const tblName = insMatch ? (insMatch[1] || insMatch[2] || insMatch[3]) : null;
      const identityTarget = tblName ? identityTableMap.get(tblName.toLowerCase()) : null;

      if (identityTarget && (!currentIdentityTable || currentIdentityTable.toLowerCase() !== tblName.toLowerCase())) {
        await disableIdentityIfActive();
        const req = new mssql.default.Request(tx);
        await req.batch(`SET IDENTITY_INSERT ${identityTarget} ON;`);
        currentIdentityTable = tblName;
      } else if (!identityTarget && currentIdentityTable) {
        await disableIdentityIfActive();
      }

      const req = new mssql.default.Request(tx);
      await req.batch(stmt);
    }

    await disableIdentityIfActive();
    await tx.commit();
    const serverLabel = connConfig.instanceName ? `${connConfig.host}\\${connConfig.instanceName}` : connConfig.host;
    return { source: `${serverLabel}/${connConfig.database || 'default'}`, executedStatements: statements.length };
  } catch (err) {
    try { await tx.rollback(); } catch { /* ignore */ }
    throw new Error(`SQL Server insert failed (transaction rolled back): ${err.message}`);
  } finally {
    await pool.close();
  }
}

async function loadIntoOracle(connConfig, statements, dateLiteralMode) {
  const oracledb = await tryDynamicImport('oracledb');
  const conn = await oracledb.default.getConnection({
    user: connConfig.user,
    password: connConfig.password,
    connectString: `${connConfig.host}:${connConfig.port || 1521}/${connConfig.database}`
  });
  try {
    if (dateLiteralMode !== 'ansi-literal') {
      await conn.execute(`ALTER SESSION SET NLS_DATE_FORMAT = 'YYYY-MM-DD'`);
      await conn.execute(`ALTER SESSION SET NLS_TIMESTAMP_FORMAT = 'YYYY-MM-DD HH24:MI:SS'`);
    }
    for (const stmt of statements) {
      // Oracle driver rejects trailing semicolons on individual SQL statements
      const cleanStmt = stmt.replace(/;\s*$/, '');
      await conn.execute(cleanStmt, [], { autoCommit: false });
    }
    await conn.commit();
    const serverLabel = connConfig.instanceName ? `${connConfig.host}\\${connConfig.instanceName}` : connConfig.host;
    return { source: `${serverLabel}/${connConfig.database || 'default'}`, executedStatements: statements.length };
  } catch (err) {
    try { await conn.rollback(); } catch { /* ignore */ }
    throw new Error(`Oracle insert failed (transaction rolled back): ${err.message}`);
  } finally {
    await conn.close();
  }
}

/**
 * Generates ANSI SQL dummy data for the given tables and inserts it directly into the target database
 * inside an atomic transaction.
 */
export async function loadDataIntoDatabase(connConfig, tables, userOptions = {}, baseDir = process.cwd()) {
  const start = performance.now();

  // Use native MySQL backticks for direct MySQL loading (no sql_mode changes required)
  // and double-quoted ANSI identifiers for SQLite, SQL Server, and Oracle.
  const identifierStyle = connConfig.dialect === 'mysql' ? 'backtick' : 'double';
  const gen = generateAnsiSql(tables, {
    ...userOptions,
    identifierStyle,
    includeComments: false,
    includeCommit: false,
    skipSqliteValidation: true
  });

  const statements = extractExecutableStatements(gen.sql);
  if (statements.length === 0) {
    throw new Error('No SQL statements were generated to execute.');
  }

  let execResult;
  switch (connConfig.dialect) {
    case 'sqlite':
      execResult = loadIntoSqlite(connConfig, statements, baseDir);
      break;
    case 'mysql':
      execResult = await loadIntoMysql(connConfig, statements);
      break;
    case 'sqlserver':
      execResult = await loadIntoSqlServer(connConfig, statements, gen.tables);
      break;
    case 'oracle':
      execResult = await loadIntoOracle(connConfig, statements, userOptions.dateLiteralMode);
      break;
    default:
      throw new Error(
        `Direct database loading is not supported for dialect "${connConfig.dialect}". Supported: sqlite, mysql, sqlserver, oracle.`
      );
  }

  const elapsedMs = Math.round(performance.now() - start);
  return {
    dialect: connConfig.dialect,
    source: execResult.source,
    tableCount: gen.stats.tableCount,
    totalRows: gen.stats.totalRows,
    executedStatements: execResult.executedStatements,
    tableRowSummary: gen.stats.tableRowSummary,
    elapsedMs
  };
}
