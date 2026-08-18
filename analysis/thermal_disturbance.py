from __future__ import annotations
import argparse
from pathlib import Path
import numpy as np
import pandas as pd


def main():
    p = argparse.ArgumentParser(description="Compute cumulative thermal disturbance by trapezoidal integration")
    p.add_argument("csv", type=Path)
    p.add_argument("--time", default="time_s")
    p.add_argument("--temperature", default="T_in_C")
    p.add_argument("--baseline", type=float, required=True)
    args = p.parse_args()

    df = pd.read_csv(args.csv).dropna(subset=[args.time, args.temperature]).sort_values(args.time)
    t = df[args.time].to_numpy(dtype=float)
    y = df[args.temperature].to_numpy(dtype=float)
    disturbance = np.trapezoid(np.abs(y - args.baseline), t)
    print(f"D_T = {disturbance:.6f} °C·s")

if __name__ == "__main__":
    main()
