"""Check src/data/profiles.json against the food data.

Every food needs a profile, prompts must use known keys, and any nutrient a
profile names must be a rich or good source for that food (so the jokes never
make a false nutrition claim). Run after editing profiles:

    python3 scripts/check_profiles.py
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
foods = json.loads((ROOT / 'src/data/foods.json').read_text(encoding='utf-8'))['foods']
nutrients = json.loads((ROOT / 'src/data/nutrients.json').read_text(encoding='utf-8'))['nutrients']
profiles = json.loads((ROOT / 'src/data/profiles.json').read_text(encoding='utf-8'))

PROMPTS = {'date', 'flag', 'looking', 'fact', 'friends', 'swipe'}
FIELDS = {'bio': 80, 'bring': 140, 'chance': 110, 'use': 260}
# Words that name a nutrient in profile text. Mentions inside a warning
# (e.g. "very rich in iodine, so keep portions small") can be allowed per food below.
ALIASES = {n['id']: [n['name']] for n in nutrients}
ALIASES['omega3'] = ['omega-3']
ALIASES['carbs'] = ['carbs', 'carbohydrate']
ALIASES['vitA'] = ['vitamin A']
ALIASES['b12'] = ['vitamin B12', 'B12']
ALLOWED_EXTRA = {
    ('kelp', 'iodine'),          # warning: very high in iodine (not measured in the data)
    ('sardines', 'calcium'),     # good source; mentioned as a bonus of the soft bones
    ('almond-milk', 'protein'),  # warning: low in protein
    ('rice-milk', 'protein'),    # warning: low in protein
}

problems = []
ids = {f['id'] for f in foods}
for missing in sorted(ids - set(profiles)):
    problems.append(f'{missing}: no profile')
for extra in sorted(set(profiles) - ids):
    problems.append(f'{extra}: profile for a food that does not exist')

for f in foods:
    p = profiles.get(f['id'])
    if not p:
        continue
    for field, limit in FIELDS.items():
        if not p.get(field):
            problems.append(f"{f['id']}: missing {field}")
        elif len(p[field]) > limit:
            problems.append(f"{f['id']}: {field} is {len(p[field])} characters (max {limit})")
    if p.get('prompt', [None])[0] not in PROMPTS:
        problems.append(f"{f['id']}: unknown prompt {p.get('prompt')}")
    text = ' '.join([p.get('bio', ''), p.get('bring', ''), p.get('chance', ''), *p.get('prompt', []), p.get('use', '')])
    supplied = set(f['high']) | set(f['good'])
    for nid, words in ALIASES.items():
        hit = any(re.search(rf'\b{re.escape(w)}\b', text, re.I) for w in words)
        if hit and nid not in supplied and (f['id'], nid) not in ALLOWED_EXTRA:
            problems.append(f"{f['id']}: mentions {words[0]}, which isn't a rich or good source here")

print('\n'.join(problems) if problems else f'All {len(profiles)} profiles OK.')
sys.exit(1 if problems else 0)
