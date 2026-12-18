// Taste Lab has two modes, picked with the tabs at the top: Swipe (this file)
// and Tier list (tierlist.js). The address ends in #tiers for the tier list,
// so it can be linked to directly.
//
// Swipe mode: one food at a time. Right = like (goes into My foods),
// left = dislike (hidden across the site, out of My foods), up = want to try.
// Every choice is a taste value in the shared store (see lib/taste.js), so the
// table, My foods and the Saved drawer update with it.
import { store } from '../lib/store.js';
import { mountShell } from '../components/shell.js';
import { esc, announce } from '../components/ui.js';
import { photoHTML, slideCount } from '../components/photo.js';
import { openProfile, profileOf, highlightIds, chipsHTML, PROMPTS } from '../components/profile.js';
import { foods, foodById, categories } from '../lib/data.js';
import { isAllowed, allergenWord } from '../lib/filters.js';
import { mountTierList } from './tierlist.js';

const root = document.getElementById('lab');

const ACTIONS = {
  like: { value: 'like', verb: 'Liked', note: 'Added to My foods.', key: 'ArrowRight' },
  nope: { value: 'hide', verb: 'Disliked', note: "Hidden across the site, and out of My foods if it was there.", key: 'ArrowLeft' },
  try: { value: 'try', verb: 'Want to try', note: 'Saved as one to try.', key: 'ArrowUp' },
};
const FLY_MS = 260;

// Shuffle once per visit, so the deck feels fresh but stays stable while you swipe.
const order = foods.map((f) => f.id);
for (let i = order.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [order[i], order[j]] = [order[j], order[i]];
}

let category = 'all';
const history = []; // [{ id, before, action }] newest last, for Undo
let busy = false;   // a card is flying out: ignore input and defer re-renders
let pending = false;

/** Foods still to swipe: fit the diet/allergy choices, no opinion yet (or only "added, never tried"). */
function deck() {
  return order.map((id) => foodById[id]).filter((f) =>
    (category === 'all' || f.category === category)
    && isAllowed(f, store.prefs, store.hidden)
    && [null, 'new'].includes(store.taste(f.id)));
}

let slide = { id: null, n: 0 }; // which photo the top card is showing

function cardHTML(f, top) {
  const p = profileOf(f) ?? {};
  const { high, good } = highlightIds(f);
  const ids = (high.length ? high : good).slice(0, 3);
  const slides = slideCount(f);
  const n = top && slide.id === f.id ? slide.n : 0;
  return `
    <article class="card${top ? ' is-top' : ''}" data-card="${f.id}" ${top
      ? `tabindex="0" aria-label="${esc(f.name)}. ${esc(p.bio ?? '')} Press right arrow to like, left to dislike, up to save to try, Enter for the full profile."`
      : 'aria-hidden="true"'}>
      <div class="card-photo" data-slides="${slides}">
        ${photoHTML(f, { n, eager: true })}
        ${slides > 1 ? `<div class="card-bars" aria-hidden="true">${Array.from({ length: slides }, (_, i) => `<span${i === n ? ' class="on"' : ''}></span>`).join('')}</div>` : ''}
        <span class="stamp stamp-like" aria-hidden="true">Like</span>
        <span class="stamp stamp-nope" aria-hidden="true">Nope</span>
        <span class="stamp stamp-try" aria-hidden="true">Try</span>
      </div>
      <div class="card-text">
        <div class="card-hero">
          <h2>${esc(f.name)}</h2>
          <p class="card-meta">${esc(categories[f.category])}, ${esc(f.form.toLowerCase())}${f.allergens.length ? ` · contains ${f.allergens.map(allergenWord).join(', ')}` : ''}</p>
          ${p.bio ? `<p class="card-bio">${esc(p.bio)}</p>` : ''}
        </div>
        <div class="card-body">
        <p class="card-hl-head">${PROMPTS.bring}</p>
        ${p.bring ? `<p class="card-bring">${esc(p.bring)}</p>` : ''}
        ${ids.length ? `<ul class="card-hl n-chips">${chipsHTML(f, ids, { link: false })}</ul>` : ''}
        <p class="card-tap">Tap for the full profile${slides > 1 ? ', or the photo edges for more photos' : ''}</p>
        </div>
      </div>
    </article>`;
}

