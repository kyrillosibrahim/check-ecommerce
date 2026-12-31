import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, HostListener, inject, OnDestroy, OnInit, PLATFORM_ID, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { combineLatest } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { ProductService } from '../../core/services/product.service';
import { CartService } from '../../core/services/cart.service';
import { WishlistService } from '../../core/services/wishlist.service';
import { CategoryService } from '../../core/services/category.service';
import { SeoService } from '../../core/services/seo.service';
import { IProduct } from '../../core/models/product.model';
import { ICategory } from '../../core/models/category.model';
import { ProductCardComponent } from '../../shared/components/product-card/product-card.component';
import { SkeletonLoaderComponent } from '../../shared/components/skeleton-loader/skeleton-loader.component';
import { ProductFilterComponent } from './components/product-filter/product-filter.component';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/services/translation.service';
import { BrandService } from '../../core/services/brand.service';
import { CldImagePipe } from '../../shared/pipes/cld-image.pipe';
import { store } from '../../../environments/store';

const ITEMS_PER_PAGE = 36;
// One shuffle seed per page load: a refresh reshuffles a category, while scrolling and
// coming back from a product keep the same order.
const SHUFFLE_SEED = Math.floor(Math.random() * 2 ** 31) + 1;

export interface PriceRange {
  label: string;
  min: number;
  max: number;
  count: number;
}

