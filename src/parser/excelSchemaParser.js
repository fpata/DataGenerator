/**
 * Template-based Excel (.xlsx) Schema Generator & Parser
 * Generates a downloadable .xlsx template with sample rows, dropdown validations,
 * and instructions, and parses uploaded .xlsx files into normalized schema tables + ANSI DDL.
 */

import ExcelJS from 'exceljs';
import { parseSchemaInput } from './ddlParser.js';

export const EXCEL_DATA_TYPES = [
  'VARCHAR',
  'CHAR',
  'TEXT',
  'INTEGER',
  'BIGINT',
  'SMALLINT',
  'DECIMAL',
  'FLOAT',
  'BOOLEAN',
  'DATE',
  'TIMESTAMP',
  'TIME',
  'UUID',
  'JSON'
];

const TYPES_WITH_DEFAULT_SIZE = {
  VARCHAR: '100',
  CHAR: '10',
  DECIMAL: '10,2'
};

export const EXCEL_TEMPLATE_COLUMNS = [
  { header: 'Table Name', key: 'tableName', width: 22 },
  { header: 'Field Name', key: 'fieldName', width: 22 },
  { header: 'Data Type', key: 'dataType', width: 18 },
  { header: 'Size / Precision', key: 'size', width: 18 },
  { header: 'Primary Key', key: 'isPrimaryKey', width: 14 },
  { header: 'Not Null', key: 'notNull', width: 12 },
  { header: 'Unique', key: 'isUnique', width: 12 },
  { header: 'Default', key: 'defaultValue', width: 18 },
  { header: 'References (Table.Column)', key: 'references', width: 28 }
];

const SAMPLE_TEMPLATE_ROWS = [
  { tableName: 'customers', fieldName: 'customer_id', dataType: 'INTEGER', size: '', isPrimaryKey: 'YES', notNull: 'YES', isUnique: 'YES', defaultValue: '', references: '' },
  { tableName: 'customers', fieldName: 'full_name', dataType: 'VARCHAR', size: '100', isPrimaryKey: 'NO', notNull: 'YES', isUnique: 'NO', defaultValue: '', references: '' },
  { tableName: 'customers', fieldName: 'email', dataType: 'VARCHAR', size: '150', isPrimaryKey: 'NO', notNull: 'YES', isUnique: 'YES', defaultValue: '', references: '' },
  { tableName: 'customers', fieldName: 'is_active', dataType: 'BOOLEAN', size: '', isPrimaryKey: 'NO', notNull: 'YES', isUnique: 'NO', defaultValue: 'true', references: '' },
  { tableName: 'customers', fieldName: 'created_at', dataType: 'TIMESTAMP', size: '', isPrimaryKey: 'NO', notNull: 'NO', isUnique: 'NO', defaultValue: '', references: '' },
  { tableName: 'orders', fieldName: 'order_id', dataType: 'INTEGER', size: '', isPrimaryKey: 'YES', notNull: 'YES', isUnique: 'YES', defaultValue: '', references: '' },
  { tableName: 'orders', fieldName: 'customer_id', dataType: 'INTEGER', size: '', isPrimaryKey: 'NO', notNull: 'YES', isUnique: 'NO', defaultValue: '', references: 'customers.customer_id' },
  { tableName: 'orders', fieldName: 'order_date', dataType: 'DATE', size: '', isPrimaryKey: 'NO', notNull: 'YES', isUnique: 'NO', defaultValue: '', references: '' },
  { tableName: 'orders', fieldName: 'total_amount', dataType: 'DECIMAL', size: '10,2', isPrimaryKey: 'NO', notNull: 'YES', isUnique: 'NO', defaultValue: '0', references: '' },
  { tableName: 'orders', fieldName: 'status', dataType: 'VARCHAR', size: '30', isPrimaryKey: 'NO', notNull: 'YES', isUnique: 'NO', defaultValue: 'PENDING', references: '' }
];

