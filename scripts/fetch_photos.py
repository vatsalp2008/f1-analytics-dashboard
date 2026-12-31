"""Download the site's photos from Wikimedia Commons and write credits.json.

Every photo must carry a free licence (CC BY / CC BY-SA / CC0 / public domain);
anything else is skipped. Images are resized by Commons, converted to WebP and
saved to frontend/public/img/ with a credits.json the footer renders.

Usage:
    python scripts/fetch_photos.py [--out frontend/public/img]
"""
from __future__ import annotations

import argparse
import io
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

PROJECT_ROOT = Path(__file__).resolve().parents[1]
UA = {"User-Agent": "f1-analytics-dashboard/1.0 (photo credits export)"}
FREE_LICENCE = re.compile(r"^(CC BY(-SA)? \d\.\d|CC0|Public domain)$")

# key, Commons file title, width to request, caption shown in the credits
PHOTOS = [
    ("hero-suzuka", "2025 Japan GP - Ferrari - Lewis Hamilton - FP1.jpg", 2400, "Hamilton at Suzuka, 2025"),
    ("hero-imola", "FIA F1 Imola 2025 No. 16 Leclerc (cropped).jpg", 2400, "Leclerc at Imola, 2025"),
    ("lec-monza", "Charles Leclerc 2025 Italian Grand Prix qualifying.jpg", 1500, "Leclerc, Monza qualifying 2025"),
    ("ham-monza", "Lewis Hamilton 2025 Italian Grand Prix qualifying.jpg", 1500, "Hamilton, Monza qualifying 2025"),
    ("night-singapore", "2025 Singapore GP - Ferrari - Charles Leclerc - FP2.jpg", 2200, "Leclerc at Singapore, 2025"),
]


def _get(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


def _clean(html: str | None) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", html or "")).strip()


def fetch(out: Path) -> list[dict]:
    out.mkdir(parents=True, exist_ok=True)
    credits = []
    for key, title, width, caption in PHOTOS:
        query = urllib.parse.urlencode({
            "action": "query", "format": "json", "titles": "File:" + title, "prop": "imageinfo",
            "iiprop": "url|extmetadata", "iiurlwidth": width,
            "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist",
        })
        page = next(iter(json.loads(_get("https://commons.wikimedia.org/w/api.php?" + query))["query"]["pages"].values()))
        info = page["imageinfo"][0]
        meta = info["extmetadata"]
        licence = _clean(meta.get("LicenseShortName", {}).get("value"))
        if not FREE_LICENCE.match(licence):
            print(f"SKIP {key}: licence {licence!r} is not free")
            continue
        img = Image.open(io.BytesIO(_get(info["thumburl"]))).convert("RGB")
        img.thumbnail((width, width * 4), Image.LANCZOS)  # Commons may serve a larger standard size
        path = out / f"{key}.webp"
        img.save(path, "WEBP", quality=80, method=6)
        author = re.sub(r"^Original:\s*", "", _clean(meta.get("Artist", {}).get("value")))
        credits.append({
            "key": key, "file": f"img/{key}.webp", "caption": caption, "title": title, "author": author,
            "license": licence, "licenseUrl": _clean(meta.get("LicenseUrl", {}).get("value")),
            "source": info["descriptionurl"], "width": img.width, "height": img.height,
        })
        print(f"OK  {key:16} {licence:13} {img.width}x{img.height}  {path.stat().st_size // 1024} KB  by {author[:40]}")
    (out / "credits.json").write_text(json.dumps(credits, indent=1, ensure_ascii=False))
    return credits


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=PROJECT_ROOT / "frontend" / "public" / "img")
    fetch(parser.parse_args().out)
