const { isAdminRequest } = require('../middleware/auth.middleware');

// Products saved with awaitingImage:true (added from the dashboard without an image) stay
// hidden from the storefront until an image is added. Every PUBLIC product query must
// apply one of these; admin/system queries (dashboard edit, delete, scripts) must not.
const PUBLIC_FILTER = { awaitingImage: { $ne: true } };

/** `{}` for dashboard/admin requests (they see drafts), the public filter otherwise. */
function visibilityFilter(req) {
  return isAdminRequest(req) ? {} : { ...PUBLIC_FILTER };
}

module.exports = { PUBLIC_FILTER, visibilityFilter };
