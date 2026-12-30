"""Exercise actual packaged content code against a synthetic native Codeforces DOM."""
import argparse
import html
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile
from problem_rows import browser_path, BROWSERS, build, ROOT


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--red', action='store_true', help='omit fallback: regression must fail')
    args = parser.parse_args()
    template = (ROOT / 'tests/submission-progress.html').read_text(encoding='utf-8')
    with tempfile.TemporaryDirectory(prefix='carboncode-progress-') as name:
        work = Path(name)
        for browser in BROWSERS:
            archive = build(browser, work)
            folder = work / browser
            folder.mkdir()
            with ZipFile(archive) as package:
                package.extractall(folder)
                manifest = json.loads(package.read('manifest.json'))
                assert 'submission-progress.js' in manifest['content_scripts'][0]['js']
                src = '' if args.red else package.read('submission-progress.js').decode('utf-8')
            page = folder / 'submission-fixture.html'
            page.write_text(template.replace('SOURCE_LITERAL', json.dumps(src)), encoding='utf-8')
            proc = subprocess.run([browser_path(), '--headless=new', '--disable-background-networking', '--no-first-run',
                '--disable-gpu', '--no-default-browser-check', f'--user-data-dir={work/(browser+"-profile")}',
                '--virtual-time-budget=50000', '--dump-dom', page.as_uri()], capture_output=True, timeout=60,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
            match = re.search(r'<output>(.*?)</output>', proc.stdout.decode('utf-8', errors='replace'))
            result = html.unescape(match[1]) if match else '(no output)'
            if args.red:
                if not result.startswith('FAIL first stale own pending call'):
                    raise RuntimeError(f'{browser}: invalid red control: {result}')
            elif proc.returncode or result != 'PASS 42':
                raise RuntimeError(f'{browser}: {result}\n{proc.stderr.decode(errors="replace")[-600:]}')
            print(f'{browser}: {result}')


if __name__ == '__main__':
    main()
