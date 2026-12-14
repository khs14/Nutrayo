#!/usr/bin/env python3
"""Find, check and download free-licensed food photos from Wikimedia Commons.

Usage (from the project folder):
    python scripts/photos/fetch_photos.py                 search, download, review
    python scripts/photos/fetch_photos.py search          only find candidates
    python scripts/photos/fetch_photos.py download        only crop and save chosen photos
    python scripts/photos/fetch_photos.py review          only write the review page
Options:
    --only kale,lentils    limit to these food ids
    --per-food 3           photos per food (default 3)
    --refresh              search again even if candidates are cached
    --contact you@example  added to the User-Agent; Wikimedia allows more
                           requests to clients that give a contact

What it does
  1. search: asks Commons for photos whose file name contains the food's
     name (file names usually say what a photo shows), and keeps those under
     Public Domain, CC0, CC BY or CC BY-SA, at least 512 px on the short side,
     with no extra restrictions. Results are cached in candidates.json, so a
     stopped run picks up where it left off.
  2. download: picks the best photos (PD and CC0 first), crops each to a
     centred square, saves it as public/img/foods/<id>-<n>.webp (512 x 512)
     and writes the author, licence and source to src/data/images.json.
  3. review: writes scripts/photos/review.html, showing the chosen photos as
     cropped and the spares, with their file names.

Steer the choice in scripts/photos/overrides.json:
    {
      "kale":    { "search": "kale leaves" },             name to look for in file names
      "tuna":    { "search": ["canned tuna", "tuna steak"] },   several, best first
      "lentils": { "pin":  ["File:Red lentils.jpg"] },    use these first
      "quinoa":  { "skip": ["File:Quinoa field.jpg"] },   never use these
      "tempeh":  { "none": true }                         keep the stand-in
    }
After editing it, run search with --only <id> --refresh, then download.

Needs Python 3.9+ and Pillow (pip install pillow).
"""
from __future__ import annotations

import argparse
import html
import io
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FOODS = ROOT / 'src/data/foods.json'
IMAGES_JSON = ROOT / 'src/data/images.json'
OUT_DIR = ROOT / 'public/img/foods'
CANDIDATES = HERE / 'candidates.json'
OVERRIDES = HERE / 'overrides.json'
REVIEW = HERE / 'review.html'

API = 'https://commons.wikimedia.org/w/api.php'
SIZE = 512          # output is SIZE x SIZE
FETCH_WIDTH = 960   # a standard Commons thumbnail width, big enough to crop from
PAUSE = 2.0         # seconds between requests, to stay polite
UA = 'FoodPhotoFetcher/1.0 (open-source nutrition site; python-urllib)'

# Words that usually mean a drawing, chart or document rather than a photo.
NOT_PHOTO = re.compile(
    r'\b(drawing|illustration|diagram|herbarium|painting|engraving|lithograph|botanical|'
    r'chart|map|logo|label|stamp|poster|cartoon|icon|clipart|sketch|watercolou?r|'
    r'specimen|microscop\w*|x-ray|nutrition facts|packag\w*|advert\w*|menu|still life|'
    r'encyclopedia|wellcome|herbal)\b', re.I)


# Words in a file name that suggest the photo is not of the food itself.
OFF_TOPIC = re.compile(
    r'\b(ornamental|field|farm|plantation|garden|orchard|tree|flower\w*|blossom\w*|seedling|'
    r'cultivation|plants?|statue|sign|festival|museum|building|street|church|house|'
    r'swimming|underwater|aquarium|fishing|catch|caught|alive|reef|diving|hunting|herd|'
    r'pasture|zoo|wildlife|grazing|flock|breed|portrait|people|man|woman|boy|girl)\b', re.I)
# Words that suggest a close photo of the food, ready to eat or cook.
ON_TOPIC = re.compile(
    r'\b(food|cooked|raw|fresh|plate|bowl|sliced|slices?|whole|halved|cut|chopped|'
    r'isolated|white background|closeup|close-up|macro|fillet|steak|grilled|roasted|'
    r'boiled|steamed|baked|fried|dried|heap|pile|basket)\b', re.I)
# Title words that say nothing about what else is in the picture.
FILLER = set('''jpg jpeg png webp tif img dsc dscf dscn pic photo photos image the and with
of on in at a an from for by to my our some two three one food foods cooked raw fresh plate
bowl sliced slice slices whole halved cut chopped isolated white background closeup close up
macro fillet steak grilled roasted boiled steamed baked fried dried heap pile basket market
farmers organic homemade green red yellow black brown baby large small'''.split())
ANIMAL = {'meat', 'poultry', 'fish', 'shellfish'}


