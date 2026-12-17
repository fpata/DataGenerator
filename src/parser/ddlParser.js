/**
 * Multi-dialect SQL DDL & JSON Schema Parser
 * Supports ANSI SQL, SQLite, MySQL, SQL Server (T-SQL), Oracle (PL/SQL), and PostgreSQL DDL.
 */

function stripComments(sql) {
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (!inSingle && !inDouble) {
      if (ch === '-' && next === '-') {
        while (i < sql.length && sql[i] !== '\n') i++;
        continue;
      }
      if (ch === '#') {
        while (i < sql.length && sql[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
        i += 2;
        out += ' ';
        continue;
      }
    }

    if (ch === "'" && !inDouble) {
      if (inSingle && next === "'") {
        out += "''";
        i += 2;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    }

    out += ch;
    i++;
  }
  return out;
}

export function cleanIdentifier(raw) {
  if (!raw) return '';
  let s = raw.trim();
  // Handle schema.table -> take table part
  const parts = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if ((quote === '[' && c === ']') || c === quote) {
        quote = null;
      } else {
        cur += c;
      }
    } else if (c === '"' || c === '`' || c === '[') {
      quote = c;
    } else if (c === '.') {
      parts.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  const last = parts[parts.length - 1] || s;
  return last.replace(/^["`\[]|["`\]]$/g, '').trim();
}

function splitTopLevel(str, delimiter = ',') {
  const parts = [];
  let current = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inBracket = false;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const next = str[i + 1];

    if (inSingle) {
      current += ch;
      if (ch === "'" && next === "'") {
        current += next;
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }
    if (inDouble) {
      current += ch;
      if (ch === '"') inDouble = false;
      continue;
    }
    if (inBacktick) {
      current += ch;
      if (ch === '`') inBacktick = false;
      continue;
    }
    if (inBracket) {
      current += ch;
      if (ch === ']') inBracket = false;
      continue;
    }

    if (ch === "'") { inSingle = true; current += ch; continue; }
    if (ch === '"') { inDouble = true; current += ch; continue; }
    if (ch === '`') { inBacktick = true; current += ch; continue; }
    if (ch === '[') { inBracket = true; current += ch; continue; }

    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);

    if (ch === delimiter && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractBalancedParens(str, startIndex) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let start = -1;

  for (let i = startIndex; i < str.length; i++) {
    const ch = str[i];
    const next = str[i + 1];

    if (inSingle) {
      if (ch === "'" && next === "'") { i++; continue; }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '"') inDouble = false;
      continue;
    }
    if (ch === "'") { inSingle = true; continue; }
    if (ch === '"') { inDouble = true; continue; }

    if (ch === '(') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0 && start !== -1) {
        return {
          content: str.slice(start + 1, i),
          start,
          end: i
        };
      }
    }
  }
  return null;
}

