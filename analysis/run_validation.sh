#!/usr/bin/env bash
# S15 analysis validation: reproducible from a fresh Python environment.
# Usage: bash analysis/run_validation.sh  (expects .venv with analysis/requirements.txt)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PY="${ROOT}/.venv/bin/python"
[[ -x "$PY" ]] || { echo "missing .venv - see analysis/README.md"; exit 2; }

echo "== 1. example fit (ground truth k=0.02, tau=50 s, T_eq=24, A=-1.5) =="
"$PY" "$ROOT/analysis/fit_recovery.py" "$ROOT/data/example_recovery.csv" \
  --output "$ROOT/analysis/output/example_fit.png" \
  --json "$ROOT/analysis/output/example_fit.json"

echo "== 2. example fit recovers ground truth within 3 sigma =="
"$PY" - <<'EOF'
import json
from pathlib import Path
r = json.loads(Path("analysis/output/example_fit.json").read_text())
k = r["parameters"]["k_per_s"]
tau = r["parameters"]["tau_s"]
teq = r["parameters"]["t_eq_c"]
assert abs(k["value"] - 0.02) <= 3 * max(k["stderr"], 1e-6), k
assert abs(tau["value"] - 50.0) <= 3 * tau["stderr"], tau
assert abs(teq["value"] - 24.0) <= 0.05, teq
assert r["fit_quality"]["r_squared"] > 0.98, r["fit_quality"]
assert Path(r["outputs"]["fit_plot"]).exists()
assert Path(r["outputs"]["residual_plot"]).exists()
assert r["units"]["k"] == "1/s" and r["units"]["temperature"] == "degC"
print("ground-truth assertions passed (k, tau, T_eq, R^2, plots, units)")
EOF

echo "== 3. real-export format smoke test (doorsign CSV, diagnostics only) =="
"$PY" "$ROOT/analysis/fit_recovery.py" "$ROOT/data/real_aug20_smoketest.csv" \
  --format doorsign --recovery-start 0 \
  --output "$ROOT/analysis/output/smoketest_fit.png" \
  --json "$ROOT/analysis/output/smoketest_fit.json"

echo "== 4. declared-interval guard rail (must refuse) =="
awk -F, 'NR==1{print "time_s,T_in_C"} NR>1{print $1","$2}' "$ROOT/data/example_recovery.csv" > /tmp/s15_no_door.csv
if "$PY" "$ROOT/analysis/fit_recovery.py" /tmp/s15_no_door.csv --output /tmp/s15_x.png 2>/dev/null; then
  echo "FAIL: fitter ran without a declared interval"; exit 1
fi
echo "refused as required"

echo "analysis validation passed"
