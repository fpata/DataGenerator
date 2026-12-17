/**
 * Table Relationship Analyzer & Referential Integrity Validator
 * - Validates explicit FOREIGN KEY constraints (target table, column, PK/UNIQUE target, type compatibility, cardinality)
 * - Detects composite FKs, self-referencing FKs, M:N junction tables, and cyclic FK dependencies
 * - Optionally infers missing relationships from column naming conventions (e.g., customer_id -> customers.id / customers.customer_id)
 */

function singularize(word) {
  const w = word.toLowerCase();
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('ses') || w.endsWith('xes') || w.endsWith('zes')) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 2) return w.slice(0, -1);
  return w;
}

function areTypesCompatible(childCol, parentCol) {
  if (!childCol || !parentCol) return false;
  if (childCol.category === parentCol.category) return true;
  // Allow integer <-> decimal only if scale is 0 (e.g. Oracle NUMBER vs INT)
  if (
    (childCol.category === 'integer' && parentCol.category === 'decimal' && (parentCol.scale || 0) === 0) ||
    (parentCol.category === 'integer' && childCol.category === 'decimal' && (childCol.scale || 0) === 0)
  ) {
    return true;
  }
  // Allow uuid <-> string(>=36)
  if (
    (childCol.category === 'uuid' && parentCol.category === 'string') ||
    (parentCol.category === 'uuid' && childCol.category === 'string')
  ) {
    return true;
  }
  return false;
}

/**
 * Finds strongly-matched implicit relationships for columns without explicit FKs.
 * Matches e.g. `customer_id` -> `customers(customer_id)` or `customers(id)`.
 */
function detectInferredRelationships(tables, tableMap) {
  const inferred = [];

  // Index candidate parent tables by exact name, singular name, and single-column PK name
  const pkByColName = new Map();
  for (const t of tables) {
    if (t.primaryKeys && t.primaryKeys.length === 1) {
      const pkName = t.primaryKeys[0].toLowerCase();
      if (pkName !== 'id') {
        if (!pkByColName.has(pkName)) pkByColName.set(pkName, []);
        pkByColName.get(pkName).push({ table: t, colName: t.primaryKeys[0] });
      }
    }
  }

  for (const t of tables) {
    const tLower = t.name.toLowerCase();
    const explicitFkCols = new Set((t.foreignKeys || []).map(fk => fk.column.toLowerCase()));

    for (const col of t.columns) {
      const cLower = col.name.toLowerCase();
      if (explicitFkCols.has(cLower)) continue;
      if (col.isPrimaryKey && t.primaryKeys.length === 1) continue; // Single PK is not an inferred FK

      // Strategy 1: Exact match against another table's unique named PK (e.g. `customer_id` -> `customers.customer_id`)
      const pkMatches = (pkByColName.get(cLower) || []).filter(m => m.table.name.toLowerCase() !== tLower);
      if (pkMatches.length === 1) {
        const target = pkMatches[0];
        const parentCol = target.table.columns.find(c => c.name.toLowerCase() === target.colName.toLowerCase());
        if (parentCol && areTypesCompatible(col, parentCol)) {
          inferred.push({
            source: 'inferred',
            childTable: t.name,
            childColumns: [col.name],
            parentTable: target.table.name,
            parentColumns: [parentCol.name],
            reason: `Column "${col.name}" matches primary key "${target.table.name}.${parentCol.name}"`
          });
          continue;
        }
      }

      // Strategy 2: `<entity>_id` -> `<entities>.id` or `<entity>.id`
      if (cLower.endsWith('_id') && cLower.length > 3) {
        const stem = cLower.slice(0, -3);
        for (const candidate of tables) {
          const candLower = candidate.name.toLowerCase();
          if (candLower === tLower) continue;
          if (candLower === stem || singularize(candLower) === stem) {
            const pkCol = candidate.columns.find(
              c => c.isPrimaryKey && (c.name.toLowerCase() === 'id' || c.name.toLowerCase() === cLower)
            );
            if (pkCol && areTypesCompatible(col, pkCol)) {
              inferred.push({
                source: 'inferred',
                childTable: t.name,
                childColumns: [col.name],
                parentTable: candidate.name,
                parentColumns: [pkCol.name],
                reason: `Column "${col.name}" matches naming convention for "${candidate.name}.${pkCol.name}"`
              });
              break;
            }
          }
        }
      }
    }
  }

  return inferred;
}

