import { ApplicationConfig, provideBrowserGlobalErrorListeners, provideZonelessChangeDetection } from '@angular/core';
import { IMAGE_CONFIG, IMAGE_LOADER, ImageLoaderConfig, registerLocaleData } from '@angular/common';
import localeArEg from '@angular/common/locales/ar-EG';

registerLocaleData(localeArEg, 'ar-EG');
import { provideRouter, withPreloading, withInMemoryScrolling } from '@angular/router';
import { provideHttpClient, withInterceptors, withFetch } from '@angular/common/http';
import { provideClientHydration, withEventReplay, withHttpTransferCacheOptions } from '@angular/platform-browser';
import { provideServiceWorker } from '@angular/service-worker';
import { SelectivePreloadStrategy } from './core/strategies/selective-preload.strategy';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { providePrimeNG } from 'primeng/config';
import Aura from '@primeng/themes/aura';
import { environment } from '../environments/environment';

import { routes } from './app.routes';
import { cacheInterceptor } from './core/interceptors/cache.interceptor';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { browserIdInterceptor } from './core/interceptors/browser-id.interceptor';
import { siteInterceptor } from './core/interceptors/site.interceptor';
import { authErrorInterceptor } from './core/interceptors/auth-error.interceptor';
import { securityInterceptor } from './core/interceptors/security.interceptor';
import { cldFormat } from './shared/pipes/cld-image.pipe';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZonelessChangeDetection(),
    provideRouter(routes, withPreloading(SelectivePreloadStrategy), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideHttpClient(withFetch(), withInterceptors([securityInterceptor, authInterceptor, browserIdInterceptor, siteInterceptor, authErrorInterceptor, cacheInterceptor])),
    provideClientHydration(
      withEventReplay(),
      withHttpTransferCacheOptions({ includePostRequests: false, filter: r => r.method === 'GET' })
    ),
    provideAnimationsAsync(),
    providePrimeNG({
      theme: {
        preset: Aura,
        options: {
          darkModeSelector: '[data-theme="dark"]'
        }
      }
    }),
    {
      provide: IMAGE_CONFIG,
      useValue: { disableImageSizeWarning: false, disableImageLazyLoadWarning: false }
    },
    {
      provide: IMAGE_LOADER,
      useValue: (config: ImageLoaderConfig) => {
        const src = config.src;
        if (src.includes('res.cloudinary.com') && src.includes('/upload/')) {
          const transforms = [cldFormat(src), 'q_auto'];
          if (config.width) transforms.push(`w_${config.width}`);
          return src.replace('/upload/', `/upload/${transforms.join(',')}/`);
        }
        return src;
      }
    },
    provideServiceWorker('ngsw-worker.js', {
      enabled: environment.production,
      registrationStrategy: 'registerWhenStable:30000'
    })
  ]
};
