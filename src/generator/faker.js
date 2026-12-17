/**
 * High-Performance Deterministic Semantic Dummy Data Generator
 * Designed to generate 50,000+ unique, realistic rows in milliseconds.
 * Pre-compiles column generators once per table to avoid per-row regex overhead.
 */

const FIRST_NAMES = [
  'Aarav', 'Liam', 'Sophia', 'Maya', 'Noah', 'Olivia', 'Ethan', 'Zara',
  'Lucas', 'Amelia', 'Mateo', 'Priya', 'Daniel', 'Chloe', 'Arjun', 'Hannah',
  'Leo', 'Nora', 'Caleb', 'Elena', 'Owen', 'Grace', 'Julian', 'Aria',
  'Mason', 'Layla', 'Elijah', 'Scarlett', 'Logan', 'Victoria', 'Aiden', 'Madison',
  'James', 'Luna', 'Benjamin', 'Penelope', 'Henry', 'Riley', 'Alexander', 'Zoey',
  'Sebastian', 'Stella', 'Jack', 'Hazel', 'Samuel', 'Aurora', 'David', 'Savannah',
  'Joseph', 'Audrey', 'Carter', 'Brooklyn', 'Wyatt', 'Bella', 'John', 'Claire',
  'Luke', 'Skylar', 'Dylan', 'Lucy', 'Grayson', 'Paisley', 'Isaac', 'Everly',
  'Gabriel', 'Anna', 'Anthony', 'Caroline', 'Jaxon', 'Nova', 'Lincoln', 'Genesis',
  'Joshua', 'Emilia', 'Christopher', 'Kennedy', 'Andrew', 'Samantha', 'Theodore', 'Maya',
  'Rohan', 'Ananya', 'Vikram', 'Diya', 'Kabir', 'Meera', 'Aditya', 'Kavya',
  'Siddharth', 'Neha', 'Kenji', 'Yuki', 'Haruto', 'Sakura', 'Sora', 'Hina',
  'Felix', 'Clara', 'Jonas', 'Freya', 'Lukas', 'Emilie', 'Hugo', 'Camille'
];

const LAST_NAMES = [
  'Patel', 'Johnson', 'Williams', 'Garcia', 'Miller', 'Davis', 'Chen', 'Kim',
  'Anderson', 'Taylor', 'Thomas', 'Hernandez', 'Moore', 'Martin', 'Jackson', 'Thompson',
  'White', 'Lopez', 'Lee', 'Walker', 'Hall', 'Allen', 'Young', 'King',
  'Wright', 'Scott', 'Torres', 'Nguyen', 'Hill', 'Flores', 'Green', 'Adams',
  'Nelson', 'Baker', 'Rivera', 'Campbell', 'Mitchell', 'Carter', 'Roberts', 'Gomez',
  'Phillips', 'Evans', 'Turner', 'Diaz', 'Parker', 'Cruz', 'Edwards', 'Collins',
  'Reyes', 'Stewart', 'Morris', 'Morales', 'Murphy', 'Cook', 'Rogers', 'Gutierrez',
  'Ortiz', 'Morgan', 'Cooper', 'Peterson', 'Bailey', 'Reed', 'Kelly', 'Howard',
  'Sharma', 'Verma', 'Nair', 'Reddy', 'Iyer', 'Mehta', 'Kapoor', 'Malhotra',
  'Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Yamamoto', 'Nakamura',
  'Mueller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker',
  'Dubois', 'Laurent', 'Simon', 'Michel', 'Lefevre', 'Leroy', 'Roux', 'Moreau'
];

const DOMAINS = [
  'example.com', 'acme.io', 'northwind.org', 'contoso.net', 'globex.dev', 'initech.co',
  'cloudmail.io', 'enterprise.org', 'datapulse.net', 'velox.dev', 'summit.co', 'horizon.io',
  'novatech.org', 'meridian.net', 'kestrel.dev', 'stratos.co'
];

const CITIES = [
  'New York', 'San Francisco', 'Austin', 'Seattle', 'Chicago', 'Boston',
  'London', 'Toronto', 'Berlin', 'Tokyo', 'Singapore', 'Bengaluru', 'Sydney', 'Dublin',
  'Denver', 'Atlanta', 'Miami', 'Portland', 'San Diego', 'Dallas', 'Phoenix', 'Philadelphia',
  'Amsterdam', 'Zurich', 'Stockholm', 'Munich', 'Paris', 'Madrid', 'Barcelona', 'Milan',
  'Mumbai', 'Hyderabad', 'Pune', 'Chennai', 'Seoul', 'Osaka', 'Melbourne', 'Vancouver',
  'Montreal', 'Edinburgh', 'Manchester', 'Warsaw', 'Prague', 'Vienna', 'Lisbon', 'Oslo'
];

