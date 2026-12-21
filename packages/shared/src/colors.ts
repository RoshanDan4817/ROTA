// Member colours. Muted, clearly different from each other, readable with
// dark text — and no reds or ambers, which the UI reserves for "uncovered"
// and "quiet hours relaxed".

export const PALETTE: readonly string[] = [
  '#2563eb', // blue
  '#16a34a', // green
  '#9333ea', // purple
  '#0891b2', // cyan
  '#db2777', // pink
  '#65a30d', // lime
  '#4f46e5', // indigo
  '#0d9488', // teal
  '#c026d3', // fuchsia
  '#0284c7', // sky
  '#059669', // emerald
  '#7c3aed', // violet
  '#475569', // slate
  '#1e3a8a', // navy
  '#3f6212', // olive
  '#155e75', // deep cyan
];

export function isHexColor(s: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(s);
}

/** First palette colour not in `used`; past 16, generate new hues (golden angle), skipping reds/ambers. */
export function pickColor(used: string[]): string {
  const taken = new Set(used.map((c) => c.toLowerCase()));
  const fromPalette = PALETTE.find((c) => !taken.has(c));
  if (fromPalette) return fromPalette;
  for (let i = 1; i < 10_000; i++) {
    const h = (i * 137.508) % 360;
    if (h >= 345 || h <= 55) continue; // red, orange, amber
    const c = hslToHex(h, 55, 40 + (i % 3) * 6);
    if (!taken.has(c)) return c;
  }
  throw new Error('No colour available'); // unreachable in practice
}

function hslToHex(h: number, s: number, l: number): string {
  const sl = s / 100, ll = l / 100;
  const a = sl * Math.min(ll, 1 - ll);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const v = ll - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
