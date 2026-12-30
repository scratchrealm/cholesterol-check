// Classification rules. All amounts are per 100 g of food.
//
// Saturated and trans fat are the dietary factors that raise LDL cholesterol most.
// The American Heart Association suggests keeping saturated fat under about 6% of
// daily calories for people trying to lower LDL; the US Dietary Guidelines say under
// 10%. Replacing saturated fat with unsaturated fat lowers LDL, so a food whose fat
// is mostly unsaturated is not flagged even if it is high in fat overall.
// The cut-offs below are our own choices, built on that guidance.

export const RULES = {
  transAvoid: 2, // g trans fat per 100 g: almost always industrial (partially hydrogenated oils)
  transLimit: 0.5, // g per 100 g: small amounts, often natural (beef, dairy)
  avoidSatPct: 35, // % of the food's calories from saturated fat
  avoidSatGrams: 5,
  avoidMaxRatio: 1.5, // (mono + poly) / saturated
  limitSatPct: 15, // a single food above this pushes a diet well past the 6-10% targets
  limitSatGrams: 1.5, // FSA "low" threshold; below this the food has little saturated fat
  limitSatServing: 2, // g per serving; catches drinks such as milk, low per 100 g but large servings
  limitMaxRatio: 3,
  highCholPerServing: 100, // mg
  goodFiber: 3, // g per 100 g
  highFiber: 6,
};

const SOURCES = ["SR Legacy", "Foundation", "Survey (FNDDS)"];

export function unpack(row) {
  const [id, desc, src, kcal, fat, sat, mufa, pufa, trans, chol, fiber, servingLabel, servingGrams] = row;
  return { id, desc, source: SOURCES[src], kcal, fat, sat: sat ?? 0, mufa, pufa, trans, chol, fiber, servingLabel, servingGrams };
}

export function classify(f) {
  const r = RULES;
  const satPct = f.kcal > 0 ? (f.sat * 9 * 100) / f.kcal : 0;
  const unsat = f.mufa != null && f.pufa != null ? f.mufa + f.pufa : null;
  const ratio = unsat != null && f.sat > 0 ? unsat / f.sat : null;
  const reasons = [];
  const notes = [];
  let verdict = "ok";

  if (f.trans != null && f.trans >= r.transAvoid) {
    verdict = "avoid";
    reasons.push(`High in trans fat (${fmt(f.trans)} g per 100 g). Trans fat raises LDL and lowers HDL.`);
  }

  const satServing = f.servingGrams ? (f.sat * f.servingGrams) / 100 : 0;
  const enoughSat = f.sat >= r.limitSatGrams || satServing >= r.limitSatServing;
  const satRich = ratio == null || ratio < r.avoidMaxRatio;
  if (f.sat >= r.avoidSatGrams && satPct >= r.avoidSatPct && satRich) {
    verdict = "avoid";
    reasons.push(`Very high in saturated fat: ${fmt(satPct, 0)}% of its calories (${fmt(f.sat)} g per 100 g).`);
  } else if (enoughSat && satPct >= r.limitSatPct && (ratio == null || ratio < r.limitMaxRatio)) {
    if (verdict === "ok") verdict = "limit";
    reasons.push(`High in saturated fat: ${fmt(satPct, 0)}% of its calories (${fmt(f.sat)} g per 100 g). Guidance for lowering LDL is under 6% of daily calories.`);
  }

  if (f.trans != null && f.trans >= r.transLimit && f.trans < r.transAvoid) {
    if (verdict === "ok") verdict = "limit";
    reasons.push(`Contains some trans fat (${fmt(f.trans)} g per 100 g).`);
  }

  if (verdict === "ok") {
    if (f.fat < 3) reasons.push("Little fat of any kind.");
    else if (!enoughSat || satPct < r.limitSatPct) reasons.push(`Low in saturated fat: ${fmt(satPct, 0)}% of its calories (${fmt(f.sat)} g per 100 g).`);
    else reasons.push(`Its fat is mostly unsaturated (${fmt(ratio, 1)} g unsaturated per g saturated).`);
  }

  if (ratio != null && ratio >= r.limitMaxRatio && f.fat >= 5) {
    notes.push("Mostly unsaturated fat. Using it in place of saturated fats such as butter or lard tends to lower LDL.");
  }
  if (f.fiber != null && f.fiber >= r.goodFiber) {
    notes.push(`${f.fiber >= r.highFiber ? "High in" : "Good source of"} fiber (${fmt(f.fiber)} g per 100 g). Fiber, especially the soluble kind in oats, beans and barley, helps lower LDL.`);
  }
  const cholServing = f.chol != null && f.servingGrams ? (f.chol * f.servingGrams) / 100 : null;
  if (cholServing != null && cholServing >= r.highCholPerServing) {
    notes.push(`High in dietary cholesterol (${fmt(cholServing, 0)} mg per ${f.servingLabel}). For most people this affects blood cholesterol less than saturated fat does, but some people are more sensitive to it.`);
  }
  if (f.trans == null && f.fat >= 3) {
    notes.push("USDA does not report trans fat for this item.");
  }

  return { verdict, satPct, ratio, reasons, notes };
}

export function fmt(x, digits = 1) {
  if (x == null || Number.isNaN(x)) return "–";
  return Number(x).toFixed(digits).replace(/\.0+$/, "");
}
