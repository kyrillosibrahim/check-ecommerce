// Dashboard accounts live in the ADMIN_ACCOUNTS env var (JSON array), never in
// the dashboard bundle. Generate an entry with: node scripts/hash-admin-password.js
//
// [{ "username": "admin", "passwordHash": "$2b$12$...", "isOwner": true,
//    "sessionHours": 720, "persistent": true, "alertOnLogin": false }]

let cached = null;

/** Parsed, validated accounts. Invalid entries are dropped with a log line. */
function getAdminAccounts() {
  if (cached) return cached;
  let list = [];
  try {
    list = JSON.parse(process.env.ADMIN_ACCOUNTS || '[]');
  } catch (err) {
    console.error('[admin-accounts] ADMIN_ACCOUNTS is not valid JSON:', err.message);
  }
  cached = (Array.isArray(list) ? list : [])
    .filter(a => a && typeof a.username === 'string' && typeof a.passwordHash === 'string' && a.passwordHash.startsWith('$2'))
    .map(a => ({
      username: a.username.trim().toLowerCase(),
      passwordHash: a.passwordHash,
      isOwner: !!a.isOwner,
      sessionHours: Math.min(Math.max(Number(a.sessionHours) || 12, 1), 24 * 90),
      persistent: !!a.persistent,
      alertOnLogin: !!a.alertOnLogin,
    }));
  if (!cached.length) console.warn('[admin-accounts] no valid ADMIN_ACCOUNTS — dashboard login is disabled.');
  return cached;
}

function findAdminAccount(username) {
  const name = String(username || '').trim().toLowerCase();
  return getAdminAccounts().find(a => a.username === name) || null;
}

/** Short fingerprint of the password hash: changing a password revokes its old tokens. */
function passwordVersion(account) {
  return account.passwordHash.slice(-10);
}

module.exports = { getAdminAccounts, findAdminAccount, passwordVersion };
