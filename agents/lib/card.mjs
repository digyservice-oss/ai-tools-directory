// Makes a 1080x1080 PNG post image (Instagram / X / WhatsApp) for a GitHub repo or tool.
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { p, site } from './core.mjs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
function wrap(text, max, lines) {
  const words = String(text || '').split(/\s+/); const out = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > max) { out.push(cur.trim()); cur = w; if (out.length === lines) break; } else cur += ' ' + w; }
  if (out.length < lines && cur.trim()) out.push(cur.trim());
  if (out.length === lines && words.join(' ').length > out.join(' ').length) out[lines - 1] = out[lines - 1].replace(/.{0,3}$/, '…');
  return out;
}

export function makeCard({ kicker, title, subtitle, description, stats = [], qrFile, footer, outRel }) {
  const t = site.theme?.dark || site.theme || {};
  const qr = qrFile && fs.existsSync(p('public/qr', qrFile)) ? fs.readFileSync(p('public/qr', qrFile), 'utf8') : '';
  const qrInner = qr.replace(/^[\s\S]*?<svg[^>]*viewBox="0 0 (\d+) (\d+)"[^>]*>/, (m, w, h) => `<svg x="800" y="800" width="200" height="${Math.round(200 * h / w)}" viewBox="0 0 ${w} ${h}">`);
  const titleLines = wrap(title, 22, 2), descLines = wrap(description, 44, 4);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080">
  <defs>
    <radialGradient id="a" cx="15%" cy="0%" r="80%"><stop offset="0" stop-color="${t.tertiary || '#7b6bff'}" stop-opacity=".55"/><stop offset="1" stop-color="${t.bg || '#0a0b14'}" stop-opacity="0"/></radialGradient>
    <radialGradient id="b" cx="100%" cy="100%" r="70%"><stop offset="0" stop-color="${t.secondary || '#ff6b5b'}" stop-opacity=".45"/><stop offset="1" stop-color="${t.bg || '#0a0b14'}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1080" height="1080" fill="${t.bg || '#0a0b14'}"/><rect width="1080" height="1080" fill="url(#a)"/><rect width="1080" height="1080" fill="url(#b)"/>
  <rect x="80" y="80" width="${Math.max(260, esc(kicker).length * 19 + 60)}" height="64" rx="32" fill="${t.primary || '#c6ff3d'}"/>
  <text x="110" y="122" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" font-weight="700" fill="#0a0b14">${esc(kicker)}</text>
  ${titleLines.map((l, i) => `<text x="80" y="${270 + i * 100}" font-family="DejaVu Sans, Arial, sans-serif" font-size="86" font-weight="700" fill="${t.text || '#fff'}">${esc(l)}</text>`).join('')}
  <text x="80" y="${270 + titleLines.length * 100 - 30}" font-family="DejaVu Sans, Arial, sans-serif" font-size="34" fill="${t.muted || '#a0a6c8'}">${esc(subtitle || '')}</text>
  ${descLines.map((l, i) => `<text x="80" y="${470 + i * 54}" font-family="DejaVu Sans, Arial, sans-serif" font-size="38" fill="${t.text || '#fff'}" opacity=".85">${esc(l)}</text>`).join('')}
  ${stats.slice(0, 3).map((s, i) => `<rect x="${80 + i * 230}" y="770" width="210" height="110" rx="22" fill="#ffffff" fill-opacity=".07" stroke="#ffffff" stroke-opacity=".15"/><text x="${105 + i * 230}" y="825" font-family="DejaVu Sans, Arial, sans-serif" font-size="${String(s.value).length > 7 ? 28 : 40}" font-weight="700" fill="${t.primary || '#c6ff3d'}">${esc(s.value)}</text><text x="${105 + i * 230}" y="860" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" fill="${t.muted || '#a0a6c8'}">${esc(s.label)}</text>`).join('')}
  ${qrInner ? `<rect x="788" y="788" width="224" height="250" rx="20" fill="#fff"/>${qrInner}` : ''}
  <text x="80" y="990" font-family="DejaVu Sans, Arial, sans-serif" font-size="34" font-weight="700" fill="${t.text || '#fff'}">${esc(site.name)}</text>
  <text x="80" y="1030" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" fill="${t.muted || '#a0a6c8'}">${esc(footer || site.tagline)}</text>
</svg>`;
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1080 }, font: { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans' } }).render().asPng();
  fs.mkdirSync(p(outRel, '..'), { recursive: true });
  fs.writeFileSync(p(outRel), png);
  return outRel;
}
