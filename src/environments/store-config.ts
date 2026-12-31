// Shape of a storefront config (store.ts / store.perfume.ts). Kept separate so file replacement never makes it circular.
export interface StoreConfig {
  id: 'kaf' | 'perfume';
  name: string;
  nameEn: string;
  displayName: string;
  displayNameEn: string;
  /** Brand prefix of tab titles ("<titleBrand> - الرئيسية"). Kaf keeps its legacy "Check". */
  titleBrand: string;
  /** Canonical origin, no trailing slash. */
  siteUrl: string;
  /** Default document title of the home page / SEO reset. */
  homeTitle: string;
  description: string;
  descriptionEn: string;
  /** Limits the whole storefront to one category/subcategory. null = full catalogue. */
  productScope: { category: string; subcategory?: string } | null;
}
