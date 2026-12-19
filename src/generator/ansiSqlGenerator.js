import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';
import { createRng, createColumnGenerator } from './faker.js';
import { loadDictionariesForTables } from './dictionaryStore.js';
import { sortTablesByDependency } from './topologicalSort.js';
import { analyzeTableRelationships } from './relationshipValidator.js';

export const MAX_ROWS_PER_TABLE = config.generator.maxRowsPerTable;

// Common reserved words across SQLite, MySQL, SQL Server, and Oracle
const RESERVED_WORDS = new Set([
  'select', 'from', 'where', 'order', 'group', 'table', 'index', 'user',
  'date', 'time', 'timestamp', 'level', 'comment', 'number', 'key', 'values',
  'insert', 'update', 'delete', 'create', 'drop', 'alter', 'grant', 'check',
  'default', 'primary', 'foreign', 'references', 'unique', 'constraint', 'view',
  'trigger', 'procedure', 'function', 'begin', 'end', 'commit', 'rollback', 'rank'
]);

function formatIdentifier(name, identifierStyle) {
  if (identifierStyle === 'backtick') {
    return `\`${name.replace(/`/g, '``')}\``;
  }
  const needsQuoting = !/^[A-Za-z_][A-Za-z0-9_$]*$/.test(name);
  if (identifierStyle === 'double' || needsQuoting) {
    return `"${name.replace(/"/g, '""')}"`;
  }
  return name;
}

function escapeSqlString(val) {
  return `'${String(val).replace(/'/g, "''")}'`;
}

function isBooleanLikeColumn(col) {
  if (col.category === 'boolean') return true;
  if (col.category === 'integer') {
    const lower = col.name.toLowerCase();
    return /^(is_?|has_?|can_?)[a-z]/.test(lower) || /^(active|enabled|disabled|deleted|verified|archived)$/.test(lower);
  }
  return false;
}

function currentIsoParts() {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const date = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
  const time = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
  return { date, time, timestamp: `${date} ${time}` };
}

function coerceDefaultValue(rawVal, col, isExpression = false) {
  if (rawVal === null || rawVal === undefined) return null;

  if (typeof rawVal === 'boolean') {
    return rawVal ? 1 : 0;
  }

  const str = String(rawVal).trim();
  const upper = str.toUpperCase();

  if (upper === 'NULL') return null;

  // Date/time default expressions (GETDATE(), CURRENT_TIMESTAMP, SYSDATE, NOW(), etc.)
  if (
    isExpression ||
    /^(?:GETDATE|GETUTCDATE|SYSDATETIME|CURRENT_TIMESTAMP|CURRENT_DATE|CURRENT_TIME|SYSDATE|NOW|LOCALTIMESTAMP)(?:\(\s*\))?$/i.test(str)
  ) {
    const now = currentIsoParts();
    if (col.category === 'date') return now.date;
    if (col.category === 'time') return now.time;
    if (col.category === 'timestamp') return now.timestamp;
  }

  // Boolean / IsActive coercion: true -> 1, false -> 0
  if (isBooleanLikeColumn(col)) {
    if (upper === 'TRUE' || upper === 'YES' || upper === 'T' || upper === 'Y' || str === '1') return 1;
    if (upper === 'FALSE' || upper === 'NO' || upper === 'F' || upper === 'N' || str === '0') return 0;
    const n = Number(str);
    if (!Number.isNaN(n)) return n ? 1 : 0;
    return 0;
  }

  // General true/false string coercion for integer columns
  if (col.category === 'integer') {
    if (upper === 'TRUE') return 1;
    if (upper === 'FALSE') return 0;
    const n = parseInt(str, 10);
    return Number.isNaN(n) ? 0 : n;
  }

  if (col.category === 'decimal') {
    const n = Number(str);
    return Number.isNaN(n) ? 0 : n;
  }

  // Strip surrounding single quotes if user typed 'USD'
  const unquoted = str.startsWith("'") && str.endsWith("'") && str.length >= 2
    ? str.slice(1, -1).replace(/''/g, "'")
    : str;

  if (col.length && col.length > 0 && unquoted.length > col.length) {
    return unquoted.slice(0, col.length);
  }
  return unquoted;
}

function formatSqlValue(value, col, options) {
  if (value === null || value === undefined) {
    return 'NULL';
  }

  switch (col.category) {
    case 'integer':
    case 'decimal':
    case 'boolean':
      return String(value);

    case 'date':
      if (options.dateLiteralMode === 'ansi-literal') {
        return `DATE ${escapeSqlString(value)}`;
      }
      return escapeSqlString(value);

    case 'timestamp':
      if (options.dateLiteralMode === 'ansi-literal') {
        return `TIMESTAMP ${escapeSqlString(value)}`;
      }
      return escapeSqlString(value);

    case 'time':
      if (options.dateLiteralMode === 'ansi-literal') {
        return `TIME ${escapeSqlString(value)}`;
      }
      return escapeSqlString(value);

    case 'uuid':
    case 'json':
    case 'string':
    default:
      return escapeSqlString(value);
  }
}