function statsHTML() {
  let liked = 0, disliked = 0, tryN = 0;
  for (const v of store.tastes.values()) {
    if (['S', 'A', 'B', 'like'].includes(v)) liked++;
    else if (['D', 'F', 'hide'].includes(v)) disliked++;
    else if (v === 'try') tryN++;
  }
  return `<ul class="lab-stats">
      <li><span class="dot-like"></span><a href="./my-foods.html">${liked} liked</a></li>
      <li><span class="dot-nope"></span>${disliked} disliked</li>
      <li><span class="dot-try"></span>${tryN} to try</li>
    </ul>`;
}

function lastActionHTML() {
  const last = history.at(-1);
  if (!last) return '<p class="lab-last"></p>';
  const a = ACTIONS[last.action];
  return `<p class="lab-last"><strong>${a.verb}: ${esc(foodById[last.id].name)}.</strong> ${a.note}</p>`;
}

function render() {
  if (mode !== 'swipe') return;
  if (busy) { pending = true; return; }
  const cards = deck();
  const cats = Object.entries(categories).map(([id, label]) =>
    `<option value="${id}"${id === category ? ' selected' : ''}>${esc(label)}</option>`).join('');
  // Re-rendering replaces every element, so remember what had keyboard focus.
  const a = document.activeElement;
  const refocus = !root.contains(a) ? null
    : a.matches('.card.is-top') ? '.card.is-top'
    : a.matches('[data-category]') ? '[data-category]'
    : ['act', 'undo', 'info'].map((k) => (a.dataset[k] !== undefined ? `[data-${k}${a.dataset[k] ? `="${a.dataset[k]}"` : ''}]` : null)).find(Boolean) ?? null;

  root.innerHTML = `
    <div class="lab-bar">
      <label class="lab-cat">Food type
        <select data-category><option value="all">All types</option>${cats}</select>
      </label>
      <p class="lab-left">${cards.length} ${cards.length === 1 ? 'food' : 'foods'} to go</p>
      ${statsHTML()}
    </div>
    <div class="swipe">
      <div class="deck">
        ${cards.length
          ? cards.slice(0, 2).reverse().map((f, i, arr) => cardHTML(f, i === arr.length - 1)).join('')
          : `<div class="deck-empty">
              <h2>That's every food${category === 'all' ? '' : ` in ${esc(categories[category].toLowerCase())}`}</h2>
              <p>You've given an opinion on every food that fits your choices${category === 'all' ? '' : ' in this type'}.</p>
              <p>${category === 'all' ? '' : '<button type="button" class="btn btn-quiet" data-all-types>Swipe all types</button> '}<a class="btn btn-primary" href="./my-foods.html">See My foods</a></p>
            </div>`}
      </div>
      <div class="swipe-actions" role="group" aria-label="Choose">
        <button type="button" class="sw-btn sw-undo" data-undo ${history.length ? '' : 'disabled'} aria-label="Undo last choice" title="Undo (Z)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/></svg></button>
        <button type="button" class="sw-btn sw-nope" data-act="nope" ${cards.length ? '' : 'disabled'} aria-label="Dislike" title="Dislike (←)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        <button type="button" class="sw-btn sw-try" data-act="try" ${cards.length ? '' : 'disabled'} aria-label="Want to try" title="Want to try (↑)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg></button>
        <button type="button" class="sw-btn sw-like" data-act="like" ${cards.length ? '' : 'disabled'} aria-label="Like" title="Like (→)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 2.9 1.4-1.8 3-2.9 5-2.9 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg></button>
        <button type="button" class="sw-btn sw-info" data-info ${cards.length ? '' : 'disabled'} aria-label="Full profile" title="Full profile (Enter)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg></button>
      </div>
      ${lastActionHTML()}
      <p class="swipe-help">Drag the card or use the buttons. With the card selected, the arrow keys choose and <kbd>Z</kbd> undoes.</p>
    </div>`;
  if (refocus) {
    const el = root.querySelector(refocus);
    (el && !el.disabled ? el : root.querySelector('.card.is-top'))?.focus({ preventScroll: true });
  }
  fitCard();
}

/** On wide screens, size the card photo so the card and its buttons fit on screen. */
const WIDE = matchMedia('(min-width: 900px)');
const TEXT_MIN = 330; // px: narrowest the text column beside the photo may get

