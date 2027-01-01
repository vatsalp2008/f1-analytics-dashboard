"""Download a side-on photo of every race car and cut it out for the team themes.

All cars come from one photographer at one race, so the eleven teams look like
a set: Lukas Raich, 2026 Austrian Grand Prix, CC BY-SA 4.0, from Wikimedia
Commons. Cut-outs count as adaptations, so they carry the same licence.

Writes, under frontend/public/img/teams/:

  {CODE}.webp      the driver's car, 2000 px wide, transparent background
  {CODE}-sm.webp   the same, 760 px, for phones and small panels
  credits.json     author, licence and source of each photo

Every car is levelled, scaled to the same length and cropped so the wheels sit
on the same line. Cutting out needs macOS 14 or later (scripts/cutout.swift);
the site itself only needs the finished files, which are committed.

For a new season, point PHOTO at that season's files and update CARS.

Usage:
    python scripts/fetch_team_photos.py [--only VER,HAD]
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from scripts.fetch_driver_photos import CUTOUT, FREE_LICENCE, _clean, _get_bytes, commons_info, site_drivers  # noqa: E402

OUT = PROJECT_ROOT / "frontend" / "public" / "img" / "teams"
PHOTO = "FIA F1 Austria 2026 Nr. {car} (3).jpg"
CARS = {
    "ANT": "12 Antonelli", "RUS": "63 Russell", "LEC": "16 Leclerc", "HAM": "44 Hamilton",
    "VER": "3 Verstappen", "HAD": "6 Hadjar", "NOR": "1 Norris", "PIA": "81 Piastri",
    "LAW": "30 Lawson", "LIN": "41 Lindblad", "GAS": "10 Gasly", "COL": "43 Colapinto",
    "BEA": "87 Bearman", "OCO": "31 Ocon", "HUL": "27 Hülkenberg", "BOR": "5 Bortoleto",
    "SAI": "55 Sainz", "ALB": "23 Albon", "ALO": "14 Alonso", "STR": "18 Stroll",
    "BOT": "77 Bottas", "PER": "11 Perez",
}
WIDTH, SMALL, MARGIN = 2000, 760, 10


def clean_edge(alpha: np.ndarray) -> np.ndarray:
    """Drop stray specks and tighten the outline so no tarmac shows round the car."""
    labels, count = ndimage.label(alpha > 60)
    if count > 1:
        sizes = ndimage.sum(np.ones_like(alpha), labels, range(1, count + 1))
        keep = np.isin(labels, [i + 1 for i, size in enumerate(sizes) if size > sizes.max() * 0.002])
        alpha = np.where(keep | (alpha <= 60), alpha, 0)
    alpha = np.where(ndimage.binary_dilation(alpha > 60, iterations=6), alpha, 0)
    return (np.clip((alpha.astype(float) - 70) / 150, 0, 1) * 255).astype(np.uint8)


def level_and_crop(img: Image.Image) -> Image.Image:
    """The car level, WIDTH px long, wheels a fixed distance above the bottom edge."""
    alpha = clean_edge(np.array(img)[..., 3])
    img.putalpha(Image.fromarray(alpha))
    left, right = (f(np.where(alpha > 128)[1]) for f in (np.min, np.max))
    length = right - left

    def tyre_bottom(start: float, stop: float) -> int:
        columns = alpha[:, left + int(length * start): left + int(length * stop)] > 128
        return int(np.where(columns.any(axis=1))[0].max())

    front, rear = tyre_bottom(0.18, 0.32), tyre_bottom(0.78, 0.93)
    tilt = float(np.degrees(np.arctan2(rear - front, 0.6 * length)))
    img = img.rotate(tilt, Image.BICUBIC, center=((left + right) / 2, (front + rear) / 2))
    ys, xs = np.where(np.array(img)[..., 3] > 128)
    scale = (WIDTH - 2 * MARGIN) / length
    ground = (front + rear) / 2
    box = (xs.min() - MARGIN / scale, ys.min() - MARGIN / scale, xs.max() + MARGIN / scale, ground + 14 / scale)
    cut = img.crop(tuple(int(v) for v in box))
    return cut.resize((WIDTH, round(cut.height * WIDTH / cut.width)), Image.LANCZOS)


def finish(job: tuple[str, Path]) -> str:
    code, path = job
    big = level_and_crop(Image.open(path).convert("RGBA"))
    big.save(OUT / f"{code}.webp", "WEBP", quality=82, alpha_quality=90, method=6)
    small = big.resize((SMALL, round(big.height * SMALL / WIDTH)), Image.LANCZOS)
    small.save(OUT / f"{code}-sm.webp", "WEBP", quality=80, method=6)
    sizes = " + ".join(f"{(OUT / name).stat().st_size // 1024} KB" for name in (f"{code}.webp", f"{code}-sm.webp"))
    return f"OK  {code}  {big.width}x{big.height}  {sizes}"


def fetch(only: list[str] | None) -> None:
    if not shutil.which("swift"):
        sys.exit("Cutting out the cars needs macOS 14 or later. The finished files are already in the repo.")
    names = site_drivers()
    wanted = {code: PHOTO.format(car=car) for code, car in CARS.items() if not only or code in only}
    infos = commons_info(wanted, width=3840)
    OUT.mkdir(parents=True, exist_ok=True)
    credits_path = OUT / "credits.json"
    credits = json.loads(credits_path.read_text()) if credits_path.exists() else {}
    photos, cuts = Path(tempfile.mkdtemp(prefix="car-photos-")), Path(tempfile.mkdtemp(prefix="car-cutouts-"))  # downloads kept apart
    try:
        for code, title in wanted.items():
            info = infos.get(code)
            licence = _clean((info or {}).get("extmetadata", {}).get("LicenseShortName", {}).get("value"))
            if not info or not FREE_LICENCE.match(licence):
                print(f"SKIP {code}: {'no photo found' if not info else f'licence {licence!r} is not free'}")
                continue
            (photos / f"{code}.jpg").write_bytes(_get_bytes(info["thumburl"]))
            meta = info["extmetadata"]
            credits[code] = {
                "code": code, "name": names.get(code, code), "file": f"img/teams/{code}.webp", "title": title,
                "author": _clean(meta.get("Artist", {}).get("value")), "license": licence,
                "licenseUrl": _clean(meta.get("LicenseUrl", {}).get("value")), "source": info["descriptionurl"],
                "changes": "cut out, levelled and resized",
            }
            time.sleep(1)
        pairs = [str(p) for photo in sorted(photos.glob("*.jpg")) for p in (photo, cuts / f"{photo.stem}.png")]
        result = subprocess.run(["swift", str(CUTOUT), "car", *pairs], capture_output=True, text=True, timeout=900)
        for line in result.stdout.splitlines():
            if not line.startswith("ok"):
                print(line)
        with ProcessPoolExecutor(4) as pool:
            for line in pool.map(finish, [(p.stem, p) for p in sorted(cuts.glob("*.png"))]):
                print(line)
    finally:
        shutil.rmtree(photos)
        shutil.rmtree(cuts)
    credits_path.write_text(json.dumps(dict(sorted(credits.items())), indent=1, ensure_ascii=False))
    missing = sorted(code for code in CARS if not (OUT / f"{code}.webp").exists())
    print(f"✅ {len(CARS) - len(missing)} of {len(CARS)} cars in {OUT.relative_to(PROJECT_ROOT)}" + (f"; missing: {', '.join(missing)}" if missing else ""))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--only", type=lambda s: [c.strip().upper() for c in s.split(",") if c.strip()], help="driver codes, e.g. VER,HAD")
    fetch(parser.parse_args().only)
