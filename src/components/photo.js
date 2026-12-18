// Food photographs. Files live in public/img/foods/<id>-<n>.webp (512 × 512)
// and their author and licence in src/data/images.json, both written by
// scripts/photos/fetch_photos.py. images.json maps a food id to a list of photos:
//   { "kale": [{ "file": "kale-1.webp", "author", "license", "licenseUrl", "source", "title" }, ...] }
// A food without photos gets a plain coloured stand-in.
import images from '../data/images.json';
import { categories } from '../lib/data.js';
import { esc } from './ui.js';

// Colour family for the stand-in, reusing the nutrient group colours.
const TONE = {
  vegetable: 'trace', herb: 'trace', mushroom: 'major', seaweed: 'trace', fruit: 'water',
  nut: 'macro', seed: 'macro', legume: 'macro', grain: 'macro',
  dairy: 'major', plantmilk: 'major', egg: 'macro',
  poultry: 'fat', meat: 'fat', fish: 'major', shellfish: 'fat',
};

/** Colour family of a food (macro, fat, water, major or trace), from its category. */
export const toneOf = (food) => TONE[food.category] ?? 'trace';

export const photosOf = (food) => images[food.id] ?? [];
const src = (p) => `${import.meta.env.BASE_URL}img/foods/${p.file}`;

function standIn(food, cls) {
  return `<span class="photo photo-none g-${toneOf(food)} ${cls}" role="img" aria-label="${esc(food.name)} (no photo yet)">
      <span class="photo-none-cat">${esc(categories[food.category])}</span>
      <span class="photo-none-name">${esc(food.name)}</span>
    </span>`;
}

/** The nth photo of a food (0-based), or the stand-in if there is none. */
export function photoHTML(food, { n = 0, cls = '', eager = false } = {}) {
  const p = photosOf(food)[n];
  if (!p) return standIn(food, cls);
  return `<img class="photo ${cls}" src="${src(p)}" alt="${esc(food.name)}${n ? `, photo ${n + 1}` : ''}" width="512" height="512"
      ${eager ? '' : 'loading="lazy"'} decoding="async" draggable="false" />`;
}

/** How many slides a food's gallery has (the stand-in counts as one). */
export const slideCount = (food) => Math.max(1, photosOf(food).length);

/** Credit for one photo, e.g. "Jane Doe, CC BY-SA 4.0, Wikimedia Commons".
 * Parts without a link are plain text, and empty parts are left out. */
export function creditHTML(p) {
  const link = (text, url) => (url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text));
  return [
    p.author && esc(p.author),
    p.license && link(p.license, p.licenseUrl || p.source),
    link(p.site || (p.source ? 'Wikimedia Commons' : ''), p.source),
  ].filter(Boolean).join(', ');
}

/** "Photos: ..." line for every photo of a food, or '' if it has none. */
export function creditsHTML(food) {
  const ps = photosOf(food);
  if (!ps.length) return '';
  const credits = [...new Set(ps.map(creditHTML))]; // the same credit once
  return `<p class="credit">${ps.length === 1 ? 'Photo' : 'Photos'}: ${credits.join('; ')}. <a href="./credits.html">All photo credits</a></p>`;
}
