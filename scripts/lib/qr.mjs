// Shared helpers: QR codes (SVG + PNG) labelled with a name, and 1200x630 share cards.
import QRCode from 'qrcode';
import { Resvg } from '@resvg/resvg-js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const FONT = 'DejaVu Sans, Arial, sans-serif';

// Raw QR as an SVG <g>-able string: returns { size, body } where body is the inner paths.
async function qrParts(url, dark = '#111827') {
  const svg = await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark, light: '#ffffff' } });
  const size = Number((svg.match(/viewBox="0 0 (\d+) \d+"/) || [])[1] || 33);
  const body = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return { size, body };
}

// A QR code with the name printed under it, so a saved or printed QR explains itself.
export async function labelledQrSvg(url, label) {
  const { size, body } = await qrParts(url);
  const W = 400, qrPx = 360, pad = 20, H = pad + qrPx + 60;
  const fs = Math.max(14, Math.min(30, Math.floor(720 / Math.max(String(label).length, 1))));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#ffffff"/>
<svg x="${pad}" y="${pad}" width="${qrPx}" height="${qrPx}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${body}</svg>
<text x="${W / 2}" y="${pad + qrPx + 38}" font-family="${FONT}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="#111827">${esc(label)}</text>
</svg>`;
}

export function svgToPng(svg, width) {
  return new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans' } }).render().asPng();
}

function wrap(text, max, lines) {
  const words = String(text || '').split(/\s+/).filter(Boolean); const out = []; let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) { out.push(cur.trim()); cur = w; if (out.length === lines) break; } else cur += ' ' + w;
  }
  if (out.length < lines && cur.trim()) out.push(cur.trim());
  if (out.length === lines && words.join(' ').length > out.join(' ').length) out[lines - 1] = out[lines - 1].replace(/.{0,2}$/, '…');
  return out;
}

// 1200x630 share card: name, owner, description, link and a QR code that opens the link.
export async function shareCardSvg({ kicker, title, owner, description, meta = [], link, qrUrl, siteName, theme = {} }) {
  const t = { bg: '#0e1311', text: '#f3efe6', muted: '#a3aa9c', primary: '#ff6b2c', secondary: '#2dd4bf', highlight: '#ffd23f', ...theme };
  const { size, body } = await qrParts(qrUrl || link);
  const titleLines = wrap(title, 20, 2), desc = wrap(description || 'New on GitHub', 46, 3);
  const ty = 200 + (titleLines.length - 1) * 74;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>
  <radialGradient id="g1" cx="0%" cy="0%" r="75%"><stop offset="0" stop-color="${t.primary}" stop-opacity=".45"/><stop offset="1" stop-color="${t.bg}" stop-opacity="0"/></radialGradient>
  <radialGradient id="g2" cx="85%" cy="110%" r="60%"><stop offset="0" stop-color="${t.secondary}" stop-opacity=".35"/><stop offset="1" stop-color="${t.bg}" stop-opacity="0"/></radialGradient>
</defs>
<rect width="1200" height="630" fill="${t.bg}"/><rect width="1200" height="630" fill="url(#g1)"/><rect width="1200" height="630" fill="url(#g2)"/>
<rect x="60" y="56" width="${Math.max(200, esc(kicker).length * 15 + 48)}" height="48" rx="24" fill="${t.highlight}"/>
<text x="84" y="88" font-family="${FONT}" font-size="22" font-weight="700" fill="#17130f">${esc(kicker)}</text>
${titleLines.map((l, i) => `<text x="60" y="${190 + i * 74}" font-family="${FONT}" font-size="64" font-weight="700" fill="${t.text}">${esc(l)}</text>`).join('')}
<text x="60" y="${ty + 48}" font-family="${FONT}" font-size="26" fill="${t.muted}">by ${esc(owner)}</text>
${desc.map((l, i) => `<text x="60" y="${ty + 108 + i * 40}" font-family="${FONT}" font-size="28" fill="${t.text}" opacity=".88">${esc(l)}</text>`).join('')}
<text x="60" y="520" font-family="${FONT}" font-size="22" fill="${t.muted}">${esc(meta.filter(Boolean).join('   ·   '))}</text>
<text x="60" y="572" font-family="${FONT}" font-size="26" font-weight="700" fill="${t.primary}">${esc(String(link).replace(/^https?:\/\//, ''))}</text>
<rect x="836" y="140" width="304" height="350" rx="28" fill="#ffffff"/>
<svg x="858" y="158" width="260" height="260" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${body}</svg>
<text x="988" y="452" font-family="${FONT}" font-size="22" font-weight="700" text-anchor="middle" fill="#17130f">Scan to open</text>
<text x="1140" y="590" font-family="${FONT}" font-size="22" font-weight="700" text-anchor="end" fill="${t.text}" opacity=".8">${esc(siteName)}</text>
</svg>`;
}
