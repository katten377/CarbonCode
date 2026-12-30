"""Packed CSS regression for global native scroll-up and side-bell controls."""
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
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--red',action='store_true')
    parser.add_argument('--red-ordinal',action='store_true')
    args=parser.parse_args()
    template=(ROOT/'tests/global-controls.html').read_text(encoding='utf-8')
    with tempfile.TemporaryDirectory(prefix='carboncode-global-controls-') as name:
        work=Path(name)
        for browser in BROWSERS:
            archive=build(browser,work)
            with ZipFile(archive) as package:
                css=package.read('carboncode.css').decode('utf-8')
            if args.red:
                start=css.index('/* Preserve native global control geometry, hover/visibility and state. */')
                css=css[:start]
            if args.red_ordinal:
                start=css.index("/* Public search result ordinal: the site's fixed blue fails dark contrast. */")
                css=css[:start]
            page=work/f'{browser}.html';page.write_text(template.replace('CSS_LITERAL',json.dumps(css)),encoding='utf-8')
            proc=subprocess.run([browser_path(),'--headless=new','--disable-background-networking','--no-first-run','--disable-gpu',f'--user-data-dir={work/(browser+"-profile")}','--virtual-time-budget=10000','--dump-dom',page.as_uri()],capture_output=True,timeout=45,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
            match=re.search(r'<output>(.*?)</output>',proc.stdout.decode('utf-8',errors='replace'));result=html.unescape(match[1]) if match else '(no output)'
            if args.red:
                assert result.startswith('FAIL 320 dark native glyph hidden only'),result
            elif args.red_ordinal:
                assert result.startswith('FAIL 320 dark search ordinal contrast'),result
            else:
                assert proc.returncode==0 and result=='PASS 425',result+'\n'+proc.stderr.decode(errors='replace')[-600:]
            print(f'{browser}: {result}')

if __name__=='__main__':main()
