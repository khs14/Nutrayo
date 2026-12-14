// Small shared rendering helpers.
import { categories, levelOf, pctDV, perServing, nutrientById, formatAmount, formatPct } from '../lib/data.js';
import { store } from '../lib/store.js';
import { excludedReason } from '../lib/filters.js';
import { tierById, tasteLabel } from '../lib/taste.js';
import { icons } from './markup.js';

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** "B12" -> B<sub>12</sub>, "ω3" -> ω<sub>3</sub> */
export const symbolHTML = (s) => esc(s).replace(/^([A-Za-zω])(\d+)$/, '$1<sub>$2</sub>');

export { icons };

// One polite live region per page for short spoken updates ("Kale: S tier").
// It stays in the page while the content around it is redrawn, so screen
// readers notice when its text changes.
let live = null;
export function announce(text) {
  if (!live) {
    live = document.createElement('p');
    live.className = 'sr-only';
    live.setAttribute('role', 'status');
    document.body.append(live);
  }
  live.textContent = '';
  setTimeout(() => { live.textContent = text; }, 60); // clear first, so the same text is read again
}

export function reactionButtons(food) {
  const liked = store.liked.has(food.id);
  const hidden = store.hidden.has(food.id);
  return `
    <span class="reactions">
      <button type="button" class="react like" data-like="${food.id}" aria-pressed="${liked}"
        title="${liked ? 'Remove from liked' : 'Like'}" aria-label="${liked ? 'Unlike' : 'Like'} ${esc(food.name)}">${icons.heart}</button>
      <button type="button" class="react hide" data-hide="${food.id}" aria-pressed="${hidden}"
        title="${hidden ? 'Show this food again' : "Hide, I don't eat this"}" aria-label="${hidden ? 'Unhide' : 'Hide'} ${esc(food.name)}">${icons.hide}</button>
    </span>`;
}

/** Small badge for a ranked or want-to-try food, '' for anything else. */
export function tasteBadge(v) {
  if (tierById[v]) return `<span class="tb tb-${v}" title="${esc(tasteLabel(v))}"><span aria-hidden="true">${v}</span><span class="sr-only">${esc(tasteLabel(v))}</span></span>`;
  if (v === 'try' || v === 'new') return `<span class="tb tb-try" title="${esc(tasteLabel(v))}"><span aria-hidden="true">Try</span><span class="sr-only">${esc(tasteLabel(v))}</span></span>`;
  return '';
}

const opt = (value, label, cur) => `<option value="${value}"${value === (cur ?? '') ? ' selected' : ''}>${label}</option>`;
const tierOpt = (id, cur) => opt(id, `${id} ${tierById[id].emoji} ${tierById[id].label}`, cur);

/**
 * A dropdown to set what you think of a food: a tier, like, dislike, want to
 * try, or no opinion. shell.js saves the change on every page.
 */
export function tasteSelect(food, { label = `Your taste for ${food.name}` } = {}) {
  const v = store.taste(food.id);
  return `<label class="taste-pick"><span class="sr-only">${esc(label)}</span>
    <select data-taste="${food.id}">
      <optgroup label="Liked: in My foods">${['S', 'A', 'B'].map((t) => tierOpt(t, v)).join('')}${opt('like', 'Liked, not ranked', v)}</optgroup>
      <optgroup label="Neutral">${tierOpt('C', v)}</optgroup>
      <optgroup label="Disliked: hidden">${['D', 'F'].map((t) => tierOpt(t, v)).join('')}${opt('hide', 'Disliked, not ranked', v)}</optgroup>
      <optgroup label="Not tried">${opt('try', 'Want to try', v)}${v === 'new' ? opt('new', 'Never tried', v) : ''}</optgroup>
      ${opt('', 'No opinion', v)}
    </select></label>`;
}

/**
 * Run a redraw of `container` and put keyboard focus back on the same control
 * (a taste dropdown, heart, hide or remove button), since redrawing replaces it.
 */
export function keepFocus(container, redraw) {
  const a = document.activeElement;
  const key = container.contains(a) && ['taste', 'like', 'hide', 'untry'].find((k) => a.dataset?.[k]);
  redraw();
  if (key) container.querySelector(`[data-${key}="${a.dataset[key]}"]`)?.focus({ preventScroll: true });
}

/**
 * One food line. With `nutrientId` it shows %DV and amount per serving.
 * `link` makes the name a link to the table page instead of an in-page button.
 */
export function foodRow(food, { nutrientId, link = false, extra = '' } = {}) {
  const reason = excludedReason(food, store.prefs, store.hidden);
  const level = nutrientId ? levelOf(food, nutrientId) : null;
  const nameEl = link
    ? `<a class="food-name" href="./index.html#f=${food.id}">${esc(food.name)}</a>`
    : `<button type="button" class="food-name" data-food="${food.id}">${esc(food.name)}</button>`;
  const amount = nutrientId
    ? `<span class="amt"><strong>${formatPct(pctDV(food, nutrientId))}</strong><small>${formatAmount(perServing(food, nutrientId), nutrientById[nutrientId].unit)}</small></span>`
    : '';
  return `
    <li class="food-row${reason ? ' is-out' : ''}${store.taste(food.id) === 'like' ? ' is-liked' : ''}">
      ${level ? `<span class="lvl lvl-${level}" title="${level === 'high' ? 'Rich source' : 'Good source'}"></span>` : ''}
      <span class="food-main">
        <span class="food-title">${nameEl}${tasteBadge(store.taste(food.id))}</span>
        <span class="food-meta">${esc(nutrientId ? `${food.form}, ${food.serving.label}` : `${categories[food.category]}, ${food.form.toLowerCase()}`)}${reason ? ` <span class="why-out">${esc(reason)}</span>` : ''}</span>
      </span>
      ${amount}
      ${reactionButtons(food)}
      ${extra}
    </li>`;
}
