// A food's full dating-style profile: photos, bio and prompts, plus everything
// Nutrayo knows about it (what it brings nutritionally, how to use it, how much
// a serving is). Opens as a scrollable dialog with Like / Dislike / Try buttons.
import profiles from '../data/profiles.json';
import { store } from '../lib/store.js';
import { nutrients, nutrientById, categories, pctDV, perServing, formatAmount, formatPct } from '../lib/data.js';
import { allergenWord, excludedReason } from '../lib/filters.js';
import { tasteLabel, tierById } from '../lib/taste.js';
import { esc, symbolHTML } from './ui.js';
import { photoHTML, photosOf, creditsHTML } from './photo.js';

export const PROMPTS = {
  bring: 'What I bring to the table',
  chance: 'If you give me a chance',
  date: 'My ideal first date',
  flag: 'Green flag',
  looking: "I'm looking for",
  fact: 'Fun fact about me',
  friends: 'My friends would describe me as',
  swipe: 'Swipe right if you',
};

export const profileOf = (food) => profiles[food.id] ?? null;

/** Rich and good nutrients, biggest %DV first. */
export function highlightIds(food) {
  const byPct = (a, b) => pctDV(food, b) - pctDV(food, a);
  return { high: [...food.high].sort(byPct), good: [...food.good].sort(byPct) };
}

export function chipsHTML(food, ids, { link = true } = {}) {
  return ids.map((id) => {
    const n = nutrientById[id];
    const inner = `<span class="sym">${symbolHTML(n.symbol)}</span>${esc(n.name)}<strong>${formatPct(pctDV(food, id))}</strong>`;
    return `<li>${link ? `<a class="n-chip g-${n.group}" href="./index.html#n=${n.id}">${inner}</a>` : `<span class="n-chip g-${n.group}">${inner}</span>`}</li>`;
  }).join('');
}

const promptHTML = (label, text) => text
  ? `<section class="pf-prompt"><h3>${esc(label)}</h3><p>${esc(text)}</p></section>` : '';

/** "Vitamin A" -> "vitamin A", keeping letters like the A. */
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

