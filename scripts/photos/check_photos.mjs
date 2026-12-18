// Checks the food photos before you push: run `npm run check-photos`.
//  - every file listed in src/data/images.json is in public/img/foods, with
//    exactly the same name (Windows ignores upper/lower case, the live site doesn't)
//  - every .webp in that folder is listed in images.json
//  - file names are <food id>-<number>.webp for a food that exists
//  - photos are 512 × 512 WebP, and credits are filled in
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const images = JSON.parse(readFileSync(new URL('src/data/images.json', root), 'utf8'));
const foods = JSON.parse(readFileSync(new URL('src/data/foods.json', root), 'utf8')).foods;
const ids = new Set(foods.map((f) => f.id));
const dir = new URL('public/img/foods/', root);
const files = readdirSync(dir).filter((f) => !f.startsWith('.'));
const problems = [], warnings = [];

/** Width and height of a WebP file, or null if it isn't one. */
function webpSize(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
  if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return [1 + (b & 0x3fff), 1 + ((b >> 14) & 0x3fff)]; }
  if (kind === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  return null;
}

const listed = new Set();
for (const [id, photos] of Object.entries(images)) {
  if (!ids.has(id)) problems.push(`images.json: "${id}" is not a food id`);
  for (const p of photos) {
    listed.add(p.file);
    if (!files.includes(p.file)) {
      const near = files.find((f) => f.toLowerCase() === p.file.toLowerCase());
      problems.push(near ? `${p.file}: the file is named "${near}". Rename it to exactly "${p.file}" (lower case)` : `${p.file}: listed in images.json but not in public/img/foods`);
      continue;
    }
    const size = webpSize(readFileSync(new URL(p.file, dir)));
    if (!size) problems.push(`${p.file}: not a WebP image`);
    else if (size[0] !== 512 || size[1] !== 512) warnings.push(`${p.file}: ${size[0]} × ${size[1]}, expected 512 × 512`);
    if (!p.author || /to add/i.test(`${p.author} ${p.license} ${p.site}`)) warnings.push(`${p.file}: credit not filled in`);
  }
}
for (const f of files) {
  const m = f.match(/^(.+)-(\d+)\.webp$/);
  if (f === 'images.json') continue;
  if (!m) problems.push(`${f}: name should be <food id>-<number>.webp, like kale-1.webp`);
  else if (!ids.has(m[1])) problems.push(`${f}: "${m[1]}" is not a food id`);
  else if (!listed.has(f)) problems.push(`${f}: not listed in src/data/images.json, so the site won't show it`);
}

const count = Object.values(images).reduce((n, ps) => n + ps.length, 0);
console.log(`${count} photos listed for ${Object.keys(images).length} foods, ${files.length} files in public/img/foods.`);
for (const w of warnings) console.log(`  warning: ${w}`);
for (const p of problems) console.log(`  PROBLEM: ${p}`);
console.log(problems.length ? `${problems.length} problem(s) to fix.` : 'No problems.');
process.exitCode = problems.length ? 1 : 0;
