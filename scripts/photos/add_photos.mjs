// Lists new food photos in src/data/images.json: run `npm run add-photos`.
// Every <food id>-<number>.webp in public/img/foods that isn't listed yet is
// added with the Canva Pro credit below; entries still saying "to add" get it
// too. Entries you have edited by hand are left alone. Afterwards it lists
// anything still wrong; `npm run check-photos` gives the full report.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const CANVA = {
  author: 'Made with Canva Pro',
  license: 'Canva Content License',
  licenseUrl: 'https://www.canva.com/policies/content-license-agreement/',
  source: '',
  site: '',
};

const root = new URL('../../', import.meta.url);
const jsonUrl = new URL('src/data/images.json', root);
const images = JSON.parse(readFileSync(jsonUrl, 'utf8'));
const foods = JSON.parse(readFileSync(new URL('src/data/foods.json', root), 'utf8')).foods;
const nameOf = Object.fromEntries(foods.map((f) => [f.id, f.name]));
const files = readdirSync(new URL('public/img/foods/', root));

let added = 0, credited = 0;
const skipped = [];
for (const file of files) {
  if (file.startsWith('.') || file === 'images.json') continue;
  const m = file.match(/^(.+)-(\d+)\.webp$/);
  if (!m || !nameOf[m[1]]) { skipped.push(file); continue; }
  const list = (images[m[1]] ??= []);
  const entry = list.find((p) => p.file === file);
  if (!entry) {
    list.push({ file, title: `${nameOf[m[1]]}, photo ${m[2]}`, ...CANVA });
    added++;
  } else if (!entry.author || /to add/i.test(`${entry.author} ${entry.license} ${entry.site}`)) {
    Object.assign(entry, CANVA);
    credited++;
  }
}

// Foods A to Z, each food's photos in number order.
const num = (f) => Number(f.match(/-(\d+)\.webp$/)?.[1] ?? 0);
const sorted = {};
for (const f of [...foods].sort((a, b) => a.name.localeCompare(b.name))) if (images[f.id]?.length) sorted[f.id] = images[f.id].sort((a, b) => num(a.file) - num(b.file));
for (const id of Object.keys(images)) if (!sorted[id]) sorted[id] = images[id]; // unknown ids: check-photos reports them
writeFileSync(jsonUrl, JSON.stringify(sorted, null, 2) + '\n');

const total = Object.values(sorted).reduce((n, ps) => n + ps.length, 0);
console.log(`Added ${added} new photo(s), filled in ${credited} credit(s). ${total} photos listed for ${Object.keys(sorted).length} foods.`);
for (const f of skipped) console.log(`  skipped ${f}: name should be <food id>-<number>.webp, like kale-1.webp`);