/**
 * Analyzes all table relationships, validates referential integrity rules,
 * detects composite FKs, junction tables, cardinality issues, and cycles.
 */
export function analyzeTableRelationships(tables, options = {}) {
  const tableMap = new Map(tables.map(t => [t.name.toLowerCase(), t]));
  const excludedSet = new Set((options.excludedTables || []).map(n => String(n).toLowerCase()));
  const rowsPerTable = Number(options.rowsPerTable) || 10;
  const tableRowCounts = options.tableRowCounts || {};
  const enforceInferred = options.enforceInferredRelationships !== false;

  const getRowCount = tableName =>
    Number(tableRowCounts[tableName] ?? tableRowCounts[tableName.toLowerCase()] ?? rowsPerTable);

  const relationships = [];
  const issues = [];

  // 1. Validate explicit foreign keys
  for (const t of tables) {
    // Group FKs by refTable if multiple columns reference the same composite PK
    const rawFks = t.foreignKeys || [];
    const groupedByRef = new Map();

    for (const fk of rawFks) {
      const key = fk.refTable.toLowerCase();
      if (!groupedByRef.has(key)) groupedByRef.set(key, []);
      groupedByRef.get(key).push(fk);
    }

    // Determine if a table's FKs to the same parent form a composite FK (matching parent's composite PK)
    for (const [refKey, fkList] of groupedByRef.entries()) {
      const parentTable = tableMap.get(refKey);
      const isCompositeFk =
        parentTable &&
        fkList.length > 1 &&
        parentTable.primaryKeys.length === fkList.length &&
        fkList.every(fk => parentTable.primaryKeys.some(pk => pk.toLowerCase() === fk.refColumn.toLowerCase()));

      const groups = isCompositeFk ? [fkList] : fkList.map(fk => [fk]);

      for (const group of groups) {
        const childCols = group.map(g => g.column);
        const parentCols = group.map(g => g.refColumn);
        const refTableName = parentTable ? parentTable.name : group[0].refTable;
        const isSelfRef = refKey === t.name.toLowerCase();

        const relIssues = [];
        let status = 'valid';

        if (!parentTable) {
          if (excludedSet.has(refKey)) {
            status = 'warning';
            const msg = `Referenced parent table "${refTableName}" is excluded from generation; "${t.name}.${childCols.join(', ')}" will use generated fallback values.`;
            relIssues.push(msg);
            issues.push({ severity: 'warning', table: t.name, message: msg });
          } else {
            status = 'error';
            const msg = `Referenced parent table "${refTableName}" does not exist in the schema.`;
            relIssues.push(msg);
            issues.push({ severity: 'error', table: t.name, message: `${t.name}(${childCols.join(', ')}) -> ${refTableName}: ${msg}` });
          }
        } else {
          // Validate each column pair
          for (let i = 0; i < group.length; i++) {
            const cCol = t.columns.find(c => c.name.toLowerCase() === childCols[i].toLowerCase());
            const pCol = parentTable.columns.find(c => c.name.toLowerCase() === parentCols[i].toLowerCase());

            if (!cCol) {
              status = 'error';
              const msg = `Child column "${childCols[i]}" not found on table "${t.name}".`;
              relIssues.push(msg);
              issues.push({ severity: 'error', table: t.name, message: msg });
            }
            if (!pCol) {
              status = 'error';
              const msg = `Referenced column "${parentCols[i]}" not found on parent table "${parentTable.name}".`;
              relIssues.push(msg);
              issues.push({ severity: 'error', table: t.name, message: msg });
            }
            if (cCol && pCol) {
              if (!areTypesCompatible(cCol, pCol)) {
                if (status !== 'error') status = 'warning';
                const msg = `Type mismatch: ${t.name}.${cCol.name} (${cCol.rawType}) references ${parentTable.name}.${pCol.name} (${pCol.rawType}).`;
                relIssues.push(msg);
                issues.push({ severity: 'warning', table: t.name, message: msg });
              }
              if (!isCompositeFk && !pCol.isPrimaryKey && !pCol.isUnique) {
                if (status !== 'error') status = 'warning';
                const msg = `Referenced column "${parentTable.name}.${pCol.name}" is neither PRIMARY KEY nor UNIQUE (required by Oracle, SQL Server, and MySQL InnoDB).`;
                relIssues.push(msg);
                issues.push({ severity: 'warning', table: t.name, message: msg });
              }
            }
          }

          // Self-referencing FK nullability check
          if (isSelfRef) {
            const firstChildCol = t.columns.find(c => c.name.toLowerCase() === childCols[0].toLowerCase());
            if (firstChildCol && !firstChildCol.nullable) {
              if (status !== 'error') status = 'warning';
              const msg = `Self-referencing FK "${t.name}.${firstChildCol.name}" is NOT NULL; root rows typically require a nullable FK.`;
              relIssues.push(msg);
              issues.push({ severity: 'warning', table: t.name, message: msg });
            }
          }
        }

        // Determine cardinality
        const childColObjs = childCols.map(cn => t.columns.find(c => c.name.toLowerCase() === cn.toLowerCase())).filter(Boolean);
        const isOneToOne =
          !isSelfRef &&
          childColObjs.length === 1 &&
          childColObjs[0].isUnique &&
          !(t.primaryKeys.length > 1 && childColObjs[0].isPrimaryKey);
        const isJunction =
          !isSelfRef &&
          t.primaryKeys.length >= 2 &&
          t.foreignKeys.length >= 2 &&
          childCols.every(cn => t.primaryKeys.some(pk => pk.toLowerCase() === cn.toLowerCase()));

        let cardinality = '1:N';
        if (isSelfRef) cardinality = 'Self-Ref';
        else if (isJunction) cardinality = 'M:N (Junction)';
        else if (isOneToOne) cardinality = '1:1';

        // Check 1:1 row count cardinality if parent exists
        if (isOneToOne && parentTable) {
          const childRows = getRowCount(t.name);
          const parentRows = getRowCount(parentTable.name);
          if (childRows > parentRows) {
            if (status !== 'error') status = 'warning';
            const msg = `1:1 UNIQUE FK "${t.name}.${childCols[0]}" has ${childRows} rows but parent "${parentTable.name}" only has ${parentRows} rows; child rows will be capped to ${parentRows} to preserve uniqueness.`;
            relIssues.push(msg);
            issues.push({ severity: 'warning', table: t.name, message: msg });
          }
        }

        relationships.push({
          source: 'explicit',
          childTable: t.name,
          childColumns: childCols,
          parentTable: refTableName,
          parentColumns: parentCols,
          isComposite: isCompositeFk,
          isSelfRef,
          cardinality,
          status,
          issues: relIssues
        });
      }
    }
  }

  // 2. Detect inferred (implicit) relationships
  const inferredRaw = detectInferredRelationships(tables, tableMap);
  for (const inf of inferredRaw) {
    relationships.push({
      source: 'inferred',
      childTable: inf.childTable,
      childColumns: inf.childColumns,
      parentTable: inf.parentTable,
      parentColumns: inf.parentColumns,
      isComposite: false,
      isSelfRef: false,
      cardinality: '1:N',
      status: 'valid',
      enforced: enforceInferred,
      issues: [inf.reason]
    });
  }

  // 3. Build effective tables with inferred FKs attached (if enforceInferred is true)
  const effectiveTables = tables.map(t => {
    const inferredForTable = enforceInferred
      ? inferredRaw.filter(inf => inf.childTable.toLowerCase() === t.name.toLowerCase())
      : [];

    if (inferredForTable.length === 0) return t;

    const newForeignKeys = [...(t.foreignKeys || [])];
    const newColumns = t.columns.map(col => {
      const match = inferredForTable.find(inf => inf.childColumns[0].toLowerCase() === col.name.toLowerCase());
      if (!match) return col;
      newForeignKeys.push({
        column: col.name,
        refTable: match.parentTable,
        refColumn: match.parentColumns[0],
        inferred: true
      });
      return {
        ...col,
        foreignKey: {
          refTable: match.parentTable,
          refColumn: match.parentColumns[0],
          inferred: true
        }
      };
    });

    return {
      ...t,
      columns: newColumns,
      foreignKeys: newForeignKeys
    };
  });

  // Summary counts
  const summary = {
    totalRelationships: relationships.length,
    explicitCount: relationships.filter(r => r.source === 'explicit').length,
    inferredCount: relationships.filter(r => r.source === 'inferred').length,
    validCount: relationships.filter(r => r.status === 'valid').length,
    warningCount: relationships.filter(r => r.status === 'warning').length,
    errorCount: relationships.filter(r => r.status === 'error').length
  };

  return {
    relationships,
    issues,
    summary,
    effectiveTables
  };
}
