/**
 * Database Connection String & Connection File Parser
 * Supports .env, .json, .ini/.conf/.properties, and raw connection strings
 * for SQLite, MySQL, SQL Server, Oracle, and PostgreSQL.
 */

function parseUrlConnectionString(raw) {
  const str = raw.trim().replace(/^["']|["']$/g, '');

  // SQLite file formats: sqlite:///path, sqlite://path, file:path, or direct .db/.sqlite path
  if (/^sqlite3?:\/\//i.test(str)) {
    let filePath = str.replace(/^sqlite3?:\/\//i, '');
    // Handle sqlite:///C:/... on Windows or sqlite:///abs/path
    if (/^\/[A-Za-z]:\//.test(filePath)) {
      filePath = filePath.slice(1);
    }
    return { dialect: 'sqlite', filePath, raw: str };
  }
  if (/^file:/i.test(str)) {
    return { dialect: 'sqlite', filePath: str.replace(/^file:/i, ''), raw: str };
  }
  if (/\.(sqlite|sqlite3|db)$/i.test(str) && !str.includes('://')) {
    return { dialect: 'sqlite', filePath: str, raw: str };
  }

  // ADO.NET / ODBC key=value; style (supports both MySQL Connector/NET and SQL Server)
  if (
    /(?:^|;)\s*(?:Server|Data Source|Host)\s*=/i.test(str) &&
    /(?:^|;)\s*(?:Database|Initial Catalog|User ID|UID|User|Username|Password|PWD|Integrated Security|Trusted_Connection|Persist Security Info|Encrypt|TrustServerCertificate|Driver|Provider)\s*=/i.test(str)
  ) {
    const kv = {};
    str.split(';').forEach(pair => {
      const idx = pair.indexOf('=');
      if (idx !== -1) {
        const k = pair.slice(0, idx).trim().toLowerCase();
        const v = pair.slice(idx + 1).trim();
        kv[k] = v;
      }
    });
    const serverRaw = kv['server'] || kv['data source'] || kv['host'] || 'localhost';
    const [hostAndInstance, inlinePortStr] = serverRaw.split(/[:,]/);
    const backslashIdx = hostAndInstance.indexOf('\\');
    let host = backslashIdx !== -1 ? hostAndInstance.slice(0, backslashIdx) : hostAndInstance;
    const instanceName = backslashIdx !== -1 ? hostAndInstance.slice(backslashIdx + 1) : null;
    if (host === '.' || host === '(local)') host = 'localhost';

    const parsedPort = inlinePortStr
      ? parseInt(inlinePortStr, 10)
      : (kv['port'] ? parseInt(kv['port'], 10) : null);

    // Detect MySQL vs SQL Server from port (3306/3307) or driver/provider/MySQL-specific keys
    const driverHint = `${kv['driver'] || ''} ${kv['provider'] || ''} ${kv['dialect'] || ''}`.toLowerCase();
    const isMysql =
      parsedPort === 3306 ||
      parsedPort === 3307 ||
      driverHint.includes('mysql') ||
      driverHint.includes('mariadb') ||
      kv['sslmode'] !== undefined ||
      kv['charset'] !== undefined;

    const dialect = isMysql ? 'mysql' : 'sqlserver';
    const defaultPort = isMysql ? 3306 : (instanceName ? null : 1433);

    return {
      dialect,
      host,
      instanceName,
      port: parsedPort || defaultPort,
      database: kv['database'] || kv['initial catalog'] || '',
      user: kv['user id'] || kv['uid'] || kv['user'] || kv['username'] || '',
      password: kv['password'] || kv['pwd'] || '',
      raw: str
    };
  }

  // Oracle EZCONNECT: user/pass@host:1521/service_name
  const ezMatch = str.match(/^([^/:@\s]+)\/([^@\s]*)@([^:/\s]+)(?::(\d+))?\/([^\s]+)$/);
  if (ezMatch && !str.includes('://')) {
    return {
      dialect: 'oracle',
      user: ezMatch[1],
      password: ezMatch[2],
      host: ezMatch[3],
      port: ezMatch[4] ? parseInt(ezMatch[4], 10) : 1521,
      database: ezMatch[5],
      raw: str
    };
  }

  // Standard URI: mysql://, mssql://, sqlserver://, oracle://, postgres://
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(str)) {
    const url = new URL(str);
    const proto = url.protocol.replace(':', '').toLowerCase();
    let dialect = proto;
    if (proto === 'mysql2' || proto === 'mariadb') dialect = 'mysql';
    else if (proto === 'mssql' || proto === 'sqlserver' || proto === 'tedious') dialect = 'sqlserver';
    else if (proto === 'oracle' || proto === 'oracledb') dialect = 'oracle';
    else if (proto === 'pg' || proto === 'postgresql') dialect = 'postgres';

    const defaultPorts = { mysql: 3306, sqlserver: 1433, oracle: 1521, postgres: 5432 };

    return {
      dialect,
      host: url.hostname || 'localhost',
      port: url.port ? parseInt(url.port, 10) : (defaultPorts[dialect] || null),
      database: url.pathname ? url.pathname.replace(/^\//, '') : '',
      user: decodeURIComponent(url.username || ''),
      password: decodeURIComponent(url.password || ''),
      raw: str
    };
  }

  throw new Error(
    'Unrecognized connection string format. Supported formats: sqlite://, mysql://, mssql://, oracle://, Server=...;Database=...;, or Oracle user/pass@host:port/service.'
  );
}

export function parseConnectionFile(content) {
  const trimmed = (content || '').trim();
  if (!trimmed) {
    throw new Error('Connection string file is empty.');
  }

  // 1. Try JSON format
  if (trimmed.startsWith('{')) {
    const json = JSON.parse(trimmed);
    const directUrl =
      json.connectionString ||
      json.connection_string ||
      json.databaseUrl ||
      json.DATABASE_URL ||
      json.url ||
      json.uri;
    if (typeof directUrl === 'string' && directUrl.trim()) {
      return parseUrlConnectionString(directUrl);
    }

    const dialect = (json.dialect || json.type || json.engine || json.driver || '').toLowerCase();
    if (dialect === 'sqlite' || dialect === 'sqlite3' || json.filePath || json.filename || json.storage) {
      return {
        dialect: 'sqlite',
        filePath: json.filePath || json.filename || json.storage || json.database,
        raw: `sqlite://${json.filePath || json.filename || json.storage || json.database}`
      };
    }
    if (dialect) {
      const normalized =
        dialect === 'mssql' ? 'sqlserver' : dialect === 'mariadb' ? 'mysql' : dialect === 'postgresql' ? 'postgres' : dialect;
      return {
        dialect: normalized,
        host: json.host || json.server || 'localhost',
        port: json.port ? Number(json.port) : undefined,
        database: json.database || json.serviceName || json.sid || '',
        user: json.user || json.username || '',
        password: json.password || '',
        raw: `${normalized}://${json.user || ''}@${json.host || 'localhost'}/${json.database || ''}`
      };
    }
    throw new Error('JSON connection file must contain "connectionString" / "url" or "dialect" + connection fields.');
  }

  // 2. Check if it's a single-line raw connection string
  const nonCommentLines = trimmed
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#') && !l.startsWith('//') && !l.startsWith(';') && !l.startsWith('['));

  if (nonCommentLines.length === 1) {
    const line = nonCommentLines[0];
    // If it looks like KEY=VALUE where KEY is a known env key (not ADO.NET Server=...)
    const envMatch = line.match(/^(?:DATABASE_URL|DB_URL|CONNECTION_STRING|DB_CONNECTION_STRING|CONN_STR|DB_URI)\s*=\s*(.+)$/i);
    if (envMatch) {
      return parseUrlConnectionString(envMatch[1]);
    }
    return parseUrlConnectionString(line);
  }

  // 3. Parse .env / .ini / .properties key=value lines
  const kv = {};
  for (const line of nonCommentLines) {
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim().replace(/^export\s+/i, '').toUpperCase();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    kv[key] = val;
  }

  const urlKey = ['DATABASE_URL', 'DB_URL', 'CONNECTION_STRING', 'DB_CONNECTION_STRING', 'CONN_STR', 'DB_URI', 'URL', 'URI']
    .find(k => kv[k]);
  if (urlKey) {
    return parseUrlConnectionString(kv[urlKey]);
  }

  const dialectRaw = (kv['DB_DIALECT'] || kv['DB_TYPE'] || kv['DB_ENGINE'] || kv['DIALECT'] || kv['DRIVER'] || '').toLowerCase();
  if (dialectRaw === 'sqlite' || dialectRaw === 'sqlite3' || kv['DB_FILE'] || kv['SQLITE_PATH']) {
    const fp = kv['DB_FILE'] || kv['SQLITE_PATH'] || kv['DB_PATH'] || kv['DB_NAME'];
    if (!fp) throw new Error('SQLite connection config is missing DB_FILE / SQLITE_PATH.');
    return { dialect: 'sqlite', filePath: fp, raw: `sqlite://${fp}` };
  }

  if (dialectRaw) {
    const normalized =
      dialectRaw === 'mssql' ? 'sqlserver' : dialectRaw === 'mariadb' ? 'mysql' : dialectRaw === 'postgresql' ? 'postgres' : dialectRaw;
    return {
      dialect: normalized,
      host: kv['DB_HOST'] || kv['HOST'] || 'localhost',
      port: kv['DB_PORT'] || kv['PORT'] ? Number(kv['DB_PORT'] || kv['PORT']) : undefined,
      database: kv['DB_NAME'] || kv['DB_DATABASE'] || kv['DATABASE'] || kv['SERVICE_NAME'] || '',
      user: kv['DB_USER'] || kv['DB_USERNAME'] || kv['USER'] || '',
      password: kv['DB_PASSWORD'] || kv['DB_PASS'] || kv['PASSWORD'] || '',
      raw: `${normalized}://${kv['DB_USER'] || ''}@${kv['DB_HOST'] || 'localhost'}/${kv['DB_NAME'] || ''}`
    };
  }

  throw new Error('Could not extract a database connection string from the uploaded file.');
}