function analyzeCompatibility(orderedTables, options) {
  const engines = {
    sqlite: { name: 'SQLite', status: 'compatible', notes: [] },
    mysql: { name: 'MySQL', status: 'compatible', notes: [] },
    sqlserver: { name: 'SQL Server', status: 'compatible', notes: [] },
    oracle: { name: 'Oracle', status: 'compatible', notes: [] }
  };

  // Universal ANSI strengths
  const hasDates = orderedTables.some(t =>
    t.columns.some(c => c.category === 'date' || c.category === 'timestamp')
  );
  const hasIdentity = orderedTables.some(t => t.columns.some(c => c.isAutoIncrement));

  // Check date literal mode
  if (hasDates) {
    if (options.dateLiteralMode === 'ansi-literal') {
      engines.sqlite.status = 'warning';
      engines.sqlite.notes.push(
        "SQLite does not support ANSI DATE '...' / TIMESTAMP '...' typed literals; switch Date Format to 'Universal ISO-8601' for SQLite."
      );
      engines.sqlserver.status = 'warning';
      engines.sqlserver.notes.push(
        "SQL Server does not support ANSI DATE '...' / TIMESTAMP '...' typed literals; switch Date Format to 'Universal ISO-8601' for SQL Server."
      );
      engines.oracle.notes.push("Uses native ANSI DATE/TIMESTAMP literals supported directly by Oracle.");
      engines.mysql.notes.push("Uses native ANSI DATE/TIMESTAMP literals supported by MySQL.");
    } else {
      engines.sqlite.notes.push("ISO-8601 date/timestamp strings are natively supported by SQLite.");
      engines.mysql.notes.push("ISO-8601 date/timestamp strings are natively supported by MySQL.");
      engines.sqlserver.notes.push("ISO-8601 date/timestamp strings are natively supported by SQL Server.");
      engines.oracle.notes.push(
        "Oracle accepts ISO-8601 date strings when NLS_DATE_FORMAT = 'YYYY-MM-DD' (or switch to ANSI-92 Literals for strict Oracle DATE '...')."
      );
    }
  }

  // Check identifier quoting
  if (options.identifierStyle === 'double') {
    engines.mysql.status = 'warning';
    engines.mysql.notes.push(
      'Double-quoted identifiers require MySQL sql_mode = ANSI_QUOTES; use Unquoted ANSI for default MySQL mode.'
    );
  }

  // Check SQL Server IDENTITY_INSERT
  if (hasIdentity) {
    engines.sqlserver.notes.push(
      'Tables with IDENTITY columns require SET IDENTITY_INSERT <table> ON in SQL Server when inserting explicit primary keys.'
    );
  }

  // Check reserved keywords & identifier lengths
  const reservedFound = [];
  const longIdentifiers = [];

  for (const t of orderedTables) {
    if (RESERVED_WORDS.has(t.name.toLowerCase())) {
      reservedFound.push(`table "${t.name}"`);
    }
    if (t.name.length > 30) {
      longIdentifiers.push(`table "${t.name}" (${t.name.length} chars)`);
    }
    for (const c of t.columns) {
      if (RESERVED_WORDS.has(c.name.toLowerCase())) {
        reservedFound.push(`column "${t.name}.${c.name}"`);
      }
      if (c.name.length > 30) {
        longIdentifiers.push(`column "${t.name}.${c.name}" (${c.name.length} chars)`);
      }
    }
  }

  if (reservedFound.length > 0 && options.identifierStyle !== 'double') {
    const sample = reservedFound.slice(0, 3).join(', ');
    for (const eng of Object.values(engines)) {
      if (eng.status === 'compatible') eng.status = 'warning';
      eng.notes.push(`Schema uses SQL reserved word(s) (${sample}). Consider renaming or using Double-Quoted ANSI identifiers.`);
    }
  }

  if (longIdentifiers.length > 0) {
    engines.oracle.notes.push(
      `Identifier(s) exceed 30 characters (${longIdentifiers.slice(0, 2).join(', ')}); requires Oracle 12.2+.`
    );
  }

  // Add default pass notes if empty
  for (const eng of Object.values(engines)) {
    if (eng.notes.length === 0) {
      eng.notes.push('Single-row ANSI INSERT statements, 1/0 booleans, and standard string escaping are 100% compatible.');
    }
  }

  return engines;
}

function validateAgainstSqlite(orderedTables, sqlStatements, relationships = []) {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys = ON;');

    // Synthesize clean SQLite-compatible DDL from parsed schema to verify referential integrity & syntax
    for (const t of orderedTables) {
      const colDefs = t.columns.map(c => {
        let sqliteType = 'TEXT';
        if (c.category === 'integer' || c.category === 'boolean') sqliteType = 'INTEGER';
        else if (c.category === 'decimal') sqliteType = 'REAL';

        const parts = [`"${c.name.replace(/"/g, '""')}"`, sqliteType];
        if (!c.nullable) parts.push('NOT NULL');
        if (c.isUnique && !c.isPrimaryKey) parts.push('UNIQUE');
        return parts.join(' ');
      });

      if (t.primaryKeys && t.primaryKeys.length > 0) {
        colDefs.push(`PRIMARY KEY (${t.primaryKeys.map(pk => `"${pk.replace(/"/g, '""')}"`).join(', ')})`);
      }

      // Add explicit FKs (including composite FKs grouped properly)
      const tableRels = relationships.filter(
        r =>
          r.source === 'explicit' &&
          r.status !== 'error' &&
          r.childTable.toLowerCase() === t.name.toLowerCase() &&
          orderedTables.some(ot => ot.name.toLowerCase() === r.parentTable.toLowerCase())
      );

      for (const rel of tableRels) {
        const cCols = rel.childColumns.map(c => `"${c.replace(/"/g, '""')}"`).join(', ');
        const pCols = rel.parentColumns.map(c => `"${c.replace(/"/g, '""')}"`).join(', ');
        colDefs.push(`FOREIGN KEY (${cCols}) REFERENCES "${rel.parentTable.replace(/"/g, '""')}" (${pCols})`);
      }

      const ddl = `CREATE TABLE "${t.name.replace(/"/g, '""')}" (\n  ${colDefs.join(',\n  ')}\n);`;
      db.exec(ddl);
    }

    // Execute generated SQL statements (INSERTs + any cycle-resolving UPDATEs) inside a single transaction
    db.exec('BEGIN;');
    const CHUNK_SIZE = config.generator.sqliteValidationChunkSize;
    for (let i = 0; i < sqlStatements.length; i += CHUNK_SIZE) {
      db.exec(sqlStatements.slice(i, i + CHUNK_SIZE).join('\n'));
    }
    db.exec('COMMIT;');

    return {
      verified: true,
      executedStatements: sqlStatements.length,
      error: null
    };
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch { /* ignore */ }
    return {
      verified: false,
      executedStatements: 0,
      error: err.message
    };
  } finally {
    db.close();
  }
}

