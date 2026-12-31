require('dotenv').config();

// --- Fail fast: required secrets must be present, no hardcoded fallbacks ---
// ADMIN_API_KEY is optional now (legacy dashboard key); dashboard accounts come
// from ADMIN_ACCOUNTS and login is disabled, not fatal, when it is missing.
const REQUIRED_ENV = ['JWT_SECRET', 'MONGODB_URI'];
const missingEnv = REQUIRED_ENV.filter((k) => !process.env[k]);
if (missingEnv.length) {
  console.error(`[FATAL] Missing required environment variables: ${missingEnv.join(', ')}`);
  process.exit(1);
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const path = require('path');
const connectDB = require('./config/db');
const { siteMiddleware } = require('./middleware/site.middleware');
const productRoutes = require('./routes/product.routes');
const categoryRoutes = require('./routes/category.routes');
const brandRoutes = require('./routes/brand.routes');
const bannerRoutes = require('./routes/banner.routes');
const cartRoutes = require('./routes/cart.routes');
const favoriteRoutes = require('./routes/favorite.routes');
const authRoutes = require('./routes/auth.routes');
const governorateRoutes = require('./routes/governorate.routes');
const orderRoutes = require('./routes/order.routes');
const merchantRoutes = require('./routes/merchant.routes');
const settingsRoutes = require('./routes/settings.routes');
const priceComparisonRoutes = require('./routes/price-comparison.routes');
const expenseRoutes = require('./routes/expense.routes');
const wholesaleOfferRoutes = require('./routes/wholesale-offer.routes');
const notificationRoutes = require('./routes/notifications.routes');
const activityLogRoutes = require('./routes/activity-log.routes');
const externalWebsiteRoutes = require('./routes/external-website.routes');
const reviewRoutes = require('./routes/review.routes');
const storageRoutes = require('./routes/storage.routes');
const couponRoutes = require('./routes/coupon.routes');
const siteVisitRoutes = require('./routes/site-visit.routes');
const customerActivityRoutes = require('./routes/customer-activity.routes');

const app = express();
const PORT = process.env.PORT || 3000;

// Behind Render's proxy — needed for correct client IPs in rate limiting.
app.set('trust proxy', 1);

// --- Security headers (helmet) ---
// CSP is set manually below (frame-ancestors only); CORP must stay cross-origin
// so the storefront on another origin can load /uploads images.
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// --- Rate limiting ---
// The storefront reaches the API through a Vercel rewrite (some ISPs can't reach
// *.onrender.com), so req.ip is a shared Vercel egress IP. Vercel puts the real
// visitor IP in x-vercel-forwarded-for and drops client-supplied values.
const clientKey = (req) =>
  ipKeyGenerator(req.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() || req.ip);

// Strict limiter for auth (brute-force / OTP abuse protection).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  message: { error: 'عدد محاولات كثير، حاول مرة أخرى بعد قليل' },
});
// The header above can be forged by callers hitting Render directly, so also cap
// auth per connecting IP — high enough for the shared Vercel egress pool.
const authPeerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: false,
  legacyHeaders: false,
  message: { error: 'عدد محاولات كثير، حاول مرة أخرى بعد قليل' },
});
// Telemetry writes are high-frequency and must never consume the budget that
// keeps the storefront working — mobile carriers NAT many customers behind one IP.
const trackingLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  message: { message: 'too many events' },
});
// Broad limiter for the rest of the API.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientKey,
  // Use originalUrl: inside app.use('/api', ...) Express strips the mount point
  // from req.url/req.path, so req.path would be '/customer-activity'.
  skip: (req) => req.method === 'POST' && req.originalUrl.startsWith('/api/customer-activity'),
});

// --- Security HTTP Headers ---
app.use((_req, res, next) => {
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
  next();
});

// --- Middleware ---
const allowedOrigins = [
  process.env.CORS_ORIGIN,
  process.env.FRONTEND_URL,
  'https://kaf-egypt.vercel.app',
  'https://check-dashboard.vercel.app',
  'http://localhost:4200',
  'http://localhost:4000',
  'http://localhost:5200',
].filter(Boolean);

// Allow Vercel preview deployments of the dashboard/store (hash-based subdomains).
const allowedOriginPatterns = [
  /^https:\/\/check-dashboard[a-z0-9-]*\.vercel\.app$/,
  /^https:\/\/check-store[a-z0-9-]*\.vercel\.app$/,
];

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin) ||
        allowedOriginPatterns.some(re => re.test(origin))) {
      return cb(null, true);
    }
    console.warn('[CORS] Blocked origin:', origin);
    // Reject cleanly: no CORS headers are added (browser blocks) instead of
    // throwing, which would surface as a 500 via the error handler.
    return cb(null, false);
  },
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// Which storefront is calling (X-Site header) — defaults to 'kaf'.
app.use('/api', siteMiddleware);

// Apply rate limiters: strict on auth, broad on the rest of the API.
app.use('/api/auth', authPeerLimiter, authLimiter);
app.use('/api/customer-activity', (req, res, next) =>
  req.method === 'POST' ? trackingLimiter(req, res, next) : next());
