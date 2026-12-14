// "My foods": what the foods you've liked cover, by food type and by nutrient.
// Above that, a "Your foods" dropdown (closed at first) lists every food you
// have an opinion on, grouped (liked by tier, want to try, meh, disliked), to
// change or add to. Liking a food is not the same as eating it, so
// coverage is framed as your favourite foods, not a diet assessment.
//
// Changes made here go through the shared store, so the table, Taste Lab and
// the Saved drawer show them straight away, and the other way round.
import { store } from '../lib/store.js';
import { mountShell } from '../components/shell.js';
import { esc, symbolHTML, foodRow, tasteBadge, tasteSelect, keepFocus, announce } from '../components/ui.js';
import { foods, foodById, nutrients, nutrientById, categories, foodsFor, pctDV, measuredCount } from '../lib/data.js';
import { isAllowed, excludedReason } from '../lib/filters.js';
import { coverage } from '../lib/coverage.js';
import { TIERS, tasteGroup, tasteLabel } from '../lib/taste.js';

const root = document.getElementById('my-foods');
const SUGGESTIONS = 3;

const allowed = (f) => isAllowed(f, store.prefs, store.hidden);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Best foods to fill a gap: allowed, not liked yet, foods you want to try first, then highest %DV. */
function suggestionsFor(nId) {
  const { high, good } = foodsFor(nId);
  const picks = [...high, ...good].filter((f) => allowed(f) && !store.liked.has(f.id));
  const toTry = picks.filter((f) => tasteGroup(store.taste(f.id)) === 'try');
  return [...toTry, ...picks.filter((f) => !toTry.includes(f))].slice(0, SUGGESTIONS);
}

/* ---------- Your foods: the editable collection ---------- */
let last = null;  // { id, before, value, note } the last change made on this page, for Undo
let addMsg = '';  // a message from the Add box that isn't a change (no match, already there)

/** Foods by group. Liked foods run S, A, B, then liked but not ranked. */
function collection() {
  const g = { liked: [], try: [], meh: [], disliked: [] };
  for (const [id, v] of store.tastes) {
    const f = foodById[id];
    const k = tasteGroup(v);
    if (f && k) g[k].push(f);
  }
  const order = ['S', 'A', 'B', 'like', 'D', 'F', 'hide'];
  const rank = (f) => order.indexOf(store.taste(f.id));
  g.liked.sort((a, b) => rank(a) - rank(b));
  g.disliked.sort((a, b) => rank(a) - rank(b));
  return g;
}

function tasteRow(f) {
  const reason = excludedReason(f, store.prefs, new Set());
  return `
    <li class="taste-row${reason ? ' is-out' : ''}">
      <span class="food-main">
        <span class="food-title"><a class="food-name" href="./index.html#f=${f.id}">${esc(f.name)}</a>${tasteBadge(store.taste(f.id))}</span>
        <span class="food-meta">${esc(categories[f.category])}${reason ? ` <span class="why-out">${esc(reason)}</span>` : ''}</span>
      </span>
      ${tasteSelect(f)}
    </li>`;
}

function groupHTML(key, title, list, note, empty) {
  return `
    <section class="mf-group mf-${key}" aria-labelledby="g-${key}">
      <h3 id="g-${key}">${title} <span class="n">${list.length}</span></h3>
      ${note ? `<p class="mf-group-note">${note}</p>` : ''}
      ${list.length ? `<ul class="taste-list">${list.map(tasteRow).join('')}</ul>` : `<p class="empty-note">${empty}</p>`}
    </section>`;
}

function statusHTML() {
  if (addMsg) return `<p class="mf-status">${addMsg}</p>`;
  // Changed again since (in another tab, or by a heart here): nothing to undo.
  if (last && (store.taste(last.id) ?? null) !== last.value) last = null;
  if (!last) return '<p class="mf-status"></p>';
  const f = foodById[last.id];
  return `<p class="mf-status"><strong>${esc(f.name)}: ${esc(tasteLabel(store.taste(f.id)))}.</strong>${last.note ? ` ${esc(last.note)}` : ''}
    <button type="button" class="link-btn inline" data-mf-undo>Undo</button></p>`;
}

