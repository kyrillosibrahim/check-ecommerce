// Perfumes-only storefront. Replaces store.ts in the `perfume` build configurations.
import type { StoreConfig } from './store-config';

export type { StoreConfig };

export const store: StoreConfig = {
  id: 'perfume',
  name: 'كاف عطور',
  nameEn: 'Kaf Perfumes',
  displayName: 'كاف عطور',
  displayNameEn: 'Kaf Perfumes',
  titleBrand: 'كاف عطور',
  // TODO: replace with the real perfume domain once the Vercel project exists
  siteUrl: 'https://kaf-perfumes.vercel.app',
  homeTitle: 'كاف عطور - تسوق العطور أونلاين | أفضل العطور بأفضل الأسعار',
  description: 'كاف عطور - متجرك الإلكتروني للعطور الأصلية. اكتشف أشهر العطور بأفضل الأسعار مع شحن سريع لجميع محافظات مصر.',
  descriptionEn: 'Kaf Perfumes - your online store for original fragrances. Discover top perfumes at the best prices with fast shipping across Egypt.',
  productScope: { category: 'الجسم', subcategory: 'معطرات-الجسم' },
};
