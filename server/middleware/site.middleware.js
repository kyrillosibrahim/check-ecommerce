// Storefronts sharing this API. Docs saved before multi-site have no `site`
// field and belong to 'kaf', so every kaf query must also match a missing field.
const SITES = ['kaf', 'perfume'];

/** Display names used in owner-facing messages (order alerts). */
const SITE_NAMES = { kaf: 'كاف', perfume: 'كاف عطور' };

/**
 * Sets req.site from the X-Site header. Unknown/missing values fall back to
 * 'kaf' so existing clients keep working unchanged.
 */
function siteMiddleware(req, res, next) {
  const site = String(req.get('x-site') || '').trim().toLowerCase();
  req.site = SITES.includes(site) ? site : 'kaf';
  // Responses differ per site, so shared caches must key on the header.
  res.vary('X-Site');
  next();
}

/** Mongo filter for one site; null also matches legacy docs with no field. */
function siteFilter(site) {
  return site === 'kaf' ? { site: { $in: ['kaf', null] } } : { site };
}

/**
 * Filter for admin lists taking an optional ?site= param: a known site narrows
 * the list, anything else (missing included) returns every site's docs.
 */
function resolveSiteQuery(value) {
  return SITES.includes(value) ? siteFilter(value) : {};
}

module.exports = { SITES, SITE_NAMES, siteMiddleware, siteFilter, resolveSiteQuery };
