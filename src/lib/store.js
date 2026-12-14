// App state for user choices: diet/allergy filters and what the user thinks of
// each food (see taste.js for the values).
//
// The UI only talks to this store. Where the data is saved is decided by a
// "backend" object. Today that's the browser (guest mode). When you add login,
// write a Supabase backend with the same methods and call
// store.useBackend(supabaseBackend) after sign-in. No page code changes.
//
// Backend interface (all async):
//   load()                     -> { prefs, reactions: { [foodId]: value } }
//   savePrefs(prefs)           -> void
//   setReactions(changes)      -> void   changes: { [foodId]: value | null }
//   onExternalChange(fn)       -> optional; call fn when another tab changed the data
//   name                       -> 'guest' | 'account'
//
// `liked` and `hidden` are kept as Sets derived from the taste values, so pages
// that only care about "in My foods" or "hidden" don't need to know about tiers.
import { localBackend } from './backends/local.js';
import { VALUES, isLiked, isDisliked } from './taste.js';

const DEFAULT_PREFS = { diet: 'all', avoid: [] };

const state = {
  prefs: { ...DEFAULT_PREFS },
  taste: new Map(),
  liked: new Set(),
  hidden: new Set(),
  backend: localBackend,
};
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(state));

function index(id) {
  const v = state.taste.get(id);
  state.liked.delete(id);
  state.hidden.delete(id);
  if (isLiked(v)) state.liked.add(id);
  if (isDisliked(v)) state.hidden.add(id);
}

const watched = new WeakSet();
async function loadFrom(backend) {
  const data = await backend.load();
  state.backend = backend;
  if (backend.onExternalChange && !watched.has(backend)) {
    watched.add(backend);
    backend.onExternalChange(() => { if (state.backend === backend) loadFrom(backend); });
  }
  state.prefs = { ...DEFAULT_PREFS, ...(data.prefs || {}) };
  state.taste = new Map(Object.entries(data.reactions || {}).filter(([, v]) => VALUES.has(v)));
  state.liked = new Set();
  state.hidden = new Set();
  for (const id of state.taste.keys()) index(id);
  emit();
}

/** Apply { id: value|null } in one go, save it and notify. Returns the previous values. */
function apply(changes) {
  const before = {};
  for (const [id, v] of Object.entries(changes)) {
    if (v != null && !VALUES.has(v)) throw new Error(`Unknown taste value: ${v}`);
    before[id] = state.taste.get(id) ?? null;
    // Delete first, so a changed food moves to the end: the tier list shows
    // each tier in the order foods were put there.
    state.taste.delete(id);
    if (v != null) state.taste.set(id, v);
    index(id);
  }
  state.backend.setReactions(changes).catch((e) => console.error('Save failed', e));
  emit();
  return before;
}

export const store = {
  get prefs() { return state.prefs; },
  get liked() { return state.liked; },
  get hidden() { return state.hidden; },
  /** Map of foodId -> taste value, for every food the user has an opinion on. */
  get tastes() { return state.taste; },
  get mode() { return state.backend.name; },

  init: () => loadFrom(localBackend),
  /** Swap storage, e.g. after login. Loads that backend's saved data. */
  useBackend: (backend) => loadFrom(backend),

  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  setDiet(diet) {
    state.prefs = { ...state.prefs, diet };
    state.backend.savePrefs(state.prefs);
    emit();
  },
  toggleAvoid(id) {
    const avoid = state.prefs.avoid.includes(id)
      ? state.prefs.avoid.filter((a) => a !== id)
      : [...state.prefs.avoid, id];
    state.prefs = { ...state.prefs, avoid };
    state.backend.savePrefs(state.prefs);
    emit();
  },
  clearFilters() {
    state.prefs = { ...DEFAULT_PREFS };
    state.backend.savePrefs(state.prefs);
    emit();
  },

  taste: (foodId) => state.taste.get(foodId) ?? null,
  /** Set one food's taste value (null clears it). Returns the previous value. */
  setTaste: (foodId, value) => apply({ [foodId]: value })[foodId],
  /** Set several at once, e.g. to undo. Returns the previous values. */
  setTastes: (changes) => apply(changes),

  /** Heart button. Unliking a ranked food clears its rank too. */
  toggleLike(foodId) {
    apply({ [foodId]: state.liked.has(foodId) ? null : 'like' });
  },
  /** Hide button ("I don't like this"). Same as disliking. */
  toggleHidden(foodId) {
    apply({ [foodId]: state.hidden.has(foodId) ? null : 'hide' });
  },

  /** Food ids the user wants to try. */
  get wantToTry() { return [...state.taste].filter(([, v]) => v === 'try').map(([id]) => id); },

  /**
   * Remove every liked ('like'), hidden ('hide') or want-to-try ('try') food,
   * ranked ones included. Returns the previous values, so the caller can offer
   * Undo with restoreReactions().
   */
  clearReactions(kind) {
    const ids = kind === 'try' ? store.wantToTry : [...(kind === 'like' ? state.liked : state.hidden)];
    if (!ids.length) return {};
    return apply(Object.fromEntries(ids.map((id) => [id, null])));
  },
  /** Put back values returned by clearReactions(). */
  restoreReactions(_kind, before) {
    apply(before);
  },
};
