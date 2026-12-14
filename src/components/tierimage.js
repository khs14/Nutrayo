// Draws a tier list as a PNG, for saving or sharing. Plain canvas, no libraries.
// The image always uses the light colours, so it reads the same wherever it's posted.
import { SITE_URL } from '../config.js';

// Same colours as the tier labels in styles.css (.tl-S ... .tl-never).
export const TIER_COLORS = {
  S: '#f4a3a3', A: '#f7c08f', B: '#f5dc8a', C: '#cfe39a', D: '#a9d8d0', F: '#b8c3ea', never: '#e4ddcc',
};
// Light-mode food tone colours (see --macro ... --trace in styles.css).
const TONES = { macro: '#b8861b', fat: '#d96d22', water: '#b0386a', major: '#3d66a8', trace: '#1f857c' };

const W = 1080;            // logical width; drawn at 2x for sharp text
const PAD = 40;
const LABEL_W = 132;
const CHIP_H = 40;
const CHIP_GAP = 8;
const ROW_PAD = 12;
const INK = '#17241c';
const MUTED = '#56655c';
const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif';
const BODY = '"Atkinson Hyperlegible", system-ui, sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shorten text with an ellipsis until it fits maxW. */
function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Split text into at most two lines that fit maxW (the second is shortened if needed). */
function wrap(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return [text];
  const words = text.split(' ');
  let first = words[0];
  let i = 1;
  while (i < words.length && ctx.measureText(`${first} ${words[i]}`).width <= maxW) first += ` ${words[i++]}`;
  return [fit(ctx, first, maxW), fit(ctx, words.slice(i).join(' '), maxW)].filter(Boolean);
}

/** Positions for one row's chips: [{ x, y, w, text, tone }] relative to the row's item area. */
function layoutRow(ctx, items, areaW) {
  ctx.font = `16px ${BODY}`;
  const out = [];
  let x = 0, y = 0;
  for (const it of items) {
    const text = fit(ctx, it.name, areaW - 40);
    const w = Math.ceil(ctx.measureText(text).width) + 40; // 14 dot area + padding
    if (x > 0 && x + w > areaW) { x = 0; y += CHIP_H + CHIP_GAP; }
    out.push({ x, y, w, text, tone: it.tone });
    x += w + CHIP_GAP;
  }
  const h = items.length ? y + CHIP_H : CHIP_H;
  return { chips: out, h };
}

/**
 * rows: [{ id, letter, label, items: [{ name, tone }] }] in display order.
 * Returns a PNG Blob.
 */
export async function tierListImage(rows, { title = 'My food tier list', subtitle = '' } = {}) {
  // Use the site's fonts if they're available; fall back quietly if not.
  try {
    await Promise.race([
      Promise.all([document.fonts.load(`700 40px ${DISPLAY}`), document.fonts.load(`16px ${BODY}`)]),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  } catch { /* system fonts are fine */ }

  const measure = document.createElement('canvas').getContext('2d');
  const areaW = W - PAD * 2 - LABEL_W - ROW_PAD * 2;
  const laid = rows.map((r) => ({ ...r, ...layoutRow(measure, r.items, areaW) }));
  const headH = subtitle ? 104 : 80;
  const rowsH = laid.reduce((s, r) => s + Math.max(r.h + ROW_PAD * 2, 76), 0) + (laid.length - 1) * 4;
  const footH = 70;
  const H = PAD + headH + rowsH + footH + PAD - 20;

  // 2x for sharp text, unless that passes the canvas size some phones allow.
  const scale = W * H * 4 <= 16_000_000 ? 2 : 1;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#f2f5ef';
  ctx.fillRect(0, 0, W, H);

  // Title
  ctx.fillStyle = INK;
  ctx.font = `800 38px ${DISPLAY}`;
  ctx.fillText(fit(ctx, title, W - PAD * 2), PAD, PAD + 22);
  if (subtitle) {
    ctx.fillStyle = MUTED;
    ctx.font = `17px ${BODY}`;
    ctx.fillText(fit(ctx, subtitle, W - PAD * 2), PAD, PAD + 62);
  }

  // Rows
  let y = PAD + headH;
  for (const r of laid) {
    const rowH = Math.max(r.h + ROW_PAD * 2, 76);
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, PAD, y, W - PAD * 2, rowH, 10);
    ctx.fill();
    ctx.save();
    roundRect(ctx, PAD, y, W - PAD * 2, rowH, 10);
    ctx.clip();
    ctx.fillStyle = TIER_COLORS[r.id] ?? '#e4ddcc';
    ctx.fillRect(PAD, y, LABEL_W, rowH);
    ctx.restore();

    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    const cx = PAD + LABEL_W / 2;
    if (r.letter) {
      ctx.font = `800 34px ${DISPLAY}`;
      ctx.fillText(r.letter, cx, y + rowH / 2 - 12);
      ctx.font = `13px ${BODY}`;
      const lines = wrap(ctx, r.label, LABEL_W - 14);
      const top = y + rowH / 2 + (lines.length > 1 ? 14 : 20);
      lines.forEach((l, i) => ctx.fillText(l, cx, top + i * 16));
    } else {
      ctx.font = `700 17px ${DISPLAY}`;
      ctx.fillText(fit(ctx, r.label, LABEL_W - 12), cx, y + rowH / 2);
    }
    ctx.textAlign = 'left';

    const ax = PAD + LABEL_W + ROW_PAD;
    const ay = y + Math.max(ROW_PAD, (rowH - r.h) / 2);
    if (!r.items.length) {
      ctx.fillStyle = '#9aa69e';
      ctx.font = `16px ${BODY}`;
      ctx.fillText('–', ax + 4, ay + CHIP_H / 2);
    }
    ctx.font = `16px ${BODY}`;
    for (const c of r.chips) {
      ctx.fillStyle = '#f2f5ef';
      roundRect(ctx, ax + c.x, ay + c.y, c.w, CHIP_H, 8);
      ctx.fill();
      ctx.strokeStyle = '#d3dbd1';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = TONES[c.tone] ?? TONES.trace;
      ctx.beginPath();
      ctx.arc(ax + c.x + 16, ay + c.y + CHIP_H / 2, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.fillText(c.text, ax + c.x + 28, ay + c.y + CHIP_H / 2 + 1);
    }
    y += rowH + 4;
  }

  // Attribution
  const host = SITE_URL.replace(/^https?:\/\//, '').replace(/\/$/, '');
  ctx.fillStyle = INK;
  ctx.font = `700 18px ${DISPLAY}`;
  ctx.fillText('Made with Nutrayo', PAD, y + 30);
  const made = ctx.measureText('Made with Nutrayo ').width;
  ctx.fillStyle = MUTED;
  ctx.font = `16px ${BODY}`;
  ctx.fillText(`· ${host}`, PAD + made, y + 31);
  ctx.textAlign = 'right';
  ctx.fillText('Ranked by taste, not nutrition', W - PAD, y + 31);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the image'))), 'image/png'));
}
