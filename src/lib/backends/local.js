// Guest-mode backend: saves to this browser only.
//
// Stored shape: { prefs, reactions: { [foodId]: value } }. Older saves had
// separate `liked` and `hidden` arrays; they are converted on first load.
const KEY = 'nutrayo:v1';
const OLD_KEY = 'nutrient-table:v1'; // name before the rename; migrated once

try {
  if (!localStorage.getItem(KEY) && localStorage.getItem(OLD_KEY)) {
    localStorage.setItem(KEY, localStorage.getItem(OLD_KEY));
    localStorage.removeItem(OLD_KEY);
  }
} catch {
  /* storage blocked: nothing to migrate */
}

function read() {
  let d;
  try {
    d = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    d = {};
  }
  if (!d.reactions && (d.liked || d.hidden)) {
    const reactions = {};
    for (const id of d.hidden || []) reactions[id] = 'hide';
    for (const id of d.liked || []) reactions[id] = 'like';
    d = { prefs: d.prefs, reactions };
    write(d);
  }
  return d;
}
function write(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* private mode or storage blocked: keep working in memory */
  }
}

export const localBackend = {
  name: 'guest',
  async load() {
    const d = read();
    return { prefs: d.prefs, reactions: d.reactions || {} };
  },
  async savePrefs(prefs) {
    write({ ...read(), prefs });
  },
  async setReactions(changes) {
    const d = read();
    const reactions = { ...(d.reactions || {}) };
    for (const [id, v] of Object.entries(changes)) {
      delete reactions[id]; // re-adding keeps the newest change last, as in the store
      if (v != null) reactions[id] = v;
    }
    write({ ...d, reactions });
  },
  /** Calls fn when another tab of this site changes the saved data. */
  onExternalChange(fn) {
    window.addEventListener('storage', (e) => { if (e.key === KEY) fn(); });
  },
  /** Used later to copy guest choices into a new account on first login. */
  exportAll() {
    return read();
  },
};
