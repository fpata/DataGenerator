import net from 'node:net';
import crypto from 'node:crypto';
import { config } from './config.js';

/**
 * Simple in-memory sliding-window rate limiter per client IP.
 */
export function createRateLimiter(
  windowMs = config.security.rateLimitWindowMs,
  maxRequests = config.security.rateLimitMaxRequests
) {
  const hits = new Map();

  // Periodically prune expired buckets
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of hits.entries()) {
      if (now >= entry.resetAt) hits.delete(ip);
    }
  }, Math.max(10000, windowMs));
  timer.unref();

  return function checkRateLimit(ip) {
    const key = ip || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count++;
    return {
      allowed: entry.count <= maxRequests,
      remaining: Math.max(0, maxRequests - entry.count),
      resetAt: entry.resetAt
    };
  };
}

/**
 * Constant-time Basic Auth check when AUTH_USERNAME and AUTH_PASSWORD are set.
 */
export function isAuthorizedRequest(req, secConfig = config.security) {
  const { authUsername, authPassword } = secConfig;
  if (!authUsername || !authPassword) return true;

  const header = req.headers?.authorization || '';
  if (!header.startsWith('Basic ')) return false;

  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  const sepIdx = decoded.indexOf(':');
  if (sepIdx === -1) return false;

  const user = decoded.slice(0, sepIdx);
  const pass = decoded.slice(sepIdx + 1);

  const userMatch =
    user.length === authUsername.length &&
    crypto.timingSafeEqual(Buffer.from(user), Buffer.from(authUsername));
  const passMatch =
    pass.length === authPassword.length &&
    crypto.timingSafeEqual(Buffer.from(pass), Buffer.from(authPassword));

  return userMatch && passMatch;
}

/**
 * Checks whether a hostname or IP points to loopback, link-local, or RFC1918 private networks.
 */
export function isPrivateOrLocalHost(host) {
  if (!host) return false;
  const h = String(host).trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }

  const ipVersion = net.isIP(h);
  if (ipVersion === 4) {
    const parts = h.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 cloud metadata / link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    return false;
  }

  if (ipVersion === 6) {
    if (h === '::1' || h === '::' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) {
      return true;
    }
    // IPv4-mapped IPv6 ::ffff:127.0.0.1
    if (h.startsWith('::ffff:')) {
      return isPrivateOrLocalHost(h.slice(7));
    }
  }

  return false;
}

/**
 * Validates connection config against VPS security guardrails (SSRF & remote DB toggle).
 */
export function validateConnectionSecurity(connConfig, secConfig = config.security, { requireWrite = false } = {}) {
  if (requireWrite && !secConfig.allowDirectDbLoad) {
    const err = new Error(
      'Direct database loading is disabled by server policy (ALLOW_DIRECT_DB_LOAD=false). Download the .sql file and execute it manually.'
    );
    err.statusCode = 403;
    err.code = 'DIRECT_DB_LOAD_DISABLED';
    throw err;
  }

  if (!secConfig.allowRemoteDbIntrospection && connConfig.dialect !== 'sqlite') {
    const err = new Error(
      'Remote database introspection is disabled by server policy (ALLOW_REMOTE_DB_INTROSPECTION=false). Upload a SQL DDL or JSON schema instead.'
    );
    err.statusCode = 403;
    err.code = 'REMOTE_DB_DISABLED';
    throw err;
  }

  if (secConfig.blockPrivateDbHosts && connConfig.dialect !== 'sqlite' && connConfig.host) {
    if (isPrivateOrLocalHost(connConfig.host)) {
      const err = new Error(
        `Connection to private or loopback host "${connConfig.host}" is blocked by server security policy (BLOCK_PRIVATE_DB_HOSTS=true).`
      );
      err.statusCode = 403;
      err.code = 'PRIVATE_HOST_BLOCKED';
      throw err;
    }
  }
}