function formatCsvField(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Shared generation pipeline used by both buffered `generateAnsiSql` and streaming `streamExport`.
 */
async function runGenerationPipeline(tables, userOptions = {}, callbacks = {}) {
  const excludedList = Array.isArray(userOptions.excludedTables) ? userOptions.excludedTables : [];
  const excludedSet = new Set(excludedList.map(n => String(n).toLowerCase()));
  const activeTables = tables.filter(t => !excludedSet.has(t.name.toLowerCase()));
  const actualExcluded = tables.filter(t => excludedSet.has(t.name.toLowerCase())).map(t => t.name);

  if (activeTables.length === 0) {
    throw new Error('All tables are excluded. Select at least one table to generate ANSI SQL.');
  }

  const g = config.generator;
  const options = {
    rowsPerTable: Math.max(1, Math.min(g.maxRowsPerTable, Number(userOptions.rowsPerTable) || g.defaultRowsPerTable)),
    tableRowCounts: userOptions.tableRowCounts || {},
    excludedTables: actualExcluded,
    columnDefaults: userOptions.columnDefaults || {},
    columnRanges: userOptions.columnRanges || {},
    columnLengths: userOptions.columnLengths || {},
    dateRange: userOptions.dateRange || null,
    useSchemaDefaults: userOptions.useSchemaDefaults !== undefined ? Boolean(userOptions.useSchemaDefaults) : g.defaultUseSchemaDefaults,
    seed: userOptions.seed !== undefined && userOptions.seed !== '' ? Number(userOptions.seed) : g.defaultSeed,
    nullProbability: Math.max(0, Math.min(0.5, Number(userOptions.nullProbability ?? g.defaultNullProbability))),
    dateLiteralMode: userOptions.dateLiteralMode === 'ansi-literal'
      ? 'ansi-literal'
      : (userOptions.dateLiteralMode === 'iso' ? 'iso' : g.defaultDateLiteralMode),
    identifierStyle: userOptions.identifierStyle === 'backtick'
      ? 'backtick'
      : (userOptions.identifierStyle === 'double'
        ? 'double'
        : (userOptions.identifierStyle === 'unquoted' ? 'unquoted' : g.defaultIdentifierStyle)),
    includeComments: userOptions.includeComments !== undefined ? Boolean(userOptions.includeComments) : g.defaultIncludeComments,
    includeDeleteHeader: userOptions.includeDeleteHeader !== undefined ? Boolean(userOptions.includeDeleteHeader) : g.defaultIncludeDeleteHeader,
    includeCommit: userOptions.includeCommit !== undefined ? Boolean(userOptions.includeCommit) : g.defaultIncludeCommit,
    previewLimit: Math.max(1, Math.min(g.maxPreviewLimit, Number(userOptions.previewLimit) || g.defaultPreviewLimit)),
    skipSqliteValidation: Boolean(userOptions.skipSqliteValidation),
    enforceInferredRelationships: userOptions.enforceInferredRelationships !== undefined ? Boolean(userOptions.enforceInferredRelationships) : g.defaultEnforceInferredFks
  };

  const userDefaultMap = new Map();
  for (const [k, v] of Object.entries(options.columnDefaults)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      userDefaultMap.set(k.toLowerCase(), v);
    }
  }

  const userRangeMap = new Map();
  for (const [k, v] of Object.entries(options.columnRanges)) {
    if (v && (
      (v.min !== undefined && v.min !== null && String(v.min).trim() !== '') ||
      (v.max !== undefined && v.max !== null && String(v.max).trim() !== '')
    )) {
      userRangeMap.set(k.toLowerCase(), v);
    }
  }

  const userLengthMap = new Map();
  for (const [k, v] of Object.entries(options.columnLengths)) {
    const n = Number(v);
    if (!Number.isNaN(n) && n > 0) {
      userLengthMap.set(k.toLowerCase(), Math.min(g.maxColumnStringLength, Math.floor(n)));
    }
  }

  const rng = createRng(options.seed);
  const relAnalysis = analyzeTableRelationships(activeTables, options);
  const { orderedTables, hasCycle, cyclicTables } = sortTablesByDependency(relAnalysis.effectiveTables);
  const lazyDict = loadDictionariesForTables(orderedTables);

  const referencedColumns = new Set();
  const referencedCompositeTuples = new Map();

  for (const rel of relAnalysis.relationships) {
    if (rel.source === 'inferred' && !options.enforceInferredRelationships) continue;
    if (rel.status === 'error') continue;
    const pTable = rel.parentTable.toLowerCase();
    for (const pc of rel.parentColumns) {
      referencedColumns.add(`${pTable}.${pc.toLowerCase()}`);
    }
    if (rel.isComposite) {
      const tupleKey = `${pTable}(${rel.parentColumns.map(c => c.toLowerCase()).join(',')})`;
      if (!referencedCompositeTuples.has(pTable)) referencedCompositeTuples.set(pTable, []);
      const list = referencedCompositeTuples.get(pTable);
      if (!list.some(item => item.key === tupleKey)) {
        list.push({ key: tupleKey, cols: rel.parentColumns.map(c => c.toLowerCase()) });
      }
    }
  }

  const cyclicTableSet = new Set(cyclicTables.map(n => n.toLowerCase()));
  const populatedTables = new Set();
  const generatedPool = new Map();
  const compositePool = new Map();
  const deferredUpdates = [];
  const tableRowSummary = {};

  if (callbacks.onStart) {
    await callbacks.onStart({ orderedTables, actualExcluded, relAnalysis, hasCycle, cyclicTables, options });
  }

  for (const table of orderedTables) {
    const tableKey = table.name.toLowerCase();
    let rowCount = Math.max(
      1,
      Math.min(
        g.maxRowsPerTable,
        Number(options.tableRowCounts[table.name] ?? options.tableRowCounts[tableKey] ?? options.rowsPerTable)
      )
    );

    for (const col of table.columns) {
      if (col.foreignKey && col.isUnique && !(table.primaryKeys.length > 1 && col.isPrimaryKey)) {
        const refTableKey = col.foreignKey.refTable.toLowerCase();
        if (refTableKey !== tableKey && populatedTables.has(refTableKey)) {
          const parentVals = generatedPool.get(`${refTableKey}.${col.foreignKey.refColumn.toLowerCase()}`);
          if (parentVals && parentVals.length > 0 && rowCount > parentVals.length) {
            rowCount = parentVals.length;
          }
        }
      }
    }

    const tableCompositeFks = relAnalysis.relationships.filter(
      r => r.isComposite && r.status !== 'error' && r.childTable.toLowerCase() === tableKey
    );
    const compositeFkColMap = new Map();
    for (const rel of tableCompositeFks) {
      const tupleKey = `${rel.parentTable.toLowerCase()}(${rel.parentColumns.map(c => c.toLowerCase()).join(',')})`;
      rel.childColumns.forEach((cName, idx) => {
        compositeFkColMap.set(cName.toLowerCase(), { rel, colIdxInRel: idx, tupleKey });
      });
    }

    const colCount = table.columns.length;
    const hasCompositePk = table.primaryKeys && table.primaryKeys.length > 1;
    const pkColIndices = hasCompositePk
      ? table.primaryKeys.map(pk => table.columns.findIndex(c => c.name.toLowerCase() === pk.toLowerCase())).filter(i => i >= 0)
      : [];
    const seenCompositePks = hasCompositePk ? new Set() : null;

    const colPlans = table.columns.map(col => {
      const colKey = col.name.toLowerCase();
      const poolKey = `${tableKey}.${colKey}`;
      const trackInPool = referencedColumns.has(poolKey);
      if (trackInPool) {
        generatedPool.set(poolKey, []);
      }

      const refTableKey = col.foreignKey ? col.foreignKey.refTable.toLowerCase() : null;
      const refColKey = col.foreignKey ? col.foreignKey.refColumn.toLowerCase() : null;
      const compFk = compositeFkColMap.get(colKey) || null;
      const explicitColRange = userRangeMap.get(poolKey) || null;
      const explicitColLength = userLengthMap.get(poolKey) || null;
      let effectiveRange = explicitColRange;
      if (!effectiveRange && (col.category === 'date' || col.category === 'timestamp') && options.dateRange) {
        const gMin = options.dateRange.min;
        const gMax = options.dateRange.max;
        if ((gMin && String(gMin).trim() !== '') || (gMax && String(gMax).trim() !== '')) {
          effectiveRange = { min: gMin, max: gMax };
        }
      }

      let hasFixedDefault = false;
      let fixedDefaultVal = null;
      if (userDefaultMap.has(poolKey)) {
        hasFixedDefault = true;
        fixedDefaultVal = coerceDefaultValue(userDefaultMap.get(poolKey), col, false);
      } else if (
        !explicitColRange &&
        !explicitColLength &&
        options.useSchemaDefaults &&
        col.defaultValue &&
        !col.defaultValue.isNull &&
        !col.isPrimaryKey &&
        !col.isUnique &&
        !col.foreignKey
      ) {
        hasFixedDefault = true;
        fixedDefaultVal = coerceDefaultValue(col.defaultValue.value, col, col.defaultValue.isExpression);
      }

      return {
        col,
        colKey,
        poolKey,
        trackInPool,
        isSelfRef: Boolean(col.foreignKey && refTableKey === tableKey),
        refTableKey,
        refPoolKey: col.foreignKey ? `${refTableKey}.${refColKey}` : null,
        compFk,
        hasFixedDefault,
        fixedDefaultVal,
        generator: createColumnGenerator(col, effectiveRange, explicitColLength, lazyDict),
        uniqueSet: col.isUnique && !col.isPrimaryKey ? new Set() : null
      };
    });

    const parentTuplesToTrack = referencedCompositeTuples.get(tableKey) || [];
    for (const pt of parentTuplesToTrack) {
      compositePool.set(pt.key, []);
    }

    const formattedTable = formatIdentifier(table.name, options.identifierStyle);
    const formattedCols = table.columns.map(c => formatIdentifier(c.name, options.identifierStyle)).join(', ');
    const insertPrefix = `INSERT INTO ${formattedTable} (${formattedCols}) VALUES (`;

    if (callbacks.onTableStart) {
      await callbacks.onTableStart({ table, rowCount, formattedTable, insertPrefix, options });
    }

    let actualRowsGenerated = 0;

    for (let r = 0; r < rowCount; r++) {
      let rowVals = null;
      let duplicateRetries = 0;
      const maxRetries = hasCompositePk ? 30 : 1;

      while (duplicateRetries < maxRetries) {
        const candidateVals = new Array(colCount);
        const chosenCompositeRows = new Map();

        for (let cIdx = 0; cIdx < colCount; cIdx++) {
          const plan = colPlans[cIdx];
          const col = plan.col;
          let val;

          if (plan.hasFixedDefault) {
            val = plan.fixedDefaultVal;
          } else if (plan.compFk) {
            const { tupleKey, colIdxInRel } = plan.compFk;
            if (!chosenCompositeRows.has(tupleKey)) {
              const tuples = compositePool.get(tupleKey);
              chosenCompositeRows.set(tupleKey, tuples && tuples.length > 0 ? tuples[(rng() * tuples.length) | 0] : null);
            }
            const tuple = chosenCompositeRows.get(tupleKey);
            val = tuple ? tuple[colIdxInRel] : (col.nullable ? null : plan.generator(r, rng));
          } else if (plan.refPoolKey) {
            const parentValues = generatedPool.get(plan.refPoolKey);
            const parentLen = parentValues ? parentValues.length : 0;

            if (plan.isSelfRef) {
              if (r === 0 || (col.nullable && rng() < 0.25) || parentLen === 0) {
                val = col.nullable ? null : plan.generator(r, rng);
              } else {
                val = parentValues[(rng() * parentLen) | 0];
              }
            } else if (!populatedTables.has(plan.refTableKey) && cyclicTableSet.has(tableKey) && col.nullable) {
              val = null;
            } else if (parentLen > 0) {
              if (col.nullable && !col.isPrimaryKey && !col.isUnique && rng() < options.nullProbability) {
                val = null;
              } else if (col.isUnique && !hasCompositePk) {
                val = parentValues[r % parentLen];
              } else {
                val = parentValues[(rng() * parentLen) | 0];
              }
            } else {
              val = col.nullable ? null : plan.generator(r, rng);
            }
          } else {
            if (col.nullable && !col.isPrimaryKey && !col.isUnique && rng() < options.nullProbability) {
              val = null;
            } else {
              val = plan.generator(r + duplicateRetries, rng);
              if (plan.uniqueSet && val !== null) {
                const seen = plan.uniqueSet;
                let key = String(val);
                if (seen.has(key)) {
                  let attempt = 1;
                  while (seen.has(key) && attempt <= 20) {
                    if (col.category === 'integer') {
                      val = Number(val) + attempt;
                    } else if (col.category === 'string') {
                      const suffix = `_${r + 1}_${attempt}`;
                      const maxLen = col.length || 100;
                      val = `${String(val).slice(0, Math.max(1, maxLen - suffix.length))}${suffix}`;
                    } else {
                      val = plan.generator(r + attempt * 100003, rng);
                    }
                    key = String(val);
                    attempt++;
                  }
                }
              }
            }
          }

          candidateVals[cIdx] = val;
        }

        if (hasCompositePk) {
          const pkKey = pkColIndices.map(idx => String(candidateVals[idx])).join('\u0001');
          if (seenCompositePks.has(pkKey)) {
            duplicateRetries++;
            continue;
          }
          seenCompositePks.add(pkKey);
        }

        rowVals = candidateVals;
        break;
      }

      if (!rowVals) break;

      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        const plan = colPlans[cIdx];
        const val = rowVals[cIdx];
        if (plan.uniqueSet && val !== null) plan.uniqueSet.add(String(val));
        if (plan.trackInPool) generatedPool.get(plan.poolKey).push(val);

        if (
          plan.refPoolKey &&
          !plan.isSelfRef &&
          !populatedTables.has(plan.refTableKey) &&
          cyclicTableSet.has(tableKey) &&
          plan.col.nullable &&
          table.primaryKeys.length > 0
        ) {
          const pkEntries = table.primaryKeys
            .map(pkName => {
              const idx = table.columns.findIndex(c => c.name.toLowerCase() === pkName.toLowerCase());
              return idx >= 0 ? { col: table.columns[idx], val: rowVals[idx] } : null;
            })
            .filter(Boolean);
          if (pkEntries.length > 0) {
            deferredUpdates.push({ table, pkEntries, fkCol: plan.col, refPoolKey: plan.refPoolKey });
          }
        }
      }

      for (const pt of parentTuplesToTrack) {
        const tupleVals = pt.cols.map(cLower => {
          const idx = colPlans.findIndex(p => p.colKey === cLower);
          return idx >= 0 ? rowVals[idx] : null;
        });
        compositePool.get(pt.key).push(tupleVals);
      }

      if (callbacks.onRow) {
        await callbacks.onRow({ table, rowIndex: actualRowsGenerated, rowVals, colPlans, insertPrefix, options });
      }
      actualRowsGenerated++;
    }

    tableRowSummary[table.name] = actualRowsGenerated;
    populatedTables.add(tableKey);

    if (callbacks.onTableEnd) {
      await callbacks.onTableEnd({ table, actualRowsGenerated, formattedTable, options });
    }
  }

  // Emit deferred ANSI UPDATE statements for circular FK dependencies
  const updateStmts = [];
  for (const upd of deferredUpdates) {
    const parentValues = generatedPool.get(upd.refPoolKey);
    if (!parentValues || parentValues.length === 0) continue;
    const chosenVal = parentValues[(rng() * parentValues.length) | 0];
    const tbl = formatIdentifier(upd.table.name, options.identifierStyle);
    const fkName = formatIdentifier(upd.fkCol.name, options.identifierStyle);
    const fkSqlVal = formatSqlValue(chosenVal, upd.fkCol, options);
    const whereClause = upd.pkEntries
      .map(pk => `${formatIdentifier(pk.col.name, options.identifierStyle)} = ${formatSqlValue(pk.val, pk.col, options)}`)
      .join(' AND ');
    updateStmts.push(`UPDATE ${tbl} SET ${fkName} = ${fkSqlVal} WHERE ${whereClause};`);
  }

  if (callbacks.onEnd) {
    await callbacks.onEnd({ orderedTables, updateStmts, tableRowSummary, relAnalysis, hasCycle, cyclicTables, options });
  }
}

