"""Verify native language flags in both packed CSS files, never touching country flags."""
import html
import json
import os
import re
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path
from zipfile import ZipFile
from problem_rows import browser_path, BROWSERS, build

# Synthetic 24x24 raster, deliberately not the Codeforces flag assets.
def png():
    def chunk(name, body):
        return struct.pack('>I',len(body))+name+body+struct.pack('>I',zlib.crc32(name+body)&0xffffffff)
    raw=b''.join(b'\0'+bytes([190,10,160,255])*24 for _ in range(24))
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',24,24,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')

HTML=r'''<!doctype html><meta charset="utf-8"><output>WAIT</output><script>
const css=CSS_LITERAL, result=document.querySelector('output'); let n=0;
const ok=(b,m)=>{if(!b)throw Error(m);n++};
try {
 for(const width of [360,1280]){
  const frame=document.createElement('iframe');frame.width=width;frame.height=700;document.body.append(frame);const d=frame.contentDocument,w=frame.contentWindow;
  d.head.innerHTML='<base href="'+location.href+'"><style>body{margin:0}img{width:24px;height:24px}</style>';
  const style=d.createElement('style');style.textContent=css;d.head.append(style);
  d.body.innerHTML=`<div id="body"><div id="header"><div class="lang-chooser"><a href="?locale=en"><img id="headerG" src="./images/flags/24/gb.png" alt="In English" title="In English"></a><a href="?locale=ru"><img id="headerR" src="./images/flags/24/ru.png" alt="По-русски" title="По-русски"></a></div></div><div id="pageContent"><div class="topic"><div class="info">By author <img id="blogG" style="position:relative;top:5px" src="./images/flags/24/gb.png" alt="In English" title="In English"><img id="blogR" style="position:relative;top:5px" src="./images/flags/24/ru.png" alt="По-русски" title="По-русски"><img id="otherLanguage" src="./images/flags/24/de.png" alt="Deutsch"></div><div class="ttypography"><img id="authored" src="./images/flags/24/gb.png"><div class="topic"><div class="info"><img id="authoredNested" src="./images/flags/24/ru.png"></div></div></div></div><div class="datatable"><img id="standingsG" src="./images/flags/24/gb.png"><img id="standingsR" src="./images/flags/24/ru.png"></div></div></div>`;
  const root=d.documentElement,node=id=>d.getElementById(id), styleOf=id=>w.getComputedStyle(node(id)), flags=['headerG','headerR','blogG','blogR'], native=['otherLanguage','authored','authoredNested','standingsG','standingsR'];
  const snapshots=()=>[...flags,...native].map(id=>[id,node(id).getAttribute('src'),node(id).getAttribute('alt'),node(id).getAttribute('title'),node(id).getAttribute('style')]);
  const before=JSON.stringify(snapshots());
  const svg=id=>decodeURIComponent(styleOf(id).content.replace(/^url\(["']?|["']?\)$/g,''));
  for(const mode of ['dark','light'])for(const accent of ['amber','mist','steel','brick','mint']){
   Object.assign(root.dataset,{carboncodeTheme:mode,carboncodeAccent:accent,carboncodeLayout:'stock'});
   for(const id of flags){const s=styleOf(id),r=node(id).getBoundingClientRect(),isHeader=id.startsWith('header'),gb=id.endsWith('G');
    ok(s.content.startsWith('url(')&&svg(id).includes('viewBox="0 0 '+(gb?'60 30':'18 12')+'"'),id+' vector geometry');
    ok(svg(id).includes(gb?'#244276':'#365eaa')&&svg(id).includes('#eeeef0')&&svg(id).includes('#cd4552'),id+' original palette');
    if(gb)ok(svg(id).includes('clip-path="url(#offset)"'),id+' accurate offset Union Jack diagonals');
    ok(Math.abs(r.width-(isHeader?20:24))<1&&Math.abs(r.height-(isHeader?14:24))<1,id+' slot geometry');
    ok(s.objectFit==='contain'&&s.objectPosition==='50% 50%',id+' preserve flag aspect ratio');
    if(!isHeader)ok(s.top==='5px'&&s.paddingTop==='4px'&&s.paddingLeft==='1px',id+' native alignment and padding');
   }
   for(const id of native)ok(styleOf(id).content==='normal',id+' native flag untouched');
   ok(JSON.stringify(snapshots())===before,'src/alt/title/inline style unchanged');
  }
  delete root.dataset.carboncodeTheme;
  for(const id of [...flags,...native]){ok(styleOf(id).content==='normal',id+' original mode restored');const r=node(id).getBoundingClientRect();ok(Math.abs(r.width-24)<1&&Math.abs(r.height-24)<1,id+' original native geometry');}
  ok(JSON.stringify(snapshots())===before,'original DOM exactly preserved');frame.remove();
 }
 result.textContent='PASS '+n;
}catch(e){result.textContent='FAIL '+n+' '+e.message;}
</script>'''


def main():
    with tempfile.TemporaryDirectory(prefix='carboncode-flags-') as name:
        work=Path(name)
        images=work/'images/flags/24';images.mkdir(parents=True)
        for country in ('gb','ru','de'):(images/(country+'.png')).write_bytes(png())
        for target in BROWSERS:
            archive=build(target,work)
            with ZipFile(archive) as package:
                css=package.read('carboncode.css').decode('utf-8')
            page=work/(target+'.html');page.write_text(HTML.replace('CSS_LITERAL',json.dumps(css)),encoding='utf-8')
            args=[browser_path(),'--headless=new','--disable-background-networking','--no-first-run','--disable-gpu','--no-default-browser-check',f'--user-data-dir={work/(target+"-profile")}','--dump-dom',page.as_uri()]
            proc=subprocess.run(args,capture_output=True,timeout=45,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
            match=re.search(r'<output>(.*?)</output>',proc.stdout.decode('utf-8',errors='replace'))
            outcome=html.unescape(match[1]) if match else '(no output)'
            if proc.returncode or outcome!='PASS 558':raise RuntimeError(f'{target}: {outcome}\n{proc.stderr.decode(errors="replace")[-600:]}')
            print(f'{target}: {outcome}')

if __name__=='__main__':main()
