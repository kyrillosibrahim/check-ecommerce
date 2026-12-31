const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getAdminAccounts, findAdminAccount, passwordVersion } = require('../utils/admin-accounts');
const { sendLoginAlert } = require('../utils/login-alert');

const JWT_SECRET = process.env.JWT_SECRET;
// Compared against when the username is unknown, so the response time does not
// reveal which usernames exist.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

/** Token + the session details the dashboard needs to store it. */
function buildSession(account) {
  const token = jwt.sign(
    {
      id: `admin:${account.username}`,
      username: account.username,
      role: 'admin',
      isOwner: account.isOwner,
      pv: passwordVersion(account),
    },
    JWT_SECRET,
    { expiresIn: `${account.sessionHours}h` }
  );
  return {
    token,
    username: account.username,
    isOwner: account.isOwner,
    persistent: account.persistent,
    expiresAt: new Date(Date.now() + account.sessionHours * 60 * 60 * 1000).toISOString(),
  };
}

// POST /api/auth/admin-login — dashboard sign-in, checked server-side.
async function adminLogin(req, res, next) {
  try {
    if (!getAdminAccounts().length) {
      return res.status(503).json({ error: 'دخول لوحة التحكم غير مُعدّ على السيرفر' });
    }
    const { username = '', password = '' } = req.body || {};
    const account = findAdminAccount(username);
    const ok = await bcrypt.compare(String(password).trim(), account ? account.passwordHash : DUMMY_HASH);
    if (!account || !ok) {
      return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    if (account.alertOnLogin) {
      // Fire and forget: a mail outage must not block the login.
      sendLoginAlert({
        username: account.username,
        ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress,
        userAgent: req.headers['user-agent'],
      });
    }

    res.json(buildSession(account));
  } catch (err) { next(err); }
}

// POST /api/auth/admin-refresh — slides a valid dashboard session forward.
function adminRefresh(req, res) {
  const account = req.user?.username ? findAdminAccount(req.user.username) : null;
  if (!account) return res.status(401).json({ error: 'انتهت صلاحية الجلسة، سجّل الدخول من جديد' });
  res.json(buildSession(account));
}

module.exports = { adminLogin, adminRefresh };
