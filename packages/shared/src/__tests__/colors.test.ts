import { describe, expect, test } from 'bun:test';
import { isHexColor, PALETTE, pickColor } from '../colors';
import { memberInputSchema } from '../schemas';

/** Hue (0–360) of a #rrggbb colour. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return -1; // grey
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const isRedOrAmber = (hex: string) => { const h = hue(hex); return h >= 0 && (h >= 345 || h <= 55); };

describe('PALETTE', () => {
  test('16 distinct valid colours, none red or amber (those mean "uncovered"/"relaxed")', () => {
    expect(PALETTE).toHaveLength(16);
    expect(new Set(PALETTE).size).toBe(16);
    for (const c of PALETTE) {
      expect(isHexColor(c)).toBe(true);
      expect(isRedOrAmber(c)).toBe(false);
    }
  });
});

describe('pickColor', () => {
  test('first palette colour when none are used', () => {
    expect(pickColor([])).toBe(PALETTE[0]!);
  });
  test('skips used colours, ignoring upper/lower case', () => {
    expect(pickColor([PALETTE[0]!.toUpperCase(), PALETTE[1]!])).toBe(PALETTE[2]!);
  });
  test('after all 16 are used, keeps producing new, valid, non-red colours', () => {
    const used = [...PALETTE];
    for (let i = 0; i < 30; i++) {
      const c = pickColor(used);
      expect(isHexColor(c)).toBe(true);
      expect(used).not.toContain(c);
      expect(isRedOrAmber(c)).toBe(false);
      used.push(c);
    }
  });
});

describe('member colour input', () => {
  test('is optional and stored lowercase', () => {
    const base = { name: 'A', email: 'a@x.com', countryCode: 'IN', timezone: 'Asia/Kolkata' };
    expect(memberInputSchema.parse(base).color).toBeUndefined();
    expect(memberInputSchema.parse({ ...base, color: '#2563EB' }).color).toBe('#2563eb');
  });
  test('rejects anything that is not #rrggbb', () => {
    const base = { name: 'A', email: 'a@x.com', countryCode: 'IN', timezone: 'Asia/Kolkata' };
    expect(memberInputSchema.safeParse({ ...base, color: 'blue' }).success).toBe(false);
    expect(memberInputSchema.safeParse({ ...base, color: '#fff' }).success).toBe(false);
  });
});
