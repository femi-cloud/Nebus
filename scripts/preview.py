"""Render a contact sheet of every shape in shapes.json for a visual check."""
import json
import math
import sys
from itertools import combinations

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

data = json.load(open(sys.argv[1]))["shapes"]
fig, axes = plt.subplots(3, 5, figsize=(15, 9), facecolor="#0A0F24")
for ax, s in zip(axes.flat, data):
    ax.set_facecolor("#0A0F24")
    for a, b in s["edges"]:
        pa, pb = s["stars"][a], s["stars"][b]
        ax.plot([pa["x"], pb["x"]], [pa["y"], pb["y"]], color="#F2C46D", lw=1.5)
    for i, st in enumerate(s["stars"]):
        ax.scatter(st["x"], st["y"], s=max(8, (6 - st["mag"]) * 18), color="#EEF0F7", zorder=3)
        ax.text(st["x"] + 0.02, st["y"] + 0.02, str(i), color="#A3ABC8", fontsize=7)
    ax.set_xlim(-0.05, 1.05)
    ax.set_ylim(1.05, -0.05)
    ax.set_aspect("equal")
    pts = [(st["x"], st["y"]) for st in s["stars"]]
    gap = min(math.dist(p, q) for p, q in combinations(pts, 2))
    ax.set_title(f'{s["name"]} ({len(s["stars"])}, d{s["difficulty"]}, gap {gap:.3f})',
                 color="#EEF0F7", fontsize=10)
    ax.axis("off")
plt.tight_layout()
plt.savefig(sys.argv[2], dpi=90, facecolor="#0A0F24")
