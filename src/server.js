import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, getPublicConfig } from './config.js';
import { createRateLimiter, isAuthorizedRequest, validateConnectionSecurity } from './security.js';
import { parseSchemaInput } from './parser/ddlParser.js';
import { generateSchemaExcelTemplate, parseExcelSchemaBuffer } from './parser/excelSchemaParser.js';
import { parseConnectionFile } from './parser/connectionParser.js';
import { introspectDatabase } from './introspector/dbIntrospector.js';
import { loadDataIntoDatabase } from './loader/dbLoader.js';
import { sortTablesByDependency } from './generator/topologicalSort.js';
import { analyzeTableRelationships } from './generator/relationshipValidator.js';
import { generateAnsiSql, streamExport } from './generator/ansiSqlGenerator.js';
import {
  enrichUnknownColumnsWithGemini,
  parseNaturalLanguageRulesWithGemini
} from './ai/geminiService.js';
import { SAMPLE_SCHEMAS, ensureSampleSqliteDb } from './samples/sampleSchemas.js';

const __filename = fileURLToPath(import.meta.url);
const PROJECT_ROOT = config.projectRoot;
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'no-referrer'
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = config.server.maxBodyBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        const mb = Math.round(maxBytes / (1024 * 1024));
        reject(new Error(`Request payload too large (max ${mb}MB).`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON request body.'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const fullPath = path.resolve(PUBLIC_DIR, `.${safePath}`);
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream'
    });
    res.end(content);
  });
}

