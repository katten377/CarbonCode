"""Packed-browser regression for native Gym star and Colorbox CSS sprites."""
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


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--browser')
    p.add_argument('--repo', type=Path, default=Path(__file__).resolve().parents[1], help=argparse.SUPPRESS)
    p.add_argument('--patch', type=Path, help=argparse.SUPPRESS)
    args=p.parse_args()
    root=args.repo.resolve()
    sys.path.insert(0,str(root/'tests'))
    sys.path.insert(0,str(root/'scripts'))
    from problem_rows import browser_path
    from build import BROWSERS,build
    browser=args.browser or browser_path()
    template=Path(__file__).with_name('technical-icons.html').read_text(encoding='utf-8')
    with tempfile.TemporaryDirectory(prefix='carboncode-technical-icons-') as name:
        work=Path(name)
        for browser_name in BROWSERS:
            archive=build(browser_name,work,root=root)
            with ZipFile(archive) as z:
                css=z.read('carboncode.css').decode('utf-8')
            if args.patch: css+='\n'+args.patch.read_text(encoding='utf-8')
            fixture=work/(browser_name+'.html')
            fixture.write_text(template.replace('CSS_LITERAL',json.dumps(css)),encoding='utf-8')
            proc=subprocess.run([browser,'--headless=new','--disable-background-networking','--no-first-run','--disable-gpu','--no-default-browser-check',f'--user-data-dir={work/browser_name}','--virtual-time-budget=5000','--dump-dom',fixture.as_uri()],capture_output=True,timeout=60,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
            match=re.search(r'<output>(.*?)</output>',proc.stdout.decode('utf-8',errors='replace'))
            status=html.unescape(match[1]) if match else '(no DOM output)'
            if proc.returncode or status!='PASS 438':
                raise RuntimeError(f'{browser_name}: {status}\n'+proc.stderr.decode(errors='replace')[-600:])
            print(browser_name+': '+status)


if __name__=='__main__': main()
