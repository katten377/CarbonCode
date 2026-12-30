"""Verify native Codeforces editor styling from both packed extensions, offline."""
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

from problem_rows import browser_path, BROWSERS, build, ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser")
    args = parser.parse_args()
    browser = args.browser or browser_path()
    template = (ROOT / "tests/editor-theme.html").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="carboncode-editor-test-") as directory:
        work = Path(directory)
        for target in BROWSERS:
            archive = build(target, work)
            with ZipFile(archive) as package:
                manifest = json.loads(package.read("manifest.json"))
                scripts = manifest["content_scripts"][0]["js"]
                assert "editor.js" in scripts
                css = package.read("carboncode.css").decode("utf-8")
                editor = package.read("editor.js").decode("utf-8")
            page = work / f"{target}.html"
            page.write_text(template.replace("CSS_LITERAL", json.dumps(css)).replace("EDITOR_LITERAL", editor), encoding="utf-8")
            proc = subprocess.run(
                [browser, "--headless=new", "--disable-background-networking", "--no-first-run",
                 "--disable-gpu", "--no-default-browser-check", f"--user-data-dir={work / target}",
                 "--virtual-time-budget=3000", "--dump-dom", page.as_uri()],
                capture_output=True, timeout=45,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
            match = re.search(r"<output>(.*?)</output>", proc.stdout.decode("utf-8", errors="replace"))
            outcome = html.unescape(match[1]) if match else "(no DOM output)"
            if proc.returncode or outcome != "PASS 37":
                raise RuntimeError(f"{target}: {outcome}\n{proc.stderr.decode(errors='replace')[-600:]}")
            print(f"{target}: {outcome}")


if __name__ == "__main__":
    main()