export async function generateSchemaExcelTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ANSI SQL Data Generator';
  workbook.created = new Date();

  // Sheet 1: Schema
  const sheet = workbook.addWorksheet('Schema', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });
  sheet.columns = EXCEL_TEMPLATE_COLUMNS;

  // Style header row
  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell, colNumber) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNumber >= 5 && colNumber <= 7 ? 'center' : 'left'
    };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF93C5FD' } }
    };
  });

  // Add sample rows
  for (const rowData of SAMPLE_TEMPLATE_ROWS) {
    const row = sheet.addRow(rowData);
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber >= 5 && colNumber <= 7 ? 'center' : 'left'
      };
    });
  }

  // Apply Excel dropdown validations for rows 2..500
  const typeListFormula = `"${EXCEL_DATA_TYPES.join(',')}"`;
  const yesNoFormula = '"YES,NO"';
  for (let r = 2; r <= 500; r++) {
    sheet.getCell(`C${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [typeListFormula],
      showErrorMessage: true,
      errorStyle: 'warning',
      errorTitle: 'Custom Data Type',
      error: 'Select a standard SQL type from the list or keep your custom SQL type.'
    };
    for (const colLetter of ['E', 'F', 'G']) {
      sheet.getCell(`${colLetter}${r}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [yesNoFormula],
        showErrorMessage: true,
        errorStyle: 'warning',
        errorTitle: 'Boolean Flag',
        error: 'Use YES or NO.'
      };
    }
  }

  // Sheet 2: Instructions
  const guide = workbook.addWorksheet('Instructions');
  guide.columns = [
    { header: 'Column', key: 'col', width: 28 },
    { header: 'Required', key: 'req', width: 12 },
    { header: 'Description & Examples', key: 'desc', width: 72 }
  ];
  const guideHeader = guide.getRow(1);
  guideHeader.height = 22;
  guideHeader.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  const instructions = [
    { col: 'Table Name', req: 'Yes', desc: 'Name of the table (letters, numbers, underscores). Repeat the same Table Name across rows to add multiple fields to one table, or use different names to define multiple tables.' },
    { col: 'Field Name', req: 'Yes', desc: 'Column / field name (e.g. customer_id, full_name, email, total_amount).' },
    { col: 'Data Type', req: 'Yes', desc: `SQL data type. Supported dropdown types: ${EXCEL_DATA_TYPES.join(', ')}. You may also enter custom SQL types like VARCHAR(80), DECIMAL(12,4), or ENUM('A','B').` },
    { col: 'Size / Precision', req: 'No', desc: 'Optional length or precision when not already included in Data Type (e.g. 100 for VARCHAR, 10,2 for DECIMAL, 10 for CHAR).' },
    { col: 'Primary Key', req: 'No', desc: 'YES or NO (also accepts TRUE/FALSE/1/0). Multiple YES rows in one table create a composite Primary Key.' },
    { col: 'Not Null', req: 'No', desc: 'YES or NO. Primary Key fields are automatically NOT NULL.' },
    { col: 'Unique', req: 'No', desc: 'YES or NO. Primary Key fields are automatically UNIQUE.' },
    { col: 'Default', req: 'No', desc: 'Optional default value (e.g. 0, true, PENDING, CURRENT_TIMESTAMP).' },
    { col: 'References (Table.Column)', req: 'No', desc: 'Optional Foreign Key reference in TableName.ColumnName format (e.g. customers.customer_id).' }
  ];
  for (const item of instructions) {
    guide.addRow(item);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

function extractCellText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) {
      return value.richText.map(part => part.text || '').join('').trim();
    }
    if (value.text !== undefined) return String(value.text).trim();
    if (value.result !== undefined) return extractCellText(value.result);
  }
  return String(value).trim();
}

function parseBoolFlag(raw) {
  const s = String(raw || '').trim().toLowerCase();
  return s === 'yes' || s === 'y' || s === 'true' || s === '1' || s === 'x' || s === 'pk';
}

