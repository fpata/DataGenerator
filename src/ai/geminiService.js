import { config } from '../config.js';
import {
  detectUnmatchedStringColumns,
  saveAiCategoryValues
} from '../generator/dictionaryStore.js';

// In-memory UTC daily quota tracker (prevents surprise bills on public VPS)
const quotaState = {
  dayKey: new Date().toISOString().slice(0, 10),
  callsToday: 0
};

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

export function resetAiQuotaForTests() {
  quotaState.dayKey = getTodayKey();
  quotaState.callsToday = 0;
}

export function getAiQuotaStatus(aiConfig = config.ai) {
  const today = getTodayKey();
  if (quotaState.dayKey !== today) {
    quotaState.dayKey = today;
    quotaState.callsToday = 0;
  }
  return {
    day: today,
    callsToday: quotaState.callsToday,
    maxCallsPerDay: aiConfig.maxCallsPerDay,
    remainingToday: Math.max(0, aiConfig.maxCallsPerDay - quotaState.callsToday)
  };
}

function consumeAiQuota(aiConfig = config.ai) {
  const status = getAiQuotaStatus(aiConfig);
  if (status.remainingToday <= 0) {
    const err = new Error(
      `Daily Gemini API limit reached (${aiConfig.maxCallsPerDay} calls/day). Increase AI_MAX_CALLS_PER_DAY in .env or try again tomorrow.`
    );
    err.statusCode = 429;
    err.code = 'AI_QUOTA_EXCEEDED';
    throw err;
  }
  quotaState.callsToday++;
  return getAiQuotaStatus(aiConfig);
}

function extractJsonFromGeminiResponse(apiJson) {
  const text = apiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini API returned an empty response.');
  }
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(cleaned);
}

