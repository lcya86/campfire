/** 冷 / 暖两套绘本色板 + 实时插值（冷→暖过渡的“颜色真源”）。 */

export interface Palette {
  sky: string[];
  cloud: string;
  star: string;
  sun: string;
  hillFar: string;
  hillMid: string;
  mist: string;
  sea: string[];
  seaLine: string;
  seaSpark: string;
  landTop: string;
  landMid: string;
  landBottom: string;
  rim: string;
  soil: string;
  path: string;
  pathDark: string;
  grassLight: string;
  grassDark: string;
  woodLight: string;
  woodDark: string;
  woodLine: string;
  rock: string;
  rockDark: string;
  moss: string;
  hutWall: string;
  hutRoof: string;
  hutRoofDark: string;
  cloth: string;
  clothAccent: string;
  windowDark: string;
  lampBody: string;
  ink: string;
  flower: string;
  shadow: string;
}

export const COLD: Palette = {
  sky: ['#1f3057', '#3c5a7e', '#7c90a4', '#c6b2a2', '#e6c8a8'],
  cloud: '#e9ddcc',
  star: '#f6efdc',
  sun: '#f3c9a4',
  hillFar: '#48607e',
  hillMid: '#39506d',
  mist: '#d3d8da',
  sea: ['#8098ab', '#4f6d88', '#2d4664', '#1e324c'],
  seaLine: '#cbd8df',
  seaSpark: '#eef4f4',
  landTop: '#708c71',
  landMid: '#4f6c5e',
  landBottom: '#344c47',
  rim: '#8b7969',
  soil: '#5f4f47',
  path: '#c3ae91',
  pathDark: '#a18b6f',
  grassLight: '#809b78',
  grassDark: '#3d5850',
  woodLight: '#b7906a',
  woodDark: '#84633f',
  woodLine: '#3c2c22',
  rock: '#8b8d8f',
  rockDark: '#5e6165',
  moss: '#6c8a62',
  hutWall: '#dac8a9',
  hutRoof: '#c9a360',
  hutRoofDark: '#9a7744',
  cloth: '#e9dcc3',
  clothAccent: '#c96a4a',
  windowDark: '#33455a',
  lampBody: '#d9d4c6',
  ink: '#2e2622',
  flower: '#e9a3a0',
  shadow: '#1d2a3d',
};

export const WARM: Palette = {
  sky: ['#2a2352', '#5e3b68', '#ac5a6a', '#ee8f55', '#ffd27f'],
  cloud: '#ffd8a8',
  star: '#fff2d0',
  sun: '#ffd47a',
  hillFar: '#6b4562',
  hillMid: '#543651',
  mist: '#f2cba2',
  sea: ['#f2a464', '#bd6a6a', '#5c4067', '#34294f'],
  seaLine: '#ffe2b0',
  seaSpark: '#fff4d2',
  landTop: '#94a158',
  landMid: '#6f8449',
  landBottom: '#4a5a3b',
  rim: '#b98a5a',
  soil: '#8b6547',
  path: '#e6c38e',
  pathDark: '#c09a68',
  grassLight: '#abb764',
  grassDark: '#55653d',
  woodLight: '#e1af74',
  woodDark: '#a97a4f',
  woodLine: '#3c2c22',
  rock: '#b49b86',
  rockDark: '#7c6a62',
  moss: '#8b9b55',
  hutWall: '#f5e0b7',
  hutRoof: '#e3b365',
  hutRoofDark: '#b0824c',
  cloth: '#fff0d2',
  clothAccent: '#e2603f',
  windowDark: '#5a4a52',
  lampBody: '#ffe9b4',
  ink: '#3a2620',
  flower: '#ffb0a0',
  shadow: '#2a2036',
};

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mixHex(a: string, b: string, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, alpha))})`;
}

const PALETTE_KEYS = Object.keys(COLD) as (keyof Palette)[];

export function mixPalette(t: number): Palette {
  const k = Math.max(0, Math.min(1, t));
  const out = {} as Record<keyof Palette, string | string[]>;
  for (const key of PALETTE_KEYS) {
    const a = COLD[key];
    const b = WARM[key];
    if (Array.isArray(a) && Array.isArray(b)) {
      out[key] = (a as string[]).map((c, i) => mixHex(c, (b as string[])[Math.min(i, (b as string[]).length - 1)], k));
    } else {
      out[key] = mixHex(a as string, b as string, k);
    }
  }
  return out as unknown as Palette;
}