function howMuchHTML(f) {
  const { high, good } = highlightIds(f);
  const rows = [...high, ...good].map((id) => {
    const n = nutrientById[id];
    const pct = pctDV(f, id);
    return `<li class="g-${n.group}">
        <span class="hm-name">${esc(n.name)}</span>
        <span class="hm-bar" aria-hidden="true"><span style="width:${Math.min(100, pct).toFixed(0)}%"></span></span>
        <span class="hm-val"><strong>${formatPct(pct)}</strong> <small>${formatAmount(perServing(f, id), n.unit)}</small></span>
      </li>`;
  }).join('');
  const top = high[0] ?? good[0];
  const servingsFor = top ? Math.ceil(100 / pctDV(f, top)) : null;
  return `
    <section class="pf-section">
      <h3>How much</h3>
      <p>One serving is <strong>${esc(f.serving.label)}</strong>. Here's what that gives you, as a share of the Daily Value:</p>
      ${rows ? `<ul class="hm-list">${rows}</ul>` : '<p class="gap">One serving gives less than 10% of the Daily Value for every nutrient measured.</p>'}
      ${top && servingsFor > 1 ? `<p class="hm-note">For a full day's ${esc(lowerFirst(nutrientById[top].name))} from this food alone you'd need about ${servingsFor} servings. Mixing foods is easier.</p>` : ''}
      ${top && servingsFor <= 1 ? `<p class="hm-note">One serving covers a full day's ${esc(lowerFirst(nutrientById[top].name))}.</p>` : ''}
      <details class="all-nutrients">
        <summary>All nutrients</summary>
        <div class="table-scroll"><table>
          <thead><tr><th scope="col">Nutrient</th><th scope="col">Serving</th><th scope="col">% DV</th><th scope="col">100 g</th></tr></thead>
          <tbody>${nutrients.map((n) => {
            const per = perServing(f, n.id);
            return `<tr class="${per == null ? 'nm' : ''}"><th scope="row"><span class="dot g-${n.group}"></span>${esc(n.name)}</th>
              <td>${per == null ? 'not measured' : formatAmount(per, n.unit)}</td><td>${formatPct(pctDV(f, n.id))}</td><td>${formatAmount(f.per100[n.id], n.unit)}</td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </details>
    </section>`;
}

function profileHTML(f) {
  const p = profileOf(f) ?? {};
  const { high, good } = highlightIds(f);
  const photos = photosOf(f);
  const photo = (n) => (n < photos.length ? `<figure class="pf-photo">${photoHTML(f, { n })}</figure>` : '');
  const taste = store.taste(f.id);
  const reason = excludedReason(f, store.prefs, store.hidden);
  const [q, a] = p.prompt ?? [];
  return `
    <div class="pf-scroll">
      <header class="pf-hero">
        ${photoHTML(f, { eager: true })}
        <div class="pf-hero-text">
          <h2 id="pf-title">${esc(f.name)}</h2>
          <p>${esc(categories[f.category])}, ${esc(f.form.toLowerCase())}</p>
        </div>
        <button type="button" class="pf-close" data-close-profile aria-label="Close profile">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </header>
      <div class="pf-body">
        ${taste ? `<p class="pf-state">${esc(tasteLabel(taste))}${tierById[taste] ? ` ${tierById[taste].emoji}` : ''}</p>` : ''}
        ${reason && taste !== 'hide' && !tierById[taste] ? `<p class="gap">${esc(reason)}.</p>` : ''}
        ${p.bio ? `<p class="pf-bio">${esc(p.bio)}</p>` : ''}
        <section class="pf-prompt">
          <h3>${PROMPTS.bring}</h3>
          ${p.bring ? `<p>${esc(p.bring)}</p>` : ''}
          ${high.length ? `<p class="pf-sub">Rich in</p><ul class="n-chips">${chipsHTML(f, high)}</ul>` : ''}
          ${good.length ? `<p class="pf-sub">Good source of</p><ul class="n-chips">${chipsHTML(f, good)}</ul>` : ''}
        </section>
        ${photo(1)}
        ${promptHTML(PROMPTS.chance, p.chance)}
        <section class="pf-section">
          <h3>How to use me</h3>
          ${p.use ? `<p>${esc(p.use)}</p>` : ''}
          ${f.tip ? `<p class="note">${esc(f.tip)}</p>` : ''}
          ${f.allergens.length ? `<p class="p-allergens">Contains ${f.allergens.map(allergenWord).join(', ')}.</p>` : ''}
        </section>
        ${photo(2)}
        ${q ? promptHTML(PROMPTS[q], a) : ''}
        ${howMuchHTML(f)}
        ${photos.slice(3).map((_, i) => photo(i + 3)).join('')}
        <p class="p-foot"><a href="./index.html#f=${f.id}">See ${esc(f.name)} in the table</a></p>
        ${creditsHTML(f)}
        <p class="pf-disclaimer">Profiles are for fun; nutrition comes from USDA data. Rankings are about taste, not how healthy a food is.</p>
      </div>
    </div>
    <div class="pf-actions" role="group" aria-label="Your choice for ${esc(f.name)}">
      <button type="button" class="sw-btn sw-nope" data-profile-act="nope" aria-label="Dislike ${esc(f.name)}" title="Dislike">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      <button type="button" class="sw-btn sw-try" data-profile-act="try" aria-label="Want to try ${esc(f.name)}" title="Want to try">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg></button>
      <button type="button" class="sw-btn sw-like" data-profile-act="like" aria-label="Like ${esc(f.name)}" title="Like">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 2.9 1.4-1.8 3-2.9 5-2.9 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg></button>
    </div>`;
}

let dialog = null;
let onAction = null;

/**
 * Open a food's profile. `actions(action)` is called with 'like' | 'nope' | 'try'
 * when a button is pressed; the dialog closes first.
 */
export function openProfile(food, { actions } = {}) {
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.className = 'profile';
    dialog.setAttribute('aria-labelledby', 'pf-title');
    document.body.append(dialog);
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target.closest('[data-close-profile]')) dialog.close();
      const act = e.target.closest('[data-profile-act]')?.dataset.profileAct;
      if (act) { dialog.close(); onAction?.(act); }
    });
  }
  onAction = actions ?? null;
  dialog.classList.toggle('no-actions', !actions);
  dialog.innerHTML = profileHTML(food);
  dialog.showModal();
  dialog.querySelector('.pf-scroll').scrollTop = 0;
  return dialog;
}