async function callGeminiJson(promptText, aiConfig = config.ai, fetchFn = fetch) {
  if (!aiConfig.geminiApiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY=... to your .env file and restart the server.'
    );
    err.statusCode = 400;
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  const quota = consumeAiQuota(aiConfig);
  const model = encodeURIComponent(aiConfig.geminiModel || 'gemini-2.5-flash-lite');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(aiConfig.geminiApiKey)}`;

  const response = await fetchFn(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: promptText }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.7
      }
    })
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const err = new Error(`Gemini API request failed (${response.status}): ${errText.slice(0, 240)}`);
    err.statusCode = response.status === 429 ? 429 : 502;
    err.code = 'GEMINI_API_ERROR';
    throw err;
  }

  const apiJson = await response.json();
  const parsed = extractJsonFromGeminiResponse(apiJson);
  return { data: parsed, quota };
}

/**
 * One-shot Gemini enrichment for unmatched string columns ONLY.
 * Results are cached permanently in `data/dictionaries.sqlite` (`domain = 'ai'`)
 * so subsequent runs use 0 API calls.
 */
export async function enrichUnknownColumnsWithGemini(tables, options = {}) {
  const aiConfig = options.aiConfig ? { ...config.ai, ...options.aiConfig } : config.ai;
  const fetchFn = options.fetchFn || fetch;
  const valuesPerColumn = Math.max(5, Math.min(100, Number(options.valuesPerColumn) || aiConfig.valuesPerColumn || 25));

  const { unmatched, alreadyCached } = detectUnmatchedStringColumns(tables, { dbPath: options.dbPath });

  if (unmatched.length === 0) {
    return {
      apiCallMade: false,
      enrichedColumns: {},
      alreadyCached,
      quota: getAiQuotaStatus(aiConfig),
      message: alreadyCached.length > 0
        ? `All columns are already matched or cached in SQLite (${alreadyCached.length} AI-cached) — 0 Gemini API calls used.`
        : 'All string columns already have built-in semantic generators — 0 Gemini API calls needed.'
    };
  }

  // Cap columns per single prompt to keep token usage tiny
  const targetCols = unmatched.slice(0, 30);
  const colSpec = targetCols
    .map(c => `- "${c.key}" (table "${c.tableName}", column "${c.columnName}", max ${c.maxLength} chars)`)
    .join('\n');

  const prompt = [
    `You are generating realistic, concise dummy data value pools for database columns.`,
    `Return ONLY a valid JSON object where each key is the exact lowercase column key listed below, and each value is an array of ${valuesPerColumn} distinct, realistic strings fitting within max chars.`,
    `Do not include SQL quotes or numbering prefixes. Keep values domain-accurate for the table name.`,
    `Columns:`,
    colSpec
  ].join('\n');

  const { data, quota } = await callGeminiJson(prompt, aiConfig, fetchFn);

  // Filter to requested keys & enforce maxLength
  const allowedMap = new Map(targetCols.map(c => [c.key, c.maxLength]));
  const toSave = {};
  for (const [k, vals] of Object.entries(data || {})) {
    const key = String(k).toLowerCase();
    if (!allowedMap.has(key) || !Array.isArray(vals)) continue;
    const maxLen = allowedMap.get(key);
    toSave[key] = vals.map(v => String(v ?? '').trim().slice(0, maxLen)).filter(Boolean);
  }

  const savedSummary = saveAiCategoryValues(toSave, { dbPath: options.dbPath });
  const enrichedCount = Object.keys(savedSummary).length;

  return {
    apiCallMade: true,
    enrichedColumns: savedSummary,
    alreadyCached,
    quota,
    message: `Enriched ${enrichedCount} column(s) via Gemini (${aiConfig.geminiModel}) and cached them in SQLite. ${quota.remainingToday}/${quota.maxCallsPerDay} calls left today.`
  };
}

/**
 * Converts a plain-English user instruction into structured generator options
 * (`rowsPerTable`, `tableRowCounts`, `excludedTables`, `columnDefaults`, `columnRanges`, `columnLengths`, `dateRange`).
 */
export async function parseNaturalLanguageRulesWithGemini(userPrompt, tables, options = {}) {
  const trimmed = String(userPrompt || '').trim();
  if (!trimmed) {
    throw new Error('Please enter a natural-language rule prompt.');
  }

  const aiConfig = options.aiConfig ? { ...config.ai, ...options.aiConfig } : config.ai;
  const fetchFn = options.fetchFn || fetch;

  const schemaSummary = tables
    .map(t => `${t.name}(${t.columns.map(c => `${c.name}:${c.category}`).join(', ')})`)
    .join('\n');

  const prompt = [
    `Translate the user's natural-language data generation rules into a JSON object for this database schema.`,
    `Schema:`,
    schemaSummary,
    ``,
    `User instruction: "${trimmed}"`,
    ``,
    `Return ONLY a JSON object using any subset of these exact keys:`,
    `- "rowsPerTable": integer (optional)`,
    `- "tableRowCounts": { "<tableName>": integer } (optional)`,
    `- "excludedTables": [ "<tableName>" ] (optional)`,
    `- "columnDefaults": { "<tableName>.<columnName>": "<value>" } (optional; use "1" or "0" for boolean/IsActive)`,
    `- "columnRanges": { "<tableName>.<columnName>": { "min": number|string, "max": number|string } } (optional; dates as YYYY-MM-DD)`,
    `- "columnLengths": { "<tableName>.<columnName>": integer } (optional)`,
    `- "dateRange": { "min": "YYYY-MM-DD", "max": "YYYY-MM-DD" } (optional)`,
    `Use exact table and column names from the schema above. Omit keys that were not mentioned.`
  ].join('\n');

  const { data, quota } = await callGeminiJson(prompt, aiConfig, fetchFn);

  // Sanitize returned rules structure
  const rules = {};
  if (Number.isFinite(Number(data?.rowsPerTable)) && Number(data.rowsPerTable) > 0) {
    rules.rowsPerTable = Math.floor(Number(data.rowsPerTable));
  }
  if (data?.tableRowCounts && typeof data.tableRowCounts === 'object') rules.tableRowCounts = data.tableRowCounts;
  if (Array.isArray(data?.excludedTables)) rules.excludedTables = data.excludedTables.map(String);
  if (data?.columnDefaults && typeof data.columnDefaults === 'object') rules.columnDefaults = data.columnDefaults;
  if (data?.columnRanges && typeof data.columnRanges === 'object') rules.columnRanges = data.columnRanges;
  if (data?.columnLengths && typeof data.columnLengths === 'object') rules.columnLengths = data.columnLengths;
  if (data?.dateRange && typeof data.dateRange === 'object') rules.dateRange = data.dateRange;

  return {
    rules,
    quota,
    message: `Applied AI rules via Gemini (${aiConfig.geminiModel}). ${quota.remainingToday}/${quota.maxCallsPerDay} calls left today.`
  };
}
