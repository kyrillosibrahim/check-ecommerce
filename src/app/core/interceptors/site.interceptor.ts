import { HttpInterceptorFn } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { store } from '../../../environments/store';

const API_PREFIX = `${environment.baseUrl}/api/`;

/** Tells the backend which storefront is calling, so settings/banners/coupons/orders are scoped to it. */
export const siteInterceptor: HttpInterceptorFn = (req, next) => {
  // Only our own API — never leak the header to third-party URLs.
  if (req.url.startsWith(API_PREFIX)) {
    req = req.clone({
      setHeaders: { 'X-Site': store.id },
    });
  }

  return next(req);
};
