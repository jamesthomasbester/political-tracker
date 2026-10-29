# /// script
# requires-python = ">=3.11"
# dependencies = ["openpyxl"]
# ///
"""
Builds data/postcodes.csv: which federal electorates each postcode falls in,
and what share of the postcode's residents live in each.

    uv run scripts/build_postcodes.py

Method: every ABS Mesh Block (the smallest census area, ~30-60 dwellings) is
allocated to one postal area (POA 2021) and one electorate (CED 2025). Joining
them, weighted by 2021 Census population, gives postcode -> electorate shares.

Caveats: ABS postal areas approximate Australia Post postcodes, and PO-box-only
postcodes have no area so aren't included. The AEC's electorate finder is the
authoritative source for a specific address.

Only needs re-running when electorate boundaries change (a new CED file).
"""

import csv
import sys
import urllib.request
from collections import defaultdict
from pathlib import Path

import openpyxl

ASGS = "https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs/edition-3-july-2021-june-2026/access-and-downloads/allocation-files"
SOURCES = {
    "CED_2025_AUST.xlsx": f"{ASGS}/CED_2025_AUST.xlsx",
    "SED_2025_AUST.xlsx": f"{ASGS}/SED_2025_AUST.xlsx",
    "POA_2021_AUST.xlsx": f"{ASGS}/POA_2021_AUST.xlsx",
    "mb_counts_2021.xlsx": "https://www.abs.gov.au/census/guide-census-data/mesh-block-counts/2021/Mesh%20Block%20Counts%2C%202021.xlsx",
}
DOWNLOAD_DIR = Path("data/abs")
OUTPUT = Path("data/postcodes.csv")
# State districts, for state elections. Victoria's boundaries date from the 2021 redivision.
STATE_OUTPUTS = {"VIC": Path("data/postcodes-vic.csv")}
MIN_SHARE = 0.01  # drop slivers under 1% of a postcode's residents

STATE_ABBR = {
    "New South Wales": "NSW", "Victoria": "VIC", "Queensland": "QLD", "South Australia": "SA",
    "Western Australia": "WA", "Tasmania": "TAS", "Northern Territory": "NT",
    "Australian Capital Territory": "ACT", "Other Territories": "OT",
}


def download():
    DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
    for name, url in SOURCES.items():
        path = DOWNLOAD_DIR / name
        if path.exists():
            continue
        print(f"Downloading {name}…")
        req = urllib.request.Request(url, headers={"User-Agent": "political-tracker/0.1"})
        with urllib.request.urlopen(req) as res, open(path, "wb") as out:
            out.write(res.read())


def rows(path: Path, header_first: str):
    """Yield dict rows from every sheet, starting after the header row that begins with header_first."""
    wb = openpyxl.load_workbook(path, read_only=True)
    for ws in wb.worksheets:
        header = None
        for row in ws.iter_rows(values_only=True):
            if header is None:
                if row and row[0] == header_first:
                    header = [c for c in row if c is not None]
                continue
            if row[0] is None:
                continue
            yield dict(zip(header, row))


def main():
    download()

    print("Reading electorates…")
    mb_ced = {}
    for r in rows(DOWNLOAD_DIR / "CED_2025_AUST.xlsx", "MB_CODE_2021"):
        mb_ced[str(r["MB_CODE_2021"])] = (r["CED_NAME_2025"], STATE_ABBR.get(r["STATE_NAME_2021"], ""), r["AREA_ALBERS_SQKM"] or 0)

    print("Reading population…")
    mb_pop = {}
    for r in rows(DOWNLOAD_DIR / "mb_counts_2021.xlsx", "MB_CODE_2021"):
        mb_pop[str(r["MB_CODE_2021"])] = int(r["Person"] or 0)

    print("Reading postal areas…")
    mb_poa = {}
    for r in rows(DOWNLOAD_DIR / "POA_2021_AUST.xlsx", "MB_CODE_2021"):
        poa = str(r["POA_CODE_2021"])
        if poa.isdigit():  # skip "No usual address" and similar non-spatial codes
            mb_poa[str(r["MB_CODE_2021"])] = poa

    write(allocate(mb_poa, mb_ced, mb_pop), OUTPUT, "electorate")

    print("Reading state districts…")
    mb_sed = {}
    for r in rows(DOWNLOAD_DIR / "SED_2025_AUST.xlsx", "MB_CODE_2021"):
        mb_sed[str(r["MB_CODE_2021"])] = (r["SED_NAME_2025"], STATE_ABBR.get(r["STATE_NAME_2021"], ""), r["AREA_ALBERS_SQKM"] or 0)
    for state, path in STATE_OUTPUTS.items():
        in_state = {mb: v for mb, v in mb_sed.items() if v[1] == state}
        write(allocate(mb_poa, in_state, mb_pop), path, "district")


def allocate(mb_poa, mb_division, mb_pop):
    """Share of each postcode's residents (or land area, if unpopulated) in each division."""
    people = defaultdict(lambda: defaultdict(float))
    area = defaultdict(lambda: defaultdict(float))
    states = {}
    for mb, poa in mb_poa.items():
        if mb not in mb_division:
            continue
        division, state, sqkm = mb_division[mb]
        if division.startswith(("No usual", "Migratory", "Unclassified")):
            continue
        people[poa][division] += mb_pop.get(mb, 0)
        area[poa][division] += sqkm
        states[division] = state

    out = []
    for poa in sorted(area):
        # Weight by residents; fall back to land area for unpopulated postcodes.
        weights = people[poa] if sum(people[poa].values()) > 0 else area[poa]
        total = sum(weights.values())
        if total == 0:
            continue
        shares = sorted(((w / total, ced) for ced, w in weights.items()), reverse=True)
        for i, (share, ced) in enumerate(shares):
            if i > 0 and share < MIN_SHARE:
                break
            out.append((poa, ced, states[ced], round(share, 3)))
    return out


def write(out, path, column):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        if column == "district":
            # ABS names state districts with their upper-house region: "Essendon (Northern Metropolitan)".
            w.writerow(["postcode", "district", "region", "state", "share"])
            for poa, name, state, share in out:
                district, _, region = name.partition(" (")
                w.writerow([poa, district, region.rstrip(")"), state, share])
        else:
            w.writerow(["postcode", column, "state", "share"])
            w.writerows(out)
    print(f"Wrote {len(out)} rows for {len({r[0] for r in out})} postcodes to {path}")


if __name__ == "__main__":
    sys.exit(main())
