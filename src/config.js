import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

/**
 * Zero-dependency .env loader.
 * Reads key=value pairs from .env without overriding already-set process.env variables.
 */
export function loadEnvFile(envPath = path.join(PROJECT_ROOT, '.env')) {
  const loaded = {};
  if (!fs.existsSync(envPath)) return loaded;

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;

    const key = line.slice(0, eqIdx).trim().replace(/^export\s+/i, '');
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    loaded[key] = val;
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
  return loaded;
}

// Load .env immediately on module import
loadEnvFile();

function parseIntEnv(key, fallback, min = -Infinity, max = Infinity) {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return fallback;
  const n = parseInt(raw, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function parseFloatEnv(key, fallback, min = -Infinity, max = Infinity) {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (Number.isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function parseBoolEnv(key, fallback) {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return fallback;
  const lower = String(raw).trim().toLowerCase();
  if (lower === 'true' || lower === '1' || lower === 'yes') return true;
  if (lower === 'false' || lower === '0' || lower === 'no') return false;
  return fallback;
}

function parseEnumEnv(key, allowed, fallback) {
  const raw = (process.env[key] || '').trim().toLowerCase();
  return allowed.includes(raw) ? raw : fallback;
}

export const config = {
  projectRoot: PROJECT_ROOT,
  server: {
    host: process.env.HOST || '127.0.0.1',
    port: parseIntEnv('PORT', 3000, 0, 65535),
    maxBodyBytes: parseIntEnv('MAX_BODY_SIZE_MB', 25, 1, 200) * 1024 * 1024,
    samplesDir: process.env.SAMPLES_DIR || 'samples'
  },
  generator: {
    maxRowsPerTable: parseIntEnv('MAX_ROWS_PER_TABLE', 100000, 1, 1000000),
    defaultRowsPerTable: parseIntEnv('DEFAULT_ROWS_PER_TABLE', 10, 1, 1000000),
    defaultSeed: parseIntEnv('DEFAULT_SEED', 42),
    defaultNullProbability: parseFloatEnv('DEFAULT_NULL_PROBABILITY', 0.08, 0, 0.5),
    defaultDateLiteralMode: parseEnumEnv('DEFAULT_DATE_LITERAL_MODE', ['iso', 'ansi-literal'], 'iso'),
    defaultIdentifierStyle: parseEnumEnv('DEFAULT_IDENTIFIER_STYLE', ['unquoted', 'double'], 'unquoted'),
    defaultIncludeComments: parseBoolEnv('DEFAULT_INCLUDE_COMMENTS', true),
    defaultIncludeDeleteHeader: parseBoolEnv('DEFAULT_INCLUDE_DELETE_HEADER', false),
    defaultIncludeCommit: parseBoolEnv('DEFAULT_INCLUDE_COMMIT', true),
    defaultUseSchemaDefaults: parseBoolEnv('DEFAULT_USE_SCHEMA_DEFAULTS', true),
    defaultEnforceInferredFks: parseBoolEnv('DEFAULT_ENFORCE_INFERRED_FKS', true),
    defaultPreviewLimit: parseIntEnv('DEFAULT_PREVIEW_LIMIT', 100, 1, 5000),
    maxPreviewLimit: parseIntEnv('MAX_PREVIEW_LIMIT', 1000, 1, 10000),
    maxColumnStringLength: parseIntEnv('MAX_COLUMN_STRING_LENGTH', 5000, 1, 65535),
    sqliteValidationChunkSize: parseIntEnv('SQLITE_VALIDATION_CHUNK_SIZE', 1000, 50, 10000),
    fakerDbPath: process.env.FAKER_DB_PATH || 'data/dictionaries.sqlite',
    fakerHotPoolSize: parseIntEnv('FAKER_HOT_POOL_SIZE', 5000, 50, 100000)
  },
  ui: {
    maxDisplaySqlLines: parseIntEnv('UI_MAX_DISPLAY_SQL_LINES', 350, 50, 5000)
  },
  security: {
    rateLimitWindowMs: parseIntEnv('RATE_LIMIT_WINDOW_MS', 60000, 1000, 3600000),
    rateLimitMaxRequests: parseIntEnv('RATE_LIMIT_MAX_REQUESTS', 120, 1, 100000),
    allowRemoteDbIntrospection: parseBoolEnv('ALLOW_REMOTE_DB_INTROSPECTION', true),
    allowDirectDbLoad: parseBoolEnv('ALLOW_DIRECT_DB_LOAD', true),
    blockPrivateDbHosts: parseBoolEnv('BLOCK_PRIVATE_DB_HOSTS', false),
    authUsername: (process.env.AUTH_USERNAME || '').trim(),
    authPassword: (process.env.AUTH_PASSWORD || '').trim()
  },
  ai: {
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: (process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite').trim(),
    maxCallsPerDay: parseIntEnv('AI_MAX_CALLS_PER_DAY', 50, 1, 10000),
    valuesPerColumn: parseIntEnv('AI_VALUES_PER_COLUMN', 25, 5, 100)
  }
};

export function getPublicConfig() {
  return {
    maxRowsPerTable: config.generator.maxRowsPerTable,
    defaultRowsPerTable: config.generator.defaultRowsPerTable,
    defaultSeed: config.generator.defaultSeed,
    defaultNullProbability: config.generator.defaultNullProbability,
    defaultDateLiteralMode: config.generator.defaultDateLiteralMode,
    defaultIdentifierStyle: config.generator.defaultIdentifierStyle,
    defaultIncludeComments: config.generator.defaultIncludeComments,
    defaultIncludeDeleteHeader: config.generator.defaultIncludeDeleteHeader,
    defaultIncludeCommit: config.generator.defaultIncludeCommit,
    defaultUseSchemaDefaults: config.generator.defaultUseSchemaDefaults,
    defaultEnforceInferredFks: config.generator.defaultEnforceInferredFks,
    maxDisplaySqlLines: config.ui.maxDisplaySqlLines,
    allowRemoteDbIntrospection: config.security.allowRemoteDbIntrospection,
    allowDirectDbLoad: config.security.allowDirectDbLoad,
    aiEnabled: Boolean(config.ai.geminiApiKey),
    aiModel: config.ai.geminiModel
  };
}
