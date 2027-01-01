"""Download a portrait of every driver on the site from Wikimedia Commons.

Drivers come from the exported seasons (frontend/public/data/*/season.json).
Each portrait is the lead image of the driver's Wikipedia article (Wikipedia
links from the Jolpica API), unless OVERRIDES names a better Commons file. Only
freely licensed files are used (CC BY / CC BY-SA / CC0 / public domain).

Writes, under frontend/public/img/drivers/, with credits.json for the credits page:

  {CODE}.webp        a square around the face, for driver cards
  {CODE}-bust.webp   head and shoulders cut out of the background, 720x900, for
                     the driver screen: every face the same size and height

On macOS the face is found with Apple's Vision framework (scripts/face_box.swift);
elsewhere the square assumes the usual portrait framing (face in the upper third).
Busts need macOS 14 or later (scripts/cutout.swift).

Usage:
    python -I scripts/fetch_driver_photos.py [--size 320] [--busts-only]
"""
from __future__ import annotations

import argparse
import io
import json
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps
from scipy import ndimage

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA = PROJECT_ROOT / "frontend" / "public" / "data"
OUT = PROJECT_ROOT / "frontend" / "public" / "img" / "drivers"
FACE_BOX = Path(__file__).resolve().parent / "face_box.swift"
CUTOUT = Path(__file__).resolve().parent / "cutout.swift"
BUST = (720, 900)       # width and height of a bust
BUST_FACE = 0.305       # face height as a share of the bust
BUST_FACE_AT = 0.465    # how far down its middle sits
# What a cut-out is better without, outlined on the finished bust.
TRIM = {
    "GAS": [(555, -5), (725, -5), (725, 520), (700, 500), (676, 436), (660, 422), (660, 300), (622, 195)],  # his arm in the air, which makes an odd silhouette
}
UA = {"User-Agent": "f1-analytics-dashboard/1.0 (driver photo credits)"}
FREE_LICENCE = re.compile(r"^(CC BY(-SA)? \d\.\d|CC0|Public domain)$")

# Better-suited portraits than the Wikipedia lead image (team kit, recent season).
OVERRIDES = {
    "LEC": "Charles Leclerc at the Melbourne Walk during the 2026 Australian Grand Prix (028A8638) (cropped).jpg",
    "HAM": "2025 Japan GP - Ferrari - Lewis Hamilton - Fanzone Stage (cropped).jpg",
}


def _get_bytes(url: str, attempts: int = 6) -> bytes:
    """GET with polite retries: Wikimedia answers bursts with 429 and a Retry-After."""
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as err:
            if err.code not in (429, 500, 502, 503, 504) or attempt == attempts - 1:
                raise
            wait = int(err.headers.get("Retry-After") or 0) or 5 * 2 ** attempt
            print(f"  … {err.code}, waiting {wait}s")
            time.sleep(min(wait, 120))
    raise RuntimeError("unreachable")


def _get_json(url: str, params: dict) -> dict:
    for attempt in range(4):
        data = json.loads(_get_bytes(url + "?" + urllib.parse.urlencode(params)))
        if "error" not in data:
            return data
        time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"{url}: {data['error']}")


def _clean(html: str | None) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", html or "")).strip()


def site_drivers() -> dict[str, str]:
    """{code: full name} for every driver in the exported seasons."""
    drivers: dict[str, str] = {}
    for path in sorted(DATA.glob("*/season.json")):
        for code, d in json.loads(path.read_text())["drivers"].items():
            drivers[code] = d["name"]
    return drivers


def wikipedia_titles(codes: set[str], seasons: list[int]) -> dict[str, str]:
    """{code: Wikipedia article title} from Jolpica's driver records."""
    titles: dict[str, str] = {}
    for season in seasons:
        data = _get_json(f"https://api.jolpi.ca/ergast/f1/{season}/drivers.json", {"limit": 100})
        for d in data["MRData"]["DriverTable"]["Drivers"]:
            code = d.get("code")
            if code in codes and d.get("url"):
                titles[code] = urllib.parse.unquote(d["url"].rsplit("/wiki/", 1)[1]).replace("_", " ")
        time.sleep(1)
    return titles


def lead_images(titles: dict[str, str]) -> dict[str, str]:
    """{code: Commons file name} of each article's free lead image."""
    data = _get_json("https://en.wikipedia.org/w/api.php", {
        "action": "query", "format": "json", "prop": "pageimages", "piprop": "name", "pilicense": "free",
        "redirects": 1, "titles": "|".join(sorted(set(titles.values()))),
    })["query"]
    renamed = {n["from"]: n["to"] for n in data.get("normalized", []) + data.get("redirects", [])}
    image = {p["title"]: p.get("pageimage") for p in data["pages"].values()}
    return {code: image[renamed.get(t, t)].replace("_", " ")
            for code, t in titles.items() if image.get(renamed.get(t, t))}


