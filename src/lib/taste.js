// What a user thinks of a food. Pure definitions: no DOM, no storage.
//
// Every food has at most one taste value. It is the single source of truth that
// the table, My foods, Swipe and Tier list all read and write:
//
//   'S' 'A' 'B'  ranked and liked       -> in My foods
//   'like'       liked, not ranked yet  -> in My foods
//   'C'          ranked "meh"           -> neutral: not in My foods, not hidden
//   'D' 'F'      ranked and disliked    -> hidden across the site
//   'hide'       disliked, not ranked   -> hidden across the site
//   'try'        wants to try it        -> on the tier list as never tried
//   'new'        added, never tried     -> on the tier list as never tried
//   (none)       no opinion yet
//
// Rankings are about personal taste, not nutritional quality.

export const TIERS = [
  { id: 'S', emoji: '😇', label: 'Heavenly' },
  { id: 'A', emoji: '😍', label: 'Absolutely perfect' },
  { id: 'B', emoji: '😋', label: 'Pretty good' },
  { id: 'C', emoji: '😐', label: 'Meh' },
  { id: 'D', emoji: '🤢', label: 'No thanks' },
  { id: 'F', emoji: '🚫', label: 'Should be banned' },
];
export const UNRANKED = { id: 'new', emoji: '🤔', label: 'Never tried' };
export const tierById = Object.fromEntries(TIERS.map((t) => [t.id, t]));

const LIKED = new Set(['S', 'A', 'B', 'like']);
const DISLIKED = new Set(['D', 'F', 'hide']);
const NEVER_TRIED = new Set(['new', 'try']);
export const VALUES = new Set([...LIKED, ...DISLIKED, ...NEVER_TRIED, 'C']);

export const isLiked = (v) => LIKED.has(v);
export const isDisliked = (v) => DISLIKED.has(v);
export const isNeverTried = (v) => NEVER_TRIED.has(v);
export const isRanked = (v) => !!tierById[v];

/** Which My foods group a value belongs to: 'liked', 'try', 'meh', 'disliked' or null. */
export function tasteGroup(v) {
  if (isLiked(v)) return 'liked';
  if (isNeverTried(v)) return 'try';
  if (v === 'C') return 'meh';
  if (isDisliked(v)) return 'disliked';
  return null;
}

/** Short words for a taste value, for labels and screen readers. */
export function tasteLabel(v) {
  if (tierById[v]) return `${v} tier, ${tierById[v].label.toLowerCase()}`;
  return { like: 'Liked', hide: 'Disliked', try: 'Want to try', new: 'Never tried' }[v] ?? 'No opinion yet';
}