function mineSection() {
  const g = collection();
  const total = g.liked.length + g.try.length + g.meh.length + g.disliked.length;
  const ranked = g.liked.filter((f) => TIERS.some((t) => t.id === store.taste(f.id))).length;
  const meh = g.meh.length ? `, ${g.meh.length} meh` : '';
  return `
    <details class="mf-mine"${mineOpen ? ' open' : ''}>
      <summary>
        <h2>Your foods</h2>
        <span class="mf-mine-count">${total ? `${g.liked.length} liked, ${g.try.length} to try${meh}, ${g.disliked.length} disliked` : 'Add, rank or change foods'}</span>
      </summary>
      <div class="mf-mine-body">
      <div class="mf-mine-head">
        <div>
          <p class="mf-lead">${total
            ? `${plural(g.liked.length, 'liked food')}${ranked ? ` (${ranked} ranked)` : ''}, ${g.try.length} to try${meh}, ${g.disliked.length} disliked. Change any of them here, or <a href="./taste-lab.html#tiers">rank them in the tier list</a>.`
            : 'Nothing yet. Add a food below, tap the heart next to any food, or <a href="./taste-lab.html">swipe in Taste Lab</a>.'}</p>
        </div>
        <form class="mf-add" data-mf-add>
          <label for="mf-add-food">Add a food</label>
          <div class="mf-add-row">
            <input id="mf-add-food" type="search" list="mf-food-options" placeholder="Try kale, salmon, lentils" autocomplete="off" />
            <select data-mf-add-as aria-label="Add as">
              <option value="like">Liked</option><option value="try">Want to try</option><option value="hide">Disliked</option>
            </select>
            <button type="submit" class="btn btn-quiet">Add</button>
          </div>
        </form>
      </div>
      ${statusHTML()}
      ${total ? `<div class="mf-groups">
        ${groupHTML('liked', 'Liked', g.liked, 'In My foods and counted below. S, A and B are ranked.', 'No liked foods yet.')}
        ${groupHTML('try', 'Want to try', g.try, "Never tried. They're suggested first when they fill a gap.", 'Swipe up in Taste Lab, or add one above.')}
        ${g.meh.length ? groupHTML('meh', 'Meh', g.meh, 'Ranked C: not in My foods, not hidden.', '') : ''}
        ${g.disliked.length ? `<details class="mf-group mf-disliked"${dislikedOpen ? ' open' : ''}>
            <summary><h3>Disliked <span class="n">${g.disliked.length}</span></h3></summary>
            <p class="mf-group-note">Hidden across the site and never suggested.</p>
            <ul class="taste-list">${g.disliked.map(tasteRow).join('')}</ul>
          </details>` : ''}
      </div>` : ''}
      </div>
    </details>`;
}
let dislikedOpen = false;
let revealDisliked = false; // a food was just moved into Disliked here: open the group to show it
let mineOpen = false; // the Your foods dropdown starts closed

/** One easy food per type to get started: the one rich in the most nutrients. */
function starterFoods() {
  return Object.keys(categories)
    .map((cat) => foods.filter((f) => f.category === cat && allowed(f)).sort((a, b) => b.high.length - a.high.length)[0])
    .filter(Boolean);
}

function coverageTable(covered) {
  return `
    <div class="mini mini-lg" aria-label="Nutrients covered by your liked foods">
      ${nutrients.map((n) => {
        const lvl = covered.get(n.id);
        return `<a class="mini-cell g-${n.group}${lvl ? ` on on-${lvl}` : ''}" style="--c:${n.col}; --r:${n.row}"
          href="#${lvl ? 'covered' : 'gap'}-${n.id}" title="${esc(n.name)}: ${lvl ? (lvl === 'high' ? 'rich source in your foods' : 'good source in your foods') : 'not covered yet'}">${symbolHTML(n.symbol)}</a>`;
      }).join('')}
    </div>`;
}