/**
 * Streams ANSI SQL or CSV directly to a chunk writer without buffering the full output in memory.
 */
export async function streamExport(tables, userOptions = {}, writeChunk) {
  const format = userOptions.format === 'csv' ? 'csv' : 'sql';
  const targetTable = userOptions.targetTable && userOptions.targetTable !== '__ALL__'
    ? String(userOptions.targetTable).toLowerCase()
    : null;

  const BATCH_LINES = 500;
  let buffer = [];

  const flush = async () => {
    if (buffer.length > 0) {
      const chunk = buffer.join('\n') + '\n';
      buffer = [];
      await writeChunk(chunk);
    }
  };

  const pushLine = async line => {
    buffer.push(line);
    if (buffer.length >= BATCH_LINES) {
      await flush();
    }
  };

  await runGenerationPipeline(tables, userOptions, {
    async onStart({ orderedTables, actualExcluded, relAnalysis, hasCycle, cyclicTables, options }) {
      if (format === 'sql' && options.includeComments) {
        const scopeLabel = targetTable
          ? `table: ${orderedTables.find(t => t.name.toLowerCase() === targetTable)?.name || targetTable}`
          : `Tables (${orderedTables.length}): ${orderedTables.map(t => t.name).join(' -> ')}`;
        await pushLine('-- ============================================================================');
        await pushLine('-- Cross-Database ANSI SQL Dummy Data (Streamed)');
        await pushLine('-- Compatible with: SQLite, MySQL, SQL Server, Oracle');
        await pushLine(`-- Generated: ${new Date().toISOString()} | Seed: ${options.seed}`);
        await pushLine(`-- Scope: ${scopeLabel}`);
        if (!targetTable && actualExcluded.length > 0) {
          await pushLine(`-- Excluded tables (${actualExcluded.length}): ${actualExcluded.join(', ')}`);
        }
        if (hasCycle) {
          await pushLine(`-- Circular FK dependency detected (${cyclicTables.join(', ')})`);
        }
        await pushLine('-- ============================================================================');
        await pushLine('');
      }
      if (format === 'sql' && options.includeDeleteHeader) {
        const toDelete = targetTable
          ? orderedTables.filter(t => t.name.toLowerCase() === targetTable)
          : [...orderedTables].reverse();
        for (const t of toDelete) {
          await pushLine(`DELETE FROM ${formatIdentifier(t.name, options.identifierStyle)};`);
        }
        await pushLine('');
      }
    },
    async onTableStart({ table, rowCount, options }) {
      const isTarget = !targetTable || table.name.toLowerCase() === targetTable;
      if (!isTarget) return;
      if (format === 'sql') {
        if (options.includeComments) await pushLine(`-- Table: ${table.name} (${rowCount} rows)`);
      } else {
        if (!targetTable) await pushLine(`# Table: ${table.name}`);
        await pushLine(table.columns.map(c => formatCsvField(c.name)).join(','));
      }
    },
    async onRow({ table, rowVals, colPlans, insertPrefix, options }) {
      const isTarget = !targetTable || table.name.toLowerCase() === targetTable;
      if (!isTarget) return;
      if (format === 'sql') {
        const sqlVals = new Array(colPlans.length);
        for (let i = 0; i < colPlans.length; i++) {
          sqlVals[i] = formatSqlValue(rowVals[i], colPlans[i].col, options);
        }
        await pushLine(`${insertPrefix}${sqlVals.join(', ')});`);
      } else {
        await pushLine(rowVals.map(formatCsvField).join(','));
      }
    },
    async onTableEnd({ table }) {
      const isTarget = !targetTable || table.name.toLowerCase() === targetTable;
      if (isTarget) await pushLine('');
    },
    async onEnd({ updateStmts, options }) {
      if (format === 'sql') {
        if (updateStmts.length > 0 && !targetTable) {
          if (options.includeComments) await pushLine('-- Resolve circular foreign key references');
          for (const stmt of updateStmts) await pushLine(stmt);
          await pushLine('');
        }
        if (options.includeCommit) {
          await pushLine('COMMIT;');
        }
      }
      await flush();
    }
  });
}

