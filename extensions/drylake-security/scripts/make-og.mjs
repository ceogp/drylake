// Builds the 1200x630 social share image (Open Graph / Twitter) from the real Quantum-Safe Check card.
// Run scripts/make-images.mjs (or the quantum card screenshot) first so media/screens/quantum-card.png exists.
import path from "node:path";
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const out = path.resolve(root, "..", "..", "public", "og", "drylake-og.png");
mkdirSync(path.dirname(out), { recursive: true });

const W = 700;
const H = 420;
const shot = await sharp(path.join(root, "media", "screens", "quantum-card.png"))
  .resize(W, H, { fit: "cover", position: "top" })
  .png()
  .toBuffer();

const font = "Segoe UI, Arial, sans-serif";
const svg = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="g1" cx="10%" cy="0%" r="80%"><stop offset="0" stop-color="#a78bfa" stop-opacity=".26"/><stop offset="1" stop-color="#0b1012" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="100%" cy="100%" r="70%"><stop offset="0" stop-color="#2dd4bf" stop-opacity=".20"/><stop offset="1" stop-color="#0b1012" stop-opacity="0"/></radialGradient>
    <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2dd4bf"/><stop offset="1" stop-color="#a78bfa"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#0b1012"/><rect width="1200" height="630" fill="url(#g1)"/><rect width="1200" height="630" fill="url(#g2)"/>
  <g transform="translate(60,70) scale(2.2)"><path d="M16 2 4 7v8.5c0 7.2 5 12.6 12 14.5 7-1.9 12-7.3 12-14.5V7L16 2Z" fill="none" stroke="url(#lg)" stroke-width="1.8"/><path d="M9 18c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0M9 13.5c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0" stroke="url(#lg)" stroke-width="1.8" stroke-linecap="round" fill="none"/></g>
  <text x="140" y="115" font-family="${font}" font-size="44" font-weight="700" fill="#f8fafc">DryLake</text>
  <text x="60" y="215" font-family="${font}" font-size="42" font-weight="700" fill="#f8fafc">Is your code ready</text>
  <text x="60" y="265" font-family="${font}" font-size="42" font-weight="700" fill="#f8fafc">for quantum?</text>
  <text x="60" y="325" font-family="${font}" font-size="22" fill="#a7b4b8">Find every RSA, ECC and</text>
  <text x="60" y="355" font-family="${font}" font-size="22" fill="#a7b4b8">Diffie-Hellman use in your code</text>
  <text x="60" y="405" font-family="${font}" font-size="22" fill="#c4b5fd" font-weight="600">NIST plans to retire RSA &amp; ECC by 2030</text>
  <rect x="60" y="470" width="300" height="56" rx="12" fill="url(#lg)"/>
  <text x="210" y="506" text-anchor="middle" font-family="${font}" font-size="22" font-weight="700" fill="#1e1036">Free for VS Code &amp; Cursor</text>
  <text x="60" y="585" font-family="${font}" font-size="18" fill="#7c8b90">by Xupra · drylake.xupracorp.com</text>
  <rect x="455" y="100" width="${W + 12}" height="${H + 12}" rx="14" fill="#1f1f1f" stroke="#3b2f5c" stroke-width="2"/>
</svg>`;

await sharp(Buffer.from(svg)).composite([{ input: shot, left: 461, top: 106 }]).png({ compressionLevel: 9 }).toFile(out);
console.log("ok", out);
