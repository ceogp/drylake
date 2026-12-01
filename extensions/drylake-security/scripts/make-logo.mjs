// 400x400 PNG logo for MCP directories (Cline marketplace etc.), rendered from the site icon.
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..", "..", "..");
const svg = `<svg width="400" height="400" xmlns="http://www.w3.org/2000/svg">
  <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2dd4bf"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs>
  <rect width="400" height="400" rx="80" fill="#0b1012"/>
  <g transform="translate(72,64) scale(8)"><path d="M16 2 4 7v8.5c0 7.2 5 12.6 12 14.5 7-1.9 12-7.3 12-14.5V7L16 2Z" fill="none" stroke="url(#lg)" stroke-width="1.8"/><path d="M9 18c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0M9 13.5c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0" stroke="url(#lg)" stroke-width="1.8" stroke-linecap="round" fill="none"/></g>
</svg>`;
const out = path.join(root, "public", "drylake-logo-400.png");
await sharp(Buffer.from(svg)).png().toFile(out);
console.log("ok", out);
