const { generateSlug } = require('../utils/slug.util');
const { uploadFile, deleteFile } = require('../utils/cloudinary.util');
const Product = require('../models/Product');
const { getPinnedBrandNames } = require('./brand.controller');
const { PUBLIC_FILTER, visibilityFilter } = require('../utils/product-visibility');
const { isAdminRequest } = require('../middleware/auth.middleware');
const { cacheDel } = require('../utils/cache.util');

const CACHE_HOME_PRODUCTS = 'settings:home-products';

/** Same derivation createProduct has always used for the stored percentages. */
function derivePricing(wholesale, original, discounted) {
  return {
    discountPercentage: original > 0 ? Math.round(((original - discounted) / original) * 100) : 0,
    merchantProfitPercentage: wholesale > 0 ? Math.round(((discounted - wholesale) / wholesale) * 100) : 0,
  };
}

/** Admin responses may include hidden drafts — keep them out of shared caches. */
function markPrivateIfAdmin(req, res) {
  if (isAdminRequest(req)) res.set('Cache-Control', 'private, no-store');
}

async function uploadImages(files, folder) {
  if (!files || files.length === 0) return [];
  const urls = [];
  for (const file of files) {
    const url = await uploadFile(file.path, folder);
    urls.push(url);
  }
  return urls;
}

function fixImagePaths(product) {
  const cat = product.categoryFolder;
  const slug = product.slug;
  if (!cat || !slug) {
    const obj = product.toObject ? product.toObject() : { ...product };
    if (obj._id) delete obj._id;
    if (obj.__v !== undefined) delete obj.__v;
    return obj;
  }
  const fixPaths = (arr) => arr ? arr.map(p => p.startsWith('http') || p.startsWith(cat) ? p : cat + '/' + slug + '/' + p) : [];
  const obj = product.toObject ? product.toObject() : { ...product };
  obj.mainImages = fixPaths(obj.mainImages);
  obj.swiperImages = fixPaths(obj.swiperImages);
  obj.normalImages = fixPaths(obj.normalImages);
  if (obj.images) obj.images = fixPaths(obj.images);
  if (obj._id) delete obj._id;
  if (obj.__v !== undefined) delete obj.__v;
  return obj;
}