def log(msg: str) -> None:
    print(msg, flush=True)


def read_json(path: Path, default):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else default


def write_json(path: Path, data, indent=2) -> None:
    path.write_text(json.dumps(data, indent=indent, ensure_ascii=False) + '\n', encoding='utf-8')


# ---------------------------------------------------------------- HTTP

def get(url: str, params: dict | None = None, binary: bool = False, tries: int = 10):
    """GET with retries. Waits as long as Wikimedia asks (Retry-After)."""
    if params:
        url += '?' + urllib.parse.urlencode(params)
    for attempt in range(tries):
        req = urllib.request.Request(url, headers={'User-Agent': UA})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
            time.sleep(PAUSE)
            return data if binary else json.loads(data)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504):
                raise
            try:
                wait = float(e.headers.get('Retry-After') or 0)
            except ValueError:
                wait = 0
            wait = (wait or min(120, 5 * 2 ** attempt)) + random.uniform(1, 4)
            log(f'    busy ({e.code}), waiting {wait:.0f}s')
            time.sleep(wait)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if 'Tunnel connection failed: 403' in str(e):
                sys.exit(f'The network blocked {urllib.parse.urlsplit(url).netloc}. Allow that host and run again.')
            wait = min(120, 5 * 2 ** attempt)
            log(f'    network error ({e}), waiting {wait}s')
            time.sleep(wait)
    raise RuntimeError(f'Gave up after {tries} tries: {url[:120]}')


# ---------------------------------------------------------------- licences

def licence_tier(code: str) -> int | None:
    """0 = public domain or CC0, 1 = CC BY, 2 = CC BY-SA, None = not allowed."""
    c = (code or '').lower().strip()
    if c in ('pd', 'cc0', 'cc-zero') or c.startswith('pd-') or c.startswith('cc0'):
        return 0
    if re.fullmatch(r'cc-by-\d(\.\d)?(-[a-z]+)?', c):
        return 1
    if re.fullmatch(r'cc-by-sa-\d(\.\d)?(-[a-z]+)?', c):
        return 2
    return None


def plain(text: str) -> str:
    """HTML from Commons metadata to one line of plain text."""
    text = re.sub(r'<[^>]+>', ' ', text or '')
    text = html.unescape(text)
    return re.sub(r'\s+', ' ', text).strip()


def candidate(page: dict) -> dict | None:
    """A Commons file page to a candidate record, or None if unusable."""
    info = (page.get('imageinfo') or [{}])[0]
    meta = {k: v.get('value', '') for k, v in (info.get('extmetadata') or {}).items()}
    title = page['title']
    tier = licence_tier(meta.get('License', ''))
    w, h = info.get('width', 0), info.get('height', 0)
    reason = None
    if tier is None:
        reason = f"licence {meta.get('LicenseShortName') or meta.get('License') or 'unknown'}"
    elif plain(meta.get('Restrictions', '')):
        reason = 'has restrictions'
    elif info.get('mime') not in ('image/jpeg', 'image/png', 'image/webp'):
        reason = 'not a photo file'
    elif min(w, h) < SIZE:
        reason = 'too small'
    elif NOT_PHOTO.search(title):
        reason = 'looks like a drawing or document'
    if reason:
        return {'title': title, 'rejected': reason}
    author = plain(meta.get('Attribution', '')) or plain(meta.get('Artist', '')) or 'Unknown author'
    thumb = info.get('thumburl', '')
    return {
        'title': title,
        'rank': page.get('index', 99),
        'width': w,
        'height': h,
        'tier': tier,
        'license': plain(meta.get('LicenseShortName', '')) or meta.get('License', ''),
        'licenseUrl': meta.get('LicenseUrl', ''),
        'author': author[:140],
        'source': info.get('descriptionurl', ''),
        'thumb': clean_url(thumb),
        'original': clean_url(info.get('url', '')),
    }


IMAGEINFO = {
    'prop': 'imageinfo',
    'iiprop': 'url|size|mime|extmetadata',
    'iiurlwidth': 330,
    'iiextmetadatafilter': 'License|LicenseShortName|LicenseUrl|Artist|Attribution|Restrictions',
    'iiextmetadatalanguage': 'en',
}


