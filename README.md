# cholesterol-check

A static web page that says whether a food or ingredient is worth limiting or avoiding when trying to lower LDL cholesterol. Live at https://scratchrealm.github.io/cholesterol-check/

Nutrient data comes from [USDA FoodData Central](https://fdc.nal.usda.gov/) (SR Legacy, Foundation, and FNDDS survey foods; about 13,400 foods, public domain). Searches run in the browser, and past searches are kept in the browser's localStorage. There is no backend.

Brand-name products (e.g. "frosted mini wheats") are looked up live in USDA's Branded Foods database through the [FoodData Central API](https://fdc.nal.usda.gov/api-guide), either automatically when no generic food matches or with the "Search brand-name products" button. It uses the shared `DEMO_KEY` (about 10 searches an hour per IP address) unless the user pastes their own free [api.data.gov](https://api.data.gov/signup/) key under Settings; the key is kept in localStorage. Labels rarely list mono- and polyunsaturated fat, so for branded products unsaturated fat is estimated as total fat minus saturated and trans fat.

## How foods are classified

Saturated and trans fat are the dietary factors that raise LDL most, so the rules in [site/rules.js](site/rules.js) look mainly at those. Briefly:

- **Avoid**: at least 2 g trans fat per 100 g, or saturated fat that is at least 35% of the food's calories (and at least 5 g per 100 g) with little unsaturated fat to offset it.
- **Limit**: saturated fat at least 15% of calories (and at least 1.5 g per 100 g or 2 g per serving), unless the fat is mostly unsaturated (at least 3 g unsaturated per g saturated); or 0.5 to 2 g trans fat per 100 g.
- **OK**: everything else.

Dietary cholesterol and fiber are shown as notes but do not change the verdict. The cut-offs are our own choices, informed by American Heart Association and US Dietary Guidelines advice (under 6% and under 10% of daily calories from saturated fat, respectively). Known limitations: rules cannot capture foods that actively lower LDL (oats, beans, nuts) beyond a fiber note; FNDDS foods do not report trans fat.

## Rebuilding the data

Download the SR Legacy, Foundation, and Survey (FNDDS) JSON files from https://fdc.nal.usda.gov/download-datasets into `usda-raw/`, unzip them, then run

    python3 scripts/build_data.py usda-raw/*.json

which writes `site/data/foods.json`.

## Local preview

    python3 -m http.server 8000 --directory site

This is general dietary information, not medical advice.
