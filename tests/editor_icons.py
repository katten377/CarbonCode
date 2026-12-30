"""Verify editor icon masks and native behavior from each packed extension."""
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

WIDTHS = (392, 1280)
START = "/* Native Codeforces editor controls: crisp vector masks in existing slots."
END = "/* End native editor vector controls. */"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser")
    args = parser.parse_args()
    browser = args.browser or browser_path()
    template = (ROOT / "tests/editor-icons.html").read_text(encoding="utf-8")
    mapping = (ROOT / "tests/editor-mapping.json").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="carboncode-native-editor-icons-") as directory:
        work = Path(directory)
        for target in BROWSERS:
            archive = build(target, work)
            with ZipFile(archive) as package:
                manifest = json.loads(package.read("manifest.json"))
                assert manifest["content_scripts"][0]["css"] == ["carboncode.css"]
                packed = package.read("carboncode.css").decode("utf-8")
            # Compare the native slots against the exact same packaged CSS with
            # only this marker-delimited group removed. Never duplicate the patch.
            assert packed.count(START) == packed.count(END) == 1
            start = packed.index(START)
            end = packed.index(END) + len(END)
            assert end > start
            before = packed[:start] + packed[end:]
            frames = []
            for width in WIDTHS:
                frame = (template.replace("BASE_LITERAL", json.dumps(before))
                         .replace("PACKED_LITERAL", json.dumps(packed))
                         .replace("MAPPING_LITERAL", mapping)
                         .replace("VIEWPORT_LITERAL", str(width)))
                frames.append(f'<iframe width="{width}" height="900" style="border:0" srcdoc="{html.escape(frame, quote=True)}"></iframe>')
            wrapper = ('<!doctype html><meta charset="utf-8"><output>WAIT</output>' + "".join(frames)
                       + """<script>addEventListener('load',()=>{
 const results=[...document.querySelectorAll('iframe')].map(f=>f.width+': '+f.contentDocument.querySelector('output').textContent);
 document.querySelector('output').textContent=results.join('; ');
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
            if proc.returncode or outcome != "392: PASS 1156; 1280: PASS 1156":
                raise RuntimeError(f"{target}: {outcome}\n{proc.stderr.decode(errors='replace')[-600:]}")
            print(f"{target}: {outcome}")


if __name__ == "__main__":
    main()
