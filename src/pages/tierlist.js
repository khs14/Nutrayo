// Taste Lab, Tier list mode: rank foods from S (heavenly) to F (should be banned).
// A food's tier is its taste value in the shared store (see lib/taste.js), so
// S, A and B count as liked (in My foods), D and F as disliked (hidden across
// the site) and C as neutral. "Never tried" holds foods saved to try.
//
// Move a food by dragging it, or by selecting it (click, tap or Enter) and then
// choosing a tier from the bar that appears, tapping a row, or pressing the
// tier's letter key.
import { store } from '../lib/store.js';
import { TIERS, isLiked, isDisliked } from '../lib/taste.js';
import { foods, foodById, categories } from '../lib/data.js';
import { isAllowed } from '../lib/filters.js';
import { esc, announce } from '../components/ui.js';
import { toneOf } from '../components/photo.js';
import { openProfile } from '../components/profile.js';
import { tierListImage } from '../components/tierimage.js';

const NEVER = { id: 'never', emoji: '🤔', label: 'Never tried' };
const ROWS = [...TIERS, NEVER];
const KEYS = { s: 'S', a: 'A', b: 'B', c: 'C', d: 'D', f: 'F', n: 'never', u: 'pool', 0: 'pool' };
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Which zone a taste value sits in: a tier id, 'never' or 'pool' (unranked). */
export function zoneOf(v) {
  if (TIERS.some((t) => t.id === v)) return v;
  if (v === 'try' || v === 'new') return 'never';
  return 'pool';
}

/** The taste value a food gets when moved into a zone. Unranking keeps like/dislike. */
export function valueFor(zone, current) {
  if (zone === 'never') return current === 'new' ? 'new' : 'try';
  if (zone === 'pool') return isLiked(current) ? 'like' : isDisliked(current) ? 'hide' : null;
  return zone;
}

function noteFor(zone, value) {
  if (zone === 'never') return 'Saved as one to try.';
  if (zone === 'pool') {
    return value === 'like' ? 'Still liked, just not ranked.'
      : value === 'hide' ? 'Still hidden, just not ranked.'
      : 'Back to not rated.';
  }
  if (isLiked(value)) return "It's in My foods.";
  if (isDisliked(value)) return "It's hidden across the site and out of My foods.";
  return 'Neutral: not in My foods, not hidden.';
}

const zoneName = (zone) => (zone === 'pool' ? 'Unranked' : zone === 'never' ? 'Never tried' : `${zone} tier`);