app.use('/api', apiLimiter);

// --- Serve uploaded images statically ---
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// --- Root route ---
app.get('/', (_req, res) => {
  res.json({
    name: 'E-Commerce Product Server',
    status: 'running',
    endpoints: {
      'GET  /api/health': 'Health check',
      'GET  /api/products': 'List all products',
      'POST /api/products': 'Create product (multipart/form-data)',
      'GET  /api/products/:category/:slug': 'Get single product',
      'DELETE /api/products/:category/:slug': 'Delete product',
      'GET  /api/categories': 'List all categories',
      'POST /api/categories': 'Create category',
      'PUT  /api/categories/:id': 'Update category',
      'DELETE /api/categories/:id': 'Delete category',
      'GET  /api/brands': 'List all brands',
      'POST /api/brands': 'Create brand (multipart/form-data)',
      'PUT  /api/brands/:id': 'Update brand',
      'DELETE /api/brands/:id': 'Delete brand',
      'GET  /api/banners': 'List all banners',
      'POST /api/banners': 'Create banner (multipart/form-data)',
      'PUT  /api/banners/:id': 'Update banner',
      'DELETE /api/banners/:id': 'Delete banner',
      'GET  /api/cart/getcart': 'Get cart items',
      'POST /api/cart/addtocart': 'Add item to cart',
      'PUT  /api/cart/update': 'Update cart item quantity',
      'DELETE /api/cart/remove/:productId': 'Remove item from cart',
      'DELETE /api/cart/clear': 'Clear cart',
      'GET  /api/favorites/getfavorit': 'Get favorite products',
      'POST /api/favorites/addtofavorit': 'Add to favorites',
      'DELETE /api/favorites/remove/:productId': 'Remove from favorites',
      'DELETE /api/favorites/clear': 'Clear favorites',
      'POST /api/auth/register': 'Register new user',
      'POST /api/auth/login': 'Login with phone + password',
      'POST /api/auth/forgot-password': 'Request OTP for password reset',
      'POST /api/auth/reset-password': 'Reset password with OTP',
      'GET  /api/auth/users': 'List all registered users',
      'GET  /api/governorates': 'List all governorates with shipping costs',
      'GET  /api/governorates/:id/cities': 'List cities for a governorate',
      'GET  /api/orders': 'List all orders',
      'GET  /api/orders/:id': 'Get single order',
      'POST /api/orders': 'Create new order',
      'PUT  /api/orders/:id': 'Update order',
      'GET  /api/merchants': 'List all merchants',
      'GET  /api/merchants/:id': 'Get single merchant',
      'POST /api/merchants': 'Create merchant',
      'PUT  /api/merchants/:id': 'Update merchant',
      'DELETE /api/merchants/:id': 'Delete merchant',
      'GET  /api/settings': 'Get site settings',
      'PUT  /api/settings': 'Update site settings (multipart/form-data)',
      'GET  /api/price-comparisons': 'List all price comparisons',
      'POST /api/price-comparisons': 'Create price comparison',
      'PUT  /api/price-comparisons/:id': 'Update price comparison',
      'DELETE /api/price-comparisons/:id': 'Delete price comparison',
    },
  });
});

// --- API Routes ---
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/brands', brandRoutes);
app.use('/api/banners', bannerRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/governorates', governorateRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/merchants', merchantRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/price-comparisons', priceComparisonRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/wholesale-offers', wholesaleOfferRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/activity-logs', activityLogRoutes);
app.use('/api/external-websites', externalWebsiteRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/storage', storageRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/site-visits', siteVisitRoutes);
app.use('/api/customer-activity', customerActivityRoutes);

// --- Health check ---
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Error handling middleware ---
app.use((err, _req, res, _next) => {
  console.error('[ERROR]', err.message);
  const status = err.status || 500;
  res.status(status).json({ error: err.message || 'Internal server error.' });
});

// --- Seed governorates if collection is empty ---
async function seedGovernorates() {
  const Governorate = require('./models/Governorate');
  const count = await Governorate.countDocuments();
  if (count === 0) {
    const data = require('./data/governorates.json');
    await Governorate.insertMany(data);
    console.log(`  Seeded ${data.length} governorates`);
  }
}

// --- Start ---
// Bind the port immediately so the platform (Render) sees a healthy service
// and the health check responds even while the DB is still connecting.
app.listen(PORT, () => {
  console.log(`\n  Product Server running at http://localhost:${PORT}`);
  console.log(`  Uploads dir: ${path.join(__dirname, 'uploads')}\n`);
});

// Connect to the DB in the background; never let a DB failure stop the server.
connectDB()
  // Replace the old per-code coupon-usage indexes with the per-issue ones.
  .then(() => require('./models/CouponUsage').syncIndexes()
    .catch((err) => console.error('  CouponUsage index sync error:', err.message)))
  .then(() => seedGovernorates())
  .catch((err) => console.error('  Startup DB/seed error:', err.message));