/* On wide screens the card lies on its side: a square photo on the left, the
   name and details beside it, so nothing covers the photo. The photo is as big
   as the screen height allows (220 to 400 px), keeping the buttons on screen. */
function fitCard() {
  const card = topCard();
  root.classList.remove('is-fit');
  if (!card || !WIDE.matches) return;
  const actions = root.querySelector('.swipe-actions');
  const swipe = root.querySelector('.swipe');
  const top = card.getBoundingClientRect().top;
  const below = actions.offsetHeight + parseFloat(getComputedStyle(actions).marginTop) + 12;
  const roomY = innerHeight - top - below;
  const roomX = swipe.clientWidth - TEXT_MIN;
  const h = Math.round(Math.max(220, Math.min(400, roomY, roomX)));
  root.style.setProperty('--photo-h', `${h}px`);
  root.classList.add('is-fit');
}
// Web fonts can change the layout after the first draw. Never measure a card mid-swipe.
document.fonts?.ready.then(() => { if (mode === 'swipe' && !busy) fitCard(); });
let fitQueued = false;
window.addEventListener('resize', () => {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => { fitQueued = false; if (mode === 'swipe' && !busy) fitCard(); });
});

/* ---------- Choosing ---------- */
function topCard() { return root.querySelector('.card.is-top'); }

function commit(action, id) {
  const before = store.taste(id);
  history.push({ id, before, action });
  announce(`${ACTIONS[action].verb}: ${foodById[id].name}. ${ACTIONS[action].note}`);
  store.setTaste(id, ACTIONS[action].value);
}

/** Animate the top card off screen in the action's direction, then save. */
function choose(action) {
  const card = topCard();
  if (!card || busy) return;
  busy = true;
  const id = card.dataset.card;
  const w = window.innerWidth;
  const to = action === 'like' ? `translate(${w}px, 40px) rotate(24deg)`
    : action === 'nope' ? `translate(${-w}px, 40px) rotate(-24deg)`
    : `translate(0, ${-window.innerHeight}px)`;
  card.classList.add('is-flying', `show-${action}`);
  card.style.transform = to;
  setTimeout(() => {
    busy = false;
    commit(action, id); // triggers render through the store
    if (pending) { pending = false; render(); }
    topCard()?.focus({ preventScroll: true });
  }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FLY_MS);
}

function undo() {
  if (busy || !history.length) return;
  const last = history.pop();
  // Put the food back on top of the deck.
  order.splice(order.indexOf(last.id), 1);
  order.unshift(last.id);
  if (category !== 'all' && foodById[last.id].category !== category) category = 'all';
  announce(`Undone: ${foodById[last.id].name} is back on top.`);
  store.setTaste(last.id, last.before);
  topCard()?.focus({ preventScroll: true });
}

/* ---------- Dragging ---------- */
let drag = null;
let lastPoint = { x: 0, y: 0 };
const THRESHOLD = 110;

