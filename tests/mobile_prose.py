"""Check responsive author-floated prose and site width in each packed extension, offline."""
import argparse
import html
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from build import BROWSERS, build


def browser_path():
    for name in (os.environ.get("CHROME_BIN"), "google-chrome", "chromium", "chromium-browser", "msedge"):
        if name and shutil.which(name):
            return shutil.which(name)
    for folder in (os.environ.get("PROGRAMFILES(X86)"), os.environ.get("PROGRAMFILES")):
        if folder:
            for relative in ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"):
                binary = Path(folder) / relative
                if binary.is_file():
                    return str(binary)
    raise RuntimeError("Chromium/Chrome/Edge is required; set CHROME_BIN or --browser")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", help="Path to installed Chromium/Chrome/Edge")
    args = parser.parse_args()
    browser = args.browser or browser_path()
    template = (ROOT / "tests/mobile-prose.html").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="carboncode-prose-test-") as directory:
        work = Path(directory)
        for target in BROWSERS:
            archive = build(target, work)
            with ZipFile(archive) as package:
                manifest = json.loads(package.read("manifest.json"))
                styles = manifest["content_scripts"][0]["css"]
                assert styles == ["carboncode.css"], styles
                css = "\n".join(package.read(name).decode("utf-8") for name in styles)
            page = work / f"{target}.html"
            page.write_text(template.replace("CSS_LITERAL", json.dumps(css)), encoding="utf-8")
            proc = subprocess.run(
                [browser, "--headless=new", "--disable-background-networking", "--no-first-run",
                 "--disable-gpu", "--no-default-browser-check", f"--user-data-dir={work / target}",
                 "--dump-dom", page.as_uri()],
                capture_output=True, timeout=45,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
            match = re.search(r"<output>(.*?)</output>", proc.stdout.decode("utf-8", errors="replace"))
            outcome = html.unescape(match[1]) if match else "(no DOM output)"
            if proc.returncode or outcome != "PASS 180":
                raise RuntimeError(f"{target}: {outcome}\n{proc.stderr.decode(errors='replace')[-600:]}")
            print(f"{target}: {outcome}")


if __name__ == "__main__":
    main()
