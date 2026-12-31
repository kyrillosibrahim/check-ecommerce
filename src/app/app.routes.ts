import { Route, Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { adminGuard } from './core/guards/admin.guard';
import { store } from '../environments/store';

// Tab title brand: kaf keeps its legacy "Check" prefix, other stores use their own name.
const TITLE_BRAND = store.titleBrand;

/** On a single-category store (store.productScope) the category/wholesale pages make no sense → products. */
const unlessScoped = (route: Route): Route =>
  store.productScope ? { path: route.path, redirectTo: 'products', pathMatch: 'full' } : route;

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/home/home.component').then(c => c.HomeComponent),
    title: `${TITLE_BRAND} - الرئيسية`
  },
  {
    path: 'products',
    loadComponent: () => import('./features/products/products.component').then(c => c.ProductsComponent),
    title: `${TITLE_BRAND} - المنتجات`,
    data: { preload: true }
  },
  // ── Short, shareable links → reuse ProductsComponent, the filter comes from `data` ──
  // To add another: copy this block, change the path + title + category/subcategory.
  unlessScoped({
    path: 'oils',
    loadComponent: () => import('./features/products/products.component').then(c => c.ProductsComponent),
    title: `${TITLE_BRAND} - زيوت الشعر`,
    data: { category: 'الشعر', subcategory: 'زيوت' }
  }),
  {
    path: 'offers',
    loadComponent: () => import('./features/offers/offers.component').then(c => c.OffersComponent),
    title: `${TITLE_BRAND} - العروض والخصومات`
  },
  {
    path: 'watch',
    loadComponent: () => import('./features/watch/watch.component').then(c => c.WatchComponent),
    title: `${TITLE_BRAND} - شاهد`
  },
  unlessScoped({
    path: 'wholesale-offers',
    loadComponent: () => import('./features/wholesale-offers/wholesale-offers.component').then(c => c.WholesaleOffersComponent),
    title: `${TITLE_BRAND} - عروض الجملة`
  }),
  unlessScoped({
    path: 'categories',
    loadComponent: () => import('./features/categories/categories.component').then(c => c.CategoriesComponent),
    title: `${TITLE_BRAND} - الأقسام`
  }),
  {
    path: 'brands',
    loadComponent: () => import('./features/brands/brands.component').then(c => c.BrandsComponent),
    title: `${TITLE_BRAND} - العلامات التجارية`
  },
  {
    path: 'product/:id',
    loadComponent: () => import('./features/product-details/product-details.component').then(c => c.ProductDetailsComponent),
    title: `${TITLE_BRAND} - تفاصيل المنتج`,
    data: { preload: true }
  },
  {
    path: 'cart',
    loadComponent: () => import('./features/cart/cart.component').then(c => c.CartComponent),
    title: `${TITLE_BRAND} - سلة التسوق`,
    data: { preload: true }
  },
  {
    path: 'wishlist',
    canActivate: [authGuard],
    loadComponent: () => import('./features/wishlist/wishlist.component').then(c => c.WishlistComponent),
    title: `${TITLE_BRAND} - المفضلة`
  },
  {
    path: 'checkout',
    loadComponent: () => import('./features/checkout/checkout.component').then(c => c.CheckoutComponent),
    title: `${TITLE_BRAND} - اتمام الطلب`
  },
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () => import('./features/profile/profile.component').then(c => c.ProfileComponent),
    title: `${TITLE_BRAND} - حسابي`
  },
  {
    path: 'notifications',
    canActivate: [authGuard],
    loadComponent: () => import('./features/notifications/notifications.component').then(c => c.NotificationsComponent),
    title: `${TITLE_BRAND} - الإشعارات`
  },
  {
    path: 'dashboard/governorates',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/dashboard/governorates.component').then(c => c.GovernoratesDashboardComponent),
    title: `${TITLE_BRAND} - المحافظات وأسعار الشحن`
  },
  {
    path: '**',
    loadComponent: () => import('./features/not-found/not-found.component').then(c => c.NotFoundComponent),
    title: '404 - صفحة غير موجودة'
  }
];
