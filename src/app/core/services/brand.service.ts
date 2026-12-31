import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, catchError, combineLatest, of, shareReplay, tap, map } from 'rxjs';
import { IBrand } from '../models/brand.model';
import { API_CONFIG } from '../config/api.config';
import { withLocalCache } from '../utils/local-cache.util';
import { ProductService } from './product.service';
import { store } from '../../../environments/store';

const SERVER_URL = API_CONFIG.baseUrl;

const mapBrand = (b: any): IBrand => ({
  ...b,
  image: b.image ? (b.image.startsWith('http') ? b.image : `${SERVER_URL}/uploads/${b.image}`) : ''
});

@Injectable({ providedIn: 'root' })
export class BrandService {
  private http = inject(HttpClient);
  private platformId = inject(PLATFORM_ID);
  private productService = inject(ProductService);
  private brandsSubject = new BehaviorSubject<IBrand[]>([]);
  private allBrands$?: Observable<IBrand[]>;

  private featuredBrands$ = withLocalCache(
    'kaf:featured-brands',
    this.http.get<IBrand[]>(`${SERVER_URL}/api/settings/featured-brands`).pipe(
      map(brands => brands.map(mapBrand)),
      // The backend falls back to every brand when none are picked for this store.
      brands$ => this.inScope(brands$),
      catchError(() => of([] as IBrand[])),
      shareReplay(1)
    ),
    this.platformId
  );

  brands$ = this.brandsSubject.asObservable();

  getAll(): Observable<IBrand[]> {
    if (!this.allBrands$) {
      const brands$ = this.http.get<IBrand[]>(`${SERVER_URL}/api/brands`).pipe(
        map(brands => brands.map(mapBrand))
      );
      this.allBrands$ = this.inScope(brands$).pipe(
        tap(brands => this.brandsSubject.next(brands)),
        shareReplay(1)
      );
    }
    return this.allBrands$;
  }

  /** Single-category store: keep only brands that actually have a product in it. */
  private inScope(brands$: Observable<IBrand[]>): Observable<IBrand[]> {
    if (!store.productScope) return brands$;
    return combineLatest([brands$, this.productService.inScopeBrandNames()]).pipe(
      map(([brands, names]) => names ? brands.filter(b => names.has((b.name || '').trim().toLowerCase())) : brands)
    );
  }

  getFeaturedBrands(): Observable<IBrand[]> {
    return this.featuredBrands$;
  }
}
