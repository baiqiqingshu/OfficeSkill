"""Run .venv/Scripts/python.exe scripts/icon-library/build.py (requires curl)."""

import hashlib
import json
import sqlite3
import subprocess
import tarfile
import tempfile
import xml.etree.ElementTree as ET
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / ".agents/skills/icon-library"
CACHE = ROOT / "temp/icon-library"

# npm version, tarball SHA-256, upstream license snapshot and its SHA-256.
SOURCES = {
    "devicon": (
        "1.2.97",
        "72dd37308d972c83c9caafa651f5b59dfd8230f2e440bc2e39769ec98008ff53",
        "devicons/devicon@v2.17.0",
        "121194741d4a915b9f5890fdd6dd95121f9b1f816517c792358d72d7c838d664",
    ),
    "lucide": (
        "1.2.171",
        "0b221908bdb6fca439fa29bc4584438a1c6ba639c8654ee9ca5ca169301c92f3",
        "lucide-icons/lucide@1.98.0",
        "b495047bd93a9b06913511076f504daba17d5bbeb3e0650f3bb53a4220329c57",
    ),
}


def fetch(url, digest):
    path = CACHE / digest
    if not path.exists():
        data = subprocess.check_output(
            ["curl", "-q", "-fsSL", "--retry", "2", "--max-time", "120", url]
        )
    else:
        data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"SHA-256 mismatch: {url} ({path})")
    if not path.exists():
        path.write_bytes(data)
    return path


def rows(data):
    prefix = data["prefix"]
    # Only canonical icons, including hidden ones; never expand Iconify aliases.
    for name, icon in sorted(data["icons"].items()):
        width = icon.get("width", data["width"])
        height = icon.get("height", data["height"])
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
            f'viewBox="0 0 {width} {height}">{icon["body"]}</svg>'
        )
        ET.fromstring(svg)
        yield f"{prefix}:{name}", name, prefix, svg


def populate(db):
    db.execute("CREATE TABLE icons(id TEXT PRIMARY KEY,name TEXT,collection TEXT,svg TEXT)")
    notices = ["Third-party icons distributed as standalone SVGs via Iconify (https://iconify.design/)."]
    for prefix, (version, digest, snapshot, license_digest) in SOURCES.items():
        package = f"@iconify-json/{prefix}"
        url = f"https://registry.npmjs.org/{package}/-/{prefix}-{version}.tgz"
        # Read JSON directly. Do not install dependencies or run package code.
        with tarfile.open(fetch(url, digest), "r:gz") as archive:
            data = json.load(archive.extractfile("package/icons.json"))
            info = json.load(archive.extractfile("package/info.json"))
        if data["prefix"] != prefix:
            raise ValueError(f"Unexpected prefix in {package}")
        db.executemany("INSERT INTO icons VALUES (?, ?, ?, ?)", rows(data))
        count = len(data["icons"])
        print(f"{package}@{version}: {count}")

        license_url = f"https://cdn.jsdelivr.net/gh/{snapshot}/LICENSE"
        text = fetch(license_url, license_digest).read_text(encoding="utf-8")
        notices.append(
            f'{info["name"]} — {info["author"]["name"]} ({count} icons)\n'
            f'Upstream: {info["author"]["url"]}\n'
            f"Package: {package}@{version}\nSource: {url}\n"
            f'License: {info["license"]["url"]}\nSnapshot: {license_url}\n\n{text.rstrip()}'
        )
    return "\n\n".join(notices) + "\n"


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        database = Path(tmp) / "icons.sqlite"
        notices = Path(tmp) / "THIRD_PARTY_NOTICES.txt"
        with closing(sqlite3.connect(database)) as db, db:
            notices.write_text(populate(db), encoding="utf-8", newline="\n")
        for path in (database, notices):
            path.replace(OUTPUT / path.name)


if __name__ == "__main__":
    main()
