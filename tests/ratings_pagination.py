"""Regression: rating range links, mobile width and semantic delta contrast."""
import argparse
import html
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from catalog_mobile import browser_path

ROOT = Path(__file__).resolve().parents[1]

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser")
    parser.add_argument("--css", type=Path, default=ROOT / "src/common/carboncode.css")
    args = parser.parse_args()
    browser = args.browser or browser_path()
    template = (ROOT / "tests/ratings-pagination.html").read_text(encoding="utf-8")
    css = args.css.read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="carboncode-ratings-") as directory:
        work = Path(directory)
        page = work / "fixture.html"
        page.write_text(template.replace("CSS_LITERAL", json.dumps(css)), encoding="utf-8")
        proc = subprocess.run(
            [browser, "--headless=new", "--disable-background-networking", "--no-first-run",
             "--disable-gpu", "--no-default-browser-check", f"--user-data-dir={work / 'profile'}",
             "--dump-dom", page.as_uri()],
            capture_output=True, timeout=45,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        match = re.search(r"<output>(.*?)</output>", proc.stdout.decode("utf-8", errors="replace"))
        outcome = html.unescape(match[1]) if match else "(no DOM output)"
        print(outcome)
        if proc.returncode or outcome != "PASS 198":
            raise RuntimeError(f"{outcome}\n{proc.stderr.decode(errors='replace')[-600:]}")

if __name__ == "__main__":
    main()
