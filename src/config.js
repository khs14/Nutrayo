// Site-wide settings. Change contact details here; every page picks them up.
export const CONTACT = {
  name: 'Kaustubh Hari Sethi',
  role: 'Creator of Nutrayo',
  initials: 'Ks',
  email: 'kaustubhsethi14@gmail.com',
  linkedin: 'https://www.linkedin.com/in/kaustubh-hari-sethi/',
  website: 'https://kaustubhsethi.com/',
};

/** The live site, printed on shared images such as the tier list. */
export const SITE_URL = 'https://khs14.github.io/Nutrayo/';

/** Cloudflare Web Analytics site token (from the Cloudflare dashboard). The
 * build adds the beacon to every page; npm run dev leaves it out, so local
 * testing isn't counted. Set to '' to turn analytics off. */
export const CF_ANALYTICS_TOKEN = '638d7f64b75d42cfaf3cc83e8fdf50d8';

/** mailto: link with a prefilled subject (and optional body). */
export function mailto(subject = 'Nutrayo feedback', body = '') {
  const q = [`subject=${encodeURIComponent(subject)}`];
  if (body) q.push(`body=${encodeURIComponent(body)}`);
  return `mailto:${CONTACT.email}?${q.join('&')}`;
}
