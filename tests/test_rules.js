/* Unit tests for the GynaeSentinel rules, using worked examples. Run: node tests/test_rules.js */
const assert = require("assert");
const R = require("../js/rules.js");

// Urgent signs: the most urgent comes first and is red; no false reassurance
assert.strictEqual(R.urgentCheck({ pmb: true, ectopic: true }).top.id, "ectopic");
assert.strictEqual(R.urgentCheck({ ectopic: true }).colour, "red");
assert.strictEqual(R.urgentCheck({ preeclampsia: true }).colour, "red");
assert.strictEqual(R.urgentCheck({ pmb: true }).colour, "amber");
assert.strictEqual(R.urgentCheck({}).top, null);

// Cycles: FIGO 2018 limits
assert.strictEqual(R.cycleCheck([28, 29, 30]).colour, "green");
assert.ok(R.cycleCheck([28, 40, 33]).irregular);
assert.ok(R.cycleCheck([45, 50, 48]).notes[0].includes("long"));
assert.strictEqual(R.cycleCheck([28, 28, 28], 10).colour, "amber");
assert.strictEqual(R.cycleCheck([28, 28, 28], 5, { pcb: true }).colour, "amber");

// PCOS: adult Rotterdam (2 of 3) and adolescent rules (2023 guideline)
assert.strictEqual(R.pcosCriteria({ yearsSinceMenarche: 12, irregular: true, clinicalHA: true }).met, true);
assert.strictEqual(R.pcosCriteria({ yearsSinceMenarche: 12, irregular: true, pcom: true }).met, true);
assert.strictEqual(R.pcosCriteria({ yearsSinceMenarche: 12, irregular: true }).met, false);
assert.strictEqual(R.pcosCriteria({ yearsSinceMenarche: 3, irregular: true, pcom: true }).met, false);   // scans not used in teenagers
assert.strictEqual(R.pcosCriteria({ yearsSinceMenarche: 3, irregular: true, biochemHA: true }).met, true);

// Endometriosis pointer
assert.strictEqual(R.endoCheck({}).suspect, false);
assert.ok(R.endoCheck({ bowel: true }).text.includes("specialist endometriosis centre"));

// Pregnancy: NICE NG133 aspirin rule and BP bands
assert.strictEqual(R.pregnancyRisk({ chronicHtn: true }).aspirin, true);
assert.strictEqual(R.pregnancyRisk({ firstPreg: true }).aspirin, false);
assert.strictEqual(R.pregnancyRisk({ firstPreg: true, bmi35: true }).aspirin, true);
assert.strictEqual(R.pregnancyRisk({ sbp: 165, dbp: 100 }).colour, "red");
assert.strictEqual(R.pregnancyRisk({ sbp: 120, dbp: 75 }).colour, "green");
assert.strictEqual(R.pregnancyRisk({ symptoms: true }).colour, "red");

// Birth planning
assert.strictEqual(R.pphCheck({ prevPPH: true }).colour, "amber");
assert.strictEqual(R.pphCheck({}).colour, "green");

// Plan points: letrozole for fertility in PCOS; no doses
const p = R.planPoints({ pcos: true, concern: "fertility", pregnant: true, aspirin: true, ctgClass: "pathological" });
assert.ok(p.some((x) => /letrozole/.test(x.text)) && p.some((x) => /aspirin/.test(x.text)) && p.some((x) => /escalate/.test(x.text)));
assert.ok(p.every((x) => !/\d+\s?mg/.test(x.text)), "no doses in plan points");
console.log("GynaeSentinel rule tests passed.");
