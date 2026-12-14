// Photo credits: every food photo with its author, licence and source,
// grouped by food type. Built from src/data/images.json.
import { mountShell } from '../components/shell.js';
import { store } from '../lib/store.js';
import { foods, categories } from '../lib/data.js';
import { photosOf, photoHTML, creditHTML } from '../components/photo.js';
import { esc } from '../components/ui.js';

const root = document.getElementById('credits');
const withPhotos = foods.filter((f) => photosOf(f).length);
const total = withPhotos.reduce((n, f) => n + photosOf(f).length, 0);
const missing = foods.length - withPhotos.length;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const groups = Object.keys(categories)
  .map((cat) => ({ cat, list: withPhotos.filter((f) => f.category === cat) }))
  .filter((g) => g.list.length);

root.innerHTML = total === 0
  ? '<p class="empty-note">No photos yet. Foods show a coloured card until their photos are added.</p>'
  : `<p class="credits-count">${plural(total, 'photo')} of ${plural(withPhotos.length, 'food')}.${missing ? ` ${plural(missing, 'food')} ${missing === 1 ? 'has' : 'have'} no photo yet.` : ''}</p>
    ${groups.map(({ cat, list }) => `
      <section class="credits-group">
        <h2>${esc(categories[cat])}</h2>
        <ul class="credit-list">
          ${list.flatMap((f) => photosOf(f).map((p, n) => `
            <li class="credit-item">
              ${photoHTML(f, { n, cls: 'credit-thumb' })}
              <div>
                <p class="credit-food">${esc(f.name)}${photosOf(f).length > 1 ? ` <span>${n + 1} of ${photosOf(f).length}</span>` : ''}</p>
                <p class="credit-title">${esc(p.title)}</p>
                <p class="credit-who">${creditHTML(p)}</p>
              </div>
            </li>`)).join('')}
        </ul>
      </section>`).join('')}`;

mountShell('credits');
store.init();
