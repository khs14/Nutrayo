# Nutrayo

Nutrayo is a periodic table of nutrients. Each tile is a nutrient; select one to see which raw foods are rich in it, or search a food to light up every nutrient it provides. Diet and allergy filters apply across the whole site, and you can like or hide any food.

It is a static website built with [Vite](https://vite.dev) and plain JavaScript. There is no server or database: food data ships as JSON, and your likes, hidden foods and filters are saved in your browser.

## Running it

Requires [Node.js](https://nodejs.org) 20.19+ or 22.12+.

```bash
npm install      # first time only
npm run dev      # http://localhost:5173
npm run build    # builds the site into dist/
npm run preview  # serves dist/ at http://localhost:4173
```

Pushing to `main` on GitHub builds and publishes the site to GitHub Pages through `.github/workflows/deploy.yml` (repository Settings > Pages > Source: GitHub Actions).

## Pages

| Page | File | What it shows |
|---|---|---|
| Table | `index.html` | The periodic table of 28 nutrients. Select a tile for its foods, ranked by % Daily Value per serving. Search a food to see what it provides, or browse foods by type. A food's panel has a **Photos** section, closed until opened, with arrows to flip through its photos. |
| Taste Lab | `taste-lab.html` | Two modes. **Swipe**: one food card at a time (on wide screens the card lies on its side, photo left and details right, so nothing covers the photo), right to like, left to hide, up for want to try; tap a card for its profile (what it brings to the table, how to use it, how much of each nutrient a serving gives). **Tier list** (`taste-lab.html#tiers`): drag foods into tiers S to F or Never tried, or select a food and pick a tier; liked foods are offered first; save or share the list as an image. S, A and B count as liked, D and F as hidden. |
| My foods | `my-foods.html` | **Your foods** (a dropdown box, closed until you open it): every food you've liked (by tier), want to try, ranked meh or disliked, each with a dropdown to change it, an Add box and Undo. Below it, what your liked foods cover: food types you haven't liked anything from yet, nutrients covered and missing, and foods to fill each gap (foods you want to try first). |
| Examples | `examples.html` | Ingredient combinations and the nutrients each one covers. |
| Why we need it | `why.html` | What each nutrient does, what happens without enough, and where the data comes from. |
| Photo credits | `credits.html` | Every food photo and the licence it's used under. Linked from the footer once there are photos. |
| Contact | `contact.html` | Developer details and an email link for feedback, questions and collaborations. |

Shared across pages: the diet and allergy bar (Vegetarian, Vegan, Lactose, Gluten and others), the **Saved** drawer listing liked, want-to-try and hidden foods with **Clear all** and **Undo**, and a footer with data sources. What you think of a food is one value shared by every page (see `src/lib/taste.js`): change it on the table's food panel, in Taste Lab or in My foods and the others follow, with a small tier badge (S, A, Try…) next to the food's name in lists.

## Project files

```
index.html, taste-lab.html, my-foods.html, examples.html, why.html, contact.html, credits.html
vite.config.js              build settings; writes the header, filter bar, footer and contact
                            details into each page at build time so they load without a flash
package.json                dependencies (Vite) and npm scripts
.github/workflows/deploy.yml  builds and publishes to GitHub Pages on every push to main

src/
  config.js                 contact details (name, email, LinkedIn, website) used across the site
  styles.css                all styles: colour tokens, light and dark mode, layouts for every screen size
  data/
    nutrients.json          the 28 nutrients: symbol, table position, unit, Daily Value, role, shortage signs
    foods.json              288 foods with nutrient amounts per 100 g (generated; see Data below)
    examples.json           the ingredient combinations on the Examples page
    profiles.json           each food's Taste Lab profile: bio, prompts and how to use it
    images.json             food photos: file, author, licence and source for each
  lib/
    data.js                 loads and indexes the data; % Daily Value and amount helpers
    filters.js              diet and allergy rules
    coverage.js             which nutrients a set of foods covers and which are missing
    taste.js                the taste values (like, hide, want to try, tier ranks) and their labels
    store.js                filters and each food's taste value; saves through a backend
    backends/local.js       saves to this browser (localStorage)
    backends/supabase.example.js  unused template for saving to a Supabase account
  components/
    markup.js               header, navigation, filter bar, footer and contact markup
    shell.js                mounts the header, filter bar and Saved drawer on each page
    ui.js                   food rows, like and hide buttons, tier badges, the taste dropdown, nutrient symbols
    photo.js                food photos with credits, or a coloured stand-in when there is none
    profile.js              the scrollable food profile dialog used by Taste Lab
    tierimage.js            draws the tier list as a PNG for saving and sharing
  pages/
    table.js, tastelab.js, myfoods.js, examples.js, why.js, contact.js, credits.js   one script per page
    tierlist.js             Taste Lab's tier list mode (tastelab.js switches between the modes)

scripts/
  foodlist.py               the food list: USDA record numbers, names, serving sizes, allergens, tips
  build_foods.py            generates src/data/foods.json from the sources below
  update_from_fdc.py        fetches the newest USDA Foundation Foods values
  foundation_map.json       which Nutrayo foods match which Foundation foods (created by the updater)
  foundation_cache.json     the Foundation values last fetched (created by the updater)
  check_profiles.py         checks profiles.json covers every food and only claims nutrients the food is rich in
  photos/add_photos.mjs     lists new photos in images.json with a Canva Pro credit (npm run add-photos)
  photos/check_photos.mjs   checks the photos and images.json before you push (npm run check-photos)
  photos/fetch_photos.py    finds free-licensed food photos on Wikimedia Commons and saves them (see Photos below)
  photos/overrides.json     hand corrections: a better search, photos to use first, photos never to use

public/img/foods/           food photos (512 px WebP), listed in src/data/images.json
data-sources/sr28/          USDA SR Legacy (SR28) source files, read by build_foods.py
docs/supabase-schema.sql    database tables matching supabase.example.js
```

## Data

| What | Source |
|---|---|
| Nutrient amounts | USDA FoodData Central: **Foundation Foods** where a food has been matched (marked † in the app), otherwise **SR Legacy**. Each food keeps its USDA record number. |
| Biotin, iodine, omega-3 | NIH Office of Dietary Supplements fact sheets, where USDA has no value. Foods not listed there show "not measured". |
| Daily Values | FDA Nutrition Facts label values. Omega-3 has no FDA value, so 1.6 g (the NIH adequate intake of ALA for men) is used. |
| Serving sizes | FDA reference amounts, 21 CFR 101.12: 85 g vegetables, 140 g fresh fruit, 30 g nuts and seeds, 90 g cooked beans, 140 g cooked grains, 85 g cooked meat and fish, 4 g herbs, and so on. |

A **rich source** gives 20% or more of the Daily Value in one serving; a **good source** gives 10–19%. These are FDA's "high in" and "good source of" thresholds. Produce, nuts and seeds use raw values; beans, grains, meat and fish use plain cooked values. Plant milks (soy, almond, coconut, rice) are packaged drinks whose values depend on the producer, and are labelled "varies by brand".

### Updating the data

`src/data/foods.json` is already generated, so the site runs without Python. The scripts need Python 3.9+ and no extra packages. On Windows, use `python` instead of `python3`.

Fetch the newest Foundation Foods values (USDA releases them every April and October). A free API key is available at https://fdc.nal.usda.gov/api-key-signup.

```bash
python3 scripts/update_from_fdc.py --api-key YOUR_KEY
python3 scripts/update_from_fdc.py --step review     # answer uncertain matches one by one
python3 scripts/update_from_fdc.py --api-key YOUR_KEY # fetch values for the ones you confirmed
```

Foods are matched automatically only when the match is unambiguous; everything else goes to the review step. Your answers are saved in `scripts/foundation_map.json` and kept on later runs. Instead of an API key, you can pass the Foundation Foods CSV download with `--csv path/to/file.zip`.

After editing `scripts/foodlist.py` to add or change foods, regenerate the data:

```bash
python3 scripts/build_foods.py --review
```

`--review` prints each food next to USDA's own description so you can check the mapping.

Allergen tags used in `foodlist.py`: `lactose`, `dairy`, `gluten`, `egg`, `peanut`, `treenut`, `soy`, `fish`, `shellfish`, `sesame`. Diets are worked out from each food's category.

## Analytics

Visits are counted with [Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/), which uses no cookies. The build (`vite.config.js`) adds Cloudflare's script to every page; `npm run dev` leaves it out, so local testing isn't counted. The site token is `CF_ANALYTICS_TOKEN` in `src/config.js`; set it to `''` to turn analytics off.

## Photos

Photos are being added by hand. For each food, save up to 3 square 512 × 512 WebP files in `public/img/foods/`, named with the food's id: `kale-1.webp`, `kale-2.webp`, `kale-3.webp` (ids are in `src/data/foods.json`; use lower case, since the live site cares about it even though Windows doesn't). Then run `npm run add-photos`: it lists every new file in `src/data/images.json` with a Canva Pro credit (edit an entry by hand for a photo from somewhere else; the script leaves edited entries alone). Photo 1 is the main one; photos 2 and 3 show when you tap through a card and further down the profile. Before pushing, run:

```
npm run check-photos
```

It reports files that are missing or misnamed, photos not listed in `images.json` (the site won't show them), sizes other than 512 × 512, and credits not filled in.

The script below, which fetched photos from Wikimedia Commons automatically, is kept for later.

Food photos come from [Wikimedia Commons](https://commons.wikimedia.org/) under public domain, CC0, CC BY or CC BY-SA licences, public domain and CC0 first. `scripts/photos/fetch_photos.py` finds them, crops each to a 512 × 512 WebP in `public/img/foods/`, and records the author, licence and source in `src/data/images.json`. The cards, profiles and the Photo credits page read the credits from there. A food without a photo shows a coloured card instead.

It needs Pillow (`pip install pillow`). From the project folder:

```
python scripts/photos/fetch_photos.py --contact you@example.com
```

That searches, downloads and writes `scripts/photos/review.html`, a page showing each chosen photo as cropped, with spares. Wikimedia allows more requests to scripts that give a contact address. A run can be stopped and started again; it keeps what it has done.

The script looks for the food's name in Commons file names, since a file name usually says what the photo shows. To change a photo, add the food to `scripts/photos/overrides.json`, then run it again for that food. `search` is the name to look for in file names (or a list of names, best first), `pin` puts photos first, `skip` leaves them out, `none` keeps the coloured card:

```
{ "kale":   { "search": "kale leaves" },
  "quinoa": { "pin": ["File:Quinoa cooked.jpg"], "skip": ["File:Quinoa field.jpg"] },
  "tempeh": { "none": true } }
```

```
python scripts/photos/fetch_photos.py --only kale --refresh
```

## Contact

Kaustubh Hari Sethi: kaustubhsethi14@gmail.com, [LinkedIn](https://www.linkedin.com/in/kaustubh-hari-sethi/), [kaustubhsethi.com](https://kaustubhsethi.com/)

Nutrayo provides general information, not medical advice.