export function normalizeDataType(rawType) {
  const cleaned = rawType.trim().replace(/\[([^\]]+)\]/g, '$1').replace(/\s+/g, ' ');
  const upper = cleaned.toUpperCase();

  // Extract ENUM('a', 'b', ...)
  const enumMatch = cleaned.match(/^ENUM\s*\((.+)\)$/i);
  if (enumMatch) {
    const values = splitTopLevel(enumMatch[1], ',').map(v =>
      v.trim().replace(/^'|'$/g, '').replace(/''/g, "'")
    );
    return {
      raw: cleaned,
      category: 'string',
      length: Math.max(...values.map(v => v.length), 32),
      precision: null,
      scale: null,
      enumValues: values
    };
  }

  // Extract base type and params like VARCHAR(100), DECIMAL(10, 2), NUMBER(10, 2)
  const paramMatch = upper.match(/^([A-Z0-9_ ]+?)\s*\(([^)]+)\)/);
  const baseName = (paramMatch ? paramMatch[1] : upper)
    .replace(/\bUNSIGNED\b|\bSIGNED\b|\bZEROFILL\b|\bVARYING\b|\bWITH TIME ZONE\b|\bWITHOUT TIME ZONE\b|\bCHARACTER SET\s+\S+|\bCOLLATE\s+\S+/g, '')
    .trim();

  let p1 = null;
  let p2 = null;
  if (paramMatch) {
    const nums = paramMatch[2].split(',').map(s => parseInt(s.trim().replace(/CHAR|BYTE/gi, ''), 10));
    if (nums.length > 0 && !Number.isNaN(nums[0])) p1 = nums[0];
    if (nums.length > 1 && !Number.isNaN(nums[1])) p2 = nums[1];
  }

  // Boolean
  if (
    baseName === 'BOOLEAN' ||
    baseName === 'BOOL' ||
    baseName === 'BIT' ||
    (baseName === 'TINYINT' && p1 === 1)
  ) {
    return { raw: cleaned, category: 'boolean', length: null, precision: 1, scale: 0, enumValues: null };
  }

  // Oracle NUMBER(p, s)
  if (baseName === 'NUMBER') {
    if (p2 !== null && p2 > 0) {
      return { raw: cleaned, category: 'decimal', length: null, precision: p1 || 10, scale: p2, enumValues: null };
    }
    if (p1 === 1 && (p2 === null || p2 === 0)) {
      return { raw: cleaned, category: 'boolean', length: null, precision: 1, scale: 0, enumValues: null };
    }
    return { raw: cleaned, category: 'integer', length: null, precision: p1 || 10, scale: 0, enumValues: null };
  }

  // Integer family
  if (/^(INT|INTEGER|BIGINT|SMALLINT|TINYINT|MEDIUMINT|SERIAL|BIGSERIAL|SMALLSERIAL|INT2|INT4|INT8|PLS_INTEGER|BINARY_INTEGER)$/.test(baseName)) {
    return { raw: cleaned, category: 'integer', length: null, precision: p1, scale: 0, enumValues: null };
  }

  // Decimal / Float family
  if (/^(DECIMAL|NUMERIC|DEC|FIXED|FLOAT|DOUBLE|DOUBLE PRECISION|REAL|MONEY|SMALLMONEY|BINARY_FLOAT|BINARY_DOUBLE)$/.test(baseName)) {
    return {
      raw: cleaned,
      category: 'decimal',
      length: null,
      precision: p1 || 10,
      scale: p2 !== null ? p2 : 2,
      enumValues: null
    };
  }

  // Date / Time / Timestamp
  if (/^(TIMESTAMP|DATETIME|DATETIME2|SMALLDATETIME|DATETIMEOFFSET)$/.test(baseName)) {
    return { raw: cleaned, category: 'timestamp', length: null, precision: null, scale: null, enumValues: null };
  }
  if (baseName === 'DATE') {
    return { raw: cleaned, category: 'date', length: null, precision: null, scale: null, enumValues: null };
  }
  if (baseName === 'TIME') {
    return { raw: cleaned, category: 'time', length: null, precision: null, scale: null, enumValues: null };
  }

  // UUID
  if (/^(UUID|UNIQUEIDENTIFIER|GUID)$/.test(baseName)) {
    return { raw: cleaned, category: 'uuid', length: 36, precision: null, scale: null, enumValues: null };
  }

  // JSON
  if (/^(JSON|JSONB)$/.test(baseName)) {
    return { raw: cleaned, category: 'json', length: null, precision: null, scale: null, enumValues: null };
  }

  // String / Text
  if (/^(VARCHAR|VARCHAR2|NVARCHAR|NVARCHAR2|CHAR|NCHAR|CHARACTER|TEXT|TINYTEXT|MEDIUMTEXT|LONGTEXT|CLOB|NCLOB|STRING|SYSNAME|XML)$/.test(baseName)) {
    return {
      raw: cleaned,
      category: 'string',
      length: p1 && p1 > 0 ? p1 : (/CHAR/.test(baseName) && !/VAR/.test(baseName) ? 10 : 255),
      precision: null,
      scale: null,
      enumValues: null
    };
  }

  // Default fallback
  return { raw: cleaned, category: 'string', length: p1 || 100, precision: null, scale: null, enumValues: null };
}