function normalizeHeaderKey(headerText) {
  return String(headerText || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function resolveHeaderMap(headerRow) {
  const map = {};
  headerRow.eachCell((cell, colNumber) => {
    const key = normalizeHeaderKey(extractCellText(cell.value));
    if (!key) return;
    if (['tablename', 'table', 'entity', 'entityname'].includes(key)) map.tableName = colNumber;
    else if (['fieldname', 'field', 'columnname', 'column', 'colname', 'attribute'].includes(key)) map.fieldName = colNumber;
    else if (['datatype', 'type', 'sqltype', 'columntype', 'fieldtype'].includes(key)) map.dataType = colNumber;
    else if (['sizeprecision', 'size', 'length', 'precision', 'lengthprecision', 'params'].includes(key)) map.size = colNumber;
    else if (['primarykey', 'pk', 'isprimarykey', 'ispk'].includes(key)) map.isPrimaryKey = colNumber;
    else if (['notnull', 'required', 'mandatory'].includes(key)) map.notNull = colNumber;
    else if (['unique', 'isunique', 'uq'].includes(key)) map.isUnique = colNumber;
    else if (['default', 'defaultvalue', 'def'].includes(key)) map.defaultValue = colNumber;
    else if (['referencestablecolumn', 'references', 'foreignkey', 'fk', 'reference', 'fkreference'].includes(key)) map.references = colNumber;
  });
  return map;
}

function formatSqlType(rawDataType, rawSize) {
  const dt = rawDataType.trim();
  const sz = rawSize.trim();
  // If data type already includes parentheses (e.g. VARCHAR(50), DECIMAL(10,2), ENUM('A','B')), keep as-is
  if (dt.includes('(')) return dt;

  const upper = dt.toUpperCase();
  if (sz) {
    return `${upper}(${sz})`;
  }
  if (TYPES_WITH_DEFAULT_SIZE[upper]) {
    return `${upper}(${TYPES_WITH_DEFAULT_SIZE[upper]})`;
  }
  return upper;
}

function formatDefaultClause(rawDefault) {
  const trimmed = String(rawDefault || '').trim();
  if (!trimmed) return '';
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    /^-?\d+(?:\.\d+)?$/.test(trimmed) ||
    /^(?:NULL|TRUE|FALSE)$/i.test(trimmed) ||
    /^(?:CURRENT_TIMESTAMP|CURRENT_DATE|CURRENT_TIME|GETDATE|NOW|SYSDATE)(?:\s*\(\s*\))?$/i.test(trimmed)
  ) {
    return `DEFAULT ${trimmed}`;
  }
  return `DEFAULT '${trimmed.replace(/'/g, "''")}'`;
}

export async function parseExcelSchemaBuffer(buffer) {
  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded Excel file is empty.');
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new Error('Could not read Excel file. Please upload a valid .xlsx file based on the template.');
  }

  const sheet =
    workbook.worksheets.find(ws => ws.name.trim().toLowerCase() === 'schema') ||
    workbook.worksheets.find(ws => ws.name.trim().toLowerCase() !== 'instructions') ||
    workbook.worksheets[0];

  if (!sheet || sheet.rowCount < 2) {
    throw new Error('Excel workbook does not contain any schema rows.');
  }

  const headerRow = sheet.getRow(1);
  const colMap = resolveHeaderMap(headerRow);

  if (!colMap.tableName || !colMap.fieldName || !colMap.dataType) {
    throw new Error(
      'Invalid Excel template headers. Required columns: "Table Name", "Field Name", and "Data Type". Download the template to see the expected format.'
    );
  }

  const tablesByName = new Map();
  let parsedRowCount = 0;

  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const tableName = extractCellText(row.getCell(colMap.tableName).value);
    const fieldName = extractCellText(row.getCell(colMap.fieldName).value);
    const dataType = extractCellText(row.getCell(colMap.dataType).value);
    const size = colMap.size ? extractCellText(row.getCell(colMap.size).value) : '';
    const isPrimaryKey = colMap.isPrimaryKey ? parseBoolFlag(extractCellText(row.getCell(colMap.isPrimaryKey).value)) : false;
    const notNull = colMap.notNull ? parseBoolFlag(extractCellText(row.getCell(colMap.notNull).value)) : false;
    const isUnique = colMap.isUnique ? parseBoolFlag(extractCellText(row.getCell(colMap.isUnique).value)) : false;
    const defaultValue = colMap.defaultValue ? extractCellText(row.getCell(colMap.defaultValue).value) : '';
    const references = colMap.references ? extractCellText(row.getCell(colMap.references).value) : '';

    // Skip blank or commented rows
    if (!tableName && !fieldName && !dataType) continue;
    if (tableName.startsWith('#') || tableName.startsWith('--')) continue;

    if (!tableName) {
      throw new Error(`Row ${r}: Missing "Table Name".`);
    }
    if (!fieldName) {
      throw new Error(`Row ${r}: Missing "Field Name" for table "${tableName}".`);
    }
    if (!dataType) {
      throw new Error(`Row ${r}: Missing "Data Type" for "${tableName}.${fieldName}".`);
    }
    if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(tableName)) {
      throw new Error(`Row ${r}: Invalid table name "${tableName}". Use letters, numbers, and underscores.`);
    }
    if (!/^[A-Za-z_][A-Za-z0-9_$]*$/.test(fieldName)) {
      throw new Error(`Row ${r}: Invalid field name "${fieldName}" in table "${tableName}".`);
    }

    let fk = null;
    if (references) {
      const refParts = references.split('.');
      if (refParts.length !== 2 || !refParts[0].trim() || !refParts[1].trim()) {
        throw new Error(`Row ${r}: Invalid References value "${references}". Expected format: TableName.ColumnName`);
      }
      fk = {
        refTable: refParts[0].trim(),
        refColumn: refParts[1].trim()
      };
    }

    const lowerTable = tableName.toLowerCase();
    if (!tablesByName.has(lowerTable)) {
      tablesByName.set(lowerTable, {
        name: tableName,
        fields: [],
        seenFields: new Set()
      });
    }
    const tbl = tablesByName.get(lowerTable);
    const lowerField = fieldName.toLowerCase();
    if (tbl.seenFields.has(lowerField)) {
      throw new Error(`Row ${r}: Duplicate field "${fieldName}" in table "${tableName}".`);
    }
    tbl.seenFields.add(lowerField);

    tbl.fields.push({
      name: fieldName,
      sqlType: formatSqlType(dataType, size),
      isPrimaryKey,
      notNull: isPrimaryKey || notNull,
      isUnique: isPrimaryKey || isUnique,
      defaultValue,
      fk
    });
    parsedRowCount++;
  }

  if (tablesByName.size === 0 || parsedRowCount === 0) {
    throw new Error('No schema field rows found in the uploaded Excel file.');
  }

  const ddlStatements = [];
  for (const tbl of tablesByName.values()) {
    const pkCols = tbl.fields.filter(f => f.isPrimaryKey).map(f => f.name);
    const lines = [];

    for (const f of tbl.fields) {
      const parts = [`  ${f.name}`, f.sqlType];
      if (f.isPrimaryKey && pkCols.length === 1) {
        parts.push('PRIMARY KEY');
      } else {
        if (f.notNull) parts.push('NOT NULL');
        if (f.isUnique) parts.push('UNIQUE');
      }
      const defClause = formatDefaultClause(f.defaultValue);
      if (defClause) parts.push(defClause);
      lines.push(parts.join(' '));
    }

    if (pkCols.length > 1) {
      lines.push(`  PRIMARY KEY (${pkCols.join(', ')})`);
    }

    for (const f of tbl.fields) {
      if (f.fk) {
        lines.push(`  FOREIGN KEY (${f.name}) REFERENCES ${f.fk.refTable}(${f.fk.refColumn})`);
      }
    }

    ddlStatements.push(`CREATE TABLE ${tbl.name} (\n${lines.join(',\n')}\n);`);
  }

  const ddl = ddlStatements.join('\n\n');
  const tables = parseSchemaInput(ddl);

  return {
    tables,
    ddl,
    rowCount: parsedRowCount,
    sheetName: sheet.name
  };
}
