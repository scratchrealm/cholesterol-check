"""Build site/data/foods.json from USDA FoodData Central JSON downloads.

Usage: python3 scripts/build_data.py usda-raw/*.json

Each output row is
[fdcId, description, source, kcal, fat, sat, mufa, pufa, trans, chol, fiber, servingLabel, servingGrams]
with nutrient amounts per 100 g (null when USDA reports no value).
source: 0 = SR Legacy, 1 = Foundation, 2 = Survey (FNDDS).
"""
import json
import re
import sys

SOURCES = {"SRLegacyFoods": 0, "FoundationFoods": 1, "SurveyFoods": 2}
NUM = {
    "kcal": ["208", "958", "957"],
    "fat": ["204", "298"],
    "sat": ["606"],
    "mufa": ["645"],
    "pufa": ["646"],
    "trans": ["605"],
    "chol": ["601"],
    "fiber": ["291"],
}
DFP = re.compile(r"\s*\(Includes foods for USDA's Food Distribution Program\)", re.I)
FIELDS = ["kcal", "fat", "sat", "mufa", "pufa", "trans", "chol", "fiber"]


def nutrients(food):
    by_num = {}
    for n in food.get("foodNutrients", []):
        num = n.get("nutrient", {}).get("number")
        amt = n.get("amount")
        if num and amt is not None:
            by_num[num] = amt
    out = {}
    for field, nums in NUM.items():
        out[field] = next((round(by_num[x], 2) for x in nums if x in by_num), None)
    return out


FAT_CATEGORY = re.compile(r"fats and oils|butter|margarine|oil|cream cheese|sour cream|whipped cream|dressing|mayonnaise", re.I)
SPOON = re.compile(r"tablespoon|tbsp", re.I)


def category(food):
    return (food.get("wweiaFoodCategory") or {}).get("wweiaFoodCategoryDescription") or (food.get("foodCategory") or {}).get("description") or ""


def serving(food):
    portions = sorted(food.get("foodPortions", []), key=lambda p: p.get("sequenceNumber", 0))
    if FAT_CATEGORY.search(category(food)):
        def is_spoon(p):
            return bool(SPOON.search(" ".join(str(x) for x in (p.get("portionDescription"), p.get("modifier"), p.get("measureUnit", {}).get("name")) if x)))
        portions.sort(key=lambda p: not is_spoon(p))
    for p in portions:
        g = p.get("gramWeight") or 0
        if g <= 0:
            continue
        desc = p.get("portionDescription")
        if desc:
            if "not specified" in desc.lower():
                continue
            return desc, round(g, 1)
        unit = p.get("measureUnit", {}).get("name", "")
        if unit == "RACC":
            return "serving", round(g, 1)
        amount = p.get("amount") or p.get("value") or 1
        amount = int(amount) if float(amount).is_integer() else amount
        parts = [str(amount)]
        if unit and unit != "undetermined":
            parts.append(unit)
        if p.get("modifier") and not str(p["modifier"]).isdigit():
            parts.append(p["modifier"])
        return " ".join(parts), round(g, 1)
    return None, None


def main(paths):
    rows = []
    for path in paths:
        with open(path) as f:
            data = json.load(f)
        for key, src in SOURCES.items():
            for food in data.get(key, []):
                nu = nutrients(food)
                if nu["kcal"] is None or nu["fat"] is None:
                    continue
                if nu["sat"] is None and nu["fat"] >= 1:
                    continue  # cannot judge without saturated fat
                label, grams = serving(food)
                desc = DFP.sub("", food["description"]).strip()
                rows.append([food["fdcId"], desc, src]
                            + [nu[k] for k in FIELDS] + [label, grams])
    rows.sort(key=lambda r: r[1].lower())
    with open("site/data/foods.json", "w") as f:
        json.dump(rows, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {len(rows)} foods")


if __name__ == "__main__":
    main(sys.argv[1:])