def commons_info(files: dict[str, str], width: int = 960) -> dict[str, dict]:
    """Licence, author and a thumbnail URL per file, in one request (960 px is a standard Commons size)."""
    data = _get_json("https://commons.wikimedia.org/w/api.php", {
        "action": "query", "format": "json", "titles": "|".join("File:" + f for f in files.values()),
        "prop": "imageinfo", "iiprop": "url|extmetadata", "iiurlwidth": width,
        "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist",
    })["query"]
    renamed = {n["from"]: n["to"] for n in data.get("normalized", [])}
    by_title = {p["title"]: p["imageinfo"][0] for p in data["pages"].values() if "imageinfo" in p}
    out = {}
    for code, name in files.items():
        title = "File:" + name
        info = by_title.get(renamed.get(title, title))
        if info:
            out[code] = info
    return out


def face_boxes(paths: list[Path]) -> dict[Path, tuple | None]:
    """Largest face per image (normalised, origin top-left), via Vision when available."""
    if not shutil.which("swift"):
        return {p: None for p in paths}
    result = subprocess.run(["swift", str(FACE_BOX), *map(str, paths)], capture_output=True, text=True, timeout=600)
    boxes: dict[Path, tuple | None] = {}
    for line in result.stdout.splitlines():
        path, *vals = line.split("\t")
        if len(vals) == 4:
            x, y, w, h = map(float, vals)
            boxes[Path(path)] = (x, 1 - y - h, w, h)  # flip to top-left origin
        else:
            boxes[Path(path)] = None
    return boxes


def crop_square(img: Image.Image, box: tuple | None) -> tuple[Image.Image, str]:
    """Head-and-shoulders square centred on the face."""
    w, h = img.size
    if box:
        fx, fy, fw, fh = box
        cx, cy = (fx + fw / 2) * w, (fy + fh / 2) * h
        side = min(max(fw * w, fh * h) * 2.4, w, h)
        cy += side * 0.08  # a little more room below the chin than above the hair
        how = "face"
    else:
        side = min(w, h) * 0.8
        cx, cy = w / 2, min(h * 0.32, h - side / 2) if h > w else h / 2
        how = "default"
    left = min(max(cx - side / 2, 0), w - side)
    top = min(max(cy - side / 2, 0), h - side)
    return img.crop((round(left), round(top), round(left + side), round(top + side))), how


def fetch(size: int) -> None:
    drivers = site_drivers()
    seasons = sorted(int(p.parent.name) for p in DATA.glob("*/season.json"))
    titles = wikipedia_titles(set(drivers), seasons)
    for code in set(drivers) - set(titles):
        titles[code] = drivers[code]  # no Jolpica link: try the article named after the driver
    files = {**lead_images(titles), **OVERRIDES}
    infos = commons_info({c: f for c, f in files.items() if c in drivers})

    OUT.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="driver-photos-"))  # downloads only
    originals: dict[str, Path] = {}
    credits: dict[str, dict] = {}
    for code in sorted(drivers):
        info = infos.get(code)
        if not info:
            print(f"SKIP {code}: no portrait found")
            continue
        meta = info["extmetadata"]
        licence = _clean(meta.get("LicenseShortName", {}).get("value"))
        if not FREE_LICENCE.match(licence):
            print(f"SKIP {code}: licence {licence!r} is not free")
            continue
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(_get_bytes(info["thumburl"])))).convert("RGB")
        originals[code] = work / f"{code}.jpg"
        img.save(originals[code], "JPEG", quality=95)
        credits[code] = {
            "code": code, "name": drivers[code], "file": f"img/drivers/{code}.webp", "title": files[code],
            "author": re.sub(r"^Original:\s*", "", _clean(meta.get("Artist", {}).get("value"))),
            "license": licence, "licenseUrl": _clean(meta.get("LicenseUrl", {}).get("value")),
            "source": info["descriptionurl"],
        }
        time.sleep(1)

    boxes = face_boxes(list(originals.values()))
    for code, path in originals.items():
        img = Image.open(path)
        square, how = crop_square(img, boxes.get(path))
        square.resize((size, size), Image.LANCZOS).save(OUT / f"{code}.webp", "WEBP", quality=82, method=6)
        credits[code]["crop"] = how
        print(f"OK  {code}  {credits[code]['license']:13} {how:7}  {(OUT / f'{code}.webp').stat().st_size // 1024:>3} KB"
              f"  by {credits[code]['author'][:40]}")
    shutil.rmtree(work)
    (OUT / "credits.json").write_text(json.dumps(credits, indent=1, ensure_ascii=False))
    missing = sorted(set(drivers) - set(credits))
    print(f"✅ {len(credits)} portraits in {OUT.relative_to(PROJECT_ROOT)}" + (f"; missing: {', '.join(missing)}" if missing else ""))


