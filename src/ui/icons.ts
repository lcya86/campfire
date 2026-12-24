/** 原创手绘风内联 SVG 图标（全部由本项目代码绘制，无外部图标库）。 */

const S = (inner: string, vb = '0 0 48 48'): string =>
  `<svg class="ico" viewBox="${vb}" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const ICONS: Record<string, string> = {
  fire: S(
    `<path d="M24 6c2 8 11 12 11 22a11 11 0 0 1-22 0c0-5 3-8 5-12 1 3 2 4 3 5 0-6 1-11 3-15Z" fill="#ff9a34" stroke="#3a2a22"/><path d="M24 24c1 4 5 6 5 10a5 5 0 0 1-10 0c0-3 2-5 3-7 .5 1.2 1 1.8 2 2.4 0-2 0-4 0-5.4Z" fill="#ffe08a" stroke="none"/>`,
  ),
  water: S(
    `<path d="M24 5c7 9 13 16 13 24a13 13 0 0 1-26 0c0-8 6-15 13-24Z" fill="#63bfe0" stroke="#3a2a22"/><path d="M17 27c0 4 2 7 5 9" stroke="#e9fbff" stroke-width="3.2"/><circle cx="30" cy="30" r="2.4" fill="#e9fbff" stroke="none"/>`,
  ),
  wood: S(
    `<rect x="7" y="16" width="34" height="17" rx="8" fill="#c98a4b" stroke="#3a2a22"/><ellipse cx="39" cy="24.5" rx="4.4" ry="8.4" fill="#f3dcb0" stroke="#3a2a22" stroke-width="2.8"/><ellipse cx="39" cy="24.5" rx="1.6" ry="3.4" fill="#c98a4b" stroke="none"/><path d="M12 22c6-1.4 14-1.4 20 0M13 28c5 1 12 1 17 0" stroke="#8a5a2b" stroke-width="2.4"/>`,
  ),
  stone: S(
    `<path d="M9 31c-2-7 4-14 11-15 3-5 12-6 16-1 5 1 7 8 4 13-1 5-6 8-12 8-7 1-16 1-19-5Z" fill="#b9b1a3" stroke="#3a2a22"/><path d="M17 22c3-3 8-3 11 0M20 29c3 2 7 2 10 0" stroke="#6f6a66" stroke-width="2.4"/>`,
  ),
  lamp: S(
    `<path d="M14 18h20l3 10-3 11H14l-3-11 3-10Z" fill="#ffe08a" stroke="#3a2a22"/><path d="M16 12h16M20 8h8" stroke="#3a2a22"/><path d="M24 18v21M15 27h18" stroke="#c98a2b" stroke-width="2.4"/><path d="M21 39h6l-1.6 4h-2.8L21 39Z" fill="#e2603f" stroke="#3a2a22" stroke-width="2.4"/>`,
  ),
  people: S(
    `<circle cx="17" cy="15" r="5.6" fill="#ffe0c2" stroke="#3a2a22"/><path d="M7 38c0-8 4-13 10-13s10 5 10 13" fill="#e2603f" stroke="#3a2a22"/><circle cx="33" cy="17" r="5" fill="#ffe0c2" stroke="#3a2a22"/><path d="M25 38c0-7 3.4-11 8-11s8 4 8 11" fill="#3f8f96" stroke="#3a2a22"/>`,
  ),
  warm: S(
    `<circle cx="24" cy="24" r="9.5" fill="#ffd27a" stroke="#3a2a22"/><path d="M24 5v5M24 38v5M5 24h5M38 24h5M10.6 10.6l3.6 3.6M33.8 33.8l3.6 3.6M37.4 10.6l-3.6 3.6M14.2 33.8l-3.6 3.6" stroke="#e2603f"/><path d="M20 24c1.4 2 6.6 2 8 0" stroke="#3a2a22" stroke-width="2.6"/>`,
  ),
  cold: S(
    `<path d="M24 7v34M9.3 15.5l29.4 17M38.7 15.5 9.3 32.5M18 10l6 5 6-5M18 38l6-5 6 5" stroke="#7fb6d6"/>`,
  ),
  soundOn: S(
    `<path d="M7 19h7l9-8v26l-9-8H7V19Z" fill="#ffd27a" stroke="#3a2a22"/><path d="M29 17c3 3 3 11 0 14M34 12c6 6 6 18 0 24" stroke="#3a2a22"/>`,
  ),
  soundOff: S(
    `<path d="M7 19h7l9-8v26l-9-8H7V19Z" fill="#e8dcc6" stroke="#3a2a22"/><path d="M30 18l10 12M40 18 30 30" stroke="#3a2a22"/>`,
  ),
  pause: S(`<rect x="13" y="10" width="8" height="28" rx="3.4" fill="#ffd27a" stroke="#3a2a22"/><rect x="27" y="10" width="8" height="28" rx="3.4" fill="#ffd27a" stroke="#3a2a22"/>`),
  play: S(`<path d="M16 10c0-2 2-3 4-2l18 12c2 1.2 2 3.8 0 5L20 37c-2 1-4 0-4-2V10Z" fill="#ffd27a" stroke="#3a2a22"/>`),
  brush: S(
    `<path d="M11 37c5-1 8-4 9-8l14-19c2-2.4 5.4-2.7 7.4-.8 2 2 1.7 5.4-.7 7.4L22 31c-4 1-7 4-8 9-1-1-2-2-3-3Z" fill="#ffd27a" stroke="#3a2a22"/><path d="M33 13l4 4" stroke="#3a2a22"/>`,
  ),
  sparkles: S(
    `<path d="M17 6c1.4 6 3.4 8 9 9-5.6 1-7.6 3-9 9-1.4-6-3.4-8-9-9 5.6-1 7.6-3 9-9Z" fill="#ffe08a" stroke="#3a2a22" stroke-width="2.6"/><path d="M35 22c.9 3.8 2.2 5.1 6 6-3.8.9-5.1 2.2-6 6-.9-3.8-2.2-5.1-6-6 3.8-.9 5.1-2.2 6-6Z" fill="#ffd27a" stroke="#3a2a22" stroke-width="2.4"/><path d="M22 32c.6 2.4 1.4 3.2 3.8 3.8-2.4.6-3.2 1.4-3.8 3.8-.6-2.4-1.4-3.2-3.8-3.8 2.4-.6 3.2-1.4 3.8-3.8Z" fill="#fff3c4" stroke="#3a2a22" stroke-width="2"/>`,
  ),
  heart: S(`<path d="M24 39C10 30 7 22 9.6 15.6 12 10 19 9.4 24 15c5-5.6 12-5 14.4.6C41 22 38 30 24 39Z" fill="#ff8d7c" stroke="#3a2a22"/>`),
  note: S(`<path d="M19 33V12l17-4v20" stroke="#3a2a22"/><ellipse cx="15" cy="34" rx="6" ry="4.6" fill="#ffd27a" stroke="#3a2a22"/><ellipse cx="32" cy="29" rx="6" ry="4.6" fill="#ffd27a" stroke="#3a2a22"/>`),
  speaker: S(
    `<path d="M7 19h7l9-8v26l-9-8H7V19Z" fill="#ffd27a" stroke="#3a2a22"/><path d="M29 17c3 3 3 11 0 14M34 12c6 6 6 18 0 24" stroke="#3a2a22"/>`,
  ),
  close: S(`<path d="M13 13l22 22M35 13 13 35"/>`),
  back: S(`<path d="M30 10 14 24l16 14" stroke="#3a2a22" stroke-width="4"/>`),
  check: S(`<path d="M9 25l10 10L39 13" stroke="#4f8a4a" stroke-width="5"/>`),
  wisp: S(
    `<circle cx="24" cy="27" r="12" fill="#fff7e0" stroke="#6b4a2c"/><path d="M24 15c1-5 5-7 9-6" stroke="#6b4a2c"/><ellipse cx="33" cy="9.5" rx="4.4" ry="2.6" fill="#a8c76a" stroke="#4a5a2c" stroke-width="2" transform="rotate(-24 33 9.5)"/><circle cx="20" cy="26" r="1.9" fill="#4a3528" stroke="none"/><circle cx="28" cy="26" r="1.9" fill="#4a3528" stroke="none"/><circle cx="16.4" cy="30" r="2.4" fill="#ffb3a4" stroke="none"/><circle cx="31.6" cy="30" r="2.4" fill="#ffb3a4" stroke="none"/>`,
  ),
  stool: S(
    `<rect x="9" y="14" width="30" height="7" rx="3.4" fill="#c98a4b" stroke="#3a2a22"/><path d="M14 21l-3 17M34 21l3 17M16 31h16" stroke="#3a2a22" stroke-width="3.4"/>`,
  ),
  lock: S(`<rect x="11" y="21" width="26" height="19" rx="5" fill="#e8dcc6" stroke="#3a2a22"/><path d="M17 21v-4a7 7 0 0 1 14 0v4" stroke="#3a2a22"/>`),
};

export function icon(name: string, cls = ''): string {
  const svg = ICONS[name] ?? ICONS.sparkles;
  return cls ? svg.replace('class="ico"', `class="ico ${cls}"`) : svg;
}
