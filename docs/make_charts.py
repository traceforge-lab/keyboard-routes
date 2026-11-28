"""Rebuild the README figure from the example app: python docs/make_charts.py (needs Node and Playwright)."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "docs"))
import svgchart  # noqa: E402


def run(name):
    out = tempfile.mkdtemp()
    subprocess.run(["node", "bin/keyboard-routes.mjs", f"examples/app/{name}", "--out", out],
                   cwd=ROOT, capture_output=True)
    return {r["route"]: r for r in json.loads((Path(out) / "report.json").read_text())["routes"]}


good, buggy = run("routes.json"), run("routes-buggy.json")


def cell(route):
    if route["status"] == "pass":
        return ("good", f"✓ pass · {sum(1 for e in route['trail'])} keys")
    return ("bad", f"✗ {route['failure']['kind'].replace('_', ' ')}")


rows = [(name, [cell(good[name]), cell(buggy[name])]) for name in good]
svgchart.matrix(
    ROOT / "docs/routes.svg",
    "Keyboard-only routes on the accessible and the buggy page",
    "The buggy page differs only in its dialog: no focus trap and no focus return on close.",
    ["accessible page", "buggy page"], rows,
    [("good", "route completed by keyboard"), ("bad", "failure kind")],
    note="Both pages look and work the same with a mouse; only the keyboard routes tell them apart.",
)
print("wrote docs/routes.svg")