function typesSection(liked) {
  const cells = Object.entries(categories).map(([cat, label]) => {
    const inCat = foods.filter((f) => f.category === cat);
    const fits = inCat.filter(allowed);
    const mine = liked.filter((f) => f.category === cat);
    const state = !fits.length ? 'out' : mine.length ? 'done' : 'todo';
    const detail = state === 'out' ? 'Left out by your choices'
      : state === 'done' ? esc(mine.slice(0, 3).map((f) => f.name).join(', ')) + (mine.length > 3 ? ` and ${mine.length - 3} more` : '')
      : `<a href="./index.html#c=${cat}">Browse ${fits.length}</a>`;
    return `
      <li class="type type-${state}">
        <span class="type-mark" aria-hidden="true"></span>
        <div><p class="type-name">${esc(label)}${state === 'done' ? ` <span class="n">${mine.length}</span>` : ''}</p>
        <p class="type-detail">${detail}</p></div>
        <span class="sr-only">${state === 'done' ? 'Liked' : state === 'todo' ? 'Not liked yet' : 'Not in your choices'}</span>
      </li>`;
  });
  const todo = Object.keys(categories).filter((cat) => {
    const fits = foods.some((f) => f.category === cat && allowed(f));
    return fits && !liked.some((f) => f.category === cat);
  });
  return `
    <section class="mf-section" aria-labelledby="types-title">
      <h2 id="types-title">Food types</h2>
      <p class="mf-lead">${todo.length
        ? `You haven't liked anything from ${plural(todo.length, 'type')} yet: ${todo.map((c) => esc(categories[c].toLowerCase())).join(', ')}.`
        : 'You have liked foods from every type that fits your choices.'}</p>
      <ul class="types">${cells.join('')}</ul>
    </section>`;
}

function nutrientSection(liked) {
  const { covered, missing } = coverage(liked.map((f) => f.id));
  const gaps = missing.map((id) => nutrientById[id]);
  const gapHTML = gaps.map((n) => {
    const picks = suggestionsFor(n.id);
    const limited = n.source === 'ods';
    return `
      <li class="gap-item g-${n.group}" id="gap-${n.id}">
        <div class="gap-head">
          <a class="why-tile" href="./index.html#n=${n.id}" aria-label="See all foods for ${esc(n.name)}">${symbolHTML(n.symbol)}</a>
          <div><h3>${esc(n.name)}</h3><p>${esc(n.role)}</p></div>
        </div>
        ${limited ? `<p class="data-limit">Measured for only ${measuredCount[n.id]} foods, so your foods may contain it without it showing here.</p>` : ''}
        ${picks.length
          ? `<p class="col-head"><span>Foods that would cover it</span><span>% DV, amount</span></p><ul class="food-list">${picks.map((f) => foodRow(f, { nutrientId: n.id })).join('')}</ul>`
          : `<p class="gap">No food in the table covers it within your choices.${n.note ? ` ${esc(n.note)}` : ''}</p>`}
      </li>`;
  }).join('');

  const coveredHTML = nutrients.filter((n) => covered.has(n.id)).map((n) => {
    const from = liked
      .filter((f) => f.high.includes(n.id) || f.good.includes(n.id))
      .sort((a, b) => pctDV(b, n.id) - pctDV(a, n.id));
    return `<li id="covered-${n.id}"><span class="dot g-${n.group}"></span><strong>${esc(n.name)}</strong>
      <span class="covered-from">${from.map((f) => esc(f.name)).join(', ')}</span></li>`;
  }).join('');

  return `
    <section class="mf-section" aria-labelledby="nutrients-title">
      <h2 id="nutrients-title">Nutrients</h2>
      <p class="mf-lead">Your liked foods are a rich or good source of <strong>${covered.size} of ${nutrients.length}</strong> nutrients.${gaps.length ? ` ${plural(gaps.length, 'nutrient')} ${gaps.length === 1 ? "isn't" : "aren't"} covered yet.` : ' Every nutrient is covered.'}</p>
      <div class="mf-grid">
        <div class="mf-table">
          ${coverageTable(covered)}
          <ul class="mf-key"><li><span class="key-sw key-high"></span>Rich source</li><li><span class="key-sw key-good"></span>Good source</li><li><span class="key-sw key-none"></span>Not covered yet</li></ul>
        </div>
        <div class="mf-gaps">
          ${gaps.length ? `<h3 class="mf-sub">Not covered yet</h3><ul class="gap-list">${gapHTML}</ul>` : ''}
          ${covered.size ? `<details class="mf-covered"${gaps.length ? '' : ' open'}><summary>Covered (${covered.size})</summary><ul>${coveredHTML}</ul></details>` : ''}
        </div>
      </div>
    </section>`;
}

function render() {
  const hadFocus = root.contains(document.activeElement);
  keepFocus(root, draw);
  // The focused dropdown's food left the list (No opinion): don't drop focus
  // to the top of the page, go to Undo (or the Add box).
  if (hadFocus && !root.contains(document.activeElement)) {
    (root.querySelector('[data-mf-undo]') || root.querySelector('#mf-add-food'))?.focus({ preventScroll: true });
  }
}

function draw() {
  dislikedOpen = root.querySelector('.mf-disliked')?.open ?? dislikedOpen;
  if (revealDisliked) { dislikedOpen = true; revealDisliked = false; }
  mineOpen = root.querySelector('.mf-mine')?.open ?? mineOpen;
  const typed = root.querySelector('#mf-add-food');
  const addState = typed ? { value: typed.value, focused: document.activeElement === typed, as: root.querySelector('[data-mf-add-as]').value } : null;

  const allLiked = [...store.liked].map((id) => foodById[id]).filter(Boolean);
  const liked = allLiked.filter(allowed);
  const outside = allLiked.filter((f) => !allowed(f));
  const outsideNote = outside.length
    ? `<p class="note">${plural(outside.length, 'liked food')} ${outside.length === 1 ? "doesn't" : "don't"} fit your current choices and ${outside.length === 1 ? "isn't" : "aren't"} counted: ${outside.map((f) => `${esc(f.name)} (${esc(excludedReason(f, store.prefs, store.hidden).toLowerCase())})`).join(', ')}.</p>`
    : '';

  // Your foods (closed until opened), then the page as it always was.
  root.innerHTML = `
    ${mineSection()}
    ${liked.length ? `
      <p class="mf-summary">Based on <strong>${plural(liked.length, 'liked food')}</strong>. <button type="button" class="link-btn inline" data-open-saved>See or change your list</button></p>
      ${outsideNote}
      ${typesSection(liked)}
      ${nutrientSection(liked)}` : `
      ${outsideNote}
      <section class="mf-empty">
        <h2>You haven't liked any foods yet</h2>
        <p>Tap the heart next to a food, here or anywhere on the site, and this page shows which food types and nutrients your liked foods cover, and what to add to fill the gaps.</p>
        <h3>Some to start with, one from each type</h3>
        <ul class="food-list starter">${starterFoods().map((f) => foodRow(f)).join('')}</ul>
        <p><a class="btn btn-primary" href="./index.html">Browse the table</a></p>
      </section>`}
    <datalist id="mf-food-options">${foods.slice().sort((a, b) => a.name.localeCompare(b.name)).map((f) => `<option value="${esc(f.name)}"></option>`).join('')}</datalist>`;

  if (addState) {
    const input = root.querySelector('#mf-add-food');
    input.value = addState.value;
    root.querySelector('[data-mf-add-as]').value = addState.as;
    if (addState.focused) input.focus({ preventScroll: true });
  }
}

/* ---------- Changes made on this page ---------- */
// Only changes made in this section: from its dropdowns (the event bubbles up
// from them before the change is saved) or the Add box.
root.addEventListener('taste-change', (e) => {
  const f = foodById[e.detail.id];
  const reason = tasteGroup(e.detail.value) === 'liked' ? excludedReason(f, store.prefs, new Set()) : null;
  if (tasteGroup(e.detail.value) === 'disliked') revealDisliked = true;
  last = { id: e.detail.id, before: e.detail.before ?? null, value: e.detail.value || null, note: reason ? `${reason}, so it isn't counted while your diet and allergy choices are on.` : '' };
  addMsg = '';
});