root.addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.card.is-top');
  if (!card || busy || e.button > 0) return;
  card.setPointerCapture(e.pointerId);
  drag = { card, x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dy: 0 };
  lastPoint = { x: e.clientX, y: e.clientY };
  card.classList.add('is-dragging');
});
root.addEventListener('pointermove', (e) => {
  if (!drag) return;
  drag.dx = e.clientX - drag.x;
  drag.dy = e.clientY - drag.y;
  const { card, dx, dy } = drag;
  card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * 0.06}deg)`;
  const up = -dy > Math.abs(dx);
  card.style.setProperty('--like', up ? 0 : Math.max(0, Math.min(1, dx / THRESHOLD)));
  card.style.setProperty('--nope', up ? 0 : Math.max(0, Math.min(1, -dx / THRESHOLD)));
  card.style.setProperty('--try', up ? Math.max(0, Math.min(1, -dy / THRESHOLD)) : 0);
});
function endDrag() {
  if (!drag) return;
  const { card, dx, dy, t } = drag;
  drag = null;
  card.classList.remove('is-dragging');
  const dt = performance.now() - t;
  const fast = (d) => Math.abs(d) / dt > 0.6 && Math.abs(d) > 40; // a quick flick counts too
  const action = (-dy > Math.abs(dx) && (-dy > THRESHOLD || fast(dy))) ? 'try'
    : (dx > THRESHOLD || (fast(dx) && dx > 0)) ? 'like'
    : (dx < -THRESHOLD || (fast(dx) && dx < 0)) ? 'nope'
    : null;
  if (action) return choose(action);
  card.style.transform = '';
  for (const k of ['--like', '--nope', '--try']) card.style.removeProperty(k);
  if (Math.hypot(dx, dy) < 6 && dt < 400) tap(card, lastPoint);
}

/** A tap on the top card: photo edges flip photos, anywhere else opens the profile. */
function tap(card, { x, y }) {
  const photo = card.querySelector('.card-photo');
  const slides = Number(photo.dataset.slides);
  const r = photo.getBoundingClientRect();
  const onPhoto = y >= r.top && y <= r.bottom;
  const side = (x - r.left) / r.width;
  if (onPhoto && slides > 1 && (side < 0.33 || side > 0.67)) {
    const id = card.dataset.card;
    const cur = slide.id === id ? slide.n : 0;
    slide = { id, n: (cur + (side > 0.67 ? 1 : slides - 1)) % slides };
    render();
    return;
  }
  showProfile(card.dataset.card);
}
root.addEventListener('pointerup', endDrag);
root.addEventListener('pointercancel', () => {
  if (!drag) return;
  drag.card.style.transform = '';
  drag.card.classList.remove('is-dragging');
  drag = null;
});

/* ---------- Full profile ---------- */
function showProfile(id) {
  openProfile(foodById[id], {
    actions(action) {
      if (topCard()?.dataset.card === id) choose(action);
      else commit(action, id);
    },
  }).addEventListener('close', () => topCard()?.focus({ preventScroll: true }), { once: true });
}

/* ---------- Buttons and keys ---------- */
root.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.act) choose(t.dataset.act);
  else if (t.hasAttribute('data-undo')) undo();
  else if (t.hasAttribute('data-info')) { const c = topCard(); if (c) showProfile(c.dataset.card); }
  else if (t.hasAttribute('data-all-types')) { category = 'all'; render(); }
});
root.addEventListener('change', (e) => {
  if (e.target.matches('[data-category]')) { category = e.target.value; render(); }
});
document.addEventListener('keydown', (e) => {
  // Only while the card or a swipe button has focus: elsewhere the arrow keys
  // keep scrolling the page and Backspace keeps its usual meaning.
  if (!e.target.closest?.('.swipe')) return;
  if (document.querySelector('dialog[open]')) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const action = Object.keys(ACTIONS).find((k) => ACTIONS[k].key === e.key);
  if (action && topCard()) { e.preventDefault(); choose(action); }
  else if (e.key === 'z' || e.key === 'Z' || e.key === 'Backspace') { if (history.length) { e.preventDefault(); undo(); } }
  else if (e.key === 'Enter' && e.target.matches?.('.card.is-top')) { e.preventDefault(); showProfile(e.target.dataset.card); }
});

/* ---------- Mode tabs ---------- */
const tabs = [...document.querySelectorAll('[data-mode]')];
// The tier panel's id isn't "tiers", so opening #tiers doesn't scroll past the tabs.
const panels = { swipe: root, tiers: document.getElementById('tier-list') };
let mode = location.hash === '#tiers' ? 'tiers' : 'swipe';
const tierList = mountTierList(panels.tiers, { isActive: () => mode === 'tiers' });

function setMode(next, { focus = false } = {}) {
  mode = next;
  for (const t of tabs) {
    const on = t.dataset.mode === mode;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    if (on && focus) t.focus();
  }
  for (const [k, el] of Object.entries(panels)) el.hidden = k !== mode;
  const hash = mode === 'tiers' ? '#tiers' : '';
  if (location.hash !== hash) window.history.replaceState(null, '', `${location.pathname}${location.search}${hash}`); // `history` here is the undo list
  if (mode === 'swipe') render(); else tierList.render();
}
for (const t of tabs) t.addEventListener('click', () => setMode(t.dataset.mode));
document.querySelector('.lab-modes')?.addEventListener('keydown', (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const i = tabs.findIndex((t) => t.dataset.mode === mode);
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  setMode(tabs[j].dataset.mode, { focus: true });
});
window.addEventListener('hashchange', () => setMode(location.hash === '#tiers' ? 'tiers' : 'swipe'));

mountShell('lab');
store.subscribe(render);
store.init();
setMode(mode);
