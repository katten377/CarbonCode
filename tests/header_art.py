"""Exercise the packed header artwork through actual content.js and CSS."""
import html
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile
from problem_rows import browser_path, BROWSERS, build, ROOT

ASSETS = ('brand.png', 'brand-winter.png', 'training.png', 'chimp.png')
HTML = r'''<!doctype html><meta charset="utf-8"><style>body{margin:0}#body{max-width:1200px;margin:auto}#header{height:104px}#header img{border:0}.lang-chooser{font:16px sans-serif}</style><link rel="stylesheet" href="carboncode.css">
<div id="body"><div id="header"><a href="/"><img id="native" alt="Codeforces" src="assets/brand.png"></a><div class="lang-chooser">RU | EN</div></div><div class="menu-box"><ul><li class="current"><a href="/contests">Contests</a></li></ul></div><div id="page"></div></div><output></output>
<script src="prefs.js"></script><script src="calendar.js"></script><script src="icons.js"></script>
<script>
let settings={theme:'dark',winter:'on',countdown:'off',motivation:true,lang:'ru'}, changed;
window.browser={runtime:{getURL:f=>new URL(f,location.href).href},storage:{local:{get:async()=>({settings})},onChanged:{addListener:fn=>{changed=fn}}}};
const change = patch=>{settings={...settings,...patch};changed({settings:{newValue:settings}},'local')};
</script><script src="content.js"></script><script>
addEventListener('load',async()=>{const out=document.querySelector('output'); let n=0;
try {const ok=(b,m)=>{if(!b)throw Error(m);n++};const img=s=>document.querySelector(s); const named=(s,f)=>img(s)?.src.endsWith('/'+f); const visible=s=>getComputedStyle(img(s)).display!=='none';
await new Promise(r=>setTimeout(r,50));
ok(named('.cc-logo','brand-winter.png'),'winter logo');ok(named('.cc-art-left','training.png'),'training image');ok(named('.cc-art-right','chimp.png'),'chimp image');ok(!visible('#native'),'native hidden');ok(visible('.cc-logo'),'custom visible');ok(img('.cc-logo').closest('a').getAttribute('href')==='/','link preserved');
ok(img('.cc-logo').naturalWidth>0,'winter decoded');ok(img('.cc-art-left').naturalWidth>0,'training decoded');ok(img('.cc-art-right').naturalWidth>0,'chimp decoded');
change({winter:'off'});ok(named('.cc-logo','brand.png'),'normal logo');await new Promise(r=>setTimeout(r,50));ok(img('.cc-logo').naturalWidth>0,'normal decoded');
change({motivation:false});ok(!visible('.cc-art-left')&&!visible('.cc-art-right'),'art hidden');change({motivation:true});ok(visible('.cc-art-left')&&visible('.cc-art-right'),'art restored');
change({theme:'light'});ok(getComputedStyle(img('.cc-logo')).filter==='none','light logo unfiltered');
change({theme:'off'});ok(!img('.cc-logo')&&!img('.cc-prep'),'theme restores DOM');ok(visible('#native')&&img('#native').getAttribute('src')==='assets/brand.png','native logo unchanged');
change({theme:'dark',winter:'auto'});ok(document.querySelectorAll('.cc-logo').length===1,'theme enabled without duplication');ok(!visible('#native'),'native logo hidden once');change({winter:'on'});ok(named('.cc-logo','brand-winter.png'),'winter again');
const width=()=>document.querySelector('#body').getBoundingClientRect().width;
ok(Math.abs(width()-1200)<1,'stock native width');change({layout:'roomy'});ok(Math.abs(width()-1600)<1,'roomy bypasses native max-width');
change({theme:'light'});ok(Math.abs(width()-1600)<1,'roomy light');change({theme:'off'});ok(Math.abs(width()-1200)<1,'off resets native width');
change({theme:'dark',layout:'stock'});ok(Math.abs(width()-1200)<1,'stock again');
// The two native logo cases and all three preferences must be independent.
let fakeNow=Date.parse('2026-12-30T00:00:00+03:00');Date.now=()=>fakeNow;
const winterLogo=()=>named('.cc-logo','brand-winter.png')&&document.documentElement.dataset.carboncodeWinter==='on';
const normalLogo=()=>named('.cc-logo','brand.png')&&!document.documentElement.hasAttribute('data-carboncode-winter');
change({winter:'auto'});ok(normalLogo(),'auto before date range with native nonseasonal logo');
fakeNow=Date.parse('2027-01-03T00:00:00+03:00');change({winter:'auto'});ok(winterLogo(),'auto inside date range');
change({winter:'off'});ok(normalLogo(),'off inside date range');
fakeNow=Date.parse('2027-01-12T00:00:00+03:00');change({winter:'on'});ok(winterLogo(),'always after date range');
change({winter:'auto'});ok(normalLogo(),'auto after date range');
img('#native').src='assets/ny-codeforces-logo-with-telegram.png';change({winter:'auto'});ok(winterLogo(),'auto respects native winter logo outside range');
change({winter:'off'});ok(normalLogo(),'off suppresses native winter logo');
change({theme:'off'});ok(visible('#native')&&img('#native').src.endsWith('ny-codeforces-logo-with-telegram.png'),'original mode restores native winter logo');
out.textContent=`PASS ${n}`;
} catch(e){out.textContent='FAIL '+e.message;}});
</script>'''


def main():
    with tempfile.TemporaryDirectory(prefix='carboncode-header-') as name:
        work=Path(name)
        for target in BROWSERS:
            archive=build(target,work)
            folder=work/target
            folder.mkdir()
            with ZipFile(archive) as package:
                for f in ASSETS:
                    p='assets/'+f
                    assert package.read(p)==(ROOT/'src/common'/p).read_bytes(),p
                package.extractall(folder)
            page=folder/'header-fixture.html'
            page.write_text(HTML,encoding='utf-8')
            args=[browser_path(),'--headless=new','--disable-background-networking','--no-first-run','--disable-gpu','--no-default-browser-check',f'--user-data-dir={work/(target+"-profile")}','--window-size=1920,1080','--virtual-time-budget=3000','--dump-dom',page.as_uri()]
            proc=subprocess.run(args,capture_output=True,timeout=45,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
            result=re.search(r'<output>(.*?)</output>',proc.stdout.decode('utf-8',errors='replace'))
            outcome=html.unescape(result[1]) if result else '(missing output)'
            if proc.returncode or outcome!='PASS 32': raise RuntimeError(f'{target}: {outcome}\n{proc.stderr.decode(errors="replace")[-600:]}')
            print(f'{target}: {outcome}')

if __name__=='__main__': main()