def search_commons(name: str, limit: int = 20, quality: bool = False, any_order: bool = False) -> list[dict]:
    """Commons photos with `name` in the file name. File names usually say
    what a photo shows; descriptions often mention things that are not in it.
    quality=True searches only Commons Quality Images, which reviewers have
    checked for sharpness and lighting."""
    extra = ' incategory:Quality_images' if quality else ''
    # any_order: every word somewhere in the file name ("Sprouted alfalfa")
    match = ' '.join(f'intitle:{w}' for w in name.split()) if any_order else f'intitle:"{name}"'
    data = get(API, {
        'action': 'query', 'format': 'json', 'formatversion': 2,
        'generator': 'search', 'gsrnamespace': 6, 'gsrlimit': limit,
        'gsrsearch': f'{match} filetype:bitmap{extra}',
        **IMAGEINFO,
    })
    pages = data.get('query', {}).get('pages', [])
    found = [c for c in (candidate(p) for p in pages) if c]
    for c in found:
        c['quality'] = quality
    return found


def lookup_titles(titles: list[str]) -> list[dict]:
    """Metadata for pinned files that the search did not return."""
    if not titles:
        return []
    data = get(API, {'action': 'query', 'format': 'json', 'formatversion': 2,
                     'titles': '|'.join(titles), **IMAGEINFO})
    out = []
    for p in data.get('query', {}).get('pages', []):
        if 'missing' in p:
            log(f'    pinned file not found: {p["title"]}')
            continue
        c = candidate(p)
        if c:
            c['rank'] = -1
            out.append(c)
    return out


def names_for(food: dict, override: dict) -> list[str]:
    """Names to look for in file names, best first.
    "Laver (nori)" -> ["Laver", "nori"]; "Tuna, light" -> ["Tuna"]."""
    if override.get('search'):
        s = override['search']
        return [s] if isinstance(s, str) else list(s)
    main = re.sub(r'\s*\(.*?\)', '', food['name']).split(',')[0].strip()
    alias = re.findall(r'\((.*?)\)', food['name'])
    return [main] + [a.strip() for a in alias if a.strip().lower() != main.lower()]


# ---------------------------------------------------------------- steps

def step_search(foods, overrides, cache, refresh):
    todo = [f for f in foods if refresh or f['id'] not in cache]
    log(f'Searching Commons for {len(todo)} foods')
    for i, f in enumerate(todo, 1):
        ov = overrides.get(f['id'], {})
        if ov.get('none'):
            cache[f['id']] = {'query': None, 'found': []}
            continue
        names = names_for(f, ov)
        found, have = [], set()

        def add(results, name):
            for c in results:
                if c['title'] not in have:
                    c['name'] = name
                    found.append(c)
                    have.add(c['title'])

        def usable():
            return sum('rejected' not in c for c in found)

        try:
            for n, name in enumerate(names):
                if n and usable() >= 8:
                    break   # enough from the main name; skip the alias
                add(search_commons(name, limit=10, quality=True), name)
                add(search_commons(name), name)
            if usable() < 3 and len(names[0].split()) > 1:
                add(search_commons(names[0], any_order=True), names[0])
            add(lookup_titles([t for t in ov.get('pin', []) if t not in have]), names[0])
        except RuntimeError as e:
            log(f'  [{i}/{len(todo)}] {f["id"]}: {e}. Run search again later.')
            continue
        cache[f['id']] = {'query': ' / '.join(names), 'found': found}
        log(f'  [{i}/{len(todo)}] {f["id"]}: {" / ".join(names)} -> {usable()} usable of {len(found)}')
        write_json(CANDIDATES, cache, indent=1)   # save as we go


def extra_words(title: str, name: str) -> int:
    """How many words in a file name are not the food's name or filler,
    e.g. "Ham hock and bok choy.jpg" for bok choy -> 2 (ham, hock)."""
    t = re.sub(r'\(.*?\)|\.\w+$', ' ', title.lower().removeprefix('file:'))
    stems = {w.rstrip('s') for w in re.findall(r'[a-z]+', name.lower())}
    return sum(1 for w in re.findall(r'[a-z]+', t)
               if len(w) > 2 and w.rstrip('s') not in stems and w not in FILLER)


def series_key(title: str) -> str:
    """Same key for "Making sprouts (1 of 125).jpg" and "(2 of 125)"."""
    return re.sub(r'[\d\W_]+', ' ', title.lower()).strip()


