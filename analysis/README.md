# Analysis

The analysis layer is intentionally separate from the production web app. It supports reproducible physics work from exported experimental CSV data.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r analysis/requirements.txt
python analysis/fit_recovery.py data/example_recovery.csv
```

Do not fit a recovery model blindly across door-open and recovery periods. Define the recovery window explicitly.
