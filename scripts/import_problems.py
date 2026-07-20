#!/usr/bin/env python3
"""
import_problems.py — bulk-import problems into data/problems.json

The site needs NO code changes to grow: it renders whatever is in
data/problems.json. This script is the safe way to append to that file.

Usage:
    python scripts/import_problems.py new_problems.json
    python scripts/import_problems.py new_problems.json --replace

The input file may be either a bare JSON array of problem objects or an
object of the form {"problems": [...]}. Each problem object must follow
the schema documented in README.md:

    {
      "id": "putnam-2018-A1",             # unique, <competition>-<year>-<number>
      "competition": "Putnam",
      "year": 2018,
      "problem_number": "A1",
      "statement": "...",                  # text + LaTeX math in \\( \\) / \\[ \\]
      "solution": "...",                   # same conventions; keep ALL solutions
      "categories": ["Number Theory"],     # 1-3 entries from the taxonomy below
      "difficulty": null,                  # optional
      "percent_solved": null,              # optional, number 0-100 when known
      "source_url": "https://...",         # where the verified text came from
      "solution_source_url": "https://...",# optional
      "solution_credit": "...",            # optional
      "verified": true,                    # true only if checked against source
      "notes": null                        # optional caveats (omitted figure etc.)
    }

IMPORTANT: never type problems in from memory. Transcribe them from a real
source (official archive, AoPS wiki, Kedlaya's Putnam archive), keep the
LaTeX verbatim, and set "verified": true only after checking against that
source. Set "verified": false for anything transcribed but not yet checked.

After importing, always run the render check:
    npm run validate

By default the script refuses to import an id that already exists; pass
--replace to overwrite existing entries with the incoming version instead.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "data" / "problems.json"

TAXONOMY = {
    "Algebra", "Number Theory", "Combinatorics", "Geometry",
    "Real Analysis / Calculus", "Linear Algebra", "Probability",
    "Inequalities", "Functional Equations", "Polynomials",
}

REQUIRED = {
    "id": str,
    "competition": str,
    "year": int,
    "problem_number": str,
    "statement": str,
    "solution": str,
    "categories": list,
    "source_url": str,
    "verified": bool,
}

OPTIONAL_DEFAULTS = {
    "difficulty": None,
    "percent_solved": None,
    "solution_source_url": None,
    "solution_credit": None,
    "notes": None,
}

# when present and non-null, optional fields must have these types
# (difficulty is deliberately free-form)
OPTIONAL_TYPES = {
    "percent_solved": (int, float),
    "solution_source_url": (str,),
    "solution_credit": (str,),
    "notes": (str,),
}

# canonical key order for entries written to the database
FIELD_ORDER = [
    "id", "competition", "year", "problem_number", "statement", "solution",
    "categories", "difficulty", "percent_solved", "source_url",
    "solution_source_url", "solution_credit", "verified", "notes",
]


def session_order(pn: str) -> int:
    m = re.fullmatch(r"([A-Z])(\d+)", pn or "")
    if not m:
        return 99
    return (ord(m.group(1)) - ord("A")) * 10 + int(m.group(2))


def validate(p: dict, errors: list) -> None:
    label = p.get("id", "<missing id>")
    for field, typ in REQUIRED.items():
        if not isinstance(p.get(field), typ):
            errors.append(f"{label}: field '{field}' missing or not {typ.__name__}")
    for field, types in OPTIONAL_TYPES.items():
        v = p.get(field)
        if v is not None and not isinstance(v, types):
            errors.append(f"{label}: optional field '{field}' must be {'/'.join(t.__name__ for t in types)} or null")
    for cat in p.get("categories", []):
        if cat not in TAXONOMY:
            errors.append(f"{label}: unknown category '{cat}' (see README for taxonomy)")
    if not p.get("categories"):
        errors.append(f"{label}: categories must be non-empty")


def main() -> None:
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    src_path = Path(sys.argv[1])
    replace = "--replace" in sys.argv[2:]

    incoming = json.loads(src_path.read_text(encoding="utf-8"))
    if isinstance(incoming, dict):
        incoming = incoming.get("problems", [])
    if not isinstance(incoming, list) or not incoming:
        sys.exit("Input must be a non-empty JSON array or {'problems': [...]}")

    db = json.loads(DB_PATH.read_text(encoding="utf-8")) if DB_PATH.exists() else {"problems": []}
    existing = {p["id"]: p for p in db["problems"]}

    errors: list = []
    for p in incoming:
        validate(p, errors)
    seen_incoming: set = set()
    for p in incoming:
        pid = p.get("id")
        if pid in seen_incoming:
            errors.append(f"{pid}: appears more than once in the import file")
        seen_incoming.add(pid)
        if pid in existing and not replace:
            errors.append(f"{pid}: already exists (use --replace to overwrite)")
    if errors:
        print(f"{len(errors)} problem(s) rejected — nothing was written:")
        for e in errors:
            print("  ✗ " + e)
        sys.exit(1)

    added = replaced = 0
    for p in incoming:
        for field, default in OPTIONAL_DEFAULTS.items():
            p.setdefault(field, default)
        if p["id"] in existing:
            replaced += 1
        else:
            added += 1
        existing[p["id"]] = p

    def canonical(p: dict) -> dict:
        ordered = {k: p[k] for k in FIELD_ORDER if k in p}
        ordered.update({k: v for k, v in p.items() if k not in FIELD_ORDER})
        return ordered

    merged = sorted(
        (canonical(p) for p in existing.values()),
        key=lambda p: (-p["year"], p["competition"], session_order(p["problem_number"])),
    )
    db["problems"] = merged
    DB_PATH.write_text(json.dumps(db, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(f"Imported {added} new, replaced {replaced}; database now holds {len(merged)} problems.")
    print("Now run: npm run validate")


if __name__ == "__main__":
    main()
