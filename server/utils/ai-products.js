const Product = require('../models/Product');
const Category = require('../models/Category');
const Brand = require('../models/Brand');

// Reads a supplier's free-text price list, matches each line to the catalog and drafts the
// new products. Used by the dashboard «تحديث المنتجات» page (POST /api/products/ai/analyze).
// Google Gemini (free tier via AI Studio) — plain REST, no SDK.

// Tried in order: free-tier models get "high demand" (503) spikes and older ones get retired
// (404), so fall through to the next on those. GEMINI_MODEL, if set, is tried first.
const MODELS = [...new Set([
  process.env.GEMINI_MODEL,
  'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-lite-latest',
  'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-flash-latest',
].filter(Boolean))];
const RETRYABLE = new Set([404, 429, 500, 503]);
const API_KEY = process.env.GEMINI_API_KEY;
const endpoint = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

// Gemini responseSchema (OpenAPI subset): `nullable` instead of type unions.
const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          sourceText: { type: 'STRING', description: 'The exact line/fragment of the supplier text for this product.' },
          wholesalePrice: { type: 'NUMBER', nullable: true, description: 'Purchase (wholesale) price in EGP, or null if not stated.' },
          sellPrice: { type: 'NUMBER', nullable: true, description: 'Consumer selling price in EGP, or null if not stated.' },
          match: {
            type: 'OBJECT',
            properties: {
              productId: { type: 'STRING', nullable: true, description: 'Catalog id (from the P lines) or null when the product is not in the catalog.' },
              variantIndex: { type: 'INTEGER', nullable: true, description: 'Variant index (from the V lines) when a specific size/variant matches, else null.' },
              confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
              reason: { type: 'STRING', description: 'Short Arabic reason for the match decision.' },
            },
            required: ['productId', 'variantIndex', 'confidence', 'reason'],
          },
          newProduct: {
            type: 'OBJECT',
            nullable: true,
            description: 'Only when match.productId is null: a ready-to-publish draft.',
            properties: {
              titleAr: { type: 'STRING' },
              title: { type: 'STRING', description: 'English product name.' },
              descriptionAr: { type: 'STRING', description: '2–4 short Arabic sentences for the store page. No invented medical claims.' },
              description: { type: 'STRING', description: 'The same description in English.' },
              category: { type: 'STRING', nullable: true, description: 'Category slug from the C lines, or null.' },
              subcategory: { type: 'STRING', nullable: true, description: 'Subcategory slug from that category, or null.' },
              brand: { type: 'STRING', description: 'Brand name, exactly as in the B list when it exists.' },
              isNewBrand: { type: 'BOOLEAN', description: 'true when the brand is not in the B list.' },
            },
            required: ['titleAr', 'title', 'descriptionAr', 'description', 'category', 'subcategory', 'brand', 'isNewBrand'],
          },
        },
        required: ['sourceText', 'wholesalePrice', 'sellPrice', 'match', 'newProduct'],
      },
    },
  },
  required: ['items'],
};

const SYSTEM = `أنت مساعد لمتجر «كاف» المصرى. هتستلم كتالوج المنتجات الحالى ونص من تاجر/مورد فيه منتجات وأسعار.
المطلوب: كل منتج فى النص يطلع عنصر واحد فى items.
- الأسعار بالجنيه المصرى كأرقام. سعر الجملة = سعر الشراء، وسعر البيع = سعر المستهلك. لو سعر مش مذكور خليه null.
- لو السطر فيه سعر واحد بس فهو غالبًا سعر الجملة (التاجر بيبعت سعره هو): حطه فى wholesalePrice وخلى sellPrice = null. متكررش نفس الرقم فى الاتنين.
- طابق مع الكتالوج بالمعنى مش بالحرف: نفس البراند + نفس المنتج + نفس الحجم/المقاس. لو للمنتج variants وحجم النص يطابق variant معيّن حط variantIndex.
- confidence: high لو متأكد، medium لو فيه اختلاف بسيط فى الاسم، low لو شاكك. لو مش موجود فى الكتالوج productId = null.
- منتجات التاجر المختار (لو مذكور) هى الأرجح للمطابقة.
- للمنتج الجديد: اسم عربى وإنجليزى نضيف بالحجم، وصف قصير صادق للمتجر بالعربى والإنجليزى، والقسم والقسم الفرعى من قايمة C بالـ slug بالظبط، والبراند من قايمة B بنفس الكتابة لو موجود.
- متخترعش منتجات مش فى النص، ومتكررش نفس المنتج.`;