const STATES = [
  'CA', 'NY', 'TX', 'WA', 'IL', 'MA', 'FL', 'CO', 'GA', 'NC', 'OH', 'PA',
  'AZ', 'VA', 'MI', 'NJ', 'OR', 'MN', 'UT', 'TN', 'IN', 'MD', 'WI', 'MO'
];

const COUNTRIES = [
  'United States', 'Canada', 'United Kingdom', 'Germany', 'India', 'Australia',
  'Japan', 'Singapore', 'France', 'Netherlands', 'Ireland', 'Spain',
  'Italy', 'Sweden', 'Switzerland', 'South Korea', 'Brazil', 'Mexico',
  'Norway', 'Denmark', 'Finland', 'Poland', 'Austria', 'New Zealand'
];

const COUNTRY_CODES_2 = [
  'US', 'CA', 'GB', 'DE', 'IN', 'AU', 'JP', 'SG', 'FR', 'NL', 'IE', 'ES',
  'IT', 'SE', 'CH', 'KR', 'BR', 'MX', 'NO', 'DK', 'FI', 'PL', 'AT', 'NZ'
];

const COUNTRY_CODES_3 = [
  'USA', 'CAN', 'GBR', 'DEU', 'IND', 'AUS', 'JPN', 'SGP', 'FRA', 'NLD', 'IRL', 'ESP',
  'ITA', 'SWE', 'CHE', 'KOR', 'BRA', 'MEX', 'NOR', 'DNK', 'FIN', 'POL', 'AUT', 'NZL'
];

const COUNTRY_CODES_ALL = [...COUNTRY_CODES_2, ...COUNTRY_CODES_3];

const STREETS = [
  'Oak Street', 'Maple Avenue', 'Cedar Lane', 'Pine Road', 'Main Street',
  'Park Boulevard', 'Elm Drive', 'Market Street', 'Sunset Way', 'River Road',
  'Lakeview Drive', 'Highland Avenue', 'Chestnut Street', 'Walnut Lane', 'Birch Court',
  'Willow Way', 'Spruce Terrace', 'Franklin Street', 'Lincoln Boulevard', 'Madison Avenue',
  'Broad Street', 'Harbor Drive', 'Summit Road', 'Valley View Lane', 'Forest Parkway'
];

const COMPANY_PREFIXES = [
  'Acme', 'Northwind', 'Globex', 'Initech', 'Stark', 'Wayne', 'Horizon', 'Apex',
  'Summit', 'Vanguard', 'Vertex', 'Stratos', 'Meridian', 'Catalyst', 'Nimbus', 'Pulse',
  'Quantum', 'Aether', 'Pinnacle', 'Cobalt', 'Atlas', 'Orion', 'Helios', 'Kestrel'
];

const COMPANY_SUFFIXES = [
  'Corp', 'Traders', 'Systems', 'Labs', 'Analytics', 'Logistics', 'Cloud', 'Dynamics',
  'Retail', 'Data', 'Technologies', 'Solutions', 'Industries', 'Ventures', 'Group', 'Holdings'
];

const DEPARTMENTS = [
  'Engineering', 'Product', 'Sales', 'Marketing', 'Finance', 'Operations',
  'Human Resources', 'Customer Support', 'Security', 'Data Science',
  'Platform Infrastructure', 'Quality Assurance', 'Legal', 'Procurement',
  'Business Intelligence', 'Enterprise Architecture', 'DevOps', 'Design'
];

const JOB_TITLES = [
  'Software Engineer', 'Senior Software Engineer', 'Staff Engineer', 'Product Manager',
  'Data Analyst', 'Data Scientist', 'Account Executive', 'Operations Lead',
  'Solutions Architect', 'Financial Analyst', 'UX Designer', 'Engineering Manager',
  'Support Specialist', 'DevOps Engineer', 'Security Analyst', 'QA Engineer',
  'Database Administrator', 'Technical Program Manager', 'Business Analyst', 'Systems Architect'
];

const PRODUCT_ADJECTIVES = [
  'Pro', 'Ultra', 'Smart', 'Compact', 'Wireless', 'Ergonomic', 'Classic', 'Essential',
  'Studio', 'Aero', 'Precision', 'Modular', 'Hybrid', 'Stealth', 'Titan', 'Nano',
  'Prime', 'Apex', 'Core', 'Elite', 'Flex', 'Glide', 'Nova', 'Pulse'
];

