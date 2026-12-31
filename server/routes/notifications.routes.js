const express = require('express');
const { auth, adminAuth } = require('../middleware/auth.middleware');
const {
  getMine, markAllRead, markRead, deleteOne, sendToCustomers, getSentCampaigns, deleteCampaign,
} = require('../controllers/notification.controller');
const { sendLoginAlert } = require('../utils/login-alert');

const router = express.Router();

// ---- Customer notification feed (auth) ----
router.get('/mine', auth, getMine);
router.patch('/read', auth, markAllRead);
router.patch('/:id/read', auth, markRead);
router.delete('/:id', auth, deleteOne);

// ---- Admin: send to customers + sent log (dashboard admin token) ----
router.post('/admin/send', adminAuth, sendToCustomers);
router.get('/admin/sent', adminAuth, getSentCampaigns);
router.delete('/admin/sent/:id', adminAuth, deleteCampaign);

// POST /api/notifications/login-alert
// Admin-only: the server already alerts on dashboard login (see admin-login);
// this stays for manual re-sends and must not be an open email trigger.
router.post('/login-alert', adminAuth, async (req, res) => {
  const username = req.user?.username || (req.body || {}).username;
  if (!username) {
    return res.status(400).json({ success: false, message: 'username required' });
  }
  const result = await sendLoginAlert({
    username,
    ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress,
    userAgent: req.headers['user-agent'],
  });
  if (!result.ok) return res.status(result.status).json({ success: false, message: result.message });
  res.json({ success: true, id: result.id });
});

module.exports = router;