# ─── busts for the driver screen ──────────────────────────────────────────────

def trim(img: Image.Image, code: str) -> Image.Image:
    """Take away what TRIM lists for this driver, with a soft edge."""
    if code in TRIM:
        keep = Image.new("L", img.size, 255)
        ImageDraw.Draw(keep).polygon(TRIM[code], fill=0)
        img.putalpha(ImageChops.multiply(img.getchannel("A"), keep.filter(ImageFilter.GaussianBlur(2))))
    return img


def bust(job: tuple[str, Path, tuple[float, float, float, float]]) -> str:
    """Crop a cut-out so the face has a fixed size and place, with the body running off the bottom."""
    code, path, (fx, fy, fw, fh) = job
    img = Image.open(path).convert("RGBA")
    w, h = img.size
    alpha = np.array(img)[..., 3].astype(float)
    labels, count = ndimage.label(alpha > 60)
    sizes = ndimage.sum(np.ones_like(alpha), labels, range(1, count + 1))
    alpha[~np.isin(labels, [i + 1 for i, size in enumerate(sizes) if size > 0.06 * sizes.max()]) & (alpha > 60)] = 0
    img.putalpha(Image.fromarray((np.clip((alpha - 60) / 160, 0, 1) * 255).astype(np.uint8)))

    crop_h = min(fh * h / BUST_FACE, h - 1, (w - 1) * BUST[1] / BUST[0])
    crop_w = crop_h * BUST[0] / BUST[1]
    left = min(max((fx + fw / 2) * w - crop_w / 2, 0), max(w - crop_w, 0))
    top = min((fy + fh / 2) * h - BUST_FACE_AT * crop_h, h - crop_h)  # the bottom edge must stay inside the photo
    canvas = Image.new("RGBA", (round(crop_w), round(crop_h)))
    canvas.paste(img, (-round(left), -round(top)))
    out = np.array(trim(canvas.resize(BUST, Image.LANCZOS), code)).astype(float)
    if out[0, :, 3].max() > 60:  # the photo ends at the hair: fade the cut
        out[:26, :, 3] *= np.linspace(0, 1, 26)[:, None]
    if out[:, 0, 3].max() > 60:  # or at a shoulder
        out[:, :40, 3] *= np.linspace(0, 1, 40)[None, :]
    if out[:, -1, 3].max() > 60:
        out[:, -40:, 3] *= np.linspace(1, 0, 40)[None, :]
    target = OUT / f"{code}-bust.webp"
    Image.fromarray(out.astype(np.uint8)).save(target, "WEBP", quality=84, alpha_quality=90, method=6)
    return f"OK  {code}  bust  {target.stat().st_size // 1024:>3} KB"


def fetch_busts() -> None:
    """Cut every credited portrait out of its background. Uses the files credits.json already names."""
    if not shutil.which("swift"):
        print("Busts skipped: they need macOS 14 or later. The finished files are already in the repo.")
        return
    credits = json.loads((OUT / "credits.json").read_text())
    infos = commons_info({code: c["title"] for code, c in credits.items()}, width=1280)
    photos, cuts = Path(tempfile.mkdtemp(prefix="driver-photos-")), Path(tempfile.mkdtemp(prefix="driver-cutouts-"))
    try:
        pairs = []
        for code, info in sorted(infos.items()):
            photo = photos / f"{code}.jpg"
            ImageOps.exif_transpose(Image.open(io.BytesIO(_get_bytes(info["thumburl"])))).convert("RGB").save(photo, "JPEG", quality=95)
            pairs += [str(photo), str(cuts / f"{code}.png")]
            time.sleep(1)
        result = subprocess.run(["swift", str(CUTOUT), "person", *pairs], capture_output=True, text=True, timeout=900)
        jobs = []
        for line in result.stdout.splitlines():
            if line.startswith("ok "):
                _, path, box = line.split(" ", 2)
                jobs.append((Path(path).stem, Path(path), tuple(map(float, box.split()))))
            else:
                print(line)
        with ProcessPoolExecutor(4) as pool:
            for line in pool.map(bust, jobs):
                print(line)
        missing = sorted(set(credits) - {code for code, _, _ in jobs})
        print(f"✅ {len(jobs)} busts in {OUT.relative_to(PROJECT_ROOT)}" + (f"; missing: {', '.join(missing)}" if missing else ""))
    finally:
        shutil.rmtree(photos)
        shutil.rmtree(cuts)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--size", type=int, default=320, help="output width and height of the squares, in pixels")
    parser.add_argument("--busts-only", action="store_true", help="leave the squares and credits as they are")
    args = parser.parse_args()
    if not args.busts_only:
        fetch(args.size)
    fetch_busts()