function parseCheckConstraint(checkExpr) {
  const result = { enumValues: null, min: null, max: null };
  if (!checkExpr) return result;

  // Match: col IN ('A', 'B', 'C')
  const inMatch = checkExpr.match(/\bIN\s*\(([^)]+)\)/i);
  if (inMatch) {
    const vals = splitTopLevel(inMatch[1], ',').map(v => {
      const t = v.trim();
      if (t.startsWith("'") && t.endsWith("'")) {
        return t.slice(1, -1).replace(/''/g, "'");
      }
      const num = Number(t);
      return Number.isNaN(num) ? t : num;
    });
    if (vals.length > 0) result.enumValues = vals;
  }

  // Match: BETWEEN a AND b
  const betweenMatch = checkExpr.match(/\bBETWEEN\s+(-?\d+(?:\.\d+)?)\s+AND\s+(-?\d+(?:\.\d+)?)/i);
  if (betweenMatch) {
    result.min = Number(betweenMatch[1]);
    result.max = Number(betweenMatch[2]);
  }

  // Match: >= N, > N, <= N, < N
  const gteMatch = checkExpr.match(/>=\s*(-?\d+(?:\.\d+)?)/);
  if (gteMatch) result.min = Number(gteMatch[1]);
  const gtMatch = checkExpr.match(/(?<!<)>\s*(-?\d+(?:\.\d+)?)/);
  if (gtMatch && result.min === null) result.min = Number(gtMatch[1]) + 1;

  const lteMatch = checkExpr.match(/<=\s*(-?\d+(?:\.\d+)?)/);
  if (lteMatch) result.max = Number(lteMatch[1]);
  const ltMatch = checkExpr.match(/(?<!>)<\s*(-?\d+(?:\.\d+)?)/);
  if (ltMatch && result.max === null) result.max = Number(ltMatch[1]) - 1;

  return result;
}

function unwrapOuterParens(expr) {
  let s = expr.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    let inSingle = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === "'") {
        if (inSingle && s[i + 1] === "'") { i++; continue; }
        inSingle = !inSingle;
        continue;
      }
      if (inSingle) continue;
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0 && i < s.length - 1) {
          wrapsAll = false;
          break;
        }
      }
    }
    if (!wrapsAll) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}

export function parseDefaultExpression(rawExpr, category = 'string') {
  if (!rawExpr) return null;
  const raw = rawExpr.trim();
  const unwrapped = unwrapOuterParens(raw);
  const upper = unwrapped.toUpperCase();

  if (!unwrapped || upper === 'NULL') {
    return { raw, value: null, isNull: true, isExpression: false };
  }

  // Boolean literals -> ANSI 1 / 0
  if (upper === 'TRUE') {
    return { raw, value: 1, isNull: false, isExpression: false };
  }
  if (upper === 'FALSE') {
    return { raw, value: 0, isNull: false, isExpression: false };
  }

  // Date/time expressions (GETDATE(), CURRENT_TIMESTAMP, SYSDATE, NOW(), etc.)
  if (/^(?:GETDATE|GETUTCDATE|SYSDATETIME|CURRENT_TIMESTAMP|CURRENT_DATE|CURRENT_TIME|SYSDATE|NOW|LOCALTIMESTAMP)\s*(?:\(\s*\))?$/i.test(unwrapped)) {
    return { raw, value: upper.replace(/\(\s*\)$/, ''), isNull: false, isExpression: true };
  }

  // Quoted string literal: 'abc' or N'abc'
  const strMatch = unwrapped.match(/^N?'((?:[^']|'')*)'$/i);
  if (strMatch) {
    return { raw, value: strMatch[1].replace(/''/g, "'"), isNull: false, isExpression: false };
  }

  // Numeric literal
  if (/^-?\d+(?:\.\d+)?$/.test(unwrapped)) {
    const num = Number(unwrapped);
    if (category === 'boolean') {
      return { raw, value: num ? 1 : 0, isNull: false, isExpression: false };
    }
    return { raw, value: num, isNull: false, isExpression: false };
  }

  return { raw, value: unwrapped, isNull: false, isExpression: true };
}