// Fisher-Yates driven by mulberry32, so the same seed always yields the same order.
function seededShuffle(items, seed) {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function createProduct(req, res, next) {
  try {
    const body = req.body;
    const productName = body.productName || body.title;
    const category = body.category;
    if (!productName || !category) return res.status(400).json({ error: 'productName and category are required.' });

    const slug = body.slug || generateSlug(productName);
    if (!slug) return res.status(400).json({ error: 'Could not generate a valid slug from productName.' });

    const categorySlug = body.categoryFolder || generateSlug(category);
    const cloudFolder = `products/${categorySlug}/${slug}`;

    const existing = await Product.findOne({ id: body.id || (categorySlug + '-' + slug) });
    if (existing) {
      if (req.query.overwrite === 'true') {
        const old = existing.toObject();
        const allImages = [...(old.mainImages || []), ...(old.swiperImages || []), ...(old.normalImages || [])];
        await Promise.all(allImages.map(url => deleteFile(url).catch(() => {})));
        await Product.deleteOne({ id: old.id });
      } else {
        return res.status(409).json({ error: 'Product "' + productName + '" already exists.', slug, category: categorySlug });
      }
    }

    const filesArr = Array.isArray(req.files) ? req.files : [];
    const files = filesArr.reduce((acc, f) => { (acc[f.fieldname] = acc[f.fieldname] || []).push(f); return acc; }, {});
    const mainImages = await uploadImages(files.mainImages, `${cloudFolder}/main`);
    const swiperImages = await uploadImages(files.swiperImages, `${cloudFolder}/swiper`);
    const normalImages = await uploadImages(files.normalImages, `${cloudFolder}/normal`);

    const wholesale = parseFloat(body.wholesalePrice) || 0;
    const original = parseFloat(body.originalPrice) || parseFloat(body.price) || 0;
    const discounted = parseFloat(body.discountedPrice) || 0;
    const { discountPercentage, merchantProfitPercentage } = derivePricing(wholesale, original, discounted);

    const parseSafe = (val) => { if (!val) return undefined; try { return JSON.parse(val); } catch { return val; } };

    const productData = {
      id: body.id || (categorySlug + '-' + slug),
      slug,
      categoryFolder: categorySlug,
      title: productName,
      titleAr: body.titleAr || '',
      description: body.description || '',
      descriptionAr: body.descriptionAr || '',
      descriptionHtml: body.descriptionHtml || '',
      descriptionHtmlAr: body.descriptionHtmlAr || '',
      category,
      categoryId: parseInt(body.categoryId) || 0,
      subcategory: body.subcategory || '',
      brand: body.brand || '',
      merchant: body.merchant || '',
      wholesalePrice: wholesale,
      originalPrice: original,
      discountedPrice: discounted,
      discountPercentage,
      merchantProfitPercentage,
      price: parseFloat(body.price) || original,
      stock: parseInt(body.stock) || 0,
      rating: parseFloat(body.rating) || 0,
      ratingsCount: parseInt(body.ratingsCount) || 0,
      isFeatured: body.isFeatured === 'true' || body.isFeatured === true,
      comingSoon: body.comingSoon === 'true' || body.comingSoon === true,
      isWholesaleOffer: body.isWholesaleOffer === 'true' || body.isWholesaleOffer === true,
      tags: parseSafe(body.tags) || [],
      filterTags: parseSafe(body.filterTags) || [],
      productForm: parseSafe(body.productForm) || null,
      faq: (parseSafe(body.faq) || []).map(f => ({ q: f.q || f.qAr || '', a: f.a || f.aAr || '', qAr: f.qAr || f.q || '', aAr: f.aAr || f.a || '' })),
      offers: parseSafe(body.offers) || [],
      comparisonSites: parseSafe(body.comparisonSites) || [],
      mainImages,
      swiperImages,
      normalImages,
      createdAt: new Date().toISOString(),
    };

    // Stays hidden until it has a main image. A dashboard edit without an image keeps an
    // existing draft hidden; adding an image publishes it.
    const draftFlag = body.awaitingImage;
    const draftRequested = draftFlag === true || draftFlag === 'true';
    const draftOff = draftFlag === false || draftFlag === 'false';
    productData.awaitingImage = mainImages.length === 0 && !draftOff && (draftRequested || !!(existing && existing.awaitingImage));

    if (body.hasVariants === 'true') {
      const variantMeta = parseSafe(body.variants) || [];
      const variants = await Promise.all(variantMeta.map(async (v, i) => {
        const vMain = await uploadImages(files[`variant_${i}_mainImages`], `${cloudFolder}/variants/${i}/main`);
        const vNormal = await uploadImages(files[`variant_${i}_normalImages`], `${cloudFolder}/variants/${i}/normal`);
        return { ...v, mainImages: vMain, normalImages: vNormal };
      }));
      productData.hasVariants = true;
      productData.variantOptionType = body.variantOptionType || '';
      productData.variantOptionTypeAr = body.variantOptionTypeAr || '';
      productData.baseVariantNameAr = body.baseVariantNameAr || '';
      if (body.baseColorHex) productData.baseColorHex = body.baseColorHex;
      productData.variants = variants;
    }

    const saved = await Product.create(productData);
    cacheDel(CACHE_HOME_PRODUCTS);
    const obj = saved.toObject(); delete obj._id; delete obj.__v;
    return res.status(201).json({ message: 'Product created successfully.', product: obj, folder: cloudFolder });
  } catch (err) { next(err); }
}

async function getAllProducts(req, res, next) {
  try {
    const { category, subcategory, search, brand, merchant, featured, limit, filterTags: filterTagsParam, hasDiscount, page, sort, seed } = req.query;
    const query = {};
    if (category) query.$or = [{ category }, { categoryFolder: category }];
    if (subcategory) query.subcategory = subcategory;
    if (brand) query.brand = brand;
    if (merchant) query.merchant = merchant;
    if (featured === 'true') query.isFeatured = true;
    if (hasDiscount === 'true') query.discountPercentage = { $gt: 0 };
    if (filterTagsParam) { const tags = filterTagsParam.split(','); query.filterTags = { $in: tags }; }
    // Exclude any legacy products that were saved with isWholesaleOffer:true before
    // wholesale offers got moved to their own collection.
    query.$and = (query.$and || []).concat([{ $or: [{ isWholesaleOffer: { $ne: true } }, { isWholesaleOffer: { $exists: false } }] }]);
    if (search) {
      const term = search.toLowerCase();
      // Append — replacing $and used to drop the wholesale-offer exclusion above.
      query.$and = [...(query.$and || []), { $or: [{ title: { $regex: search, $options: 'i' } }, { titleAr: { $regex: search, $options: 'i' } }, { brand: { $regex: search, $options: 'i' } }, { tags: { $elemMatch: { $regex: term, $options: 'i' } } }, { category: { $regex: search, $options: 'i' } }] }];
    }
    Object.assign(query, visibilityFilter(req));
    // Dashboard filter: only the products still waiting for an image.
    if (req.query.awaitingImage === 'true' && isAdminRequest(req)) query.awaitingImage = true;
    markPrivateIfAdmin(req, res);

    // Optional sort (offers page leads with the biggest discounts). Defaults to newest.
    const sortMap = {
      'discount-high': { discountPercentage: -1, createdAt: -1 },
      'discount-low': { discountPercentage: 1, createdAt: -1 },
      'price-low': { price: 1, createdAt: -1 },
      'price-high': { price: -1, createdAt: -1 },
    };
    const sortSpec = sortMap[sort] || { createdAt: -1, _id: -1 };
    const isProfitSort = sort === 'profit-high' || sort === 'profit-low';

    // Cart flags resolve for authenticated users and guest browsers. Favorite
    // flags remain limited to authenticated users (optionalAuth populates req.user).
    let cartMap = new Map();
    let favSet = new Set();
    const { readCart, cartOwner } = require('./cart.controller');
    const owner = cartOwner(req);
    if (owner) {
      const { readFavorites } = require('./favorite.controller');
      const [cart, favIds] = await Promise.all([readCart(owner), req.user && req.user.id ? readFavorites(req.user.id) : []]);
      cartMap = new Map(cart.map(c => [c.productId, c.quantity]));
      favSet = new Set(favIds);
    }
    const enrich = (obj) => {
      const qty = cartMap.get(obj.id);
      obj.inCart = !!qty; obj.cartQuantity = qty || 0; obj.inFavorite = favSet.has(obj.id);
      return obj;
    };

    // Profit (EGP) is computed, so it can't be sorted/paginated at the DB level.
    // Only this branch loads the full matching set; everything else paginates in DB.
    if (isProfitSort) {
      const docs = await Product.find(query, { __v: 0 }).lean();
      let result = docs.map(p => enrich(fixImagePaths(p)));
      const profitOf = p => {
        const w = p.wholesalePrice || 0;
        const s = p.discountedPrice || p.price || 0;
        return w > 0 ? s - w : 0;
      };
      result.sort((a, b) => sort === 'profit-high' ? profitOf(b) - profitOf(a) : profitOf(a) - profitOf(b));
      const total = result.length;
      if (page && limit) {
        const pageNum = parseInt(page, 10) || 1; const limitNum = parseInt(limit, 10) || 36;
        result = result.slice((pageNum - 1) * limitNum, pageNum * limitNum);
        return res.json({ products: result, total });
      }
      if (limit) { const max = parseInt(limit, 10); if (!isNaN(max) && max > 0) result = result.slice(0, max); }
      return res.json(result);
    }

    // Main category pages mix all their subcategories in a shuffled order. The client sends one
    // seed per visit, so every infinite-scroll page slices the same order: no repeats, no gaps.
    if (sort === 'random') {
      const pinnedSet = new Set(category || subcategory ? await getPinnedBrandNames() : []);
      const refs = await Product.find(query, { _id: 1, brand: 1 }).sort({ _id: 1 }).lean();
      const shuffled = seededShuffle(refs, parseInt(seed, 10) || 1);
      // Pinned brands (brand management → «يظهر أولًا») still lead; each group is shuffled on its own.
      const ordered = [...shuffled.filter(r => pinnedSet.has(r.brand)), ...shuffled.filter(r => !pinnedSet.has(r.brand))];
      const max = parseInt(limit, 10);
      let slice = !isNaN(max) && max > 0 ? ordered.slice(0, max) : ordered;
      if (page && limit) {
        const pageNum = parseInt(page, 10) || 1; const limitNum = parseInt(limit, 10) || 36;
        slice = ordered.slice((pageNum - 1) * limitNum, pageNum * limitNum);
      }
      const docs = await Product.find({ _id: { $in: slice.map(r => r._id) } }, { __v: 0 }).lean();
      const byId = new Map(docs.map(d => [String(d._id), d]));
      const result = slice.map(r => byId.get(String(r._id))).filter(Boolean).map(p => enrich(fixImagePaths(p)));
      return page && limit ? res.json({ products: result, total: ordered.length }) : res.json(result);
    }

    // Category/subcategory pages without an explicit sort list pinned brands' products first
    // (brand management → «يظهر أولًا»); that needs a computed sort key, hence the aggregation.
    const pinned = !sort && (category || subcategory) ? await getPinnedBrandNames() : [];
    const findDocs = (skip, max) => {
      if (!pinned.length) {
        let q = Product.find(query, { __v: 0 }).sort(sortSpec);
        if (skip) q = q.skip(skip);
        if (max) q = q.limit(max);
        return q.lean();
      }
      return Product.aggregate([
        { $match: query },
        { $addFields: { _pin: { $cond: [{ $in: ['$brand', pinned] }, 1, 0] } } },
        { $sort: { _pin: -1, createdAt: -1, _id: -1 } },
        ...(skip ? [{ $skip: skip }] : []),
        ...(max ? [{ $limit: max }] : []),
        { $project: { _pin: 0, __v: 0 } },
      ]);
    };

    // Paginated path — skip/limit + count at the DB level (no full-collection load).
    if (page && limit) {
      const pageNum = parseInt(page, 10) || 1; const limitNum = parseInt(limit, 10) || 36;
      const [docs, total] = await Promise.all([
        findDocs((pageNum - 1) * limitNum, limitNum),
        Product.countDocuments(query),
      ]);
      return res.json({ products: docs.map(p => enrich(fixImagePaths(p))), total });
    }

    // Unpaginated list (optionally capped by ?limit).
    const max = parseInt(limit, 10);
    const docs = await findDocs(0, !isNaN(max) && max > 0 ? max : 0);
    return res.json(docs.map(p => enrich(fixImagePaths(p))));
  } catch (err) { next(err); }
}

async function getProduct(req, res, next) {
  try {
    const { category, slug } = req.params;
    const product = await Product.findOne({ slug, $or: [{ category }, { categoryFolder: category }], ...visibilityFilter(req) }, { __v: 0 }).lean();
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    markPrivateIfAdmin(req, res);
    res.json(fixImagePaths(product));
  } catch (err) { next(err); }
}

async function getProductById(req, res, next) {
  try {
    const product = await Product.findOne({ id: req.params.id, ...visibilityFilter(req) }, { __v: 0 }).lean();
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    markPrivateIfAdmin(req, res);
    const obj = fixImagePaths(product);

    const related = await Product.find({ categoryFolder: product.categoryFolder, id: { $ne: product.id }, ...PUBLIC_FILTER }, { __v: 0 }).limit(4).lean();
    obj.relatedProducts = related.map(fixImagePaths);

    // Cart flags resolve for users and guest browsers; favorites require a user.
    obj.inCart = false; obj.cartQuantity = 0; obj.inFavorite = false;
    const { readCart, cartOwner } = require('./cart.controller');
    const owner = cartOwner(req);
    if (owner) {
      const { readFavorites } = require('./favorite.controller');
      const [cart, favIds] = await Promise.all([readCart(owner), req.user && req.user.id ? readFavorites(req.user.id) : []]);
      const cartEntry = cart.find(c => c.productId === product.id);
      obj.inCart = !!cartEntry; obj.cartQuantity = cartEntry ? cartEntry.quantity : 0;
      obj.inFavorite = favIds.includes(product.id);
    }

    res.json(obj);
  } catch (err) { next(err); }
}

async function getProductsByIds(req, res, next) {
  try {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) return res.json([]);
    const products = await Product.find({ id: { $in: ids }, ...visibilityFilter(req) }, { __v: 0 });
    markPrivateIfAdmin(req, res);
    const map = new Map(products.map(p => [p.id, fixImagePaths(p)]));
    const seen = new Set();
    const result = [];
    for (const id of ids) { if (map.has(id) && !seen.has(id)) { result.push(map.get(id)); seen.add(id); } }
    res.json(result);
  } catch (err) { next(err); }
}