export function mountTierList(root, { isActive = () => true } = {}) {
  let category = 'all';
  let queryText = '';   // the search box, exactly as typed
  let selected = null;   // food id picked for moving
  let status = '';       // last move, for the status line
  const undoStack = [];  // [{ id, before }] newest last
  let drag = null;       // pointer drag in progress
  let suppressClick = false;

  // Diet and allergy choices apply here too. The hide list doesn't, because
  // disliked foods belong in D and F.
  const fits = (f) => isAllowed(f, store.prefs, new Set());
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const matches = (f, q) => (category === 'all' || f.category === category)
    && (!q || fold(f.name).includes(q));

  function itemHTML(f) {
    const v = store.taste(f.id);
    const state = v === 'like' ? ', liked' : v === 'hide' ? ', disliked' : v === 'new' ? ', added' : '';
    return `<li><button type="button" class="tl-item g-${toneOf(f)}" data-item="${f.id}" aria-pressed="${selected === f.id}"
        title="${esc(categories[f.category])}" aria-label="${esc(f.name)}${state}">
        <span class="tl-dot" aria-hidden="true"></span><span class="tl-name">${esc(f.name)}</span></button></li>`;
  }

  /** Foods per zone, in the order they were put there. */
  function zones() {
    const z = Object.fromEntries(ROWS.map((r) => [r.id, []]));
    let outside = 0;
    for (const [id, v] of store.tastes) {
      const zone = zoneOf(v);
      if (zone === 'pool') continue;
      const f = foodById[id];
      if (!f) continue;
      if (fits(f)) z[zone].push(f); else outside++;
    }
    return { z, outside };
  }

  function poolGroups() {
    const q = fold(queryText);
    const liked = [], fresh = [], disliked = [];
    for (const f of foods) {
      if (!fits(f) || !matches(f, q)) continue;
      const v = store.taste(f.id);
      if (v === 'like') liked.push(f);
      else if (v === 'hide') disliked.push(f);
      else if (v == null) fresh.push(f);
    }
    return { liked, fresh, disliked };
  }

  function rowHTML(r, items) {
    const label = r.id === 'never'
      ? `<span class="tl-emoji" aria-hidden="true">${r.emoji}</span><span class="tl-label-text">${r.label}</span>`
      : `<span class="tl-letter">${r.id}</span><span class="tl-label-text"><span aria-hidden="true">${r.emoji}</span> ${r.label}</span>`;
    return `
      <section class="tl-row tl-${r.id}" data-zone="${r.id}" role="group" aria-label="${r.id === 'never' ? r.label : `${r.id} tier, ${r.label}`}: ${plural(items.length, 'food')}">
        <div class="tl-label">${label}</div>
        <ul class="tl-items">${items.map(itemHTML).join('')}${items.length ? '' : '<li class="tl-empty" aria-hidden="true">Drop here</li>'}</ul>
      </section>`;
  }

  function moveBarHTML() {
    if (!selected || !foodById[selected]) return '';
    const f = foodById[selected];
    const here = zoneOf(store.taste(f.id));
    const btn = (zone, text, title) => `<button type="button" class="tl-move ${zone === 'pool' ? 'tl-unrank' : `tl-${zone}`}" data-move="${zone}" ${zone === here ? 'aria-current="true"' : ''} title="${esc(title)}">${text}</button>`;
    return `
      <div class="tl-movebar" role="group" aria-label="Move ${esc(f.name)}">
        <div class="tl-movebar-top">
          <p class="tl-movebar-name"><strong>${esc(f.name)}</strong> <span>move to</span></p>
          <button type="button" class="btn-mini" data-profile="${f.id}">Profile</button>
          <button type="button" class="btn-mini" data-deselect aria-label="Done moving ${esc(f.name)}">Done</button>
        </div>
        <div class="tl-movebar-btns">
          ${TIERS.map((t) => btn(t.id, t.id, `${t.id} tier: ${t.label} (${t.id})`)).join('')}
          ${btn('never', '<span aria-hidden="true">🤔</span><span class="sr-only">Never tried</span>', 'Never tried (N)')}
          ${btn('pool', 'Unrank', 'Back to unranked (U)')}
        </div>
      </div>`;
  }

  function render() {
    if (!isActive()) return;
    const { z, outside } = zones();
    const { liked, fresh, disliked } = poolGroups();
    const ranked = TIERS.reduce((s, t) => s + z[t.id].length, 0);
    const toRank = foods.filter((f) => store.taste(f.id) === 'like' && fits(f)).length;
    const cats = Object.entries(categories).map(([id, label]) =>
      `<option value="${id}"${id === category ? ' selected' : ''}>${esc(label)}</option>`).join('');

    // Keep keyboard focus and the pool's scroll position across the redraw.
    const a = document.activeElement;
    const focusSel = !root.contains(a) ? null
      : a.dataset.item ? `[data-item="${a.dataset.item}"]`
      : a.dataset.move ? `[data-move="${a.dataset.move}"]`
      : a.matches('[data-tl-category]') ? '[data-tl-category]'
      : a.matches('[data-tl-search]') ? '[data-tl-search]'
      : ['tl-undo', 'tl-save', 'tl-share', 'deselect'].map((k) => (a.hasAttribute(`data-${k}`) ? `[data-${k}]` : null)).find(Boolean) ?? null;
    const caret = a?.matches?.('[data-tl-search]') ? a.selectionStart : null;
    const poolScroll = root.querySelector('.tl-pool-list')?.scrollTop ?? 0;
    const dislikedOpen = root.querySelector('.tl-disliked')?.open ?? false;

    const group = (title, list, note) => list.length
      ? `<h3 class="tl-group">${title} <span class="n">${list.length}</span></h3>${note ? `<p class="tl-group-note">${note}</p>` : ''}<ul class="tl-items">${list.map(itemHTML).join('')}</ul>`
      : '';
    const canShare = typeof navigator.canShare === 'function';

    root.innerHTML = `
      <div class="tl-layout">
      <div class="tl-main">
      <div class="lab-bar tl-bar">
        <p class="lab-left">${plural(ranked, 'food')} ranked${toRank ? `, ${toRank} liked to rank` : ''}</p>
        <p class="lab-last tl-status">${status}</p>
        <div class="tl-tools">
          <button type="button" class="btn-mini" data-tl-undo ${undoStack.length ? '' : 'disabled'} title="Undo (Z)">Undo</button>
          <button type="button" class="btn-mini" data-tl-save ${ranked ? '' : 'disabled'}>Save image</button>
          ${canShare ? `<button type="button" class="btn-mini" data-tl-share ${ranked ? '' : 'disabled'}>Share</button>` : ''}
        </div>
      </div>
      <div class="tl-board" data-board>
        ${ROWS.map((r) => rowHTML(r, z[r.id])).join('')}
      </div>
      ${outside ? `<p class="note tl-outside">${plural(outside, 'food')} on your list ${outside === 1 ? "doesn't" : "don't"} fit your diet and allergy choices, so ${outside === 1 ? "it's" : "they're"} left off the board.</p>` : ''}
      </div>
      <section class="tl-pool" data-zone="pool" aria-labelledby="tl-pool-title">
        <div class="tl-pool-head">
          <h2 id="tl-pool-title">Unranked</h2>
          <label class="lab-cat">Food type
            <select data-tl-category><option value="all">All types</option>${cats}</select>
          </label>
          <label class="lab-cat tl-search"><span class="sr-only">Search foods</span>
            <input type="search" data-tl-search placeholder="Search foods" value="${esc(queryText)}" autocomplete="off" />
          </label>
        </div>
        <div class="tl-pool-list">
          ${group('Liked, ready to rank', liked, liked.length ? 'Foods you liked come first.' : '')}
          ${group('Not rated yet', fresh)}
          ${disliked.length ? `<details class="tl-disliked"${dislikedOpen ? ' open' : ''}><summary>Disliked <span class="n">${disliked.length}</span></summary>
              <p class="tl-group-note">Hidden across the site. Rank them D or F, or leave them here.</p>
              <ul class="tl-items">${disliked.map(itemHTML).join('')}</ul></details>` : ''}
          ${liked.length + fresh.length + disliked.length ? ''
            : `<p class="tl-none">${fold(queryText) || category !== 'all' ? 'No unranked foods match.' : 'Every food that fits your choices is on the board.'}</p>`}
        </div>
      </section>
      </div>
      <p class="swipe-help tl-help">Drag a food onto a tier, or select it and pick a tier. With a food selected, press <kbd>S</kbd> <kbd>A</kbd> <kbd>B</kbd> <kbd>C</kbd> <kbd>D</kbd> <kbd>F</kbd>, <kbd>N</kbd> for never tried or <kbd>U</kbd> to unrank. <kbd>Z</kbd> undoes.</p>
      ${moveBarHTML()}`;

    root.querySelector('.tl-pool-list').scrollTop = poolScroll;
    if (focusSel) {
      const el = root.querySelector(focusSel);
      if (el && !el.disabled) {
        el.focus({ preventScroll: true });
        if (caret != null) el.setSelectionRange(caret, caret);
      }
    }
  }

  /* ---------- Moving ---------- */
  /** Show a message in the status line and read it out to screen readers. */
  function say(lead, rest = '') {
    status = `<strong>${esc(lead)}</strong>${rest ? ` ${esc(rest)}` : ''}`;
    announce(rest ? `${lead} ${rest}` : lead);
  }

  function move(id, zone) {
    const before = store.taste(id);
    const value = valueFor(zone, before);
    if (value === before && zoneOf(before) === zone) return;
    undoStack.push({ id, before });
    say(`${foodById[id].name}: ${zoneName(zone)}.`, noteFor(zone, value));
    store.setTaste(id, value); // re-renders through the store
  }

  function undo() {
    const last = undoStack.pop();
    if (!last) return;
    say('Undone:', `${foodById[last.id].name} is back where it was.`);
    store.setTaste(last.id, last.before);
  }

  function select(id) {
    selected = selected === id ? null : id;
    render();
    root.querySelector(`[data-item="${id}"]`)?.focus({ preventScroll: true });
  }

  /* ---------- Export ---------- */
  // The last image made, reused while the board hasn't changed. Sharing must
  // start soon after the tap, so a second tap on Share can use it straight away.
  let made = null; // { key, file }

  async function imageFile() {
    const { z } = zones();
    const rows = ROWS
      .filter((r) => r.id !== 'never' || z.never.length)
      .map((r) => ({
        id: r.id,
        letter: r.id === 'never' ? '' : r.id,
        label: `${r.emoji} ${r.label}`,
        items: z[r.id].map((f) => ({ name: f.name, tone: toneOf(f) })),
      }));
    const ranked = TIERS.reduce((s, t) => s + z[t.id].length, 0);
    const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    const subtitle = `${plural(ranked, 'food')} ranked by taste · ${date}`;
    const key = JSON.stringify([rows, subtitle]);
    if (made?.key !== key) {
      const blob = await tierListImage(rows, { subtitle });
      made = { key, file: new File([blob], 'nutrayo-tier-list.png', { type: 'image/png' }) };
    }
    return made.file;
  }

  function download(file) {
    const url = URL.createObjectURL(file);
    const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function exportImage(share) {
    const file = await imageFile();
    if (share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'My food tier list', text: 'My food tier list, made with Nutrayo' });
        say('Shared your tier list.');
      } catch (e) {
        if (e.name === 'AbortError') return; // closed the share sheet
        if (e.name === 'NotAllowedError') say('Your image is ready.', 'Tap Share again to send it.'); // the tap "expired" while the image was made
        else { console.warn('Share failed, saving instead', e); download(file); say('Saved your tier list as an image.', "Sharing didn't work here."); }
      }
    } else {
      download(file);
      say('Saved your tier list as an image.', share ? "This browser can't share images, so it was saved instead." : '');
    }
    render();
  }
  function runExport(share) {
    exportImage(share).catch((e) => {
      console.error(e);
      say('Sorry, the image could not be made.');
      render();
    });
  }

  /* ---------- Clicks, keys and typing ---------- */
  root.addEventListener('click', (e) => {
    if (suppressClick) { suppressClick = false; return; }
    const t = e.target.closest('button');
    if (t?.dataset.item) return select(t.dataset.item);
    if (t?.dataset.move) {
      const id = selected;
      selected = null;
      move(id, t.dataset.move);
      root.querySelector(`[data-item="${id}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (t?.dataset.profile) return openProfile(foodById[t.dataset.profile]);
    if (t?.hasAttribute('data-deselect')) { const id = selected; selected = null; render(); root.querySelector(`[data-item="${id}"]`)?.focus({ preventScroll: true }); return; }
    if (t?.hasAttribute('data-tl-undo')) return undo();
    if (t?.hasAttribute('data-tl-save')) return runExport(false);
    if (t?.hasAttribute('data-tl-share')) return runExport(true);
    // With a food selected, clicking a row (not a food) moves it there.
    const zone = !t && selected ? e.target.closest('[data-zone]')?.dataset.zone : null;
    if (zone && !e.target.closest('summary, select, input, label, .tl-pool-head')) {
      const id = selected;
      selected = null;
      move(id, zone);
    }
  });
  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-tl-category]')) { category = e.target.value; render(); }
  });
  root.addEventListener('input', (e) => {
    if (e.target.matches('[data-tl-search]')) { queryText = e.target.value; render(); }
  });
  root.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.matches('input, select')) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const id = e.target.dataset?.item ?? selected;
    if (k === 'Escape' && selected) { e.preventDefault(); const was = selected; selected = null; render(); root.querySelector(`[data-item="${was}"]`)?.focus(); }
    else if (k === 'z') { if (undoStack.length) { e.preventDefault(); undo(); } }
    else if (KEYS[k] && id) {
      e.preventDefault();
      selected = null;
      move(id, KEYS[k]);
      root.querySelector(`[data-item="${id}"]`)?.focus({ preventScroll: true });
    }
  });

  /* ---------- Dragging ---------- */
  // Mouse and pen drag straight away. On touch, hold a food for a moment first,
  // so a normal swipe still scrolls the page.
  const HOLD_MS = 280;
  const SLOP = 8;

  function zoneAt(x, y) {
    return document.elementFromPoint(x, y)?.closest?.('[data-zone]') ?? null;
  }
  function startDrag() {
    const { el, x, y } = drag;
    const r = el.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.classList.add('tl-ghost');
    ghost.removeAttribute('data-item');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.width = `${r.width}px`;
    document.body.append(ghost);
    Object.assign(drag, { active: true, ghost, ox: x - r.left, oy: y - r.top });
    el.classList.add('is-dragging');
    root.classList.add('tl-dragging');
    position(x, y);
    drag.raf = requestAnimationFrame(autoScroll);
  }
  // Near the top or bottom of the screen, scroll so far-apart rows can be reached.
  const EDGE = 70;
  function autoScroll() {
    if (!drag?.active) return;
    const { lx, ly } = drag;
    const top = Math.max(EDGE, (document.getElementById('filters')?.getBoundingClientRect().bottom ?? 0) + EDGE);
    const speed = ly < top ? -Math.min(18, (top - ly) / 3 + 4)
      : ly > innerHeight - EDGE ? Math.min(18, (ly - (innerHeight - EDGE)) / 3 + 4) : 0;
    if (speed) {
      window.scrollBy(0, speed);
      position(lx, ly);
    }
    drag.raf = requestAnimationFrame(autoScroll);
  }
  function position(x, y) {
    drag.lx = x;
    drag.ly = y;
    drag.ghost.style.transform = `translate(${x - drag.ox}px, ${y - drag.oy}px) rotate(-2deg)`;
    const z = zoneAt(x, y);
    if (z !== drag.over) {
      drag.over?.classList.remove('is-over');
      z?.classList.add('is-over');
      drag.over = z;
    }
  }
  function endDrag(drop) {
    if (!drag) return;
    clearTimeout(drag.timer);
    cancelAnimationFrame(drag.raf);
    const { active, ghost, el, over, id, x, y, lx, ly } = drag;
    const moved = Math.hypot(lx - x, ly - y) > SLOP;
    drag = null;
    if (!active) return;
    ghost.remove();
    el.classList.remove('is-dragging');
    root.classList.remove('tl-dragging');
    over?.classList.remove('is-over');
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    // A long press that never moved is a tap: select the food.
    if (drop && !moved) return select(id);
    if (drop && over) { selected = null; move(id, over.dataset.zone); }
  }

  root.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-item]');
    if (!el || e.button > 0 || drag) return;
    drag = { el, id: el.dataset.item, x: e.clientX, y: e.clientY, pointerId: e.pointerId, touch: e.pointerType === 'touch', active: false, over: null };
    if (drag.touch) drag.timer = setTimeout(() => { if (drag && !drag.active) { startDrag(); navigator.vibrate?.(10); } }, HOLD_MS);
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (!drag.active) {
      const moved = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > SLOP;
      if (!moved) return;
      if (drag.touch) { clearTimeout(drag.timer); drag = null; return; } // it's a scroll
      startDrag();
    }
    e.preventDefault();
    position(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.pointerId) endDrag(true); });
  window.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.pointerId) endDrag(false); });
  window.addEventListener('blur', () => endDrag(false));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag?.active) { e.preventDefault(); e.stopPropagation(); endDrag(false); } }, true);
  // Once a touch drag has started, stop the page from scrolling under it.
  window.addEventListener('touchmove', (e) => { if (drag?.active) e.preventDefault(); }, { passive: false });
  root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-item]')) e.preventDefault(); });
  // Text selection would fight with dragging.
  root.addEventListener('dragstart', (e) => e.preventDefault());

  store.subscribe(render);
  return { render };
}
