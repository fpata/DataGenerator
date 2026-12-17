/**
 * Topological sort for database tables based on Foreign Key dependencies.
 * Ensures parent tables are inserted before child tables.
 * Handles self-referencing FKs and reports circular dependencies gracefully.
 */

export function sortTablesByDependency(tables) {
  const byKey = new Map();
  for (const t of tables) {
    byKey.set(t.name.toLowerCase(), t);
  }

  // Build dependency graph: table -> Set of parent tables it depends on
  const deps = new Map();
  const dependents = new Map();

  for (const t of tables) {
    const k = t.name.toLowerCase();
    deps.set(k, new Set());
    dependents.set(k, new Set());
  }

  for (const t of tables) {
    const k = t.name.toLowerCase();
    for (const fk of t.foreignKeys || []) {
      const parentKey = fk.refTable.toLowerCase();
      // Skip self-references (handled at row-generation time) and external tables
      if (parentKey === k || !byKey.has(parentKey)) continue;
      deps.get(k).add(parentKey);
      dependents.get(parentKey).add(k);
    }
  }

  // Kahn's algorithm
  const queue = [];
  for (const [k, parentSet] of deps.entries()) {
    if (parentSet.size === 0) queue.push(k);
  }

  const orderedKeys = [];
  while (queue.length > 0) {
    const current = queue.shift();
    orderedKeys.push(current);

    for (const child of dependents.get(current)) {
      const childDeps = deps.get(child);
      childDeps.delete(current);
      if (childDeps.size === 0) {
        queue.push(child);
      }
    }
  }

  const hasCycle = orderedKeys.length < tables.length;
  const cyclicTables = [];

  if (hasCycle) {
    for (const t of tables) {
      const k = t.name.toLowerCase();
      if (!orderedKeys.includes(k)) {
        orderedKeys.push(k);
        cyclicTables.push(t.name);
      }
    }
  }

  return {
    orderedTables: orderedKeys.map(k => byKey.get(k)),
    hasCycle,
    cyclicTables
  };
}
