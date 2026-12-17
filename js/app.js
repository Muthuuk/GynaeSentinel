/* app.js - GynaeSentinel screens. Each tool is a module with a render(panel) function.
 * Clinical logic lives in rules.js (tested in Node); models and checks come from weights.js.
 * Privacy is stronger here than in the other apps: diaries are saved only if the user asks,
 * usage counting is limited to page visits on the home page, and one button clears everything. */
(function () {
  "use strict";
  const C = window.Core, R = window.GynaeRules, h = C.h, esc = C.esc;
  const State = (window.State = {});
  const F = {};

  const card = (panel, title, intro) => { const c = h("div", { class: "card" }, h("h2", {}, title), intro ? h("p", { class: "hint" }, intro) : null); panel.append(c); return c; };
  const runBtn = (c, id, label, fn, extra) => { c.append(h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", id, onclick: fn }, label), extra || null)); if (c._out) { c.append(c._out); c._out = null; } };
  const out = (c, id) => { const o = h("div", { id }); c._out = o; return o; }; // placed under the button by runBtn
  const isClin = () => C.view === "clinician";

  /* ---------- 1. Urgent symptom check ---------- */
  function urgent(panel) {
    const c = card(panel, "Urgent symptom check", "Tick anything that is happening now. If any urgent sign is ticked, the app tells you exactly where to go. It never says 'nothing to worry about' when a red flag is present.");
    F.urgent = C.fields(c, R.URGENT.map((u) => ({ id: u.id, label: u.text, type: "check" })), "stack");
    const o = out(c, "urgentOut");
    runBtn(c, "urgentRun", "Check my symptoms", () => {
      o.innerHTML = "";
      const x = F.urgent.read();
      C.trace("Perceive", `Read ${Object.values(x).filter(Boolean).length} urgent sign(s).`);
      C.trace("Plan", "Rank any signs by urgency: 999 and maternity first, then same-day, then urgent GP.");
      const r = R.urgentCheck(x);
      if (r.top && r.colour === "red") o.append(h("div", { class: "emergency", role: "alert" }, "📞 " + r.text));
      else C.result(o, r.colour, esc(r.text));
      if (r.found.length > 1) C.result(o, "amber", "<b>Also ticked:</b><ul>" + r.found.slice(1).map((f) => `<li>${esc(f.advice)}</li>`).join("") + "</ul>");
      C.trace("Check", r.top ? `Most urgent: ${r.top.id} (${r.top.level}).` : "No urgent signs.", r.colour === "red" ? "alert" : "check");
      C.record("Urgent symptom check", { ticked: r.found.map((f) => f.id) }, r.text);
      C.addReport("Urgent symptom check", `<p>${esc(r.text)}</p>`);
    });
  }

  /* ---------- 2. Period and cycle tracker ---------- */
  function cycle(panel) {
    const c = card(panel, "Period and cycle tracker", "Enter the length of your recent cycles (days from the first day of one period to the first day of the next). Nothing is saved unless you tick the box.");
    F.cycle = C.fields(c, [{ id: "cycles", label: "Recent cycle lengths in days, separated by commas", type: "text", value: C.store.get("cycles", ""), placeholder: "29, 31, 28, 45, 33, 52" },
      { id: "bleed", label: "Days of bleeding in a typical period", value: "" },
      { id: "imb", label: "Bleeding between periods", type: "check" }, { id: "pcb", label: "Bleeding after sex", type: "check" },
      { id: "flooding", label: "Flooding or clots bigger than a 10p coin", type: "check" }, { id: "impact", label: "Periods stop me doing my usual activities", type: "check" },
      { id: "save", label: "Save my cycle lengths on this device", type: "check" }]);
    const o = out(c, "cycleOut");
    runBtn(c, "cycleRun", "Check my cycles", () => {
      o.innerHTML = "";
      const x = F.cycle.read();
      C.store.set("cycles", x.save ? x.cycles : "");
      const lens = x.cycles.split(/[\s,;]+/).map(C.num).filter((v) => v !== null);
      const odd = lens.filter((v) => v < 10 || v > 120);
      if (odd.length) C.trace("Perceive", `Data quality check: cycle length(s) ${odd.join(", ")} look unlikely.`, "alert");
      const r = R.cycleCheck(lens, x.bleed, x);
      C.result(o, r.colour, "<ul>" + r.notes.map((n) => `<li>${esc(n)}</li>`).join("") + "</ul>");
      if (lens.length >= 3) {
        o.append(h("div", { class: "chartbox", html: window.Charts.lines("Cycle length (days)", lens.map((_, i) => "Cycle " + (i + 1)), { Days: lens }, [{ value: 24, label: "24", colour: "#B9770E" }, { value: 38, label: "38", colour: "#B9770E" }], "days") }));
        const t = C.trend(lens, 8);
        if (t.flagged) C.result(o, "amber", `<b>Trend:</b> your cycles are getting ${t.direction === "rising" ? "longer" : "shorter"} (about ${Math.abs(t.change).toFixed(0)} days across these cycles). Mention this to your GP.`);
      }
      State.irregular = !!r.irregular; State.hmb = !!(x.flooding || x.impact);
      C.trace("Act", r.notes.join(" ")); C.trace("Explain", "Limits from FIGO 2018: every 24-38 days, up to 8 days of bleeding, variation up to 7-9 days.");
      C.record("Cycle tracker", { n: lens.length }, r.notes.join(" "));
      C.addReport("Period and cycle tracker", "<ul>" + r.notes.map((n) => `<li>${esc(n)}</li>`).join("") + "</ul>");
    });
  }

  /* ---------- 3. PCOS check ---------- */
  function pcos(panel) {
    const c = card(panel, "PCOS check", "Polycystic ovary syndrome (PCOS) is common and diagnosed by a clinician using the Rotterdam criteria (updated in 2023). This tool shows whether the criteria appear to be met. The clinician view adds two AI models.");
    F.pcos = C.fields(c, [{ id: "yearsSinceMenarche", label: "Years since your first period", value: "" },
      { id: "irregular", label: "Irregular or missing periods", type: "check", value: !!State.irregular },
      { id: "clinicalHA", label: "Excess facial or body hair, or severe acne", type: "check" }, { id: "biochemHA", label: "Blood test showing raised male-type hormones (androgens)", type: "check" },
      { id: "pcom", label: "Scan showing polycystic ovaries (adults only)", type: "check" }, { id: "highAMH", label: "Raised AMH blood test (adults only)", type: "check" },
      { id: "excluded", label: "Clinician has ruled out thyroid, prolactin and adrenal causes", type: "check" }]);
    if (isClin()) {
      c.append(h("h3", {}, "AI models (clinician): 541 women, Kerala, India"));
      F.pcosM = C.fields(c, [{ id: "age", label: "Age", unit: "years", value: "" }, { id: "bmi", label: "BMI", value: "" },
        { id: "cycle_length", label: "Days of bleeding per period", value: "" }, { id: "weight_gain", label: "Recent weight gain", type: "check" },
        { id: "skin_darkening", label: "Darkened skin patches", type: "check" }, { id: "hair_loss", label: "Hair thinning", type: "check" },
        { id: "amh", label: "AMH", unit: "ng/mL", value: "", hint: "Adults only; leave blank if not done" }, { id: "follicles", label: "Follicles counted on scan (both ovaries)", value: "", hint: "Adults only" }]);
    }
    const o = out(c, "pcosOut");
    runBtn(c, "pcosRun", "Check criteria", () => {
      o.innerHTML = "";
      const x = F.pcos.read();
      const r = R.pcosCriteria(x);
      C.result(o, r.colour, `<b>${r.met ? "Criteria appear to be met" : "Criteria not met"}${r.adolescent ? " (adolescent rules)" : ""}.</b> ${esc(r.text)}`);
      State.pcos = r.met;
      C.trace("Act", r.text); C.record("PCOS criteria", x, r.met ? "met" : "not met");
      C.addReport("PCOS check", `<p>${esc(r.text)}</p>`);
      if (isClin() && F.pcosM) {
        const m = F.pcosM.read();
        const mx = Object.assign({}, m, { irregular_cycles: x.irregular ? 1 : 0, excess_hair: x.clinicalHA ? 1 : 0, acne: x.clinicalHA ? 1 : 0 });
        if (m.age !== null || m.bmi !== null) {
          const useFull = !r.adolescent && (m.amh !== null || m.follicles !== null);
          C.showModel(o, useFull ? "pcos_full" : "pcos_symptoms", mx);
          if (r.adolescent && (m.amh !== null || m.follicles !== null)) C.result(o, "amber", "Scan and AMH values were ignored because the 2023 guideline does not use them within 8 years of the first period.");
        }
      }
    });
  }

  /* ---------- 4. Endometriosis pointer ---------- */
  function endo(panel) {
    const c = card(panel, "Endometriosis pointer", "Endometriosis is when tissue like the womb lining grows elsewhere, often causing pain. Diagnosis is often delayed for years, so NICE lists symptoms that should raise suspicion.");
    F.endo = C.fields(c, R.ENDO.map(([id, t]) => ({ id, label: t, type: "check" })), "stack");
    const o = out(c, "endoOut");
    runBtn(c, "endoRun", "Check symptoms", () => {
      o.innerHTML = "";
      const x = F.endo.read(), r = R.endoCheck(x);
      C.result(o, r.colour, esc(r.text));
      State.endo = r.suspect; State.deepEndo = !!(x.bowel || x.bladder);
      C.trace("Act", r.suspect ? `${r.found.length} NG73 symptom(s): endometriosis should be suspected.` : "No NG73 symptoms.");
      C.record("Endometriosis pointer", x, r.suspect ? "suspect" : "no"); C.addReport("Endometriosis pointer", `<p>${esc(r.text)}</p>`);
    });
  }

  /* ---------- 5. Pregnancy risk ---------- */
  function pregnancy(panel) {
    const c = card(panel, "Pregnancy risk", "Pre-eclampsia risk factors and blood pressure bands from NICE NG133. Warning symptoms always lead to a same-day maternity check.");
    c.append(h("h3", {}, "High-risk factors"));
    F.pregH = C.fields(c, R.PE_HIGH.map(([id, t]) => ({ id, label: t, type: "check" })), "stack");
    c.append(h("h3", {}, "Moderate-risk factors"));
    F.pregM = C.fields(c, R.PE_MOD.map(([id, t]) => ({ id, label: t, type: "check" })), "stack");
    c.append(h("h3", {}, "Today"));
    F.preg = C.fields(c, [{ id: "weeks", label: "Weeks of pregnancy", value: "" }, { id: "sbp", label: "Blood pressure (top number)", unit: "mmHg", value: "" },
      { id: "dbp", label: "Blood pressure (bottom number)", unit: "mmHg", value: "" },
      { id: "symptoms", label: "Severe headache, vision problems, pain below the ribs, or sudden swelling", type: "check" }]);
    if (isClin()) {
      c.append(h("h3", {}, "AI pregnancy risk model (clinician; 452 women, rural Bangladesh)"));
      F.pregModel = C.fields(c, [{ id: "age", label: "Age", unit: "years", value: "" }, { id: "blood_glucose", label: "Blood glucose", unit: "mmol/L", value: "" },
        { id: "temperature_c", label: "Temperature", unit: "°C", value: "" }, { id: "heart_rate", label: "Heart rate", unit: "beats/min", value: "" }]);
      c.append(h("h3", {}, "Birth planning: heavy bleeding risk (clinician)"));
      F.pph = C.fields(c, R.PPH.map(([id, t]) => ({ id, label: t, type: "check" })), "stack");
    }
    const o = out(c, "pregOut");
    runBtn(c, "pregRun", "Check pregnancy risk", () => {
      o.innerHTML = "";
      const x = Object.assign({}, F.pregH.read(), F.pregM.read(), F.preg.read());
      C.plausible(x, { weeks: [1, 43, "Weeks of pregnancy"], sbp: [60, 250, "Systolic BP"], dbp: [30, 160, "Diastolic BP"] });
      const r = R.pregnancyRisk(x);
      if (r.symptoms) o.append(h("div", { class: "emergency", role: "alert" }, "📞 Possible pre-eclampsia symptoms: contact your maternity unit or midwife now for a same-day check."));
      if (r.bp) C.result(o, r.bp.startsWith("Blood pressure below") ? "green" : "red", esc(r.bp));
      C.result(o, r.aspirin ? "amber" : "green", esc(r.text));
      State.pregnant = true; State.aspirin = r.aspirin;
      C.trace("Act", `Pre-eclampsia factors: ${r.high.length} high, ${r.mod.length} moderate; aspirin discussion ${r.aspirin ? "advised" : "not needed"}.`);
      C.trace("Explain", "NICE NG133: one high-risk or two moderate-risk factors.");
      C.record("Pregnancy risk", x, r.text); C.addReport("Pregnancy risk", `<p>${esc(r.bp || "")}</p><p>${esc(r.text)}</p>`);
      if (isClin() && F.pregModel) {
        const m = Object.assign(F.pregModel.read(), { systolic_bp: x.sbp, diastolic_bp: x.dbp });
        if (Object.values(m).some((v) => v !== null)) {
          C.plausible(m, { age: [12, 55, "Age"], blood_glucose: [2, 30, "Glucose"], temperature_c: [34, 42, "Temperature"], heart_rate: [40, 180, "Heart rate"] });
          const res = C.showModel(o, "pregnancy_risk", m);
          State.maternalRisk = res.r.probability;
        }
        const p = R.pphCheck(F.pph.read());
        C.result(o, p.colour, `<b>Birth planning:</b> ${esc(p.text)}`);
      }
    });
  }

  /* ---------- 6. Fetal CTG summary (clinician) ---------- */
  function ctg(panel) {
    const c = card(panel, "Fetal CTG summary (AI, clinicians only)", "Classifies a CTG summary as normal, suspicious or pathological from measurements, using models trained on 2,126 traces classed by three obstetricians. It does not read the trace image. CTGs must always be interpreted by trained staff.");
    const keys = ["baseline", "accelerations", "movements", "contractions", "light_decels", "severe_decels", "prolonged_decels", "abnormal_stv_pct", "mean_stv", "abnormal_ltv_pct"];
    const m = C.model("ctg_not_normal");
    F.ctg = C.fields(c, keys.map((k) => ({ id: k, label: m.features.find((f) => f.id === k).label.replace(/ \(per beat\/min\)/, " (beats/min)"), value: "" })));
    const load = (cls) => {
      const rows = m.cases.rows.filter((r) => r[r.length - 1] === (cls === "normal" ? 0 : 1));
      const pm = C.model("ctg_pathological");
      let pick = rows[cls === "path" ? rows.length - 1 : Math.floor(rows.length / 2)];
      if (cls === "path") { const pr = pm.cases.rows.filter((r) => r[r.length - 1] === 1); pick = pr[Math.floor(pr.length / 3)]; }
      if (cls === "susp") { const pr = pm.cases.rows.filter((r) => r[r.length - 1] === 0); const ids = new Set(pr.map((r) => r.join())); pick = rows.find((r) => ids.has(r.join())) || pick; }
      const v = {}; m.cases.columns.slice(0, -1).forEach((k, i) => (v[k] = pick[i])); F.ctg.set(v);
      C.trace("Perceive", `Loaded a ${cls === "normal" ? "normal" : cls === "susp" ? "suspicious" : "pathological"} example trace summary from the open data.`);
    };
    const o = out(c, "ctgOut");
    runBtn(c, "ctgRun", "Classify", () => {
      o.innerHTML = "";
      const x = F.ctg.read();
      C.plausible(x, { baseline: [80, 200, "Baseline heart rate"], abnormal_stv_pct: [0, 100, "Abnormal STV %"], abnormal_ltv_pct: [0, 100, "Abnormal LTV %"] });
      const a = C.logistic("ctg_not_normal", x), b = C.logistic("ctg_pathological", x);
      const cls = b.probability >= 0.5 ? "pathological" : a.probability >= 0.5 ? "suspicious" : "normal";
      State.ctgClass = cls;
      if (x.baseline !== null && (x.baseline < 110 || x.baseline > 160)) C.result(o, "amber", `Baseline ${x.baseline} beats/min is outside 110-160.`);
      const res = C.showModel(o, cls === "pathological" ? "ctg_pathological" : "ctg_not_normal", x, { title: cls === "pathological" ? "Chance the trace is pathological" : "Chance the trace is suspicious or worse" });
      C.result(o, cls === "normal" ? "green" : "red", `<b>Model class: ${cls}.</b> ${cls === "normal" ? "Continue monitoring as planned." : "Review the full CTG with a senior colleague now and follow the local intrapartum protocol (NICE NG229)."}`);
      C.trace("Check", `CTG class ${cls}: suspicious ${C.pct(a.probability)}, pathological ${C.pct(b.probability)}.`, cls === "normal" ? "check" : "alert");
      C.addReport("Fetal CTG summary", `<p>Model class <b>${cls}</b> (teaching model; AUROC ${C.model("ctg_not_normal").auroc.toFixed(2)}).</p>`);
      return res;
    }, h("span", { class: "row tight" }, h("button", { class: "btn3d small light", type: "button", onclick: () => load("normal") }, "Example: normal"),
      h("button", { class: "btn3d small light", type: "button", onclick: () => load("susp") }, "Example: suspicious"),
      h("button", { class: "btn3d small light", type: "button", id: "ctgPath", onclick: () => load("path") }, "Example: pathological")));
  }

  /* ---------- 7. Treatment plan (clinician) ---------- */
  function plan(panel) {
    const c = card(panel, "Treatment plan (AI-matched guideline pathway)", "Brings together results from the other tools and matches them to the 2023 PCOS guideline and NICE NG73, NG88, NG133 and NG229. Medicines appear only as discussion points; the clinician accepts, changes or rejects each one.");
    F.plan = C.fields(c, [{ id: "pcos", label: "PCOS", type: "check", value: !!State.pcos },
      { id: "concern", label: "Main concern (PCOS)", type: "select", value: "cycles", options: [["cycles", "Irregular periods"], ["hair", "Excess hair or acne"], ["weight", "Weight and metabolic health"], ["fertility", "Trying to conceive"]] },
      { id: "bmi", label: "BMI", value: "" }, { id: "endo", label: "Endometriosis suspected", type: "check", value: !!State.endo },
      { id: "deepEndo", label: "Bowel or bladder symptoms", type: "check", value: !!State.deepEndo }, { id: "hmb", label: "Heavy menstrual bleeding", type: "check", value: !!State.hmb },
      { id: "pregnant", label: "Pregnant", type: "check", value: !!State.pregnant }, { id: "aspirin", label: "Pre-eclampsia risk factors met (NG133)", type: "check", value: !!State.aspirin }]);
    const o = out(c, "planOut");
    runBtn(c, "planRun", "Match the treatment plan", () => {
      o.innerHTML = "";
      const x = Object.assign(F.plan.read(), { maternalRisk: State.maternalRisk ?? null, ctgClass: State.ctgClass || null });
      C.planList(o, "Suggested plan points", R.planPoints(x));
      C.record("Treatment plan", { pcos: x.pcos, endo: x.endo, pregnant: x.pregnant }, "plan points listed");
    });
  }

  /* ---------- 8. Privacy and consent centre ---------- */
  function privacy(panel) {
    const c = card(panel, "Privacy and consent centre", "Information about periods, pregnancy and reproductive health is especially private. Here is exactly what this app does with it.");
    c.append(h("div", { html: `<ul>
      <li><b>Nothing you type leaves this device.</b> The app has no server, no account and no database.</li>
      <li><b>Nothing is saved</b> unless you tick a "save on this device" box; then it stays only in this browser.</li>
      <li><b>No tracking of what you look at.</b> Only anonymous visits to the home page are counted (no cookies, no clicks, no personal data).</li>
      <li><b>Your choice:</b> you can always see a clinician without using this app. It supports care; it never replaces it.</li>
      <li><b>Shared devices:</b> if others use this device, use a private browsing window and press the button below when you finish.</li></ul>` }));
    runBtn(c, "privClear", "Delete everything this app has saved", () => {
      C.store.clearAll(); C.audit = []; C.reportItems = []; C.clearTrace();
      Object.keys(State).forEach((k) => delete State[k]);
      C.alertBox("Everything this app saved in this browser has been deleted.");
      C.trace("Check", "All saved data, results and the audit log were deleted from this browser.", "check");
    });
  }

  const analytics = (panel) => C.analytics(panel);
  const governance = (panel) => C.governance(panel);
  const roi = (panel) => C.roi(panel, {
    intro: "Estimate the value of GynaeSentinel in a gynaecology and maternity service. Change any figure to match your service.",
    fields: [{ id: "setup", label: "Set-up and training cost (£)", value: 15000 }, { id: "running", label: "Running cost per year (£)", value: 6000 },
      { id: "reviews", label: "Gynaecology and antenatal reviews per year", value: 4000 }, { id: "mins", label: "Minutes saved per review", value: 5 },
      { id: "rate", label: "Staff cost per hour (£)", value: 65 }, { id: "ae", label: "Unnecessary emergency attendances avoided per year", value: 60 },
      { id: "aeCost", label: "Cost of one emergency attendance (£)", value: 300 }, { id: "pe", label: "Pre-eclampsia admissions shortened or avoided per year", value: 4 },
      { id: "peCost", label: "Saving per admission (£)", value: 2500 }],
    compute: (v) => C.roiModel(v.setup, v.running, (v.reviews * v.mins / 60) * v.rate + v.ae * v.aeCost + v.pe * v.peCost),
    note: "Benefits are staff time saved, avoided emergency attendances and earlier action on pre-eclampsia. Year 1 assumes 60% adoption. Illustrative figures: replace with local data.",
  });

  const CLIN = ["clinician"], BOTH = ["clinician", "patient"];
  const modules = [
    { id: "urgent", icon: "🚨", label: "Urgent symptom check", desc: "Where to go, now", render: urgent, views: BOTH, color: "#B03A2E" },
    { id: "cycle", icon: "📅", label: "Period and cycle tracker", desc: "Cycle length, regularity", render: cycle, views: BOTH, color: "#8E44AD" },
    { id: "pcos", icon: "🔬", label: "PCOS check", desc: "2023 criteria and AI models", render: pcos, views: BOTH, color: "#6C3483" },
    { id: "endo", icon: "🎗️", label: "Endometriosis pointer", desc: "NICE NG73 symptoms", render: endo, views: BOTH, color: "#A93226" },
    { id: "pregnancy", icon: "🤰", label: "Pregnancy risk", desc: "Pre-eclampsia, BP, AI model", render: pregnancy, views: BOTH, color: "#1F618D" },
    { id: "ctg", icon: "💓", label: "Fetal CTG summary", desc: "AI classes, clinicians only", render: ctg, views: CLIN, color: "#2E4053" },
    { id: "plan", icon: "📋", label: "Treatment plan", desc: "AI-matched guideline pathway", render: plan, views: CLIN, color: "#117A65" },
    { id: "privacy", icon: "🔒", label: "Privacy and consent", desc: "What is kept, delete all", render: privacy, views: BOTH, color: "#283747" },
    { id: "analytics", icon: "📊", label: "AI analytics", desc: "Explore the open datasets", render: analytics, views: CLIN, color: "#5B2C6F" },
    { id: "governance", icon: "🛡️", label: "Trust and governance", desc: "Model cards, audit", render: governance, views: BOTH, color: "#34495E" },
    { id: "roi", icon: "💷", label: "ROI calculator", desc: "Costs and benefits", render: roi, views: CLIN, color: "#7D6608" },
  ];

  const click = (id) => setTimeout(() => { const b = document.getElementById(id); if (b) b.click(); }, 150);
  const tour = [
    { view: "clinician", module: "urgent", title: "Welcome to GynaeSentinel", text: "An AI agent for gynaecology and pregnancy, with privacy built in. Urgent signs always come first and the app never gives false reassurance." },
    { module: "urgent", title: "Sophie, 29: possible ectopic pregnancy", text: "A positive test with one-sided pain and shoulder-tip pain: the agent says call 999 or go to an early pregnancy unit now.",
      action: () => { F.urgent.set({ ectopic: true }); click("urgentRun"); } },
    { module: "cycle", title: "Cycle tracker", text: "Cycle lengths are checked against FIGO limits and charted; a lengthening trend is flagged.",
      action: () => { F.cycle.set({ cycles: "29, 31, 35, 41, 48, 55" }); click("cycleRun"); } },
    { module: "pcos", title: "Priya, 24: PCOS check", text: "Irregular cycles and acne with raised androgens meet the 2023 criteria. The clinician view adds the AI model, learned from 541 women.",
      action: () => { F.pcos.set({ yearsSinceMenarche: 11, irregular: true, clinicalHA: true, biochemHA: true }); F.pcosM.set({ age: 24, bmi: 29, cycle_length: 6, weight_gain: true, skin_darkening: true }); click("pcosRun"); } },
    { module: "pregnancy", title: "Grace, 38: 30 weeks, first pregnancy", text: "BP 150/95 with a headache needs a same-day maternity check; first pregnancy and BMI 35 mean aspirin should have been discussed. The AI model adds a risk estimate.",
      action: () => { F.pregM.set({ firstPreg: true, bmi35: true }); F.preg.set({ weeks: 30, sbp: 150, dbp: 95, symptoms: true }); F.pregModel.set({ age: 38, blood_glucose: 7.5, temperature_c: 37, heart_rate: 88 }); click("pregRun"); } },
    { module: "ctg", title: "Fetal CTG summary", text: "Clinicians can classify a CTG summary from its measurements. Here a pathological example from the open data: escalate now.",
      action: () => { setTimeout(() => { document.getElementById("ctgPath").click(); click("ctgRun"); }, 100); } },
    { module: "plan", title: "Treatment plan", text: "Results flow into the guideline pathway. Each point has its source; the clinician accepts, changes or rejects it.",
      action: () => { F.plan.set({ pcos: true, concern: "cycles", bmi: 29 }); click("planRun"); } },
    { module: "privacy", title: "Privacy and consent", text: "Nothing leaves the device, nothing is saved unless asked, and one button deletes everything." },
    { view: "patient", module: "urgent", title: "Patient view", text: "Women see their own tools in everyday wording, with urgent advice first and no model numbers." },
    { view: "clinician", module: "governance", title: "Trust and governance", text: "Model cards, fairness by age, the audit log and the 15 minimum-architecture items. Then please give feedback." },
  ];

  C.init({ modules, tour, startView: "clinician" });
  window.GynaeApp = { F, modules, tour };
})();
