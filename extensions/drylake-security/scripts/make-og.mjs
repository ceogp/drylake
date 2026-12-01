// Builds the 1200x630 social share image (Open Graph / Twitter) from the real dashboard screenshot.
import path from "node:path";
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const out = path.resolve(root, "..", "..", "public", "og", "drylake-og.png");
mkdirSync(path.dirname(out), { recursive: true });

const shot = await sharp(path.join(root, "media", "screens", "code-review.png"))
  .extract({ left: 40, top: 70, width: 1320, height: 900 })
  .resize(700, 477)
  .png()
  .toBuffer();

const svg = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="g1" cx="10%" cy="0%" r="80%"><stop offset="0" stop-color="#2dd4bf" stop-opacity=".28"/><stop offset="1" stop-color="#0b1012" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="100%" cy="100%" r="70%"><stop offset="0" stop-color="#a78bfa" stop-opacity=".22"/><stop offset="1" stop-color="#0b1012" stop-opacity="0"/></radialGradient>
    <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2dd4bf"/><stop offset="1" stop-color="#38bdf8"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#0b1012"/><rect width="1200" height="630" fill="url(#g1)"/><rect width="1200" height="630" fill="url(#g2)"/>
  <g transform="translate(60,70) scale(2.2)"><path d="M16 2 4 7v8.5c0 7.2 5 12.6 12 14.5 7-1.9 12-7.3 12-14.5V7L16 2Z" fill="none" stroke="url(#lg)" stroke-width="1.8"/><path d="M9 18c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0M9 13.5c2.2-1.6 4.4-1.6 6.6 0s4.4 1.6 6.6 0" stroke="url(#lg)" stroke-width="1.8" stroke-linecap="round" fill="none"/></g>
  <text x="140" y="115" font-family="Segoe UI, Arial, sans-serif" font-size="44" font-weight="700" fill="#f8fafc">DryLake</text>
  <text x="60" y="215" font-family="Segoe UI, Arial, sans-serif" font-size="40" font-weight="700" fill="#f8fafc">AI Agent &amp; MCP</text>
  <text x="60" y="265" font-family="Segoe UI, Arial, sans-serif" font-size="40" font-weight="700" fill="#f8fafc">Security Scanner</text>
  <text x="60" y="325" font-family="Segoe UI, Arial, sans-serif" font-size="22" fill="#a7b4b8">Leaked keys · vulnerable code ·</text>
  <text x="60" y="355" font-family="Segoe UI, Arial, sans-serif" font-size="22" fill="#a7b4b8">poisoned MCP servers · unsafe agents</text>
  <text x="60" y="405" font-family="Segoe UI, Arial, sans-serif" font-size="22" fill="#2dd4bf" font-weight="600">Learns from you · local LLM agent</text>
  <rect x="60" y="470" width="300" height="56" rx="12" fill="url(#lg)"/>
  <text x="210" y="506" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="700" fill="#042f2e">Free for VS Code &amp; Cursor</text>
  <text x="60" y="585" font-family="Segoe UI, Arial, sans-serif" font-size="18" fill="#7c8b90">by Xupra · xupracorp.com</text>
  <rect x="455" y="75" width="712" height="489" rx="14" fill="#1f1f1f" stroke="#2f3f42" stroke-width="2"/>
</svg>`;

await sharp(Buffer.from(svg)).composite([{ input: shot, left: 461, top: 81 }]).png({ compressionLevel: 9 }).toFile(out);
console.log("ok", out);
