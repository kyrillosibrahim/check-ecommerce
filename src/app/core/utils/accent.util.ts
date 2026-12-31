/**
 * Keeps any admin-chosen accent readable: picks the text color that sits on the accent
 * and a darkened "ink" variant for when the accent itself is used as text on a light page.
 */
type Rgb = [number, number, number];

const WHITE: Rgb = [255, 255, 255];

/** Accepts '#rgb' or '#rrggbb' ('#' optional); anything else returns null. */
export function parseHex(hex: string): Rgb | null {
  let h = (hex || '').trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(h)) h = h.split('').map(c => c + c).join('');
  if (!/^[0-9a-f]{6}$/.test(h)) return null;
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG 2.x relative luminance. */
export function relativeLuminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Text/icon color for content placed on an accent background. */
export function onAccent(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return '#ffffff';
  return contrastRatio(rgb, WHITE) < 3 ? '#111111' : '#ffffff';
}

/** Accent used as a foreground on the page background; darkened in light theme when too pale. */
export function accentInk(hex: string, isDark: boolean): string {
  const rgb = parseHex(hex);
  if (isDark || !rgb || contrastRatio(rgb, WHITE) >= 3) return hex;
  let ink = rgb;
  for (let i = 1; i <= 100 && contrastRatio(ink, WHITE) < 4.5; i++) {
    ink = rgb.map(c => Math.round(c * (1 - i / 100))) as Rgb;
  }
  return '#' + ink.map(c => c.toString(16).padStart(2, '0')).join('');
}

/** 'r, g, b' for use in rgba(var(--sz-accent-rgb), a). */
export function accentRgb(hex: string): string | null {
  const rgb = parseHex(hex);
  return rgb ? rgb.join(', ') : null;
}
