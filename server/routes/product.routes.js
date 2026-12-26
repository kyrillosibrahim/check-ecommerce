const express = require('express');
const multer = require('multer');
const path = require('path');
const {
  createProduct,
  getAllProducts,
  getProduct,
  getProductById,
  getProductsByIds,
  deleteProduct,
  updatePrices,
} = require('../controllers/product.controller');
const rateLimit = require('express-rate-limit');
const { adminAuth, optionalAuth } = require('../middleware/auth.middleware');
const { analyzeSupplierText } = require('../utils/ai-products');

const router = express.Router();

// --- Multer config: store uploads temporarily in /temp ---
const storage = multer.diskStorage({
  destination: path.join(__dirname, '..', 'temp'),
  filename: (_req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e6);
    const ext = path.extname(file.originalname) || '.webp';
    cb(null, `${unique}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024,   // 10 MB per file
    fieldSize: 10 * 1024 * 1024,  // 10 MB per text field (offers JSON with base64 images)
  },
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(jpg|jpeg|png|gif|webp|svg|avif)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed.'));
    }
  },
});

// «تحديث المنتجات»: each call sends the whole catalog to Gemini (free tier), so cap usage.
const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'تم تجاوز عدد مرات التحليل المسموح بها خلال الساعة' },
});

async function analyzeText(req, res, next) {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const merchant = typeof req.body?.merchant === 'string' ? req.body.merchant.trim() : '';
    if (!text) return res.status(400).json({ error: 'النص مطلوب' });
    if (text.length > 20000) return res.status(400).json({ error: 'النص أطول من 20,000 حرف' });
    res.json(await analyzeSupplierText({ text, merchant }));
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
}

// --- Routes ---
router.post('/', adminAuth, upload.any(), createProduct);
router.get('/', optionalAuth, getAllProducts);
router.get('/getoneproduct/:id', optionalAuth, getProductById);
router.post('/by-ids', getProductsByIds);
router.patch('/prices', adminAuth, updatePrices);
router.post('/ai/analyze', adminAuth, aiLimiter, analyzeText);
router.get('/:category/:slug', optionalAuth, getProduct);
router.delete('/:category/:slug', adminAuth, deleteProduct);

module.exports = router;