def choose(foods, overrides, cache, per_food):
    """Food id -> ranked candidates, best first. The first per_food are the
    picks; the rest stand in if one of those cannot be downloaded."""
    used: set[str] = set()
    chosen = {}
    for f in foods:
        ov = overrides.get(f['id'], {})
        if ov.get('none'):
            chosen[f['id']] = []
            continue
        if f['id'] not in cache:
            continue   # not searched yet: leave its current photos alone
        skip = set(ov.get('skip', []))
        pins = ov.get('pin', [])
        usable = [c for c in cache.get(f['id'], {}).get('found', [])
                  if 'rejected' not in c and c['title'] not in skip]

        animal = f['category'] in ANIMAL

        def score(c):
            """Lower is better."""
            title = c['title'].lower()
            ratio = c['width'] / c['height']
            s = 0.7 * c['rank'] + 4 * c['tier']              # search order; PD and CC0 first
            s += 0 if 0.6 <= ratio <= 1.8 else 6             # very wide or tall crops badly
            s -= 4 if c.get('quality') else 0                # Commons Quality Image
            s += 10 if OFF_TOPIC.search(title) else 0        # a field, a live animal...
            s -= (6 if animal else 3) if ON_TOPIC.search(title) else 0
            s += min(12, 1.5 * extra_words(title, c.get('name', f['name'])))   # other foods in it
            s += 2 if c.get('name', '') != names_for(f, ov)[0] else 0         # found by alias
            return s

        pinned = [c for t in pins for c in usable if c['title'] == t]
        ranked, seen = [], set()
        for c in sorted((c for c in usable if c['title'] not in pins and c['title'] not in used), key=score):
            key = series_key(c['title'])
            if key not in seen:   # one photo per series of near-identical shots
                seen.add(key)
                ranked.append(c)
        ranked = pinned + ranked
        used.update(c['title'] for c in ranked[:per_food])
        chosen[f['id']] = ranked
    return chosen


def clean_url(url: str) -> str:
    """Drop tracking parameters; fetch thumbnails from upload.wikimedia.org,
    which serves the same files as thumb.wikimedia.org."""
    url = url.split('?')[0]
    return url.replace('://thumb.wikimedia.org/', '://upload.wikimedia.org/')


def fetch_url(c: dict) -> str:
    if c['width'] > FETCH_WIDTH and '/330px-' in c['thumb']:
        return clean_url(c['thumb']).replace('/330px-', f'/{FETCH_WIDTH}px-')
    return clean_url(c['original'])


def to_square(raw: bytes):
    """Photo bytes -> 512 x 512 RGB image, cropped around the centre."""
    from PIL import Image, ImageOps
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(raw)))
    if img.mode in ('RGBA', 'LA', 'P'):
        img = img.convert('RGBA')
        bg = Image.new('RGBA', img.size, 'white')   # transparent parts on white, not black
        img = Image.alpha_composite(bg, img)
    img = img.convert('RGB')
    return ImageOps.fit(img, (SIZE, SIZE), method=Image.LANCZOS, centering=(0.5, 0.45))


def step_download(foods, chosen, only, per_food):
    try:
        import PIL  # noqa: F401
    except ImportError:
        sys.exit('Saving photos needs Pillow. Install it with:  pip install pillow')

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    images = read_json(IMAGES_JSON, {})
    ids = [f['id'] for f in foods if not only or f['id'] in only]
    order = {f['id']: i for i, f in enumerate(foods)}

    def save():
        write_json(IMAGES_JSON, dict(sorted(images.items(), key=lambda kv: order.get(kv[0], 1e9))))

    log(f'Saving photos for {len(ids)} foods')
    for fid in ids:
        if fid not in chosen:
            continue
        old = {p['title'].removeprefix('File:'): p for p in images.get(fid, [])}
        records = []
        for c in chosen[fid]:
            if len(records) == per_food:
                break
            name = f'{fid}-{len(records) + 1}.webp'
            path = OUT_DIR / name
            prev = old.get(c['title'].removeprefix('File:'))
            if not (prev and prev['file'] == name and path.exists()):
                try:
                    to_square(get(fetch_url(c), binary=True, tries=6)).save(path, 'WEBP', quality=80, method=6)
                except RuntimeError:
                    log(f'  {name}: Commons is busy, stopping this food here; run download again later')
                    break   # keep the order of picks; try the rest next run
                except Exception as e:   # broken or unreadable file: use the next best photo
                    log(f'  {name}: could not use {c["title"]} ({e}); trying the next one')
                    continue
                log(f'  {name} <- {c["title"]}')
            records.append({
                'file': name,
                'title': c['title'].removeprefix('File:'),
                'author': c['author'],
                'license': c['license'],
                'licenseUrl': c['licenseUrl'],
                'source': c['source'],
            })
        # Remove files left over from an earlier, longer list.
        for extra in OUT_DIR.glob(f'{fid}-*.webp'):
            m = re.fullmatch(rf'{re.escape(fid)}-(\d+)\.webp', extra.name)
            if m and int(m.group(1)) > len(records):
                extra.unlink()
        if records:
            images[fid] = records
        else:
            images.pop(fid, None)
        save()   # after every food, so a stopped run keeps its progress
    n_photos = sum(len(v) for v in images.values())
    log(f'images.json: {n_photos} photo{"" if n_photos == 1 else "s"} for {len(images)} of {len(foods)} foods')