function priceTriplet(x) {
  return `${x.wholesalePrice ?? '-'}/${x.originalPrice ?? '-'}/${x.discountedPrice ?? '-'}`;
}

/** Compact catalog text: P = product, V = variant. Prices are wholesale/original/discounted. */
async function buildCatalog(merchant) {
  const [products, categories, brands] = await Promise.all([
    Product.find({}, {
      _id: 0, id: 1, title: 1, titleAr: 1, brand: 1, merchant: 1, category: 1,
      wholesalePrice: 1, originalPrice: 1, discountedPrice: 1, hasVariants: 1, variants: 1,
    }).lean(),
    Category.find({}, { _id: 0, slug: 1, name: 1, subcategories: 1 }).lean(),
    Brand.find({}, { _id: 0, name: 1 }).lean(),
  ]);
  const sorted = merchant
    ? [...products.filter(p => p.merchant === merchant), ...products.filter(p => p.merchant !== merchant)]
    : products;
  const lines = [];
  for (const p of sorted) {
    lines.push(`P|${p.id}|${p.titleAr || ''}|${p.title || ''}|${p.brand || ''}|${p.merchant || ''}|${priceTriplet(p)}`);
    if (p.hasVariants && Array.isArray(p.variants)) {
      p.variants.forEach((v, i) => lines.push(`V|${p.id}|${i}|${v.nameAr || v.name || ''}|${priceTriplet(v)}`));
    }
  }
  const cats = categories.map(c => `C|${c.slug}|${c.name}|${(c.subcategories || []).map(s => `${s.slug}:${s.name}`).join(',')}`);
  const brandList = `B|${brands.map(b => b.name).join('|')}`;
  return { products, categories, brands, text: [...lines, ...cats, brandList].join('\n') };
}

// Same rule as fixImagePaths in product.controller: relative paths live under category/slug.
function mainImageUrl(p) {
  const first = p && p.mainImages && p.mainImages[0];
  if (!first) return '';
  return first.startsWith('http') || first.startsWith(p.categoryFolder) ? first : `${p.categoryFolder}/${p.slug}/${first}`;
}

const positive = (n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null);

/** Drops anything the model invented: unknown ids/variants/categories, non-positive prices. */
function sanitize(items, { products, categories, brands }) {
  const byId = new Map(products.map(p => [p.id, p]));
  const catBySlug = new Map(categories.map(c => [c.slug, c]));
  const brandNames = new Set(brands.map(b => b.name));
  return (Array.isArray(items) ? items : []).map(item => {
    const match = item.match || {};
    const product = match.productId ? byId.get(match.productId) : null;
    const variantOk = product && Number.isInteger(match.variantIndex) && Array.isArray(product.variants) && product.variants[match.variantIndex];
    const wholesalePrice = positive(item.wholesalePrice);
    const sellPrice = positive(item.sellPrice);
    const out = {
      sourceText: String(item.sourceText || ''),
      wholesalePrice,
      // The same number in both means the line had one price — the supplier's (wholesale) one.
      sellPrice: sellPrice !== null && sellPrice === wholesalePrice ? null : sellPrice,
      match: {
        productId: product ? product.id : null,
        variantIndex: variantOk ? match.variantIndex : null,
        confidence: ['high', 'medium', 'low'].includes(match.confidence) ? match.confidence : 'low',
        reason: String(match.reason || ''),
      },
      newProduct: null,
    };
    if (!product && item.newProduct) {
      const np = item.newProduct;
      const cat = np.category ? catBySlug.get(np.category) : null;
      const sub = cat && np.subcategory ? (cat.subcategories || []).find(s => s.slug === np.subcategory) : null;
      const brand = String(np.brand || '').trim();
      out.newProduct = {
        titleAr: String(np.titleAr || '').trim(),
        title: String(np.title || '').trim(),
        descriptionAr: String(np.descriptionAr || '').trim(),
        description: String(np.description || '').trim(),
        category: cat ? cat.slug : null,
        subcategory: sub ? sub.slug : null,
        brand,
        isNewBrand: !!brand && !brandNames.has(brand),
      };
    }
    return out;
  });
}

