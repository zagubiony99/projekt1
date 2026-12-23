// The MZ mark: one line that runs from the M into the Z, in the site's accent colours.
// Single source for the header, the footer, the share images and the icon files
// (scripts/icons.ts writes those; run "npm run icons" after changing anything here).
export const markPath = 'M11 47V18L22 32.5 33 18H53L32.5 47H53.5';
export const markWidth = 7.6;
export const tile = '#121212';
// lighter than --a1..--a4 in global.css, so the line stays clear on the dark tile
export const markStops: [number, string][] = [[0, '#5b7fff'], [0.38, '#1aaef0'], [0.72, '#12c795'], [1, '#6fd02c']];

/** Standalone SVG. `radius` 0 gives a full-bleed square (iOS and Android round it themselves). */
export function markSvg({ radius = 15, scale = 1 }: { radius?: number; scale?: number } = {}) {
  const stops = markStops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('');
  const move = scale === 1 ? '' : ` transform="translate(${32 - 32 * scale} ${32 - 32 * scale}) scale(${scale})"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="9" y1="0" x2="55" y2="0">${stops}</linearGradient></defs><rect width="64" height="64" rx="${radius}" fill="${tile}"/><path${move} d="${markPath}" fill="none" stroke="url(#g)" stroke-width="${markWidth}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
