/* rules.js - GynaeSentinel clinical rules.
 *
 * Pure functions (no screen code) so they can be tested in Node: node tests/test_rules.js
 * Sources (summarised in plain English; check the originals before any clinical use):
 *  - Urgent symptoms: NHS and RCOG guidance on ectopic pregnancy, ovarian torsion and heavy bleeding;
 *    NICE NG12 (suspected cancer): post-menopausal bleeding at 55 or over needs an urgent referral.
 *  - Menstrual cycle: FIGO 2018 normal limits (cycle every 24-38 days, bleeding up to 8 days,
 *    variation between shortest and longest cycle up to 7-9 days); NICE NG88 (heavy menstrual bleeding).
 *  - PCOS: Rotterdam criteria as updated by the 2023 International Evidence-based Guideline
 *    (Teede et al.), including the adolescent rules.
 *  - Endometriosis: NICE NG73 (2017, updated 2024).
 *  - Pregnancy: NICE NG133 (hypertension in pregnancy, 2019, updated 2023); RCOG Green-top 52 (PPH).
 *  - Plan pathways: 2023 PCOS guideline, NICE NG73, NG88, NG133, NG229.
 * Local protocols always take priority. Medicines appear only as clinician discussion points.
 */
(function (global) {
  "use strict";
  const num = (v) => { if (v === "" || v === null || v === undefined) return null; const n = parseFloat(v); return isNaN(n) ? null : n; };

  /* ---------------- urgent symptom check ---------------- */
  const URGENT = [
    { id: "ectopic", text: "Positive pregnancy test (or a missed period) with tummy pain, bleeding, shoulder-tip pain or fainting", level: 999,
      advice: "Possible ectopic pregnancy: call 999 if you have severe pain, fainting or shoulder-tip pain; otherwise go to A&E or an early pregnancy unit now." },
    { id: "torsion", text: "Sudden, severe pain on one side of the lower tummy, often with sickness or vomiting", level: 999,
      advice: "Possible twisted ovary (torsion), an emergency: go to A&E now or call 999." },
    { id: "heavy", text: "Very heavy bleeding: soaking a pad or tampon every hour for 2 hours or more, or feeling faint or dizzy", level: 999,
      advice: "Very heavy bleeding: call 999 if you feel faint, dizzy or breathless; otherwise go to A&E or call NHS 111 now." },
    { id: "pregBleed", text: "Bleeding or a gush of fluid after 24 weeks of pregnancy, or the baby moving less", level: "maternity",
      advice: "Call your maternity unit (labour ward or maternity assessment unit) now, day or night. Do not wait until the next day." },
    { id: "preeclampsia", text: "Pregnant with a severe headache, problems with vision, pain below the ribs, or sudden swelling of face, hands or feet", level: "maternity",
      advice: "Possible pre-eclampsia: contact your maternity unit or midwife now for a same-day check (blood pressure and urine)." },
    { id: "pid", text: "Fever with pelvic pain or unusual vaginal discharge", level: "same day",
      advice: "Possible pelvic infection: see a GP, sexual health clinic or NHS 111 today." },
    { id: "pmb", text: "Any bleeding after the menopause (12 months or more after the last period)", level: "urgent GP",
      advice: "Bleeding after the menopause must always be checked: book an appointment with your GP this week. From age 55, NICE recommends an urgent suspected-cancer referral (most causes are not cancer)." },
  ];
  function urgentCheck(flags) {
    const found = URGENT.filter((u) => flags && flags[u.id]);
    const rank = { 999: 3, maternity: 3, "same day": 2, "urgent GP": 1 };
    found.sort((a, b) => rank[b.level] - rank[a.level]);
    if (!found.length) return { colour: "green", top: null, found, text: "None of the urgent signs is ticked. If you are worried, or symptoms change, contact your GP or NHS 111." };
    const t = found[0];
    return { colour: rank[t.level] === 3 ? "red" : "amber", top: t, found, text: t.advice };
  }

  /* ---------------- cycle tracker ---------------- */
  /** cycles: lengths in days between period starts; bleedDays: typical days of bleeding. flags: {imb, pcb, flooding, impact} */
  function cycleCheck(cycles, bleedDays, flags) {
    const c = (cycles || []).map(num).filter((x) => x !== null && x > 0);
    flags = flags || {};
    const notes = [];
    let colour = "green";
    const amber = () => { colour = "amber"; };
    if (!c.length) return { colour: "amber", notes: ["Add at least three cycle lengths (days from the start of one period to the start of the next)."] };
    const avg = Math.round(c.reduce((a, b) => a + b, 0) / c.length), spread = Math.max(...c) - Math.min(...c);
    if (avg < 24) { notes.push(`Cycles are short (average ${avg} days; usual range 24-38).`); amber(); }
    else if (avg > 38) { notes.push(`Cycles are long (average ${avg} days; usual range 24-38).`); amber(); }
    else notes.push(`Average cycle ${avg} days: within the usual range (24-38).`);
    if (c.length >= 3) {
      if (spread >= 10) { notes.push(`Irregular: the shortest and longest cycles differ by ${spread} days (more than 7-9 days).`); amber(); }
      else notes.push(`Regular: cycles vary by ${spread} days.`);
    }
    const b = num(bleedDays);
    if (b !== null && b > 8) { notes.push(`Bleeding lasts ${b} days (more than 8 days is longer than usual).`); amber(); }
    if (flags.imb) { notes.push("Bleeding between periods: see your GP."); amber(); }
    if (flags.pcb) { notes.push("Bleeding after sex: see your GP (a cervical screening check may be needed)."); amber(); }
    if (flags.flooding || flags.impact) { notes.push("Heavy periods that affect your daily life: your GP can help (NICE NG88). Ask about a blood test for anaemia."); amber(); }
    return { colour, avg, spread, notes, irregular: spread >= 10 || avg > 38 || avg < 24 };
  }

  /* ---------------- PCOS ---------------- */
  /** o: {age, yearsSinceMenarche, irregular, clinicalHA (hirsutism/acne), biochemHA (raised androgens), pcom (scan), highAMH, excluded} */
  function pcosCriteria(o) {
    const yrs = num(o.yearsSinceMenarche);
    const adolescent = yrs !== null && yrs < 8;
    const ha = !!(o.clinicalHA || o.biochemHA);
    const ovarian = !!(o.pcom || o.highAMH);
    let met, text;
    if (adolescent) {
      met = !!o.irregular && ha;
      text = met ? "Both irregular cycles and high androgens are present: meets the adolescent criteria. Ultrasound and AMH are not used within 8 years of the first period. Reassess in adulthood if needed."
        : (o.irregular || ha) ? "Within 8 years of the first period, both irregular cycles and high androgens are needed. One feature only: 'at increased risk'; review again later."
        : "Criteria not met.";
    } else {
      const count = [!!o.irregular, ha, ovarian].filter(Boolean).length;
      met = count >= 2;
      text = met ? `${count} of 3 Rotterdam features present (irregular cycles, high androgens, polycystic ovaries on scan or raised AMH): criteria met.` : `${count} of 3 features: criteria not met.`;
      if (met && !(o.irregular && ha)) text += " Where both irregular cycles and high androgens are present, a scan or AMH is not needed.";
    }
    if (met && !o.excluded) text += " The clinician must first rule out other causes (thyroid disease, high prolactin, non-classic congenital adrenal hyperplasia).";
    return { met, adolescent, text, colour: met ? "amber" : "green" };
  }

  /* ---------------- endometriosis ---------------- */
  const ENDO = [["pelvicPain", "Long-term pelvic pain (6 months or more)"], ["periodPain", "Period pain that affects daily activities"], ["deepPain", "Deep pain during or after sex"],
    ["bowel", "Period-related bowel symptoms (for example painful bowel movements)"], ["bladder", "Period-related bladder symptoms (for example blood in urine or pain passing urine)"], ["fertility", "Difficulty getting pregnant"]];
  function endoCheck(o) {
    const found = ENDO.filter(([id]) => o[id]);
    if (!found.length) return { suspect: false, colour: "green", text: "None of the NICE NG73 symptoms ticked." };
    const deep = !!(o.bowel || o.bladder);
    return { suspect: true, colour: "amber", found,
      text: `${found.length} symptom(s) that NICE NG73 says should raise suspicion of endometriosis. Next steps: see a GP; a pelvic ultrasound can help (a normal scan does not rule it out); pain relief and hormonal treatment can be tried. ${deep ? "Bowel or bladder symptoms suggest deep endometriosis: referral to a specialist endometriosis centre should be considered." : "Referral to a gynaecologist if symptoms persist or treatment does not help."}` };
  }

  /* ---------------- pregnancy risk (NICE NG133) ---------------- */
  const PE_HIGH = [["prevHtn", "High blood pressure in a previous pregnancy"], ["ckd", "Chronic kidney disease"], ["autoimmune", "Autoimmune disease (for example lupus or antiphospholipid syndrome)"],
    ["diabetes", "Type 1 or type 2 diabetes"], ["chronicHtn", "Chronic high blood pressure"]];
  const PE_MOD = [["firstPreg", "First pregnancy"], ["age40", "Age 40 or over"], ["interval10", "More than 10 years since the last pregnancy"], ["bmi35", "BMI 35 or more at the first visit"],
    ["familyPE", "Family history of pre-eclampsia"], ["multiple", "Twins or more"]];
  /** o: risk factor booleans + {sbp, dbp, weeks, symptoms} */
  function pregnancyRisk(o) {
    const high = PE_HIGH.filter(([id]) => o[id]), mod = PE_MOD.filter(([id]) => o[id]);
    const aspirin = high.length >= 1 || mod.length >= 2;
    const s = num(o.sbp), d = num(o.dbp), w = num(o.weeks);
    let bp = null, colour = aspirin ? "amber" : "green";
    if (s !== null && d !== null) {
      if (s >= 160 || d >= 110) { bp = "Blood pressure 160/110 or above: severe hypertension. Needs same-day assessment in hospital (admission is usually advised)."; colour = "red"; }
      else if (s >= 140 || d >= 90) { bp = `Blood pressure 140/90 or above${w !== null && w >= 20 ? " after 20 weeks (new hypertension): same-day assessment by a healthcare professional trained in managing hypertension in pregnancy" : ": hypertension in pregnancy; arrange prompt review"}.`; colour = "red"; }
      else bp = "Blood pressure below 140/90.";
    }
    if (o.symptoms) colour = "red";
    return { high, mod, aspirin, colour, bp, symptoms: !!o.symptoms,
      text: aspirin ? `${high.length} high-risk and ${mod.length} moderate-risk factor(s): NICE NG133 advises discussing low-dose aspirin from 12 weeks until the birth (decided and prescribed by the midwife or obstetrician).` : `${high.length} high-risk and ${mod.length} moderate-risk factor(s): aspirin is not routinely advised for pre-eclampsia prevention.` };
  }

  const PPH = [["prevPPH", "Previous postpartum haemorrhage"], ["placenta", "Placenta praevia or suspected placenta accreta"], ["multiple", "Twins or more"],
    ["preeclampsia", "Pre-eclampsia or gestational hypertension"], ["bigBaby", "Baby expected to weigh over 4 kg"], ["bmi35", "BMI over 35"],
    ["anaemia", "Anaemia (Hb under 90 g/L) before birth"], ["fibroids", "Fibroids"], ["grandMulti", "Four or more previous births"], ["induction", "Induction of labour planned"]];
  function pphCheck(o) {
    const found = PPH.filter(([id]) => o[id]);
    const major = !!(o.prevPPH || o.placenta);
    return { found, colour: major || found.length >= 2 ? "amber" : "green",
      text: found.length ? `${found.length} risk factor(s) for heavy bleeding after birth (RCOG Green-top 52)${major ? ", including a major one" : ""}. Discuss: giving birth in an obstetric unit, an active third stage, cannula and blood group sample in labour, and correcting anaemia before birth.` : "No listed risk factors. Routine birth planning." };
  }

  /* ---------------- treatment plan discussion points ---------------- */
  /** o: {pcos, concern: cycles|hair|weight|fertility, bmi, endo, deepEndo, hmb, pregnant, aspirin, maternalRisk, ctgClass} */
  function planPoints(o) {
    const p = [];
    if (o.pcos) {
      p.push({ priority: 2, text: "Lifestyle support for everyone with PCOS (healthy eating, activity, sleep), whatever their weight; avoid weight stigma.", source: "International PCOS guideline 2023" });
      p.push({ priority: 2, text: "Screen for type 2 diabetes (an oral glucose tolerance test is preferred), blood pressure, cholesterol, and for low mood, anxiety and eating concerns.", source: "International PCOS guideline 2023" });
      if (o.concern === "fertility") p.push({ priority: 1, text: "Trying to conceive: letrozole is the first-line medicine to help ovulation; refer to fertility services as appropriate.", source: "International PCOS guideline 2023" });
      else if (o.concern === "cycles" || o.concern === "hair") p.push({ priority: 1, text: "Not trying to conceive: the combined contraceptive pill is first-line for irregular cycles and excess hair (check suitability); cosmetic hair removal can be added.", source: "International PCOS guideline 2023" });
      if (o.concern === "weight" || (num(o.bmi) !== null && num(o.bmi) >= 25)) p.push({ priority: 2, text: "Metformin may be considered alongside lifestyle support for weight and metabolic features.", source: "International PCOS guideline 2023" });
      p.push({ priority: 3, text: "Fewer than 4 periods a year: discuss protecting the womb lining (for example a progestogen or the pill) because of the endometrial cancer risk.", source: "International PCOS guideline 2023; RCOG" });
    }
    if (o.endo) {
      p.push({ priority: 2, text: "Endometriosis suspected: offer a short trial of pain relief (paracetamol or an NSAID) and discuss hormonal treatment (the combined pill or a progestogen).", source: "NICE NG73" });
      p.push({ priority: o.deepEndo ? 1 : 2, text: o.deepEndo ? "Bowel or bladder involvement suspected: refer to a specialist endometriosis centre." : "Refer to gynaecology if symptoms are severe, persistent or treatment does not help; consider a transvaginal ultrasound.", source: "NICE NG73" });
    }
    if (o.hmb) p.push({ priority: 2, text: "Heavy periods: discuss the hormonal IUS (coil) as first-line; non-hormonal options include tranexamic acid and NSAIDs; check for anaemia.", source: "NICE NG88" });
    if (o.pregnant) {
      if (o.aspirin) p.push({ priority: 1, text: "Pre-eclampsia risk factors present: discuss low-dose aspirin from 12 weeks until the birth.", source: "NICE NG133" });
      const r = num(o.maternalRisk);
      if (r !== null) p.push(r >= 0.5 ? { priority: 1, text: "Higher predicted risk from vital signs: more frequent blood pressure and urine checks; consultant-led care discussion.", source: "GynaeSentinel pregnancy risk model (research estimate); NICE NG133", why: `Model estimate ${Math.round(r * 100)}%.` }
        : { priority: 3, text: "Lower predicted risk from vital signs: routine antenatal schedule.", source: "GynaeSentinel pregnancy risk model (research estimate)", why: `Model estimate ${Math.round(r * 100)}%.` });
      if (o.ctgClass === "pathological") p.push({ priority: 1, text: "CTG summary suggests a pathological trace: escalate now to the senior obstetrician and follow the local intrapartum protocol.", source: "NICE NG229; GynaeSentinel CTG model (teaching only)" });
      else if (o.ctgClass === "suspicious") p.push({ priority: 1, text: "CTG summary suggests a non-reassuring trace: review the full CTG with a senior colleague and look for causes (position, contractions, maternal factors).", source: "NICE NG229; GynaeSentinel CTG model (teaching only)" });
    }
    if (!p.length) p.push({ priority: 3, text: "No pathway matched. Tick the conditions found in the other tools.", source: "GynaeSentinel" });
    return p;
  }

  const Rules = { URGENT, urgentCheck, cycleCheck, pcosCriteria, ENDO, endoCheck, PE_HIGH, PE_MOD, pregnancyRisk, PPH, pphCheck, planPoints };
  global.GynaeRules = Rules;
  if (typeof module !== "undefined") module.exports = Rules;
})(typeof window !== "undefined" ? window : globalThis);
