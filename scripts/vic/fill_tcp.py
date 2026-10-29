# /// script
# requires-python = ">=3.11"
# dependencies = ["xlrd", "openpyxl"]
# ///
"""
Adds true two-candidate-preferred (final two) results to data/vic/results.json.

    uv run scripts/vic/fill_tcp.py

When a candidate wins an absolute majority partway through the count, the VEC
stops distributing preferences, so its results page shows three or more
candidates "after distribution". In 2023 it published indicative full
distributions for those districts; their final count is the final two.
Run after scripts/vic/fetch-results.ts.
"""

import html
import io
import json
import re
import urllib.request
from pathlib import Path

import openpyxl
import xlrd

VEC = "https://www.vec.vic.gov.au"
INDEX = f"{VEC}/results/electoral-statistics/state-election-statistics/full-preference-distributions"
RESULTS = Path("data/vic/results.json")


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "political-tracker/0.1 (civic data project)"})
    with urllib.request.urlopen(req) as res:
        return res.read()


def rows(data: bytes, ext: str) -> list[list]:
    if ext == "xls":
        sheet = xlrd.open_workbook(file_contents=data).sheet_by_index(0)
        return [sheet.row_values(r) for r in range(sheet.nrows)]
    ws = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True).worksheets[0]
    return [list(r) for r in ws.iter_rows(values_only=True)]


def norm(name: str) -> str:
    return re.sub(r"\s+", " ", str(name)).strip().upper()


def final_two(table: list[list]) -> dict[str, float]:
    header = next(r for r in table if str(r[0]).startswith("Candidates Names"))
    final = next(r for r in table if str(r[0]).strip().upper() == "FINAL TOTAL")
    out = {}
    for i, name in enumerate(header[1:], start=1):
        if not name or norm(name) == "TOTAL":
            continue
        value = final[i] if i < len(final) else None
        if isinstance(value, (int, float)) and value > 0:  # excluded candidates show blank or 0
            out[norm(name)] = float(value)
    return out


def main():
    page = get(INDEX).decode("utf-8", "replace")
    links = re.findall(r'href="(/-/media/[0-9a-f]+\.(xlsx?))"[^>]*>\s*(?:<[^>]+>\s*)*([^<]+?)\s*-\s*indicative', page)
    results = json.loads(RESULTS.read_text())

    filled = 0
    for path, ext, label in links:
        label = html.unescape(label).strip()
        district = re.sub(r"\s+District.*$", "", label)
        # Match the contest: by-election/supplementary labels name that contest; others are 2022.
        if "by-election" in label or "supplementary" in label:
            contest = next((c for c in results if c["district"] == district and c["contest"] != "2022 state election"), None)
        else:
            contest = next((c for c in results if c["district"] == district and c["contest"] == "2022 state election"), None)
        if contest is None:
            print(f"  skipped {label}: no matching contest")
            continue

        two = final_two(rows(get(VEC + path), ext))
        if len(two) != 2:
            raise SystemExit(f"{label}: expected 2 candidates in final count, got {two}")
        parties = {norm(c["name"]): c["party"] for c in contest["first_preferences"]}
        total = sum(two.values())
        tcp = []
        for name, votes in sorted(two.items(), key=lambda kv: -kv[1]):
            match = next((k for k in parties if k.replace(" ", "") == name.replace(" ", "")), None)
            if match is None:
                raise SystemExit(f"{label}: {name} not found among first-preference candidates")
            original = next(c["name"] for c in contest["first_preferences"] if norm(c["name"]) == match)
            tcp.append({"name": original, "party": parties[match], "votes": int(votes), "pct": round(votes / total * 100, 2)})

        # Keep the official count; add the indicative final two alongside it.
        contest["two_candidate_preferred"] = tcp
        contest["two_candidate_source"] = VEC + path
        filled += 1
        print(f"  {label}: {tcp[0]['name']} {tcp[0]['pct']}% v {tcp[1]['name']} {tcp[1]['pct']}%")

    # Where the official count already ended with two candidates, that is the final two.
    for c in results:
        if "two_candidate_preferred" not in c and len(c["after_preferences"]) == 2:
            c["two_candidate_preferred"] = c["after_preferences"]
            c["two_candidate_source"] = c["source_url"]

    missing = [c["district"] for c in results if "two_candidate_preferred" not in c]
    RESULTS.write_text(json.dumps(results, indent=1, ensure_ascii=False) + "\n")
    print(f"Filled {filled} from indicative distributions; missing final two: {missing or 'none'}")


if __name__ == "__main__":
    main()