export function createAppServer(customSecurityConfig = null) {
  const sampleInfo = ensureSampleSqliteDb(PROJECT_ROOT);
  const secConfig = customSecurityConfig ? { ...config.security, ...customSecurityConfig } : config.security;
  const checkRateLimit = createRateLimiter(secConfig.rateLimitWindowMs, secConfig.rateLimitMaxRequests);

  return http.createServer(async (req, res) => {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;

    try {
      // Allow /api/health without auth for load balancers & Docker HEALTHCHECK
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          status: 'ok',
          uptimeSeconds: Math.round(process.uptime()),
          nodeVersion: process.version
        });
      }

      // Optional Basic Auth check
      if (!isAuthorizedRequest(req, secConfig)) {
        res.writeHead(401, {
          ...SECURITY_HEADERS,
          'WWW-Authenticate': 'Basic realm="ANSI SQL Data Generator"',
          'Content-Type': 'application/json; charset=utf-8'
        });
        res.end(JSON.stringify({ error: 'Authentication required.' }));
        return;
      }

      // Rate limiting for API endpoints
      if (pathname.startsWith('/api/')) {
        const clientIp = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'local';
        const rl = checkRateLimit(clientIp);
        if (!rl.allowed) {
          res.writeHead(429, {
            ...SECURITY_HEADERS,
            'Retry-After': String(Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))),
            'Content-Type': 'application/json; charset=utf-8'
          });
          res.end(JSON.stringify({ error: 'Too many requests. Please slow down and try again shortly.' }));
          return;
        }
      }

      if (req.method === 'GET' && pathname === '/api/config') {
        return sendJson(res, 200, getPublicConfig());
      }

      if (req.method === 'GET' && pathname === '/api/samples') {
        return sendJson(res, 200, {
          schemas: SAMPLE_SCHEMAS,
          sampleConnectionFile: {
            filename: 'connection.env',
            content: sampleInfo.envContent
          }
        });
      }

      if (req.method === 'GET' && pathname === '/api/excel-template') {
        const buffer = await generateSchemaExcelTemplate();
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="schema_template.xlsx"',
          'Content-Length': buffer.length
        });
        res.end(buffer);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/parse-excel-schema') {
        const body = await readJsonBody(req);
        if (!body.fileBase64 || typeof body.fileBase64 !== 'string') {
          return sendJson(res, 400, { error: 'Missing Excel file content (fileBase64).' });
        }
        const rawBase64 = body.fileBase64.includes(',') ? body.fileBase64.split(',').pop() : body.fileBase64;
        const buffer = Buffer.from(rawBase64, 'base64');
        const parsed = await parseExcelSchemaBuffer(buffer);
        const relAnalysis = analyzeTableRelationships(parsed.tables);
        const sorted = sortTablesByDependency(relAnalysis.effectiveTables);
        return sendJson(res, 200, {
          tables: sorted.orderedTables,
          insertionOrder: sorted.orderedTables.map(t => t.name),
          hasCycle: sorted.hasCycle,
          cyclicTables: sorted.cyclicTables,
          ddl: parsed.ddl,
          rowCount: parsed.rowCount,
          sheetName: parsed.sheetName,
          relationships: {
            summary: relAnalysis.summary,
            items: relAnalysis.relationships,
            issues: relAnalysis.issues
          }
        });
      }

      if (req.method === 'POST' && pathname === '/api/parse-schema') {
        const body = await readJsonBody(req);
        const tables = parseSchemaInput(body.schema);
        const relAnalysis = analyzeTableRelationships(tables);
        const sorted = sortTablesByDependency(relAnalysis.effectiveTables);
        return sendJson(res, 200, {
          tables: sorted.orderedTables,
          insertionOrder: sorted.orderedTables.map(t => t.name),
          hasCycle: sorted.hasCycle,
          cyclicTables: sorted.cyclicTables,
          relationships: {
            summary: relAnalysis.summary,
            items: relAnalysis.relationships,
            issues: relAnalysis.issues
          }
        });
      }

      if (req.method === 'POST' && pathname === '/api/parse-connection') {
        const body = await readJsonBody(req);
        const connConfig = parseConnectionFile(body.connectionContent);
        validateConnectionSecurity(connConfig, secConfig);
        const introspected = await introspectDatabase(connConfig, PROJECT_ROOT);
        const relAnalysis = analyzeTableRelationships(introspected.tables);
        const sorted = sortTablesByDependency(relAnalysis.effectiveTables);
        return sendJson(res, 200, {
          connection: {
            dialect: connConfig.dialect,
            source: introspected.source
          },
          tables: sorted.orderedTables,
          insertionOrder: sorted.orderedTables.map(t => t.name),
          hasCycle: sorted.hasCycle,
          cyclicTables: sorted.cyclicTables,
          relationships: {
            summary: relAnalysis.summary,
            items: relAnalysis.relationships,
            issues: relAnalysis.issues
          }
        });
      }

      if (req.method === 'POST' && pathname === '/api/generate') {
        const body = await readJsonBody(req);
        let tables = body.tables;
        if (!Array.isArray(tables) || tables.length === 0) {
          if (body.schema) {
            tables = parseSchemaInput(body.schema);
          } else {
            return sendJson(res, 400, { error: 'Provide either parsed "tables" or raw "schema" DDL.' });
          }
        }
        const result = generateAnsiSql(tables, body.options || {});
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && pathname === '/api/load-database') {
        const body = await readJsonBody(req);
        if (!body.connectionContent || !String(body.connectionContent).trim()) {
          return sendJson(res, 400, { error: 'A database connection string is required to load data directly.' });
        }
        const connConfig = parseConnectionFile(body.connectionContent);
        validateConnectionSecurity(connConfig, secConfig, { requireWrite: true });

        let tables = body.tables;
        if (!Array.isArray(tables) || tables.length === 0) {
          const introspected = await introspectDatabase(connConfig, PROJECT_ROOT);
          tables = introspected.tables;
        }

        const result = await loadDataIntoDatabase(connConfig, tables, body.options || {}, PROJECT_ROOT);
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && pathname === '/api/ai/enrich-columns') {
        const body = await readJsonBody(req);
        if (!Array.isArray(body.tables) || body.tables.length === 0) {
          return sendJson(res, 400, { error: 'Provide parsed "tables" to enrich unknown columns.' });
        }
        const result = await enrichUnknownColumnsWithGemini(body.tables, body.options || {});
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && pathname === '/api/ai/rules') {
        const body = await readJsonBody(req);
        if (!Array.isArray(body.tables) || body.tables.length === 0) {
          return sendJson(res, 400, { error: 'Provide parsed "tables" alongside the rules prompt.' });
        }
        const result = await parseNaturalLanguageRulesWithGemini(body.prompt, body.tables, body.options || {});
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && (pathname === '/api/download-sql' || pathname === '/api/download-csv')) {
        const body = await readJsonBody(req);
        let tables = body.tables;
        if (!Array.isArray(tables) || tables.length === 0) {
          if (body.schema) {
            tables = parseSchemaInput(body.schema);
          } else {
            return sendJson(res, 400, { error: 'Provide either parsed "tables" or raw "schema" DDL.' });
          }
        }

        const format = pathname === '/api/download-csv' ? 'csv' : 'sql';
        const targetTable = body.targetTable || '__ALL__';
        const safeName = targetTable === '__ALL__'
          ? 'dummy_data_all_tables'
          : `dummy_data_${String(targetTable).replace(/[^A-Za-z0-9_-]/g, '_')}`;
        const ext = format === 'csv' ? 'csv' : 'sql';
        const contentType = format === 'csv' ? 'text/csv; charset=utf-8' : 'application/sql; charset=utf-8';

        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': contentType,
          'Content-Disposition': `attachment; filename="${safeName}.${ext}"`
        });

        await streamExport(tables, { ...(body.options || {}), format, targetTable }, chunk => {
          return new Promise(resolve => {
            const ok = res.write(chunk);
            if (ok) resolve();
            else res.once('drain', resolve);
          });
        });

        res.end();
        return;
      }

      if (req.method === 'GET') {
        return serveStatic(req, res, pathname);
      }

      sendJson(res, 405, { error: 'Method not allowed' });
    } catch (err) {
      if (res.headersSent) {
        res.end();
        return;
      }
      sendJson(res, err.statusCode || 400, {
        error: err.message || 'An unexpected error occurred.',
        code: err.code || 'BAD_REQUEST'
      });
    }
  });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const { host, port } = config.server;
  const server = createAppServer();
  server.listen(port, host, () => {
    console.log(`ANSI SQL Data Generator running at http://${host}:${port}`);
  });

  const shutdown = signal => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
