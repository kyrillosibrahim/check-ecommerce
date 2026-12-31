const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { findAdminAccount, passwordVersion } = require('../utils/admin-accounts');

// Secrets must come from the environment — no hardcoded fallbacks. server.js
// validates their presence at startup (fail-fast) before any route is mounted.
const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Verifies the JWT from the Authorization header and attaches the decoded
 * payload to req.user = { id, phone, role }. Returns 401 when missing/invalid.
 */
function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) return res.status(401).json({ error: 'يجب تسجيل الدخول' });

    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = { id: decoded.id, phone: decoded.phone, role: decoded.role };
    next();
  } catch {
    return res.status(401).json({ error: 'انتهت صلاحية الجلسة، سجّل الدخول من جديد' });
  }
}

/**
 * Sets req.user when a valid token is present, but never rejects the request.
 * Used on public endpoints that want to personalize when the user is known.
 */
function optionalAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (token) {
      const decoded = jwt.verify(token, JWT_SECRET);
      req.user = { id: decoded.id, phone: decoded.phone, role: decoded.role };
    }
  } catch {
    /* ignore invalid token for optional auth */
  }
  next();
}

// Legacy shared key, accepted only while ADMIN_API_KEY is set. It shipped inside
// the old dashboard bundle, so unset it on the host once the token-based
// dashboard is live — that switches the key off.
const ADMIN_API_KEY = process.env.ADMIN_API_KEY || '';

function isLegacyAdminKey(key) {
  if (!ADMIN_API_KEY || typeof key !== 'string') return false;
  const a = Buffer.from(key);
  const b = Buffer.from(ADMIN_API_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Authorizes admin-only endpoints: a dashboard token from /api/auth/admin-login,
 * or a customer JWT with role === 'admin'.
 */
function adminAuth(req, res, next) {
  if (isAdminRequest(req)) return next();
  return res.status(403).json({ error: 'صلاحيات الإدارة مطلوبة' });
}

/**
 * True when the request carries an admin JWT (or the legacy `x-admin-key`).
 * Never rejects — public endpoints use it to decide what an admin may see.
 */
function isAdminRequest(req) {
  if (isLegacyAdminKey(req.headers['x-admin-key'])) return true;
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (token) {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded.role === 'admin') {
        if (decoded.username) {
          // Dashboard token: the account must still exist with the same password.
          const account = findAdminAccount(decoded.username);
          if (!account || decoded.pv !== passwordVersion(account)) return false;
        }
        req.user = { id: decoded.id, phone: decoded.phone, role: decoded.role, username: decoded.username, isOwner: !!decoded.isOwner };
        return true;
      }
    }
  } catch {
    /* not an admin */
  }
  return false;
}

module.exports = auth;
module.exports.auth = auth;
module.exports.optionalAuth = optionalAuth;
module.exports.adminAuth = adminAuth;
module.exports.isAdminRequest = isAdminRequest;
