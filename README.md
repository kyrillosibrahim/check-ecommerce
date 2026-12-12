# Check E-Commerce

A bilingual (Arabic/English) e-commerce storefront for hair and personal care products, built with Angular server-side rendering and an Express/MongoDB backend.

**Live Demo:** [check-ecommerce.vercel.app](https://check-ecommerce.vercel.app)

![Angular](https://img.shields.io/badge/Angular-21.1-DD0031?style=flat-square&logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)
![PrimeNG](https://img.shields.io/badge/PrimeNG-21.1-0F172A?style=flat-square)
![Swiper](https://img.shields.io/badge/Swiper-12-6332F6?style=flat-square&logo=swiper&logoColor=white)
![SweetAlert2](https://img.shields.io/badge/SweetAlert2-11-F27474?style=flat-square)
![Playwright](https://img.shields.io/badge/Playwright-1.60-2EAD33?style=flat-square&logo=playwright&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)

## Features

- Home page with hero slider, featured products, category and brand grids, and natural products section
- Product listing with filters, shareable category links, and product details with image gallery, reviews, related products, and quick view
- Cart, wishlist, and checkout with governorate-based shipping; direct order from the product page
- Registration, login, password recovery, profile, and notifications
- Offers, wholesale offers, and watch pages
- Arabic and English translations with theme switching
- Server-side rendering with SEO service, service worker, selective route preloading, and HTTP cache interceptor
- Auth, security, and browser-ID interceptors; admin-only shipping dashboard
- Playwright end-to-end tests (auth gating, coupons, notifications, smoke/perf)

## Tech Stack

- Angular 21 with SSR (`@angular/ssr`) and service worker
- TypeScript 5.9, RxJS 7.8
- PrimeNG 21, Swiper 12, SweetAlert2
- Express backend in `server/` (MongoDB, JWT, Cloudinary), described in `render.yaml`
- Playwright for E2E tests

## Getting Started

Frontend:

```bash
npm install
ng serve
```

Backend (optional, for a local API):

```bash
cd server
npm install
node server.js
```

Open `http://localhost:4200`. Other scripts: `npm run serve:ssr` (after `ng build`) and `npm run e2e`.

## Configuration

- Frontend: `baseUrl` in `src/environments/environment.ts` points to the backend (default `http://localhost:3000`).
- Backend: set `MONGODB_URI`, `JWT_SECRET`, and the Cloudinary variables (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) as environment variables. Never commit real values.

## Project Structure

```text
src/app/
  core/       config, guards, interceptors, models, services, translations
  features/   home, products, product-details, cart, checkout, auth,
              profile, offers, brands, categories, dashboard, ...
server/       Express API (routes, controllers, models, middleware)
e2e/          Playwright specs
```

## Author

**Kyrillos Ibrahim** - Front-End Developer (Angular)

- GitHub: [@kyrillosibrahim](https://github.com/kyrillosibrahim)
- LinkedIn: [Kyrillos Ibrahim](https://www.linkedin.com/in/kyrillos-ibrahim-259217255/)