const PRODUCT_NOUNS = [
  'Keyboard', 'Monitor', 'Headphones', 'Backpack', 'Desk Lamp', 'Laptop Stand',
  'Webcam', 'Docking Station', 'Mouse', 'Microphone', 'Speaker', 'Notebook',
  'Router', 'SSD Drive', 'USB Hub', 'Power Bank', 'Monitor Arm', 'Audio Interface',
  'Tablet Case', 'Stylus Pen', 'Chair', 'Standing Desk', 'Surge Protector', 'Cable Kit'
];

const CATEGORIES = [
  'Electronics', 'Accessories', 'Office', 'Audio', 'Storage', 'Networking',
  'Software', 'Furniture', 'Peripherals', 'Displays', 'Power', 'Mobile',
  'Smart Home', 'Workstation', 'Cables', 'Security'
];

const STATUSES = ['ACTIVE', 'PENDING', 'COMPLETED', 'INACTIVE'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY', 'CHF', 'SGD'];

const LOREM_PHRASES = [
  'Standard enterprise order processed via automated pipeline.',
  'Verified account record synced with primary directory.',
  'Scheduled maintenance and quarterly audit review completed.',
  'Priority fulfillment requested by regional operations team.',
  'Updated billing configuration and notification preferences.',
  'Initial onboarding completed with default workspace settings.',
  'Automated compliance verification passed without exceptions.',
  'Cross-region inventory allocation confirmed for dispatch.',
  'Customer tier upgraded following annual volume review.',
  'Batch reconciliation completed with zero ledger variance.'
];

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const HEX_CHARS = '0123456789abcdef';

export function createRng(seed = 42) {
  let state = (Number(seed) || 42) >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, arr) {
  return arr[(rng() * arr.length) | 0];
}

function randInt(rng, min, max) {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return lo;
  return (((rng() * (hi - lo + 1)) | 0) + lo);
}

function pad2(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function generateUuid(rng) {
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
    else if (i === 14) out += '4';
    else if (i === 19) out += HEX_CHARS[((rng() * 4) | 0) + 8];
    else out += HEX_CHARS[(rng() * 16) | 0];
  }
  return out;
}

function parseDateToUtcMs(str, endOfDay = false) {
  if (!str) return null;
  const s = String(str).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const hh = m[4] !== undefined ? Number(m[4]) : (endOfDay ? 23 : 0);
  const mm = m[5] !== undefined ? Number(m[5]) : (endOfDay ? 59 : 0);
  const ss = m[6] !== undefined ? Number(m[6]) : (endOfDay ? 59 : 0);
  const ms = Date.UTC(y, mo, d, hh, mm, ss);
  return Number.isNaN(ms) ? null : ms;
}

function formatUtcDate(ms) {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function formatUtcTimestamp(ms) {
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())} ${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}:${pad2(dt.getUTCSeconds())}`;
}

function parseTimeToSeconds(str) {
  if (!str) return null;
  const m = String(str).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const hh = Math.min(23, Math.max(0, Number(m[1])));
  const mm = Math.min(59, Math.max(0, Number(m[2])));
  const ss = m[3] !== undefined ? Math.min(59, Math.max(0, Number(m[3]))) : 0;
  return hh * 3600 + mm * 60 + ss;
}

function formatSecondsToTime(totalSec) {
  const s = Math.max(0, Math.min(86399, Math.floor(totalSec)));
  const hh = (s / 3600) | 0;
  const mm = ((s % 3600) / 60) | 0;
  const ss = s % 60;
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`;
}