@Component({
  selector: 'app-products',
  imports: [ProductCardComponent, SkeletonLoaderComponent, ProductFilterComponent, TranslatePipe, FormsModule, NgTemplateOutlet, CldImagePipe],
  templateUrl: './products.component.html',
  styleUrl: './products.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductsComponent implements OnInit, AfterViewInit, OnDestroy {
  private cdr = inject(ChangeDetectorRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);
  private productService = inject(ProductService);
  private cartService = inject(CartService);
  private wishlistService = inject(WishlistService);
  private categoryService = inject(CategoryService);
  private seoService = inject(SeoService);
  private translationService = inject(TranslationService);
  private destroyRef = inject(DestroyRef);
  private brandService = inject(BrandService);

  /** Brand name → products-page banner (set in dashboard brand management). */
  private brandBanners = new Map<string, string>();

  products: IProduct[] = [];
  allFetchedProducts: IProduct[] = []; // unfiltered products from server for computing counts
  categories: ICategory[] = [];
  /** Single-category store: ProductService already scopes every query, so no category grid. */
  readonly isScoped = !!store.productScope;

  selectedCategory = '';
  selectedSubcategory = '';
  selectedBrand = '';
  sortBy = 'default';
  searchTerm = '';
  selectedFilterTags: string[] = [];

  currentPage = 1;
  totalProducts = 0;

  isLoading = signal(true);
  isLoadingMore = signal(false);
  hasMore = signal(true);
  showFilterDrawer = false;

  // Horizontal filter bar (desktop): which dropdown is open + sticky offset under the header
  openFilterKey: string | null = null;
  headerOffset = signal(96);

  // Infinite scroll sentinel observer
  private observer?: IntersectionObserver;

  @ViewChild('scrollSentinel') set scrollSentinel(el: ElementRef<HTMLElement> | undefined) {
    this.observer?.disconnect();
    this.observer = undefined;
    if (el) this.observeSentinel(el.nativeElement);
  }

  // Sidebar filter state
  sidebarSections: Record<string, boolean> = {
    price: true,
    availability: true,
    brand: true,
    filterTags: true,
    sort: true,
  };

  // Price range filters
  priceRanges: PriceRange[] = [
    { label: this.translationService.translate('filter.price_0_500'), min: 0, max: 500, count: 0 },
    { label: this.translationService.translate('filter.price_500_1000'), min: 500, max: 1000, count: 0 },
    { label: this.translationService.translate('filter.price_1000_1500'), min: 1000, max: 1500, count: 0 },
    { label: this.translationService.translate('filter.price_1500_2000'), min: 1500, max: 2000, count: 0 },
    { label: this.translationService.translate('filter.price_2000_2500'), min: 2000, max: 2500, count: 0 },
    { label: this.translationService.translate('filter.price_2500_3000'), min: 2500, max: 3000, count: 0 },
    { label: this.translationService.translate('filter.price_3000_3500'), min: 3000, max: 3500, count: 0 },
  ];
  selectedPriceRanges: PriceRange[] = [];

  // Availability filters
  availabilityFilters = [
    { label: this.translationService.translate('filter.in_stock'), value: 'in-stock', count: 0 },
    { label: this.translationService.translate('filter.out_of_stock'), value: 'out-of-stock', count: 0 },
  ];
  selectedAvailability: string[] = [];

  // Brand filters
  brandList: { name: string; count: number }[] = [];
  filteredBrandList: { name: string; count: number }[] = [];
  brandSearchTerm = '';
  selectedBrands: string[] = [];

  get activeFilterCount(): number {
    let count = 0;
    if (this.selectedCategory) count++;
    if (this.selectedBrand) count++;
    if (this.searchTerm) count++;
    if (this.sortBy !== 'default') count++;
    count += this.selectedFilterTags.length;
    count += this.selectedPriceRanges.length;
    count += this.selectedAvailability.length;
    count += this.selectedBrands.length;
    return count;
  }

  // Memoized so the template (which reads activeFilters several times) doesn't
  // rebuild a fresh array on every change-detection pass — that allocation also
  // broke @for referential stability. Cache is keyed on a cheap state signature.
  private _activeFiltersSig = '\0';
  private _activeFiltersCache: { label: string; type: string; value: string }[] = [];

  private activeFiltersSignature(): string {
    return [
      this.selectedBrand,
      this.selectedPriceRanges.map(p => p.label).join(','),
      this.selectedAvailability.join(','),
      this.selectedBrands.join(','),
      this.selectedFilterTags.join(','),
    ].join('|');
  }

  get activeFilters(): { label: string; type: string; value: string }[] {
    const sig = this.activeFiltersSignature();
    if (sig === this._activeFiltersSig) return this._activeFiltersCache;
    this._activeFiltersSig = sig;

    const filters: { label: string; type: string; value: string }[] = [];
    if (this.selectedBrand) {
      filters.push({ label: this.selectedBrand, type: 'brand-param', value: this.selectedBrand });
    }
    for (const pr of this.selectedPriceRanges) {
      filters.push({ label: pr.label, type: 'price', value: pr.label });
    }
    for (const av of this.selectedAvailability) {
      const found = this.availabilityFilters.find(a => a.value === av);
      if (found) filters.push({ label: found.label, type: 'availability', value: av });
    }
    for (const b of this.selectedBrands) {
      filters.push({ label: b, type: 'brand', value: b });
    }
    for (const tag of this.selectedFilterTags) {
      filters.push({ label: tag, type: 'filterTag', value: tag });
    }
    this._activeFiltersCache = filters;
    return filters;
  }

  get availableFilterTags(): string[] {
    if (!this.selectedCategory) return [];
    const cat = this.categories.find(c => c.slug === this.selectedCategory);
    return cat?.filterTags || [];
  }

  get pageTitle(): string {
    const cat = this.categories.find(c => c.slug === this.selectedCategory);
    if (!cat) return '';
    const categoryName = this.translationService.isArabic() ? cat.name : (cat.nameEn || cat.name);
    if (this.selectedSubcategory && cat.subcategories) {
      const sub = cat.subcategories.find(s => s.slug === this.selectedSubcategory);
      if (sub?.name) {
        const subcategoryName = this.translationService.isArabic() ? sub.name : (sub.nameEn || sub.name);
        return `${categoryName} - ${subcategoryName}`;
      }
    }
    return categoryName;
  }

  openFilterDrawer(): void {
    this.showFilterDrawer = true;
    this.cdr.markForCheck();
  }

  closeFilterDrawer(): void {
    this.showFilterDrawer = false;
    this.cdr.markForCheck();
  }

  toggleSection(section: string): void {
    this.sidebarSections[section] = !this.sidebarSections[section];
  }

  // ── Horizontal filter bar (desktop) ──
  toggleFilterMenu(key: string): void {
    this.openFilterKey = this.openFilterKey === key ? null : key;
  }

  isFilterMenuOpen(key: string): boolean {
    return this.openFilterKey === key;
  }

  closeFilterMenus(): void {
    this.openFilterKey = null;
  }

  ngAfterViewInit(): void {
    this.measureHeaderOffset();
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.measureHeaderOffset();
  }

  /** Measure the sticky navbar height so the filter bar can stick flush beneath it. */
  private measureHeaderOffset(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const nav = document.querySelector('nav.navbar.sticky-top') as HTMLElement | null;
    if (!nav) return;
    const h = Math.round(nav.getBoundingClientRect().height);
    if (h > 0 && h !== this.headerOffset()) {
      this.headerOffset.set(h);
      this.cdr.markForCheck();
    }
  }

  /** One chosen brand (from the URL, or the only one ticked in the sidebar). */
  get activeBrand(): string {
    return this.selectedBrand || (this.selectedBrands.length === 1 ? this.selectedBrands[0] : '');
  }

  /** The brand's banner replaces the categories row while that brand is chosen. */
  get activeBrandBanner(): string {
    return this.brandBanners.get(this.activeBrand) || '';
  }

  ngOnInit(): void {
    this.seoService.setPageMeta({
      title: this.translationService.translate('nav.products'),
      description: this.translationService.translate('seo.products_description'),
      path: '/products',
    });
    this.brandService.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(brands => {
      this.brandBanners = new Map(brands.filter(b => b.banner).map(b => [b.name, b.banner!]));
      this.cdr.markForCheck();
    });
    // The URL carries short numeric ids; we resolve them back to the (Arabic) slugs
    // the API and the UI use. Old slug-based links still work (resolveSlug passes
    // non-numeric values through). Short links (e.g. /oils) carry the filter in the
    // route `data`; when the URL has no query params we fall back to that.
    combineLatest([this.route.queryParams, this.route.data, this.categoryService.getAll()])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, data, cats]) => {
        this.categories = cats;
        const noQuery = Object.keys(params).length === 0;
        const rawCategory = String(params['category'] || (noQuery ? data['category'] : '') || '');
        const rawSubcategory = String(params['subcategory'] || (noQuery ? data['subcategory'] : '') || '');

        this.selectedCategory = this.resolveCategorySlug(rawCategory, cats);
        this.selectedSubcategory = this.resolveSubcategorySlug(this.selectedCategory, rawSubcategory, cats);
        this.selectedBrand = params['brand'] || (noQuery ? data['brand'] : '') || '';
        this.searchTerm = params['search'] || '';
        this.currentPage = 1;
        this.fetchFromServer();
        this.cdr.markForCheck();
      });
  }

  /** Resolve a URL category param (numeric id or legacy slug) to the category slug. */
  private resolveCategorySlug(raw: string, cats: ICategory[]): string {
    if (!raw) return '';
    if (/^\d+$/.test(raw)) return cats.find(c => c.id === +raw)?.slug || '';
    return raw;
  }

  /** Resolve a URL subcategory param (numeric id or legacy slug) to the subcategory slug. */
  private resolveSubcategorySlug(categorySlug: string, raw: string, cats: ICategory[]): string {
    if (!raw) return '';
    if (/^\d+$/.test(raw)) {
      const cat = cats.find(c => c.slug === categorySlug);
      return cat?.subcategories?.find(s => s.id === +raw)?.slug || '';
    }
    return raw;
  }

  onCategoryChange(category: string): void {
    this.selectedFilterTags = [];
    this.closeFilterDrawer();
    const id = this.categories.find(c => c.slug === category)?.id;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { category: (id ?? category) || null, subcategory: null },
      queryParamsHandling: 'merge',
    });
  }

  onSubcategoryChange(subcategory: string): void {
    const cat = this.categories.find(c => c.slug === this.selectedCategory);
    const subId = cat?.subcategories?.find(s => s.slug === subcategory)?.id;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { subcategory: (subId ?? subcategory) || null },
      queryParamsHandling: 'merge',
    });
  }

  onFilterTagsChange(tags: string[]): void {
    this.selectedFilterTags = tags;
    this.fetchFromServer();
  }

  onSortChange(sort: string): void {
    this.sortBy = sort;
    this.closeFilterDrawer();
    this.applyClientFilters();
  }

  onSearchChange(term: string): void {
    this.searchTerm = term;
    this.closeFilterDrawer();
    this.fetchFromServer();
  }

  loadMore(): void {
    if (this.isLoading() || this.isLoadingMore() || !this.hasMore()) return;
    this.currentPage++;
    this.fetchFromServer(true);
  }

  private observeSentinel(el: HTMLElement): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting) this.loadMore();
      },
      { rootMargin: '400px' },
    );
    this.observer.observe(el);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  onAddToCart(product: IProduct): void {
    this.cartService.addToCart(product);
  }

  onAddToWishlist(product: IProduct): void {
    this.wishlistService.addToWishlist(product);
  }

  get showingStart(): number {
    return this.products.length === 0 ? 0 : 1;
  }

  get showingEnd(): number {
    return this.products.length;
  }

  // Price range toggle
  togglePriceRange(range: PriceRange): void {
    const idx = this.selectedPriceRanges.indexOf(range);
    if (idx >= 0) {
      this.selectedPriceRanges.splice(idx, 1);
    } else {
      this.selectedPriceRanges.push(range);
    }
    this.applyClientFilters();
  }

  isPriceRangeSelected(range: PriceRange): boolean {
    return this.selectedPriceRanges.includes(range);
  }

  // Availability toggle
  toggleAvailability(value: string): void {
    const idx = this.selectedAvailability.indexOf(value);
    if (idx >= 0) {
      this.selectedAvailability.splice(idx, 1);
    } else {
      this.selectedAvailability.push(value);
    }
    this.applyClientFilters();
  }

  isAvailabilitySelected(value: string): boolean {
    return this.selectedAvailability.includes(value);
  }

  // Brand toggle
  toggleBrand(brand: string): void {
    const idx = this.selectedBrands.indexOf(brand);
    if (idx >= 0) {
      this.selectedBrands.splice(idx, 1);
    } else {
      this.selectedBrands.push(brand);
    }
    this.applyClientFilters();
  }

  isBrandSelected(brand: string): boolean {
    return this.selectedBrands.includes(brand);
  }

  onBrandSearch(term: string): void {
    this.brandSearchTerm = term;
    this.filteredBrandList = this.brandList.filter(b =>
      b.name.toLowerCase().includes(term.toLowerCase())
    );
  }

  // Filter tag toggle (used in sidebar)
  toggleFilterTag(tag: string): void {
    const current = [...this.selectedFilterTags];
    const idx = current.indexOf(tag);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(tag);
    }
    this.onFilterTagsChange(current);
  }

  // Remove active filter
  removeFilter(filter: { label: string; type: string; value: string }): void {
    switch (filter.type) {
      case 'price':
        this.selectedPriceRanges = this.selectedPriceRanges.filter(pr => pr.label !== filter.value);
        break;
      case 'availability':
        this.selectedAvailability = this.selectedAvailability.filter(a => a !== filter.value);
        break;
      case 'brand':
        this.selectedBrands = this.selectedBrands.filter(b => b !== filter.value);
        break;
      case 'brand-param':
        this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { brand: null },
          queryParamsHandling: 'merge',
        });
        return;
      case 'filterTag':
        this.selectedFilterTags = this.selectedFilterTags.filter(t => t !== filter.value);
        break;
    }
    this.applyClientFilters();
  }

  clearAllFilters(): void {
    this.selectedPriceRanges = [];
    this.selectedAvailability = [];
    this.selectedBrands = [];
    this.selectedFilterTags = [];
    this.brandSearchTerm = '';
    if (this.selectedBrand) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { brand: null },
        queryParamsHandling: 'merge',
      });
    } else {
      this.applyClientFilters();
    }
  }

  private fetchFromServer(append = false): void {
    if (append) {
      this.isLoadingMore.set(true);
    } else {
      this.currentPage = 1;
      this.hasMore.set(true);
      this.isLoading.set(true);
    }

    // A main category mixes all its subcategories at random; a subcategory stays newest first.
    const shuffle = !!this.selectedCategory && !this.selectedSubcategory && !this.selectedBrand && !this.searchTerm;

    this.productService.searchProducts({
      search: this.searchTerm || undefined,
      category: this.selectedCategory || undefined,
      subcategory: this.selectedSubcategory || undefined,
      brand: this.selectedBrand || undefined,
      filterTags: this.selectedFilterTags.length ? this.selectedFilterTags : undefined,
      page: this.currentPage,
      limit: ITEMS_PER_PAGE,
      sort: shuffle ? 'random' : undefined,
      seed: shuffle ? SHUFFLE_SEED : undefined,
    }).subscribe(result => {
      this.allFetchedProducts = append
        ? [...this.allFetchedProducts, ...result.products]
        : result.products;
      this.totalProducts = result.total;

      // No more pages if the server returned a partial page or we've loaded everything
      const reachedEnd =
        result.products.length < ITEMS_PER_PAGE ||
        (result.total > 0 && this.allFetchedProducts.length >= result.total);
      this.hasMore.set(!reachedEnd);

      this.computeFilterCounts(this.allFetchedProducts);
      this.applyClientFiltersInternal(this.allFetchedProducts);
      this.isLoading.set(false);
      this.isLoadingMore.set(false);
      this.cdr.markForCheck();
    });
  }

  private applyClientFilters(): void {
    this.applyClientFiltersInternal(this.allFetchedProducts);
    this.cdr.markForCheck();
  }

  private applyClientFiltersInternal(serverProducts: IProduct[]): void {
    let filtered = [...serverProducts];

    // Apply price range filter
    if (this.selectedPriceRanges.length > 0) {
      filtered = filtered.filter(p =>
        this.selectedPriceRanges.some(r => p.price >= r.min && p.price < r.max)
      );
    }

    // Apply availability filter
    if (this.selectedAvailability.length > 0) {
      filtered = filtered.filter(p => {
        if (this.selectedAvailability.includes('in-stock') && p.stock > 0) return true;
        if (this.selectedAvailability.includes('out-of-stock') && p.stock === 0) return true;
        return false;
      });
    }

    // Apply brand filter (sidebar brands, not URL brand param)
    if (this.selectedBrands.length > 0) {
      filtered = filtered.filter(p => this.selectedBrands.includes(p.brand));
    }

    this.products = this.applySorting(filtered);
  }

  private computeFilterCounts(products: IProduct[]): void {
    // Price range counts
    for (const range of this.priceRanges) {
      range.count = products.filter(p => p.price >= range.min && p.price < range.max).length;
    }

    // Availability counts
    this.availabilityFilters[0].count = products.filter(p => p.stock > 0).length;
    this.availabilityFilters[1].count = products.filter(p => p.stock === 0).length;

    // Brand counts
    const brandMap = new Map<string, number>();
    for (const p of products) {
      if (p.brand) {
        brandMap.set(p.brand, (brandMap.get(p.brand) || 0) + 1);
      }
    }
    this.brandList = Array.from(brandMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
    this.filteredBrandList = this.brandSearchTerm
      ? this.brandList.filter(b => b.name.toLowerCase().includes(this.brandSearchTerm.toLowerCase()))
      : [...this.brandList];
  }

  private applySorting(products: IProduct[]): IProduct[] {
    const result = [...products];
    switch (this.sortBy) {
      case 'price-low':
        result.sort((a, b) => a.price - b.price);
        break;
      case 'price-high':
        result.sort((a, b) => b.price - a.price);
        break;
      case 'name-az':
        result.sort((a, b) => a.title.localeCompare(b.title));
        break;
      case 'rating':
        result.sort((a, b) => b.rating - a.rating);
        break;
    }
    return result;
  }
}