def step_review(foods, chosen, cache, per_food):
    images = read_json(IMAGES_JSON, {})
    tiles = []
    for f in foods:
        saved = {'File:' + p['title']: p['file'] for p in images.get(f['id'], [])}
        picks = [c for c in chosen.get(f['id'], []) if c['title'] in saved] or chosen.get(f['id'], [])[:per_food]
        picked = {c['title'] for c in picks}
        spares = [c for c in cache.get(f['id'], {}).get('found', [])
                  if 'rejected' not in c and c['title'] not in picked][:6]
        rejected = [c for c in cache.get(f['id'], {}).get('found', []) if 'rejected' in c]

        def tile(c, local=None):
            img = local or c['thumb']
            return (f'<figure><a href="{html.escape(c["source"])}" target="_blank">'
                    f'<img src="{html.escape(img)}" loading="lazy"></a>'
                    f'<figcaption><code>{html.escape(c["title"])}</code><br>'
                    f'{html.escape(c["license"])} &middot; {html.escape(c["author"][:60])}</figcaption></figure>')

        chosen_html = ''.join(tile(c, f'../../public/img/foods/{saved[c["title"]]}' if c['title'] in saved else None)
                              for c in picks)
        tiles.append(f'''<section id="{f["id"]}"><h2>{html.escape(f["name"])} <small>{f["id"]} &middot;
          search: "{html.escape(cache.get(f["id"], {}).get("query") or "-")}"</small></h2>
          <div class="row chosen">{chosen_html or '<p class="none">No photo: the site shows a coloured stand-in.</p>'}</div>
          <details><summary>{len(spares)} spares, {len(rejected)} rejected</summary>
          <div class="row">{''.join(tile(c) for c in spares)}</div>
          <ul>{''.join(f'<li>{html.escape(c["title"])}: {c["rejected"]}</li>' for c in rejected)}</ul></details></section>''')
    REVIEW.write_text(f'''<!doctype html><meta charset="utf-8"><title>Photo review</title>
<style>body{{font:14px system-ui;margin:24px;max-width:1200px}} h2{{font-size:17px;margin:28px 0 8px}}
small{{color:#777;font-weight:400}} .row{{display:flex;gap:10px;flex-wrap:wrap}}
figure{{margin:0;width:190px}} img{{width:190px;height:190px;object-fit:cover;border-radius:8px;background:#eee}}
.chosen img{{outline:3px solid #1d8a6b}} figcaption{{font-size:11px;color:#555;word-break:break-all}}
.none{{color:#999}} ul{{font-size:11px;color:#999}}</style>
<h1>Photo review</h1><p>Chosen photos (green, shown as cropped) and spares. To change one, copy its file name
into <code>scripts/photos/overrides.json</code> as "pin" or "skip", then run download again.</p>
{''.join(tiles)}''', encoding='utf-8')
    log(f'Review page: {REVIEW}')


def main():
    global UA
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('step', nargs='?', choices=['all', 'search', 'download', 'review'], default='all')
    ap.add_argument('--only', default='', help='comma-separated food ids')
    ap.add_argument('--per-food', type=int, default=3)
    ap.add_argument('--refresh', action='store_true')
    ap.add_argument('--contact', default=os.environ.get('PHOTO_CONTACT', ''))
    a = ap.parse_args()
    if a.contact:
        UA = UA.replace('(', f'({a.contact}; ', 1)
    try:   # file names can hold characters a Windows console cannot show
        sys.stdout.reconfigure(errors='replace')
    except (AttributeError, ValueError):
        pass

    foods = read_json(FOODS, {})['foods']
    only = {s.strip() for s in a.only.split(',') if s.strip()}
    unknown = only - {f['id'] for f in foods}
    if unknown:
        sys.exit(f'Unknown food ids: {", ".join(sorted(unknown))}')
    selected = [f for f in foods if not only or f['id'] in only]
    overrides = read_json(OVERRIDES, {})
    cache = read_json(CANDIDATES, {})

    if a.step in ('all', 'search'):
        step_search(selected, overrides, cache, a.refresh)
    chosen = choose(foods, overrides, cache, a.per_food)
    if a.step in ('all', 'download'):
        step_download(foods, chosen, only, a.per_food)
    if a.step in ('all', 'review'):
        step_review(foods, chosen, cache, a.per_food)


if __name__ == '__main__':
    main()