function generateDate(rng, startYear = 2021, endYear = 2026) {
  const year = randInt(rng, startYear, endYear);
  const month = randInt(rng, 1, 12);
  let maxDay = DAYS_IN_MONTH[month];
  if (month === 2 && isLeapYear(year)) maxDay = 29;
  const day = randInt(rng, 1, maxDay);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function generateTime(rng) {
  return `${pad2((rng() * 24) | 0)}:${pad2((rng() * 60) | 0)}:${pad2((rng() * 60) | 0)}`;
}

function generateTimestamp(rng, startYear = 2022, endYear = 2026) {
  return `${generateDate(rng, startYear, endYear)} ${generateTime(rng)}`;
}

function truncate(str, maxLen) {
  if (!maxLen || maxLen <= 0 || str.length <= maxLen) return str;
  return str.slice(0, maxLen);
}

/**
 * Fits a base string + unique index suffix into maxLen while guaranteeing uniqueness
 * for 50,000+ (and up to millions of) rows.
 */
function formatUniqueString(base, rowIndex, maxLen, separator = '_') {
  const tag = String(rowIndex + 1);
  if (!maxLen || maxLen <= 0) return `${base}${separator}${tag}`;
  if (tag.length >= maxLen) {
    // Fallback to base-36 compact encoding if maxLen is tiny (e.g. CHAR(4))
    const b36 = (rowIndex + 1).toString(36).toUpperCase();
    return b36.length <= maxLen ? b36.padStart(maxLen, '0') : b36.slice(-maxLen);
  }
  const available = maxLen - tag.length - separator.length;
  if (available <= 0) {
    return `${base.slice(0, Math.max(0, maxLen - tag.length))}${tag}`;
  }
  return `${base.slice(0, available)}${separator}${tag}`;
}

const FILLER_WORDS = [
  'alpha', 'beta', 'delta', 'sigma', 'omega', 'prime', 'core', 'node',
  'sync', 'data', 'cloud', 'pulse', 'metro', 'vista', 'crest', 'ridge',
  'spark', 'orbit', 'nexus', 'zenith', 'amber', 'cedar', 'maple', 'river'
];

function fitExactLength(str, targetLen, rowIndex, rng, isUnique = false) {
  if (!targetLen || targetLen <= 0) return str;
  const s = String(str);

  if (isUnique) {
    const tag = String(rowIndex + 1);
    if (tag.length >= targetLen) {
      const b36 = (rowIndex + 1).toString(36).toUpperCase();
      return b36.length >= targetLen ? b36.slice(-targetLen) : b36.padStart(targetLen, '0');
    }
    const prefixLen = targetLen - tag.length;
    let prefix = s.replace(/\d+$/, '').trim();
    while (prefix.length < prefixLen) {
      prefix += (prefix.length > 0 ? '_' : '') + FILLER_WORDS[(rng() * FILLER_WORDS.length) | 0];
    }
    prefix = prefix.slice(0, prefixLen);
    if (prefix.endsWith(' ')) {
      prefix = prefix.slice(0, -1) + '_';
    }
    return prefix + tag;
  }

  if (s.length === targetLen) return s;

  if (s.length > targetLen) {
    let cut = s.slice(0, targetLen);
    if (cut.endsWith(' ')) {
      cut = cut.slice(0, -1) + 'x';
    }
    return cut;
  }

  let out = s;
  while (out.length < targetLen) {
    const word = FILLER_WORDS[(rng() * FILLER_WORDS.length) | 0];
    out += (out.length > 0 ? ' ' : '') + word;
  }
  out = out.slice(0, targetLen);
  if (out.endsWith(' ')) {
    out = out.slice(0, -1) + 'x';
  }
  return out;
}

/**
 * Pre-compiles a fast generator function for a column once per table.
 * Eliminates repeated regex evaluation when generating 50,000+ rows.
 * Supports optional user-specified numeric/date-time ranges (`colRange: { min, max }`),
 * exact string character length (`colLength: number`), and lazy-loaded SQLite dictionaries (`dict`).
 */
export function createColumnGenerator(col, colRange = null, colLength = null, dict = null) {
  const colLower = col.name.toLowerCase();
  const isUnique = Boolean(col.isUnique);
  const exactLen = colLength !== null && colLength !== undefined && Number(colLength) > 0
    ? Math.floor(Number(colLength))
    : null;
  const maxLen = exactLen || col.length || 100;
  const hasRangeMin = colRange && colRange.min !== undefined && colRange.min !== null && String(colRange.min).trim() !== '';
  const hasRangeMax = colRange && colRange.max !== undefined && colRange.max !== null && String(colRange.max).trim() !== '';

  // Resolve pools from lazy-loaded SQLite dictionary (with built-in fallback)
  const pool = (key, fallback) => (dict && Array.isArray(dict[key]) && dict[key].length > 0 ? dict[key] : fallback);
  const locations = dict && Array.isArray(dict.locations) && dict.locations.length > 0 ? dict.locations : null;

  // 1. Enum / CHECK IN values take highest priority
  if (Array.isArray(col.enumValues) && col.enumValues.length > 0) {
    const vals = col.enumValues;
    const len = vals.length;
    return isUnique
      ? (rowIndex) => vals[rowIndex % len]
      : (_rowIndex, rng) => vals[(rng() * len) | 0];
  }

  // 2. Primary Key generators (guaranteed unique for any row count)
  if (col.isPrimaryKey) {
    if (col.category === 'integer') {
      return (rowIndex) => rowIndex + 1;
    }
    if (col.category === 'uuid') {
      return (_rowIndex, rng) => generateUuid(rng);
    }
    if (col.category === 'string') {
      const prefix = colLower.replace(/[^a-z]/g, '').slice(0, 3).toUpperCase() || 'ID';
      return (rowIndex) => {
        const numStr = String(rowIndex + 1).padStart(6, '0');
        const candidate = `${prefix}-${numStr}`;
        return candidate.length <= maxLen ? candidate : formatUniqueString(prefix, rowIndex, maxLen, '-');
      };
    }
  }

  // 3. Category-specific precompiled generators
  switch (col.category) {
    case 'boolean':
      return (_rowIndex, rng) => (rng() < 0.7 ? 1 : 0);

    case 'integer': {
      const rawUpper = (col.rawType || '').toUpperCase();
      let typeMax = 100000;
      if (/^TINYINT\b/.test(rawUpper)) typeMax = 127;
      else if (/^SMALLINT\b/.test(rawUpper)) typeMax = 32000;

      // Boolean-style integer flags like IsActive, Active, Enabled, IsDeleted, HasAccess, CanEdit -> strictly 0 or 1
      if (
        !isUnique &&
        !hasRangeMin &&
        !hasRangeMax &&
        (/^(is_?|has_?|can_?)[a-z]/.test(colLower) || /^(active|enabled|disabled|deleted|verified|archived)$/.test(colLower)) &&
        (col.min === null || col.min === undefined)
      ) {
        return (_rowIndex, rng) => (rng() < 0.5 ? 1 : 0);
      }

      const explicitMin = hasRangeMin ? Number(colRange.min) : null;
      const explicitMax = hasRangeMax ? Number(colRange.max) : null;

      let min = explicitMin !== null && !Number.isNaN(explicitMin)
        ? explicitMin
        : (col.min !== null && col.min !== undefined ? col.min : 1);
      let max = explicitMax !== null && !Number.isNaN(explicitMax)
        ? Math.min(explicitMax, typeMax)
        : (col.max !== null && col.max !== undefined ? Math.min(col.max, typeMax) : typeMax);

      if (isUnique) {
        const base = Math.max(min, 1);
        return (rowIndex) => base + rowIndex;
      }

      // Only apply heuristic ranges when user did not explicitly specify a range
      if (explicitMin === null && explicitMax === null) {
        if (/age/.test(colLower)) { min = Math.max(min, 18); max = Math.min(max, 75); }
        else if (/year/.test(colLower)) { min = Math.max(min, 2000); max = Math.min(max, 2026); }
        else if (/qty|quantity|count|units|stock|inventory/.test(colLower)) { min = Math.max(min, 1); max = Math.min(max, Math.min(500, typeMax)); }
        else if (/rating|score|stars/.test(colLower)) { min = Math.max(min, 1); max = Math.min(max, 5); }
        else if (/percent|discount|tax/.test(colLower)) { min = Math.max(min, 0); max = Math.min(max, 100); }
        else if (/salary|income|budget/.test(colLower)) { min = Math.max(min, 45000); max = Math.max(max, 180000); }
        else if (/status|type|method|gender/.test(colLower)) { min = Math.max(min, 1); max = Math.min(max, 5); }
      }

      if (max < min) max = min;
      return (_rowIndex, rng) => randInt(rng, min, max);
    }

    case 'decimal': {
      const scale = col.scale !== null && col.scale !== undefined ? Math.min(col.scale, 4) : 2;
      const factor = Math.pow(10, scale);
      const precision = col.precision || 10;
      const maxIntDigits = Math.max(1, precision - scale);
      const hardMax = Math.min(Math.pow(10, maxIntDigits) - 1, 9999999);

      const explicitMin = hasRangeMin ? Number(colRange.min) : null;
      const explicitMax = hasRangeMax ? Number(colRange.max) : null;

      let min = explicitMin !== null && !Number.isNaN(explicitMin)
        ? explicitMin
        : (col.min !== null && col.min !== undefined ? col.min : 1);
      let max = explicitMax !== null && !Number.isNaN(explicitMax)
        ? Math.min(explicitMax, hardMax)
        : (col.max !== null && col.max !== undefined ? Math.min(col.max, hardMax) : Math.min(1000, hardMax));

      if (explicitMin === null && explicitMax === null) {
        if (/salary|income|revenue|budget/.test(colLower)) {
          min = Math.max(min, 45000);
          max = Math.min(Math.max(max, 160000), hardMax);
        } else if (/price|cost|amount|total|balance|fee|subtotal/.test(colLower)) {
          min = Math.max(min, 5);
          max = Math.min(Math.max(max, 500), hardMax);
        } else if (/rate|tax|discount|percent/.test(colLower)) {
          min = Math.max(min, 0);
          max = Math.min(25, hardMax);
        }
      }

      if (max < min) max = min;
      const span = max - min;

      if (isUnique) {
        return (rowIndex) => Math.round((min + (rowIndex + 1) / factor) * factor) / factor;
      }
      return (_rowIndex, rng) => Math.round((min + rng() * span) * factor) / factor;
    }

    case 'date': {
      const minMs = hasRangeMin ? parseDateToUtcMs(colRange.min, false) : null;
      const maxMs = hasRangeMax ? parseDateToUtcMs(colRange.max, false) : null;
      if (minMs !== null || maxMs !== null) {
        const lo = minMs !== null ? minMs : Date.UTC(2020, 0, 1);
        const hi = maxMs !== null ? Math.max(lo, maxMs) : Math.max(lo, Date.UTC(2026, 11, 31));
        const dayMs = 86400000;
        const totalDays = Math.floor((hi - lo) / dayMs);
        return (_rowIndex, rng) => formatUtcDate(lo + (((rng() * (totalDays + 1)) | 0) * dayMs));
      }

      let startY = 2022;
      let endY = 2026;
      if (/birth|dob/.test(colLower)) { startY = 1965; endY = 2003; }
      else if (/hire|join|start/.test(colLower)) { startY = 2018; endY = 2025; }
      else if (/expire|due|end/.test(colLower)) { startY = 2026; endY = 2028; }
      return (_rowIndex, rng) => generateDate(rng, startY, endY);
    }

    case 'time': {
      const minSec = hasRangeMin ? parseTimeToSeconds(colRange.min) : null;
      const maxSec = hasRangeMax ? parseTimeToSeconds(colRange.max) : null;
      if (minSec !== null || maxSec !== null) {
        const lo = minSec !== null ? minSec : 0;
        const hi = maxSec !== null ? Math.max(lo, maxSec) : 86399;
        const span = hi - lo;
        return (_rowIndex, rng) => formatSecondsToTime(lo + ((rng() * (span + 1)) | 0));
      }
      return (_rowIndex, rng) => generateTime(rng);
    }

    case 'timestamp': {
      const minMs = hasRangeMin ? parseDateToUtcMs(colRange.min, false) : null;
      const maxMs = hasRangeMax ? parseDateToUtcMs(colRange.max, true) : null;
      if (minMs !== null || maxMs !== null) {
        const lo = minMs !== null ? minMs : Date.UTC(2022, 0, 1, 0, 0, 0);
        const hi = maxMs !== null ? Math.max(lo, maxMs) : Math.max(lo, Date.UTC(2026, 11, 31, 23, 59, 59));
        const spanSec = Math.floor((hi - lo) / 1000);
        return (_rowIndex, rng) => formatUtcTimestamp(lo + Math.floor(rng() * (spanSec + 1)) * 1000);
      }
      return (_rowIndex, rng) => generateTimestamp(rng, 2023, 2026);
    }

    case 'uuid':
      return (_rowIndex, rng) => generateUuid(rng);

    case 'json':
      return (rowIndex) => `{"source":"seed","seq":${rowIndex + 1},"active":true}`;

    case 'string':
    default: {
      const wrapExact = fn => exactLen
        ? (rowIndex, rng) => fitExactLength(fn(rowIndex, rng), exactLen, rowIndex, rng, isUnique)
        : fn;

      const firstNames = pool('first_name', FIRST_NAMES);
      const lastNames = pool('last_name', LAST_NAMES);
      const domains = pool('domain', DOMAINS);
      const streets = pool('street', STREETS);
      const departments = pool('department', DEPARTMENTS);
      const jobTitles = pool('job_title', JOB_TITLES);
      const prodAdj = pool('product_adj', PRODUCT_ADJECTIVES);
      const prodNoun = pool('product_noun', PRODUCT_NOUNS);
      const categories = pool('category', CATEGORIES);
      const statuses = pool('status', STATUSES);
      const currencies = pool('currency', CURRENCIES);
      const phrases = pool('lorem_phrase', LOREM_PHRASES);

      if (/email|e_mail/.test(colLower)) {
        return wrapExact((rowIndex, rng) => {
          const first = pick(rng, firstNames).toLowerCase();
          const last = pick(rng, lastNames).toLowerCase();
          const domain = pick(rng, domains);
          const idTag = String(rowIndex + 1);
          const suffix = `${idTag}@${domain}`;
          if (suffix.length >= maxLen) {
            return formatUniqueString('u', rowIndex, maxLen, '');
          }
          const localMax = maxLen - suffix.length;
          const localBase = `${first}.${last}`.slice(0, Math.max(1, localMax));
          return `${localBase}${suffix}`;
        });
      }
      if (/first_?name|fname|given_?name/.test(colLower)) {
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(pick(rng, firstNames), rowIndex, maxLen, ' ')
          : (_rowIndex, rng) => truncate(pick(rng, firstNames), maxLen));
      }
      if (/last_?name|lname|surname|family_?name/.test(colLower)) {
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(pick(rng, lastNames), rowIndex, maxLen, ' ')
          : (_rowIndex, rng) => truncate(pick(rng, lastNames), maxLen));
      }
      if (/user_?name|login|handle/.test(colLower)) {
        return wrapExact((rowIndex, rng) => {
          const base = `${pick(rng, firstNames).toLowerCase()}_${pick(rng, lastNames).toLowerCase()}`;
          return formatUniqueString(base, rowIndex, maxLen, '');
        });
      }
      if (/full_?name|customer_?name|employee_?name|patient_?name|doctor_?name|relative_?name|author|contact/.test(colLower)) {
        const fullNames = dict && Array.isArray(dict.full_name) && dict.full_name.length > 0 ? dict.full_name : null;
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(fullNames ? pick(rng, fullNames) : `${pick(rng, firstNames)} ${pick(rng, lastNames)}`, rowIndex, maxLen, ' #')
          : (_rowIndex, rng) => truncate(fullNames ? pick(rng, fullNames) : `${pick(rng, firstNames)} ${pick(rng, lastNames)}`, maxLen));
      }
      if (/phone|mobile|tel|fax/.test(colLower)) {
        return wrapExact(isUnique
          ? (rowIndex) => {
              const area = 200 + ((rowIndex / 10000) | 0) % 799;
              const line = String(rowIndex % 10000).padStart(4, '0');
              return truncate(`+1-${area}-555-${line}`, maxLen);
            }
          : (_rowIndex, rng) => truncate(`+1-${randInt(rng, 200, 999)}-555-${String(randInt(rng, 1000, 9999))}`, maxLen));
      }
      if (/company_?addr|office_?addr|business_?addr|corp_?addr|hq_?addr|clinic_?addr|work_?addr/.test(colLower)) {
        const compAddrs = dict && Array.isArray(dict.company_address) && dict.company_address.length > 0 ? dict.company_address : null;
        return wrapExact((_rowIndex, rng) => truncate(compAddrs ? pick(rng, compAddrs) : `${randInt(rng, 100, 9999)} ${pick(rng, streets)}, Suite ${randInt(rng, 100, 900)}`, maxLen));
      }
      if (/street|address|addr/.test(colLower)) {
        const addresses = dict && Array.isArray(dict.address) && dict.address.length > 0 ? dict.address : null;
        return wrapExact((_rowIndex, rng) => truncate(addresses ? pick(rng, addresses) : `${randInt(rng, 100, 9999)} ${pick(rng, streets)}`, maxLen));
      }
      if (/city|town/.test(colLower)) {
        const cityList = locations ? null : CITIES;
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(locations ? pick(rng, locations).city : pick(rng, cityList), rowIndex, maxLen, ' ')
          : (_rowIndex, rng) => truncate(locations ? pick(rng, locations).city : pick(rng, cityList), maxLen));
      }
      if (/state|province|region/.test(colLower)) {
        return wrapExact((_rowIndex, rng) => truncate(locations ? pick(rng, locations).state : pick(rng, STATES), maxLen));
      }
      if (/country_?code|iso_?country/.test(colLower) || (/country/.test(colLower) && maxLen <= 3)) {
        if (exactLen === 3 || (!exactLen && col.length === 3)) {
          return (_rowIndex, rng) => (locations ? pick(rng, locations).iso3 : pick(rng, COUNTRY_CODES_3));
        }
        if (exactLen === 2 || (!exactLen && col.length === 2)) {
          return (_rowIndex, rng) => (locations ? pick(rng, locations).iso2 : pick(rng, COUNTRY_CODES_2));
        }
        if (exactLen) {
          return wrapExact((_rowIndex, rng) => pick(rng, COUNTRY_CODES_ALL));
        }
        return (_rowIndex, rng) => truncate(pick(rng, COUNTRY_CODES_ALL), maxLen);
      }
      if (/country/.test(colLower)) {
        return wrapExact((_rowIndex, rng) => truncate(locations ? pick(rng, locations).country : pick(rng, COUNTRIES), maxLen));
      }
      if (/zip|postal/.test(colLower)) {
        return wrapExact((_rowIndex, rng) => {
          const val = locations
            ? `${pick(rng, locations).zip_prefix}${String(randInt(rng, 10, 99))}`
            : String(randInt(rng, 10001, 99950));
          return truncate(val, maxLen);
        });
      }
      if (/currency/.test(colLower)) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, currencies), maxLen));
      }
      if (/industry|sector|vertical|business_?type/.test(colLower)) {
        const industries = dict && Array.isArray(dict.industry) && dict.industry.length > 0
          ? dict.industry
          : ['Information Technology', 'Healthcare & Life Sciences', 'Financial Services', 'E-Commerce & Retail', 'Manufacturing'];
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, industries), maxLen));
      }
      if (/company|org|vendor|supplier|brand|employer|business_?name|clinic_?name/.test(colLower)) {
        const companies = dict && Array.isArray(dict.company) && dict.company.length > 0 ? dict.company : null;
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(companies ? pick(rng, companies) : `${pick(rng, COMPANY_PREFIXES)} ${pick(rng, COMPANY_SUFFIXES)}`, rowIndex, maxLen, ' ')
          : (_rowIndex, rng) => truncate(companies ? pick(rng, companies) : `${pick(rng, COMPANY_PREFIXES)} ${pick(rng, COMPANY_SUFFIXES)}`, maxLen));
      }
      if (/dept|department/.test(colLower)) {
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(pick(rng, departments), rowIndex, maxLen, ' ')
          : (_rowIndex, rng) => truncate(pick(rng, departments), maxLen));
      }
      if (/job|role|position/.test(colLower)) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, jobTitles), maxLen));
      }
      if (/diagnosis/.test(colLower) && dict?.diagnosis?.length) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, dict.diagnosis), maxLen));
      }
      if (/procedure|treatment/.test(colLower) && !/name/.test(colLower) && dict?.procedure?.length) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, dict.procedure), maxLen));
      }
      if (/allerg/.test(colLower) && dict?.allergy?.length) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, dict.allergy), maxLen));
      }
      if (/medicat|prescription/.test(colLower) && dict?.medication?.length) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, dict.medication), maxLen));
      }
      if (/blood_?type/.test(colLower) && dict?.blood_type?.length) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, dict.blood_type), maxLen));
      }
      if (/insurance_?provider/.test(colLower) && dict?.insurance_provider?.length) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, dict.insurance_provider), maxLen));
      }
      if (/specializ|designation/.test(colLower) && dict?.specialization?.length) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, dict.specialization), maxLen));
      }
      if (/sku|code|ref|account_?num|invoice|order_?num/.test(colLower)) {
        const tag = colLower.replace(/[^a-z]/g, '').slice(0, 3).toUpperCase() || 'REF';
        return wrapExact((rowIndex) => {
          const candidate = `${tag}-${String(100000 + rowIndex + 1)}`;
          return candidate.length <= maxLen ? candidate : formatUniqueString(tag, rowIndex, maxLen, '-');
        });
      }
      if (/category|type|tier|plan/.test(colLower)) {
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(pick(rng, categories), rowIndex, maxLen, ' ')
          : (_rowIndex, rng) => truncate(pick(rng, categories), maxLen));
      }
      if (/status/.test(colLower)) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, statuses), maxLen));
      }
      if (/url|website|link|avatar|image/.test(colLower)) {
        return wrapExact((rowIndex, rng) => truncate(`https://www.${pick(rng, domains)}/items/${rowIndex + 1}`, maxLen));
      }
      if (/desc|bio|note|comment|summary|body|message/.test(colLower)) {
        return wrapExact((_rowIndex, rng) => truncate(pick(rng, phrases), maxLen));
      }
      if (/product|item|title/.test(colLower)) {
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(`${pick(rng, prodAdj)} ${pick(rng, prodNoun)}`, rowIndex, maxLen, ' #')
          : (_rowIndex, rng) => truncate(`${pick(rng, prodAdj)} ${pick(rng, prodNoun)}`, maxLen));
      }
      if (/name/.test(colLower)) {
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(`${pick(rng, prodAdj)} ${pick(rng, prodNoun)}`, rowIndex, maxLen, ' ')
          : (rowIndex, rng) => truncate(`${pick(rng, prodAdj)} ${pick(rng, prodNoun)} ${rowIndex + 1}`, maxLen));
      }
      if (/password|hash|token/.test(colLower)) {
        return wrapExact((rowIndex, rng) => {
          const raw = `h${(rowIndex + 1).toString(36)}_${generateUuid(rng).replace(/-/g, '').slice(0, 14)}`;
          return truncate(raw, maxLen);
        });
      }

      if (dict && Array.isArray(dict[colLower]) && dict[colLower].length > 0) {
        const aiPool = dict[colLower];
        return wrapExact(isUnique
          ? (rowIndex, rng) => formatUniqueString(pick(rng, aiPool), rowIndex, maxLen, ' ')
          : (_rowIndex, rng) => truncate(pick(rng, aiPool), maxLen));
      }

      return wrapExact((rowIndex) => formatUniqueString(col.name, rowIndex, maxLen, '_'));
    }
  }
}

/**
 * Backward-compatible single-value API (uses createColumnGenerator).
 */
export function generateColumnValue(col, rowIndex, rng) {
  return createColumnGenerator(col)(rowIndex, rng);
}
