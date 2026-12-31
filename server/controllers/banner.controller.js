const { uploadFile, deleteFile } = require('../utils/cloudinary.util');
const Banner = require('../models/Banner');
const { cacheGet, cacheSet, cacheClear, MIN } = require('../utils/cache.util');
const { siteFilter } = require('../middleware/site.middleware');

// Per-site list cache; writes clear every site since lookups are by global id.
const CACHE_PREFIX = 'banners:';

async function getNextId() { const last = await Banner.findOne({}, { id: 1 }).sort({ id: -1 }); return last ? last.id + 1 : 1; }
async function getNextOrder() { const last = await Banner.findOne({}, { order: 1 }).sort({ order: -1 }); return last ? (last.order || 0) + 1 : 0; }

async function getAllBanners(req, res, next) {
  try {
    const cacheKey = `${CACHE_PREFIX}${req.site}`;
    const cached = cacheGet(cacheKey);
    if (cached) return res.json(cached);

    const banners = await Banner.find(siteFilter(req.site), { _id: 0, __v: 0 }).sort({ order: 1, id: 1 }).lean();
    cacheSet(cacheKey, banners, 15 * MIN);
    res.json(banners);
  } catch (err) { next(err); }
}

async function createBanner(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ error: 'Banner image is required.' });
    const link = (req.body.link || '').trim();
    const page = (req.body.page || 'home').trim();
    const imageUrl = await uploadFile(req.file.path, 'banners');
    const newBanner = await Banner.create({ id: await getNextId(), image: imageUrl, link, page, order: await getNextOrder(), site: req.site });
    cacheClear(CACHE_PREFIX);
    const obj = newBanner.toObject(); delete obj._id; delete obj.__v;
    res.status(201).json(obj);
  } catch (err) { next(err); }
}

async function updateBanner(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    const banner = await Banner.findOne({ id });
    if (!banner) return res.status(404).json({ error: 'Banner not found.' });
    if (req.body.link !== undefined) banner.link = req.body.link.trim();
    if (req.body.page !== undefined) banner.page = req.body.page.trim();
    if (req.file) {
      await deleteFile(banner.image).catch(() => {});
      banner.image = await uploadFile(req.file.path, 'banners');
    }
    await banner.save();
    cacheClear(CACHE_PREFIX);
    const obj = banner.toObject(); delete obj._id; delete obj.__v;
    res.json(obj);
  } catch (err) { next(err); }
}

async function deleteBanner(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    const banner = await Banner.findOneAndDelete({ id });
    if (!banner) return res.status(404).json({ error: 'Banner not found.' });
    await deleteFile(banner.image).catch(() => {});
    cacheClear(CACHE_PREFIX);
    res.json({ message: 'Banner deleted successfully.' });
  } catch (err) { next(err); }
}

async function reorderBanners(req, res, next) {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids)) return res.status(400).json({ error: 'ids array is required.' });
    await Promise.all(ids.map((id, index) => Banner.updateOne({ id: Number(id) }, { $set: { order: index } })));
    cacheClear(CACHE_PREFIX);
    res.json({ message: 'Banners reordered.' });
  } catch (err) { next(err); }
}

module.exports = { getAllBanners, createBanner, updateBanner, deleteBanner, reorderBanners };