async function deleteProduct(req, res, next) {
  try {
    const { category, slug } = req.params;
    const product = await Product.findOneAndDelete({ slug, $or: [{ category }, { categoryFolder: category }] });
    if (!product) return res.status(404).json({ error: 'Product not found.' });
    const allImages = [...(product.mainImages || []), ...(product.swiperImages || []), ...(product.normalImages || [])];
    Promise.all(allImages.map(url => deleteFile(url).catch(() => {}))).catch(() => {});
    res.json({ message: 'Product "' + slug + '" deleted successfully.' });
  } catch (err) { next(err); }
}

/**
 * Price-only bulk update from the «تحديث المنتجات» page. Never touches images — unlike
 * POST ?overwrite=true, which deletes and recreates the product.
 * Body: { updates: [{ id, variantIndex?, wholesalePrice, originalPrice, discountedPrice }] }
 */
async function updatePrices(req, res, next) {
  try {
    const updates = Array.isArray(req.body && req.body.updates) ? req.body.updates : null;
    if (!updates || updates.length === 0 || updates.length > 500) {
      return res.status(400).json({ error: 'updates must be an array of 1 to 500 items.' });
    }

    const ops = [];
    const invalid = [];
    updates.forEach((u, index) => {
      const id = typeof u?.id === 'string' ? u.id.trim() : '';
      const wholesale = Number(u?.wholesalePrice);
      const original = Number(u?.originalPrice);
      const discounted = Number(u?.discountedPrice);
      let error = '';
      if (!id) error = 'id is required';
      else if (![wholesale, original, discounted].every(Number.isFinite)) error = 'prices must be numbers';
      else if (wholesale < 0) error = 'wholesalePrice must be >= 0';
      else if (original <= 0) error = 'originalPrice must be > 0';
      else if (discounted <= 0 || discounted > original) error = 'discountedPrice must be > 0 and <= originalPrice';
      const hasVariant = u?.variantIndex !== undefined && u?.variantIndex !== null;
      const vi = Number(u?.variantIndex);
      if (!error && hasVariant && !(Number.isInteger(vi) && vi >= 0)) error = 'variantIndex must be an integer >= 0';
      if (error) { invalid.push({ index, id, error }); return; }

      if (hasVariant) {
        const base = `variants.${vi}`;
        ops.push({ updateOne: {
          filter: { id, [base]: { $exists: true } },
          update: { $set: { [`${base}.wholesalePrice`]: wholesale, [`${base}.originalPrice`]: original, [`${base}.discountedPrice`]: discounted } },
        } });
      } else {
        ops.push({ updateOne: {
          filter: { id },
          update: { $set: { wholesalePrice: wholesale, originalPrice: original, discountedPrice: discounted, price: original, ...derivePricing(wholesale, original, discounted) } },
        } });
      }
    });

    let matched = 0;
    let updated = 0;
    if (ops.length) {
      const result = await Product.bulkWrite(ops, { ordered: false });
      matched = result.matchedCount || 0;
      updated = result.modifiedCount || 0;
      cacheDel(CACHE_HOME_PRODUCTS);
    }
    res.json({ updated, matched, invalid });
  } catch (err) { next(err); }
}

module.exports = { createProduct, getAllProducts, getProduct, getProductById, getProductsByIds, deleteProduct, updatePrices };
