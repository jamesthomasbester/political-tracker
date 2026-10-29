# /// script
# requires-python = ">=3.11"
# dependencies = ["pyshp", "shapely"]
# ///
"""
Builds one simplified GeoJSON outline per electorate, for the maps on electorate
and district pages:

    uv run scripts/build_boundaries.py

Writes public/boundaries/federal/<slug>.json (2025 federal electorates) and
public/boundaries/vic/<slug>.json (Victorian state districts), from the ABS
digital boundary files (ASGS Edition 3, CC BY 4.0). Slugs match slugify() in
src/lib/format.ts.

Outlines are simplified to roughly 1/1000 of each electorate's size (about 10 m
for an inner-city seat, a few hundred metres for outback ones), which is finer
than a map at the zoom that fits the whole electorate can show.

Only needs re-running when electorate boundaries change (a new CED or SED file).
"""

import io
import json
import re
import sys
import urllib.request
import zipfile
from pathlib import Path

import shapefile
from shapely.geometry import mapping, shape
from shapely.ops import unary_union

DBF = "https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs/edition-3-july-2021-june-2026/access-and-downloads/digital-boundary-files"
DOWNLOAD_DIR = Path("data/abs")
OUT_DIR = Path("public/boundaries")
SOURCE = "Australian Bureau of Statistics, ASGS Edition 3 (CC BY 4.0)"

# (zip name, name field, state filter or None, output folder)
LAYERS = [
    ("CED_2025_AUST_GDA2020", "CED_NAME25", None, "federal"),
    ("SED_2025_AUST_GDA2020", "SED_NAME25", "Victoria", "vic"),
]


def slugify(name: str) -> str:
    """Same as slugify() in src/lib/format.ts."""
    s = re.sub(r"['’]", "", name.lower())
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def download(name: str) -> Path:
    path = DOWNLOAD_DIR / f"{name}.zip"
    if not path.exists():
        DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
        print(f"Downloading {path.name}…")
        req = urllib.request.Request(f"{DBF}/{path.name}", headers={"User-Agent": "political-tracker/0.1"})
        with urllib.request.urlopen(req) as res, open(path, "wb") as out:
            out.write(res.read())
    return path


def rounded(coords):
    """Round nested coordinate lists to 5 decimal places (about 1 m)."""
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], 5), round(coords[1], 5)]
    return [rounded(c) for c in coords]


def build(zip_name: str, name_field: str, state: str | None, folder: str):
    with zipfile.ZipFile(download(zip_name)) as z:
        read = lambda ext: io.BytesIO(z.read(f"{zip_name}.{ext}"))
        sf = shapefile.Reader(shp=read("shp"), shx=read("shx"), dbf=read("dbf"), encoding="utf-8")
        fields = [f.name for f in sf.fields[1:]]

        out = OUT_DIR / folder
        out.mkdir(parents=True, exist_ok=True)
        for old in out.glob("*.json"):
            old.unlink()

        n = 0
        for rec, shp in zip(sf.iterRecords(), sf.iterShapes()):
            r = dict(zip(fields, rec))
            if state and r["STE_NAME21"] != state:
                continue
            if not shp.points or r[name_field].startswith(("No usual", "Migratory", "Unclassified")):
                continue
            # ABS names state districts with their upper-house region: "Essendon (Northern Metropolitan)".
            name = r[name_field].partition(" (")[0]
            geom = shape(shp.__geo_interface__)
            minx, miny, maxx, maxy = geom.bounds
            tolerance = max(maxx - minx, maxy - miny) / 1000
            simple = geom.simplify(tolerance, preserve_topology=True)
            # Drop islets and slivers too small to see at the zoom that fits the whole electorate.
            parts = [p for p in getattr(simple, "geoms", [simple]) if p.area > tolerance**2 * 4]
            simple = unary_union(parts) if parts else simple
            feature = {
                "type": "Feature",
                "bbox": [round(v, 5) for v in geom.bounds],
                "properties": {"name": name, "area_sqkm": round(r["AREASQKM"], 2), "source": SOURCE},
                "geometry": {**mapping(simple), "coordinates": rounded(mapping(simple)["coordinates"])},
            }
            (out / f"{slugify(name)}.json").write_text(json.dumps(feature, separators=(",", ":")))
            n += 1
        size = sum(p.stat().st_size for p in out.glob("*.json"))
        print(f"Wrote {n} outlines ({size / 1e6:.1f} MB) to {out}")


def main():
    for layer in LAYERS:
        build(*layer)


if __name__ == "__main__":
    sys.exit(main())
