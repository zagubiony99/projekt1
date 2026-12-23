// Writes the icon files in public/ from the mark in src/lib/mark.ts: npm run icons
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { markSvg } from '../src/lib/mark.ts';

const png = (svg: string, size: number) => Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());

// .ico container holding PNG images (supported by every current browser)
function ico(sizes: number[]) {
  const images = sizes.map((s) => png(markSvg(), s));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  sizes.forEach((s, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(s, at);
    head.writeUInt8(s, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(images[i].length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += images[i].length;
  });
  return Buffer.concat([head, ...images]);
}

const out = (name: string, data: string | Buffer) => writeFileSync(new URL(`../public/${name}`, import.meta.url), data);
out('icon.svg', `${markSvg()}\n`);
out('favicon.ico', ico([16, 32, 48]));
out('apple-touch-icon.png', png(markSvg({ radius: 0, scale: 0.86 }), 180));
out('icon-192.png', png(markSvg(), 192));
out('icon-512.png', png(markSvg(), 512));
// Android crops this one to its own shape, so the mark stays inside the safe zone
out('icon-maskable-512.png', png(markSvg({ radius: 0, scale: 0.74 }), 512));
console.log('icons written to public/');