root.addEventListener('click', (e) => {
  if (e.target.closest('[data-mf-undo]') && last) {
    const { id, before } = last;
    last = null;
    store.setTaste(id, before);
    announce(`Undone: ${foodById[id].name} is back to ${tasteLabel(before).toLowerCase()}.`);
    root.querySelector(`[data-taste="${id}"]`)?.focus({ preventScroll: true });
  }
});

// Accent-insensitive, so "jalapeno" finds Jalapeño.
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const findFood = (q) => {
  q = fold(q);
  if (!q) return null;
  return foods.find((f) => fold(f.name) === q)
    || foods.find((f) => fold(f.name).startsWith(q))
    || foods.find((f) => fold(f.name).includes(q));
};

root.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-mf-add]')) return;
  e.preventDefault();
  const input = root.querySelector('#mf-add-food');
  const f = findFood(input.value);
  if (!f) {
    addMsg = input.value.trim() ? `No food matches “${esc(input.value.trim())}”. Try a simpler name, like “bean” or “berry”.` : '';
    render();
    return;
  }
  const value = root.querySelector('[data-mf-add-as]').value;
  input.value = '';
  const before = store.taste(f.id);
  if (before === value) {
    addMsg = `<strong>${esc(f.name)}</strong> is already ${esc(tasteLabel(value).toLowerCase())}.`;
    render();
    return;
  }
  // A ranked food added as "Liked" or "Disliked" keeps its rank, and a
  // "Never tried" food added as "Want to try" stays never tried.
  const same = { like: 'liked', hide: 'disliked', try: 'try' }[value];
  if (same && tasteGroup(before) === same) {
    addMsg = `<strong>${esc(f.name)}</strong> is already ${same === 'try' ? 'on your try list' : same} (${esc(tasteLabel(before))}).`;
    render();
    return;
  }
  root.dispatchEvent(new CustomEvent('taste-change', { detail: { id: f.id, before, value } }));
  store.setTaste(f.id, value);
  announce(`${f.name}: ${tasteLabel(value)}.`);
  root.querySelector('#mf-add-food')?.focus({ preventScroll: true });
});

mountShell('mine');
store.subscribe(render);
store.init();
render();

