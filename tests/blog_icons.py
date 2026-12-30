"""Exercise the native blog/comment icon watcher with local DOM and no account actions."""
import argparse
import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from build import BROWSERS, build
from mobile_prose import browser_path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", help="Path to installed Chromium/Chrome/Edge")
    args = parser.parse_args()
    browser = args.browser or browser_path()
    template = (ROOT / "tests/blog-icons.html").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="carboncode-blog-icons-") as directory:
        work = Path(directory)
        for target in BROWSERS:
            archive = build(target, work)
            with ZipFile(archive) as package:
                css = package.read("carboncode.css").decode("utf-8")
                icons = package.read("icons.js").decode("utf-8")
            fixture = template.replace("CSS_LITERAL", json.dumps(css)).replace("ICON_LITERAL", json.dumps(icons))
            page = work / f"{target}.html"
            page.write_text(fixture, encoding="utf-8")
            proc = subprocess.run(
                [browser, "--headless=new", "--disable-background-networking", "--no-first-run",
                 "--disable-gpu", "--no-default-browser-check", "--virtual-time-budget=10000",
                 "--run-all-compositor-stages-before-draw", f"--user-data-dir={work / target}",
                 "--dump-dom", page.as_uri()],
                capture_output=True, timeout=60, creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
            match = re.search(r"<output>(.*?)</output>", proc.stdout.decode("utf-8", errors="replace"))
            outcome = html.unescape(match[1]) if match else "(missing DOM output)"
            if proc.returncode or outcome != "PASS 676":
                raise RuntimeError(f"{target}: {outcome}\n{proc.stderr.decode(errors='replace')[-600:]}")
            print(f"{target}: {outcome}")


if __name__ == "__main__":
    main()
