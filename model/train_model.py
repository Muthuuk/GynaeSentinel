"""
train_model.py - fits and checks the five GynaeSentinel prediction models on open data,
then writes js/weights.js for the web app.

  1. Pregnancy risk model - Maternal Health Risk data (Ahmed et al., 2020; UCI, CC BY 4.0),
     collected in rural Bangladesh. 562 of the 1,014 rows are exact copies, so duplicates are
     removed first (452 unique records); otherwise the model would be tested on copies of its
     own training data. Outcome: labelled "high risk" by the study's clinicians.
  2-3. PCOS models - PCOS dataset (Kottarathil, 2020; 541 women from 10 hospitals in Kerala,
     India; shared openly on Kaggle). One version uses symptoms only; the other adds the
     ultrasound follicle count and AMH blood test.
  4-5. Fetal CTG models - Cardiotocography data (Ayres-de Campos et al., 2000; UCI, CC BY 4.0):
     2,126 CTG summaries classed by three obstetricians as normal, suspicious or pathological.
     One model flags "suspicious or worse", the other "pathological". Rates measured per
     second in the data are converted to "per 10 minutes", as clinicians read them.

Run:  python model/train_model.py
"""
import argparse, os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from train_common import fit_model, write_js

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")


def maternal():
    d = pd.read_csv(os.path.join(ROOT, "data", "maternal_health_risk.csv")).drop_duplicates()
    X = pd.DataFrame({"age": d.Age, "systolic_bp": d.SystolicBP, "diastolic_bp": d.DiastolicBP, "blood_glucose": d.BS,
                      "temperature_c": ((d.BodyTemp - 32) * 5 / 9).round(1), "heart_rate": d.HeartRate})
    labels = {"age": "Age (per year)", "systolic_bp": "Systolic BP (per mmHg)", "diastolic_bp": "Diastolic BP (per mmHg)",
              "blood_glucose": "Blood glucose (per mmol/L)", "temperature_c": "Body temperature (per degree C)", "heart_rate": "Heart rate (per beat/min)"}
    groups = {"Age": pd.cut(d.Age, [0, 24, 34, 200], labels=["Under 25", "25-34", "35 and over"])}
    return fit_model("pregnancy_risk", "High pregnancy risk", X, (d.RiskLevel == "high risk").astype(int), labels, groups,
                     outcome="Labelled high risk by the study clinicians",
                     source="Maternal Health Risk data (Ahmed et al., 2020), UCI Machine Learning Repository",
                     note="Rural Bangladesh only; vital signs only, no pregnancy history. 562 duplicate rows removed before training.")


def pcos():
    d = pd.read_csv(os.path.join(ROOT, "data", "pcos_kerala.csv"))
    d.columns = [c.strip() for c in d.columns]
    num = lambda c: pd.to_numeric(d[c], errors="coerce")
    X = pd.DataFrame({"age": num("Age (yrs)"), "bmi": num("BMI"), "irregular_cycles": (num("Cycle(R/I)") >= 4).astype(int),
                      "cycle_length": num("Cycle length(days)"), "weight_gain": num("Weight gain(Y/N)"),
                      "excess_hair": num("hair growth(Y/N)"), "skin_darkening": num("Skin darkening (Y/N)"),
                      "acne": num("Pimples(Y/N)"), "hair_loss": num("Hair loss(Y/N)")})
    labels = {"age": "Age (per year)", "bmi": "BMI (per kg/m2)", "irregular_cycles": "Irregular periods",
              "cycle_length": "Days of bleeding per period", "weight_gain": "Recent weight gain", "excess_hair": "Excess hair growth",
              "skin_darkening": "Darkened skin patches", "acne": "Acne", "hair_loss": "Hair thinning",
              "amh": "AMH blood test (per ng/mL)", "follicles": "Follicles on scan (both ovaries)"}
    y = num("PCOS (Y/N)").astype(int)
    groups = {"Age": pd.cut(X.age, [0, 29, 200], labels=["Under 30", "30 and over"])}
    src = "PCOS dataset (Kottarathil, 2020), 10 hospitals in Kerala, India, shared openly on Kaggle"
    sym = fit_model("pcos_symptoms", "PCOS likelihood (symptoms only)", X, y, labels, groups, outcome="PCOS diagnosed by the treating clinicians",
                    source=src, note="Note: 'Cycle length' in this dataset records the days of bleeding, not days between periods. One region of India only.")
    Xf = X.copy()
    Xf["amh"] = num("AMH(ng/mL)")
    Xf["follicles"] = num("Follicle No. (L)") + num("Follicle No. (R)")
    full = fit_model("pcos_full", "PCOS likelihood (with scan and AMH)", Xf, y, labels, groups, outcome="PCOS diagnosed by the treating clinicians",
                     source=src, note="Adds the ultrasound follicle count and AMH. Scans and AMH are not used for teenagers within 8 years of their first period (2023 guideline).")
    return sym, full


def ctg():
    d = pd.read_csv(os.path.join(ROOT, "data", "fetal_health_ctg.csv"))
    per10 = lambda c: (d[c] * 600).round(2)
    X = pd.DataFrame({"baseline": d["baseline value"], "accelerations": per10("accelerations"), "movements": per10("fetal_movement"),
                      "contractions": per10("uterine_contractions"), "light_decels": per10("light_decelerations"),
                      "severe_decels": per10("severe_decelerations"), "prolonged_decels": per10("prolongued_decelerations"),
                      "abnormal_stv_pct": d["abnormal_short_term_variability"], "mean_stv": d["mean_value_of_short_term_variability"],
                      "abnormal_ltv_pct": d["percentage_of_time_with_abnormal_long_term_variability"]})
    labels = {"baseline": "Baseline fetal heart rate (per beat/min)", "accelerations": "Accelerations (per 10 min)",
              "movements": "Fetal movements (per 10 min)", "contractions": "Contractions (per 10 min)",
              "light_decels": "Light decelerations (per 10 min)", "severe_decels": "Severe decelerations (per 10 min)",
              "prolonged_decels": "Prolonged decelerations (per 10 min)", "abnormal_stv_pct": "Time with abnormal short-term variability (%)",
              "mean_stv": "Mean short-term variability (ms)", "abnormal_ltv_pct": "Time with abnormal long-term variability (%)"}
    src = "Cardiotocography data (Ayres-de Campos et al., 2000), UCI Machine Learning Repository"
    a = fit_model("ctg_not_normal", "CTG suspicious or pathological", X, (d.fetal_health > 1).astype(int), labels, None,
                  outcome="Classed suspicious or pathological by three obstetricians", source=src,
                  note="Summaries from the SisPorto system, Portugal. For clinicians and teaching only: CTGs must be read by trained staff.")
    b = fit_model("ctg_pathological", "CTG pathological", X, (d.fetal_health == 3).astype(int), labels, None,
                  outcome="Classed pathological by three obstetricians", source=src, note=a["note"])
    return a, b


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--js", default=os.path.join(ROOT, "js", "weights.js"))
    a = ap.parse_args(argv)
    print("GynaeSentinel models")
    sym, full = pcos()
    c1, c2 = ctg()
    res = {"app": "GynaeSentinel", "models": {"pregnancy_risk": maternal(), "pcos_symptoms": sym, "pcos_full": full,
                                              "ctg_not_normal": c1, "ctg_pathological": c2}}
    write_js(a.js, "APP_WEIGHTS", res, "GynaeSentinel model weights, checks and open-data cases")
    return res


if __name__ == "__main__":
    main()
