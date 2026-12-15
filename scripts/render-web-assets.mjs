// Usage: npm run assets:web
// Renders the PWA icons (public/icon-192.png, public/icon-512.png) and the default
// share image (app/opengraph-image.jpg, app/twitter-image.jpg) from assets/logo-mark.svg.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Playwright is not a project dependency (same as render-app-assets.js): install it globally or with npx first.
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mark = fs.readFileSync(path.join(root, 'assets/logo-mark.svg'), 'utf8').replace(/<!--.*?-->/s, '');
const BG = '#0B0C15';
const GOLD = '#F5C619';
const svg = (px) => mark.replace('<svg ', `<svg width="${px}" height="${px}" `);
const doc = (w, h, body) =>
  `<!doctype html><html><body style="margin:0;width:${w}px;height:${h}px;background:${BG};overflow:hidden">${body}</body></html>`;

// Icons are "any maskable": keep the mark well inside the 80% safe zone.
const icon = (size) =>
  doc(size, size, `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center">${svg(Math.round(size * 0.56))}</div>`);

const share = doc(1200, 630, `
  <div style="position:absolute;inset:0;background:radial-gradient(900px 500px at 85% 110%, rgba(245,198,25,.16), transparent 70%)"></div>
  <div style="position:relative;height:100%;box-sizing:border-box;padding:0 96px;display:flex;flex-direction:column;justify-content:center;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif">
    <div style="display:flex;align-items:center;gap:28px">
      ${svg(112)}
      <div style="font-weight:800;font-size:96px;letter-spacing:-2px;color:${GOLD}">Eth-Links</div>
    </div>
    <div style="margin-top:40px;font-weight:600;font-size:52px;line-height:1.15;color:#F4F4F6;max-width:960px">Find and book trusted local services in Ethiopia</div>
    <div style="margin-top:28px;font-size:32px;color:#A1A3B3">Cleaning · Repairs · Transport · Events · Chapa escrow</div>
  </div>`);

const b = await chromium.launch();
const shots = [
  ['public/icon-192.png', 192, 192, icon(192), 'png'],
  ['public/icon-512.png', 512, 512, icon(512), 'png'],
  ['app/opengraph-image.jpg', 1200, 630, share, 'jpeg'],
];
for (const [out, w, h, html, type] of shots) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.setContent(html);
  await p.screenshot({ path: path.join(root, out), type, ...(type === 'jpeg' ? { quality: 82 } : {}) });
  await p.close();
  console.log('wrote', out, fs.statSync(path.join(root, out)).size, 'bytes');
}
fs.copyFileSync(path.join(root, 'app/opengraph-image.jpg'), path.join(root, 'app/twitter-image.jpg'));
console.log('wrote app/twitter-image.jpg');
await b.close();