export function generateAnsiSql(tables, userOptions = {}) {
  const excludedList = Array.isArray(userOptions.excludedTables) ? userOptions.excludedTables : [];
  const excludedSet = new Set(excludedList.map(n => String(n).toLowerCase()));
  const activeTables = tables.filter(t => !excludedSet.has(t.name.toLowerCase()));
  const actualExcluded = tables.filter(t => excludedSet.has(t.name.toLowerCase())).map(t => t.name);

  if (activeTables.length === 0) {
    throw new Error('All tables are excluded. Select at least one table to generate ANSI SQL.');
  }

  const g = config.generator;
  const options = {
    rowsPerTable: Math.max(1, Math.min(g.maxRowsPerTable, Number(userOptions.rowsPerTable) || g.defaultRowsPerTable)),
    tableRowCounts: userOptions.tableRowCounts || {},
    excludedTables: actualExcluded,
    columnDefaults: userOptions.columnDefaults || {},
    columnRanges: userOptions.columnRanges || {},
    columnLengths: userOptions.columnLengths || {},
    dateRange: userOptions.dateRange || null,
    useSchemaDefaults: userOptions.useSchemaDefaults !== undefined ? Boolean(userOptions.useSchemaDefaults) : g.defaultUseSchemaDefaults,
    seed: userOptions.seed !== undefined && userOptions.seed !== '' ? Number(userOptions.seed) : g.defaultSeed,
    nullProbability: Math.max(0, Math.min(0.5, Number(userOptions.nullProbability ?? g.defaultNullProbability))),
    dateLiteralMode: userOptions.dateLiteralMode === 'ansi-literal'
      ? 'ansi-literal'
      : (userOptions.dateLiteralMode === 'iso' ? 'iso' : g.defaultDateLiteralMode),
    identifierStyle: userOptions.identifierStyle === 'backtick'
      ? 'backtick'
      : (userOptions.identifierStyle === 'double'
        ? 'double'
        : (userOptions.identifierStyle === 'unquoted' ? 'unquoted' : g.defaultIdentifierStyle)),
    includeComments: userOptions.includeComments !== undefined ? Boolean(userOptions.includeComments) : g.defaultIncludeComments,
    includeDeleteHeader: userOptions.includeDeleteHeader !== undefined ? Boolean(userOptions.includeDeleteHeader) : g.defaultIncludeDeleteHeader,
    includeCommit: userOptions.includeCommit !== undefined ? Boolean(userOptions.includeCommit) : g.defaultIncludeCommit,
    previewLimit: Math.max(1, Math.min(g.maxPreviewLimit, Number(userOptions.previewLimit) || g.defaultPreviewLimit)),
    skipSqliteValidation: Boolean(userOptions.skipSqliteValidation),
    enforceInferredRelationships: userOptions.enforceInferredRelationships !== undefined ? Boolean(userOptions.enforceInferredRelationships) : g.defaultEnforceInferredFks
  };

  // Normalize user-supplied columnDefaults and columnRanges maps to lowercase `table.column` keys
  const userDefaultMap = new Map();
  for (const [k, v] of Object.entries(options.columnDefaults)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      userDefaultMap.set(k.toLowerCase(), v);
    }
  }

  const userRangeMap = new Map();
  for (const [k, v] of Object.entries(options.columnRanges)) {
    if (v && (
      (v.min !== undefined && v.min !== null && String(v.min).trim() !== '') ||
      (v.max !== undefined && v.max !== null && String(v.max).trim() !== '')
    )) {
      userRangeMap.set(k.toLowerCase(), v);
    }
  }

  const userLengthMap = new Map();
  for (const [k, v] of Object.entries(options.columnLengths)) {
    const n = Number(v);
    if (!Number.isNaN(n) && n > 0) {
      userLengthMap.set(k.toLowerCase(), Math.min(g.maxColumnStringLength, Math.floor(n)));
    }
  }

  const rng = createRng(options.seed);

  // 1. Check all table relationships (explicit FKs + optional inferred relationships)
  const relAnalysis = analyzeTableRelationships(activeTables, options);
  const { orderedTables, hasCycle, cyclicTables } = sortTablesByDependency(relAnalysis.effectiveTables);
  const lazyDict = loadDictionariesForTables(orderedTables);

  // Determine which parent columns & composite tuples are referenced by FKs
  const referencedColumns = new Set();
  const referencedCompositeTuples = new Map(); // parentTableLower -> Array<{ key, cols }>

  for (const rel of relAnalysis.relationships) {
    if (rel.source === 'inferred' && !options.enforceInferredRelationships) continue;
    if (rel.status === 'error') continue;
    const pTable = rel.parentTable.toLowerCase();
    for (const pc of rel.parentColumns) {
      referencedColumns.add(`${pTable}.${pc.toLowerCase()}`);
    }
    if (rel.isComposite) {
      const tupleKey = `${pTable}(${rel.parentColumns.map(c => c.toLowerCase()).join(',')})`;
      if (!referencedCompositeTuples.has(pTable)) referencedCompositeTuples.set(pTable, []);
      const list = referencedCompositeTuples.get(pTable);
      if (!list.some(item => item.key === tupleKey)) {
        list.push({ key: tupleKey, cols: rel.parentColumns.map(c => c.toLowerCase()) });
      }
    }
  }

  // Also track primary keys of tables involved in cycles so we can emit deferred UPDATEs
  const cyclicTableSet = new Set(cyclicTables.map(n => n.toLowerCase()));
  const populatedTables = new Set();

  // Store generated values ONLY for FK-referenced parent columns & composite parent tuples
  const generatedPool = new Map();
  const compositePool = new Map(); // tupleKey -> Array<Array<val>>
  const deferredUpdates = []; // { table, pkCols, pkVals, fkCol, refPoolKey }

  const previewData = {};
  const tableRowSummary = {};
  const tableSqlMap = {};
  const executableStatements = [];
  const sqlLines = [];

  if (options.includeComments) {
    sqlLines.push('-- ============================================================================');
    sqlLines.push('-- Cross-Database ANSI SQL Dummy Data');
    sqlLines.push('-- Compatible with: SQLite, MySQL, SQL Server, Oracle');
    sqlLines.push(`-- Generated: ${new Date().toISOString()} | Seed: ${options.seed}`);
    sqlLines.push(`-- Tables (${orderedTables.length}): ${orderedTables.map(t => t.name).join(' -> ')}`);
    if (actualExcluded.length > 0) {
      sqlLines.push(`-- Excluded tables (${actualExcluded.length}): ${actualExcluded.join(', ')}`);
    }
    sqlLines.push(
      `-- Relationships checked: ${relAnalysis.summary.explicitCount} explicit FK(s), ${relAnalysis.summary.inferredCount} inferred` +
      (relAnalysis.summary.warningCount ? ` (${relAnalysis.summary.warningCount} warning(s))` : '') +
      (relAnalysis.summary.errorCount ? ` (${relAnalysis.summary.errorCount} error(s))` : '')
    );
    sqlLines.push('-- Notes:');
    sqlLines.push('--   * Uses single-row ANSI INSERT INTO ... VALUES (...) statements');
    sqlLines.push('--   * Uses 1 / 0 for booleans and standard single-quote escaping (\'\')');
    if (options.dateLiteralMode === 'iso') {
      sqlLines.push("--   * Oracle tip: Run ALTER SESSION SET NLS_DATE_FORMAT = 'YYYY-MM-DD'; if needed");
    }
    if (hasCycle) {
      sqlLines.push(`--   * Circular FK dependency detected (${cyclicTables.join(', ')}); resolved via deferred ANSI UPDATE statements`);
    }
    sqlLines.push('-- ============================================================================');
    sqlLines.push('');
  }

  if (options.includeDeleteHeader) {
    if (options.includeComments) {
      sqlLines.push('-- Cleanup existing data (reverse dependency order)');
    }
    for (const t of [...orderedTables].reverse()) {
      sqlLines.push(`DELETE FROM ${formatIdentifier(t.name, options.identifierStyle)};`);
    }
    sqlLines.push('');
  }

  for (const table of orderedTables) {
    const tableKey = table.name.toLowerCase();
    let rowCount = Math.max(
      1,
      Math.min(
        MAX_ROWS_PER_TABLE,
        Number(options.tableRowCounts[table.name] ?? options.tableRowCounts[tableKey] ?? options.rowsPerTable)
      )
    );

    // Check 1:1 UNIQUE FK cardinality against already-populated parent tables
    for (const col of table.columns) {
      if (col.foreignKey && col.isUnique && !(table.primaryKeys.length > 1 && col.isPrimaryKey)) {
        const refTableKey = col.foreignKey.refTable.toLowerCase();
        if (refTableKey !== tableKey && populatedTables.has(refTableKey)) {
          const parentVals = generatedPool.get(`${refTableKey}.${col.foreignKey.refColumn.toLowerCase()}`);
          if (parentVals && parentVals.length > 0 && rowCount > parentVals.length) {
            rowCount = parentVals.length;
          }
        }
      }
    }

    // Identify composite FKs on this table
    const tableCompositeFks = relAnalysis.relationships.filter(
      r => r.isComposite && r.status !== 'error' && r.childTable.toLowerCase() === tableKey
    );
    const compositeFkColMap = new Map(); // childColLower -> { rel, colIdxInRel, tupleKey }
    for (const rel of tableCompositeFks) {
      const tupleKey = `${rel.parentTable.toLowerCase()}(${rel.parentColumns.map(c => c.toLowerCase()).join(',')})`;
      rel.childColumns.forEach((cName, idx) => {
        compositeFkColMap.set(cName.toLowerCase(), { rel, colIdxInRel: idx, tupleKey });
      });
    }

    const rows = [];
    const colCount = table.columns.length;
    const hasCompositePk = table.primaryKeys && table.primaryKeys.length > 1;
    const pkColIndices = hasCompositePk
      ? table.primaryKeys.map(pk => table.columns.findIndex(c => c.name.toLowerCase() === pk.toLowerCase())).filter(i => i >= 0)
      : [];
    const seenCompositePks = hasCompositePk ? new Set() : null;

    // Precompile column metadata & fast generators once per table
    const colPlans = table.columns.map(col => {
      const colKey = col.name.toLowerCase();
      const poolKey = `${tableKey}.${colKey}`;
      const trackInPool = referencedColumns.has(poolKey);
      if (trackInPool) {
        generatedPool.set(poolKey, []);
      }

      const refTableKey = col.foreignKey ? col.foreignKey.refTable.toLowerCase() : null;
      const refColKey = col.foreignKey ? col.foreignKey.refColumn.toLowerCase() : null;
      const compFk = compositeFkColMap.get(colKey) || null;

      // Resolve effective numeric or date/time range (per-column overrides global dateRange)
      const explicitColRange = userRangeMap.get(poolKey) || null;
      const explicitColLength = userLengthMap.get(poolKey) || null;
      let effectiveRange = explicitColRange;
      if (!effectiveRange && (col.category === 'date' || col.category === 'timestamp') && options.dateRange) {
        const gMin = options.dateRange.min;
        const gMax = options.dateRange.max;
        if ((gMin && String(gMin).trim() !== '') || (gMax && String(gMax).trim() !== '')) {
          effectiveRange = { min: gMin, max: gMax };
        }
      }

      // Resolve fixed default value (user default takes priority; explicit user range/length overrides schema DEFAULT)
      let hasFixedDefault = false;
      let fixedDefaultVal = null;
      if (userDefaultMap.has(poolKey)) {
        hasFixedDefault = true;
        fixedDefaultVal = coerceDefaultValue(userDefaultMap.get(poolKey), col, false);
      } else if (
        !explicitColRange &&
        !explicitColLength &&
        options.useSchemaDefaults &&
        col.defaultValue &&
        !col.defaultValue.isNull &&
        !col.isPrimaryKey &&
        !col.isUnique &&
        !col.foreignKey
      ) {
        hasFixedDefault = true;
        fixedDefaultVal = coerceDefaultValue(col.defaultValue.value, col, col.defaultValue.isExpression);
      }

      return {
        col,
        colKey,
        poolKey,
        trackInPool,
        isSelfRef: Boolean(col.foreignKey && refTableKey === tableKey),
        refTableKey,
        refPoolKey: col.foreignKey ? `${refTableKey}.${refColKey}` : null,
        compFk,
        hasFixedDefault,
        fixedDefaultVal,
        generator: createColumnGenerator(col, effectiveRange, explicitColLength, lazyDict),
        uniqueSet: col.isUnique && !col.isPrimaryKey ? new Set() : null
      };
    });

    const parentTuplesToTrack = referencedCompositeTuples.get(tableKey) || [];
    for (const pt of parentTuplesToTrack) {
      compositePool.set(pt.key, []);
    }

    if (options.includeComments) {
      sqlLines.push(`-- Table: ${table.name} (${rowCount} rows)`);
    }

    const formattedTable = formatIdentifier(table.name, options.identifierStyle);
    const formattedCols = table.columns.map(c => formatIdentifier(c.name, options.identifierStyle)).join(', ');
    const insertPrefix = `INSERT INTO ${formattedTable} (${formattedCols}) VALUES (`;
    const currentTableStmts = [];

    let actualRowsGenerated = 0;

    for (let r = 0; r < rowCount; r++) {
      let rowVals = null;
      let duplicateRetries = 0;
      const maxRetries = hasCompositePk ? 30 : 1;

      while (duplicateRetries < maxRetries) {
        const candidateVals = new Array(colCount);
        const chosenCompositeRows = new Map(); // tupleKey -> parentTupleValues

        for (let cIdx = 0; cIdx < colCount; cIdx++) {
          const plan = colPlans[cIdx];
          const col = plan.col;
          let val;

          if (plan.hasFixedDefault) {
            val = plan.fixedDefaultVal;
          } else if (plan.compFk) {
            const { tupleKey, colIdxInRel } = plan.compFk;
            if (!chosenCompositeRows.has(tupleKey)) {
              const tuples = compositePool.get(tupleKey);
              if (tuples && tuples.length > 0) {
                chosenCompositeRows.set(tupleKey, tuples[(rng() * tuples.length) | 0]);
              } else {
                chosenCompositeRows.set(tupleKey, null);
              }
            }
            const tuple = chosenCompositeRows.get(tupleKey);
            val = tuple ? tuple[colIdxInRel] : (col.nullable ? null : plan.generator(r, rng));
          } else if (plan.refPoolKey) {
            const parentValues = generatedPool.get(plan.refPoolKey);
            const parentLen = parentValues ? parentValues.length : 0;

            if (plan.isSelfRef) {
              if (r === 0 || (col.nullable && rng() < 0.25) || parentLen === 0) {
                val = col.nullable ? null : plan.generator(r, rng);
              } else {
                val = parentValues[(rng() * parentLen) | 0];
              }
            } else if (!populatedTables.has(plan.refTableKey) && cyclicTableSet.has(tableKey) && col.nullable) {
              // Break circular FK dependency: insert NULL now, resolve via ANSI UPDATE after parent is populated
              val = null;
            } else if (parentLen > 0) {
              if (col.nullable && !col.isPrimaryKey && !col.isUnique && rng() < options.nullProbability) {
                val = null;
              } else if (col.isUnique && !hasCompositePk) {
                val = parentValues[r % parentLen];
              } else {
                val = parentValues[(rng() * parentLen) | 0];
              }
            } else {
              val = col.nullable ? null : plan.generator(r, rng);
            }
          } else {
            if (col.nullable && !col.isPrimaryKey && !col.isUnique && rng() < options.nullProbability) {
              val = null;
            } else {
              val = plan.generator(r + duplicateRetries, rng);
              if (plan.uniqueSet && val !== null) {
                const seen = plan.uniqueSet;
                let key = String(val);
                if (seen.has(key)) {
                  let attempt = 1;
                  while (seen.has(key) && attempt <= 20) {
                    if (col.category === 'integer') {
                      val = Number(val) + attempt;
                    } else if (col.category === 'string') {
                      const suffix = `_${r + 1}_${attempt}`;
                      const maxLen = col.length || 100;
                      val = `${String(val).slice(0, Math.max(1, maxLen - suffix.length))}${suffix}`;
                    } else {
                      val = plan.generator(r + attempt * 100003, rng);
                    }
                    key = String(val);
                    attempt++;
                  }
                }
              }
            }
          }

          candidateVals[cIdx] = val;
        }

        if (hasCompositePk) {
          const pkKey = pkColIndices.map(idx => String(candidateVals[idx])).join('\u0001');
          if (seenCompositePks.has(pkKey)) {
            duplicateRetries++;
            continue;
          }
          seenCompositePks.add(pkKey);
        }

        rowVals = candidateVals;
        break;
      }

      // If composite PK space (e.g. M:N junction table Cartesian product) is exhausted, stop cleanly
      if (!rowVals) break;

      const collectPreview = actualRowsGenerated < options.previewLimit;
      const rowObj = collectPreview ? {} : null;
      const sqlVals = new Array(colCount);

      for (let cIdx = 0; cIdx < colCount; cIdx++) {
        const plan = colPlans[cIdx];
        const val = rowVals[cIdx];

        if (plan.uniqueSet && val !== null) {
          plan.uniqueSet.add(String(val));
        }
        if (collectPreview) {
          rowObj[plan.col.name] = val;
        }
        if (plan.trackInPool) {
          generatedPool.get(plan.poolKey).push(val);
        }
        sqlVals[cIdx] = formatSqlValue(val, plan.col, options);

        // Schedule deferred UPDATE for cycle-breaking nullable FKs
        if (
          plan.refPoolKey &&
          !plan.isSelfRef &&
          !populatedTables.has(plan.refTableKey) &&
          cyclicTableSet.has(tableKey) &&
          plan.col.nullable &&
          table.primaryKeys.length > 0
        ) {
          const pkEntries = table.primaryKeys
            .map(pkName => {
              const idx = table.columns.findIndex(c => c.name.toLowerCase() === pkName.toLowerCase());
              return idx >= 0 ? { col: table.columns[idx], val: rowVals[idx] } : null;
            })
            .filter(Boolean);
          if (pkEntries.length > 0) {
            deferredUpdates.push({
              table,
              pkEntries,
              fkCol: plan.col,
              refPoolKey: plan.refPoolKey
            });
          }
        }
      }

      // Record composite parent tuples if any child table has a composite FK to this table
      for (const pt of parentTuplesToTrack) {
        const tupleVals = pt.cols.map(cLower => {
          const idx = colPlans.findIndex(p => p.colKey === cLower);
          return idx >= 0 ? rowVals[idx] : null;
        });
        compositePool.get(pt.key).push(tupleVals);
      }

      if (collectPreview) {
        rows.push(rowObj);
      }
      const stmt = `${insertPrefix}${sqlVals.join(', ')});`;
      executableStatements.push(stmt);
      currentTableStmts.push(stmt);
      sqlLines.push(stmt);
      actualRowsGenerated++;
    }

    tableRowSummary[table.name] = actualRowsGenerated;
    previewData[table.name] = rows;
    const singleLines = [];
    if (options.includeComments) {
      singleLines.push(`-- ANSI SQL Dummy Data for table: ${table.name} (${actualRowsGenerated} rows)`);
      singleLines.push('-- Compatible with: SQLite, MySQL, SQL Server, Oracle');
    }
    if (options.includeDeleteHeader) {
      singleLines.push(`DELETE FROM ${formattedTable};`);
    }
    singleLines.push(...currentTableStmts);
    if (options.includeCommit) {
      singleLines.push('COMMIT;');
    }
    tableSqlMap[table.name] = singleLines.join('\n');
    populatedTables.add(tableKey);
    sqlLines.push('');
  }

  // Emit deferred ANSI UPDATE statements for any circular FK dependencies
  if (deferredUpdates.length > 0) {
    if (options.includeComments) {
      sqlLines.push('-- Resolve circular foreign key references');
    }
    for (const upd of deferredUpdates) {
      const parentValues = generatedPool.get(upd.refPoolKey);
      if (!parentValues || parentValues.length === 0) continue;
      const chosenVal = parentValues[(rng() * parentValues.length) | 0];
      const tbl = formatIdentifier(upd.table.name, options.identifierStyle);
      const fkName = formatIdentifier(upd.fkCol.name, options.identifierStyle);
      const fkSqlVal = formatSqlValue(chosenVal, upd.fkCol, options);
      const whereClause = upd.pkEntries
        .map(pk => `${formatIdentifier(pk.col.name, options.identifierStyle)} = ${formatSqlValue(pk.val, pk.col, options)}`)
        .join(' AND ');
      const stmt = `UPDATE ${tbl} SET ${fkName} = ${fkSqlVal} WHERE ${whereClause};`;
      executableStatements.push(stmt);
      sqlLines.push(stmt);
    }
    sqlLines.push('');
  }

  if (options.includeCommit) {
    sqlLines.push('COMMIT;');
  }

  const sql = sqlLines.join('\n');
  const compatibility = analyzeCompatibility(orderedTables, options);
  const sqliteValidation = options.skipSqliteValidation
    ? {
        verified: null,
        executedStatements: 0,
        error: 'Live SQLite verification skipped by option.'
      }
    : options.dateLiteralMode === 'iso'
      ? validateAgainstSqlite(orderedTables, executableStatements, relAnalysis.relationships)
      : {
          verified: null,
          executedStatements: 0,
          error: 'Live SQLite verification is skipped in ANSI-92 DATE/TIMESTAMP literal mode.'
        };

  return {
    sql,
    tableSql: tableSqlMap,
    stats: {
      tableCount: orderedTables.length,
      excludedTables: actualExcluded,
      totalRows: Object.values(tableRowSummary).reduce((a, b) => a + b, 0),
      totalStatements: executableStatements.length,
      tableRowSummary,
      previewLimit: options.previewLimit,
      insertionOrder: orderedTables.map(t => t.name),
      hasCycle,
      cyclicTables
    },
    relationships: {
      summary: relAnalysis.summary,
      items: relAnalysis.relationships,
      issues: relAnalysis.issues
    },
    compatibility,
    sqliteValidation,
    previewData,
    tables: orderedTables
  };
}