/**
 * @returns {Promise<{ items: object[] }>}
 * @throws {Error & { status?: number }}
 */
async function analyzeSupplierText({ text, merchant }) {
  if (!API_KEY) {
    const err = new Error('GEMINI_API_KEY غير مضبوط على السيرفر');
    err.status = 503;
    throw err;
  }
  const catalog = await buildCatalog(merchant);
  const prompt = `الكتالوج (P=منتج، V=مقاس، الأسعار جملة/أصلى/بعد الخصم، C=أقسام، B=براندات):\n${catalog.text}\n\n`
    + `${merchant ? `التاجر المختار: ${merchant}\n` : ''}نص التاجر:\n${text}`;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA, temperature: 0.2 },
  });
  let response;
  let data = {};
  // Two passes over the list — demand spikes usually clear within seconds.
  const attempts = [...MODELS, ...MODELS];
  for (const [i, model] of attempts.entries()) {
    if (i === MODELS.length) await new Promise(r => setTimeout(r, 2000));
    response = await fetch(endpoint(model), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': API_KEY },
      body,
      signal: AbortSignal.timeout(120000),
    });
    data = await response.json().catch(() => ({}));
    if (response.ok || !RETRYABLE.has(response.status)) break;
    console.warn(`[ai-products] ${model} unavailable (${response.status}), trying next model`);
  }
  if (!response.ok) {
    console.error('[ai-products] Gemini error:', response.status, data?.error?.message);
    const err = new Error(response.status === 429
      ? 'الحد المجانى لـ Gemini خلص مؤقتًا — جرّب بعد شوية'
      : `خطأ من Gemini: ${data?.error?.message || response.status}`);
    err.status = response.status === 429 ? 429 : 502;
    throw err;
  }
  let parsed;
  try {
    parsed = JSON.parse(data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '');
  } catch {
    const err = new Error('رد غير متوقع من الذكاء الاصطناعى');
    err.status = 502;
    throw err;
  }
  const items = sanitize(parsed && parsed.items, catalog);

  // Attach the current catalog data the review table needs (old prices, name, image).
  const byId = new Map(catalog.products.map(p => [p.id, p]));
  const ids = items.map(i => i.match.productId).filter(Boolean);
  const images = ids.length
    ? new Map((await Product.find({ id: { $in: ids } }, { _id: 0, id: 1, mainImages: 1, categoryFolder: 1, slug: 1 }).lean()).map(p => [p.id, p]))
    : new Map();
  for (const item of items) {
    const p = item.match.productId ? byId.get(item.match.productId) : null;
    if (!p) continue;
    const v = item.match.variantIndex !== null ? p.variants[item.match.variantIndex] : null;
    const src = v || p;
    const img = images.get(p.id);
    item.current = {
      titleAr: p.titleAr || p.title || '',
      variantNameAr: v ? (v.nameAr || v.name || '') : '',
      brand: p.brand || '',
      wholesalePrice: src.wholesalePrice ?? null,
      originalPrice: src.originalPrice ?? null,
      discountedPrice: src.discountedPrice ?? null,
      image: mainImageUrl(img),
      categoryFolder: img ? img.categoryFolder : '',
      slug: img ? img.slug : '',
    };
  }
  return { items, usage: data.usageMetadata };
}

module.exports = { analyzeSupplierText };
