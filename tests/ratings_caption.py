"""Native rating caption and search hit target from packed CSS on mobile."""
import argparse
import html
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from zipfile import ZipFile

from problem_rows import browser_path, BROWSERS, build, ROOT

WIDTHS = (320, 392, 768, 1280)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser")
    args = parser.parse_args()
    browser = args.browser or browser_path()
    template = (ROOT / "tests/ratings-caption.html").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="carboncode-ratings-caption-") as directory:
        work = Path(directory)
        for target in BROWSERS:
            archive = build(target, work)
            with ZipFile(archive) as package:
                assert json.loads(package.read("manifest.json"))["content_scripts"][0]["css"] == ["carboncode.css"]
                css = package.read("carboncode.css").decode("utf-8")
            frames = []
            for width in WIDTHS:
                frame = template.replace("CSS_LITERAL", json.dumps(css)).replace("WIDTH_LITERAL", str(width))
                frames.append(f'<iframe width="{width}" height="500" style="border:0" srcdoc="{html.escape(frame, quote=True)}"></iframe>')
            wrapper = ('<!doctype html><meta charset="utf-8"><output>WAIT</output>' + "".join(frames)
                + """<script>addEventListener('load',()=>{
                document.querySelector('output').textContent=[...document.querySelectorAll('iframe')].map(f=>f.width+': '+f.contentDocument.querySelector('output').textContent).join('; ');
                });</script>""")
            page = work / f"{target}.html"
            page.write_text(wrapper, encoding="utf-8")
            proc = subprocess.run(
                [browser, "--headless=new", "--disable-background-networking", "--no-first-run",
                 "--disable-gpu", "--no-default-browser-check", f"--user-data-dir={work / target}",
                 "--virtual-time-budget=3000", "--dump-dom", page.as_uri()],
                capture_output=True, timeout=45,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
            match = re.search(r"<output>(.*?)</output>", proc.stdout.decode("utf-8", errors="replace"))
            outcome = html.unescape(match[1]) if match else "(no DOM output)"
            if proc.returncode or outcome != "320: PASS 24; 392: PASS 24; 768: PASS 24; 1280: PASS 24":
                raise RuntimeError(f"{target}: {outcome}\n{proc.stderr.decode(errors='replace')[-600:]}")
            print(f"{target}: {outcome}")


if __name__ == "__main__":
    main()