function extractInlineDefault(modifiers, category) {
  const defIdx = modifiers.search(/\bDEFAULT\b/i);
  if (defIdx === -1) return null;
  const after = modifiers.slice(defIdx + 'DEFAULT'.length).trim();
  if (!after) return null;

  if (after.startsWith('(')) {
    const parens = extractBalancedParens(after, 0);
    if (parens) return parseDefaultExpression(`(${parens.content})`, category);
  }

  // Match string literal, function call, or single token before next constraint keyword
  const tokenMatch = after.match(/^(N?'(?:[^']|'')*'|[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*\)|-?\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*)/i);
  if (tokenMatch) {
    return parseDefaultExpression(tokenMatch[1], category);
  }
  return null;
}

function parseColumnDefinition(def) {
  // Match column name (quoted or unquoted)
  const nameMatch = def.match(/^("[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z_][A-Za-z0-9_$]*)\s+(.+)$/s);
  if (!nameMatch) return null;

  const name = cleanIdentifier(nameMatch[1]);
  const rest = nameMatch[2].trim();

  // Extract data type token(s) up to first constraint keyword (supports bracketed T-SQL types like [nvarchar](200) or [int])
  const typeMatch = rest.match(
    /^((?:\[[^\]]+\]|"[^"]+"|[A-Za-z][A-Za-z0-9_]*)(?:\s+(?:PRECISION|VARYING|WITHOUT\s+TIME\s+ZONE|WITH\s+TIME\s+ZONE|CHARACTER\s+SET\s+\S+))?(?:\s*\([^)]*\))?(?:\s+(?:UNSIGNED|SIGNED|ZEROFILL))?)(.*)$/is
  );
  if (!typeMatch) return null;

  const rawType = typeMatch[1].trim();
  const modifiers = typeMatch[2] || '';
  const typeInfo = normalizeDataType(rawType);

  const isPrimaryKey = /\bPRIMARY\s+KEY\b/i.test(modifiers);
  const isAutoIncrement =
    /\bAUTO_INCREMENT\b|\bAUTOINCREMENT\b|\bIDENTITY\b|\bGENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY\b/i.test(modifiers) ||
    /^(SERIAL|BIGSERIAL|SMALLSERIAL)$/i.test(rawType.trim());
  const isNotNull = isPrimaryKey || /\bNOT\s+NULL\b/i.test(modifiers);
  const isUnique = isPrimaryKey || /\bUNIQUE\b/i.test(modifiers);

  // Inline REFERENCES table(col)
  let foreignKey = null;
  const refMatch = modifiers.match(
    /\bREFERENCES\s+("[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$.]+)\s*\(\s*("[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)\s*\)/i
  );
  if (refMatch) {
    foreignKey = {
      refTable: cleanIdentifier(refMatch[1]),
      refColumn: cleanIdentifier(refMatch[2])
    };
  }

  // Inline CHECK (...)
  let check = null;
  const checkIdx = modifiers.search(/\bCHECK\s*\(/i);
  if (checkIdx !== -1) {
    const parens = extractBalancedParens(modifiers, checkIdx);
    if (parens) {
      check = parseCheckConstraint(parens.content);
    }
  }

  const defaultValue = extractInlineDefault(modifiers, typeInfo.category);

  return {
    name,
    rawType: typeInfo.raw,
    category: typeInfo.category,
    length: typeInfo.length,
    precision: typeInfo.precision,
    scale: typeInfo.scale,
    enumValues: check?.enumValues || typeInfo.enumValues || null,
    min: check?.min ?? null,
    max: check?.max ?? null,
    defaultValue,
    isPrimaryKey,
    isAutoIncrement,
    nullable: !isNotNull,
    isUnique,
    foreignKey
  };
}

function parseJsonSchema(text) {
  const parsed = JSON.parse(text);
  const rawTables = Array.isArray(parsed) ? parsed : parsed.tables;
  if (!Array.isArray(rawTables)) {
    throw new Error('JSON schema must be an array of tables or an object with a "tables" array.');
  }

  return rawTables.map(t => {
    const columns = (t.columns || []).map(c => {
      const typeInfo = normalizeDataType(c.type || c.rawType || 'VARCHAR(100)');
      return {
        name: cleanIdentifier(c.name),
        rawType: typeInfo.raw,
        category: c.category || typeInfo.category,
        length: c.length ?? typeInfo.length,
        precision: c.precision ?? typeInfo.precision,
        scale: c.scale ?? typeInfo.scale,
        enumValues: c.enumValues || c.enum || typeInfo.enumValues || null,
        min: c.min ?? null,
        max: c.max ?? null,
        defaultValue: c.defaultValue !== undefined
          ? (typeof c.defaultValue === 'object' && c.defaultValue !== null ? c.defaultValue : parseDefaultExpression(String(c.defaultValue), c.category || typeInfo.category))
          : (c.default !== undefined ? parseDefaultExpression(String(c.default), c.category || typeInfo.category) : null),
        isPrimaryKey: Boolean(c.primaryKey || c.isPrimaryKey),
        isAutoIncrement: Boolean(c.autoIncrement || c.isAutoIncrement),
        nullable: c.nullable !== undefined ? Boolean(c.nullable) : !(c.primaryKey || c.isPrimaryKey || c.notNull),
        isUnique: Boolean(c.unique || c.isUnique || c.primaryKey || c.isPrimaryKey),
        foreignKey: c.foreignKey || c.references
          ? {
              refTable: cleanIdentifier((c.foreignKey || c.references).refTable || (c.foreignKey || c.references).table),
              refColumn: cleanIdentifier((c.foreignKey || c.references).refColumn || (c.foreignKey || c.references).column)
            }
          : null
      };
    });

    return {
      name: cleanIdentifier(t.name),
      columns,
      primaryKeys: columns.filter(c => c.isPrimaryKey).map(c => c.name),
      foreignKeys: columns
        .filter(c => c.foreignKey)
        .map(c => ({ column: c.name, refTable: c.foreignKey.refTable, refColumn: c.foreignKey.refColumn }))
    };
  });
}

export function parseSchemaInput(input) {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    throw new Error('Schema input is empty.');
  }

  // Try JSON schema first if it starts with { or [
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseJsonSchema(trimmed);
  }

  const cleanedSql = stripComments(trimmed)
    // Remove SQL Server GO batch separators
    .replace(/^\s*GO\s*$/gim, ';');

  const tablesMap = new Map();

  // 1. Parse CREATE TABLE statements
  const createRegex = /CREATE\s+(?:OR\s+REPLACE\s+)?(?:GLOBAL\s+TEMPORARY\s+|TEMP\s+|TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)(?:\s*\.\s*(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+))?)\s*\(/gi;

  let match;
  while ((match = createRegex.exec(cleanedSql)) !== null) {
    const tableName = cleanIdentifier(match[1]);
    const openParenIdx = match.index + match[0].length - 1;
    const parens = extractBalancedParens(cleanedSql, openParenIdx);
    if (!parens) continue;

    const entries = splitTopLevel(parens.content, ',');
    const columns = [];
    const tablePrimaryKeys = [];
    const tableForeignKeys = [];
    const tableUniqueCols = new Set();
    const tableChecks = [];

    for (const rawEntry of entries) {
      const entry = rawEntry.trim();
      if (!entry) continue;

      // Strip optional CONSTRAINT <name>
      const withoutConstraintName = entry.replace(
        /^CONSTRAINT\s+(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)\s+/i,
        ''
      );

      // Table-level PRIMARY KEY
      const pkMatch = withoutConstraintName.match(/^PRIMARY\s+KEY\s*(?:CLUSTERED|NONCLUSTERED)?\s*\(([^)]+)\)/i);
      if (pkMatch) {
        splitTopLevel(pkMatch[1], ',').forEach(col => {
          tablePrimaryKeys.push(cleanIdentifier(col.replace(/\b(ASC|DESC)\b/gi, '')));
        });
        continue;
      }

      // Table-level FOREIGN KEY
      const fkMatch = withoutConstraintName.match(
        /^FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+((?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)(?:\s*\.\s*(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+))?)\s*\(([^)]+)\)/i
      );
      if (fkMatch) {
        const cols = splitTopLevel(fkMatch[1], ',').map(cleanIdentifier);
        const refTable = cleanIdentifier(fkMatch[2]);
        const refCols = splitTopLevel(fkMatch[3], ',').map(cleanIdentifier);
        cols.forEach((col, idx) => {
          tableForeignKeys.push({
            column: col,
            refTable,
            refColumn: refCols[idx] || refCols[0]
          });
        });
        continue;
      }

      // Table-level UNIQUE
      const uqMatch = withoutConstraintName.match(/^UNIQUE\s*(?:CLUSTERED|NONCLUSTERED|KEY|INDEX)?\s*(?:(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)\s*)?\(([^)]+)\)/i);
      if (uqMatch) {
        const uqCols = splitTopLevel(uqMatch[1], ',').map(c => cleanIdentifier(c.replace(/\b(ASC|DESC)\b/gi, '')));
        if (uqCols.length === 1) tableUniqueCols.add(uqCols[0].toLowerCase());
        continue;
      }

      // Table-level CHECK
      if (/^CHECK\s*\(/i.test(withoutConstraintName)) {
        const chkParens = extractBalancedParens(withoutConstraintName, 0);
        if (chkParens) tableChecks.push(chkParens.content);
        continue;
      }

      // Ignore MySQL KEY / INDEX / FULLTEXT / SPATIAL definitions
      if (/^(?:KEY|INDEX|FULLTEXT|SPATIAL)\b/i.test(withoutConstraintName)) {
        continue;
      }

      const col = parseColumnDefinition(entry);
      if (col) {
        columns.push(col);
        if (col.isPrimaryKey) tablePrimaryKeys.push(col.name);
        if (col.foreignKey) {
          tableForeignKeys.push({
            column: col.name,
            refTable: col.foreignKey.refTable,
            refColumn: col.foreignKey.refColumn
          });
        }
      }
    }

    // Apply table-level constraints onto columns
    for (const col of columns) {
      if (tablePrimaryKeys.some(pk => pk.toLowerCase() === col.name.toLowerCase())) {
        col.isPrimaryKey = true;
        col.nullable = false;
        col.isUnique = true;
      }
      if (tableUniqueCols.has(col.name.toLowerCase())) {
        col.isUnique = true;
      }
      const fk = tableForeignKeys.find(f => f.column.toLowerCase() === col.name.toLowerCase());
      if (fk && !col.foreignKey) {
        col.foreignKey = { refTable: fk.refTable, refColumn: fk.refColumn };
      }
      // Apply table-level check constraints mentioning this column
      for (const chkExpr of tableChecks) {
        const colRegex = new RegExp(`\\b${col.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (colRegex.test(chkExpr)) {
          const parsedChk = parseCheckConstraint(chkExpr);
          if (parsedChk.enumValues && !col.enumValues) col.enumValues = parsedChk.enumValues;
          if (parsedChk.min !== null && col.min === null) col.min = parsedChk.min;
          if (parsedChk.max !== null && col.max === null) col.max = parsedChk.max;
        }
      }
    }

    tablesMap.set(tableName.toLowerCase(), {
      name: tableName,
      columns,
      primaryKeys: [...new Set(tablePrimaryKeys)],
      foreignKeys: tableForeignKeys
    });
  }

  // 2. Parse ALTER TABLE ... [WITH CHECK | WITH NOCHECK] ADD [CONSTRAINT ...] FOREIGN KEY
  const alterFkRegex = /ALTER\s+TABLE\s+((?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)(?:\s*\.\s*(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+))?)\s+(?:WITH\s+(?:NO)?CHECK\s+)?ADD\s+(?:CONSTRAINT\s+(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+((?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)(?:\s*\.\s*(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+))?)\s*\(([^)]+)\)/gi;

  while ((match = alterFkRegex.exec(cleanedSql)) !== null) {
    const tableName = cleanIdentifier(match[1]);
    const table = tablesMap.get(tableName.toLowerCase());
    if (!table) continue;

    const cols = splitTopLevel(match[2], ',').map(cleanIdentifier);
    const refTable = cleanIdentifier(match[3]);
    const refCols = splitTopLevel(match[4], ',').map(cleanIdentifier);

    cols.forEach((colName, idx) => {
      const refColumn = refCols[idx] || refCols[0];
      const col = table.columns.find(c => c.name.toLowerCase() === colName.toLowerCase());
      if (col) {
        col.foreignKey = { refTable, refColumn };
      }
      if (!table.foreignKeys.some(f => f.column.toLowerCase() === colName.toLowerCase())) {
        table.foreignKeys.push({ column: colName, refTable, refColumn });
      }
    });
  }

  // 3. Parse SQL Server ALTER TABLE ... ADD [CONSTRAINT ...] DEFAULT (<expr>) FOR <col>
  const alterDefaultRegex = /ALTER\s+TABLE\s+((?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)(?:\s*\.\s*(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+))?)\s+ADD\s+(?:CONSTRAINT\s+(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)\s+)?DEFAULT\s+/gi;

  while ((match = alterDefaultRegex.exec(cleanedSql)) !== null) {
    const tableName = cleanIdentifier(match[1]);
    const table = tablesMap.get(tableName.toLowerCase());
    if (!table) continue;

    const afterDefaultIdx = match.index + match[0].length;
    const afterDefault = cleanedSql.slice(afterDefaultIdx);
    let exprRaw = null;
    let restAfterExpr = '';

    if (afterDefault.startsWith('(')) {
      const parens = extractBalancedParens(afterDefault, 0);
      if (parens) {
        exprRaw = `(${parens.content})`;
        restAfterExpr = afterDefault.slice(parens.end + 1);
      }
    } else {
      const tok = afterDefault.match(/^(N?'(?:[^']|'')*'|-?\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*(?:\(\s*\))?)/i);
      if (tok) {
        exprRaw = tok[1];
        restAfterExpr = afterDefault.slice(tok[0].length);
      }
    }

    if (!exprRaw) continue;
    const forMatch = restAfterExpr.match(/^\s*FOR\s+("[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z0-9_$]+)/i);
    if (!forMatch) continue;

    const colName = cleanIdentifier(forMatch[1]);
    const col = table.columns.find(c => c.name.toLowerCase() === colName.toLowerCase());
    if (col) {
      col.defaultValue = parseDefaultExpression(exprRaw, col.category);
    }
  }

  const tables = Array.from(tablesMap.values());
  if (tables.length === 0) {
    throw new Error('No valid CREATE TABLE definitions found in the provided schema.');
  }

  return tables;
}
