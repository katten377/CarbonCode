"""Verify native topic footer can wrap on mobile without clipping its controls."""
import html
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile
from problem_rows import browser_path, BROWSERS, build

HTML=r'''<!doctype html><meta charset="utf-8"><output>WAIT</output><script>
const css=CSS_LITERAL, result=document.querySelector('output');let n=0;
const ok=(b,m)=>{if(!b)throw Error(m);n++};
try{
 for(const width of [320,360,392,480,600,700,701,768,1280]){
  const frame=document.createElement('iframe');frame.width=width;frame.height=700;document.body.append(frame);const d=frame.contentDocument,w=frame.contentWindow;
  d.head.innerHTML=`<style>body{margin:0;padding:10px;font:14px sans-serif}#body{width:100%}.roundbox.meta{position:relative;box-sizing:border-box;border:1px solid gray;height:35px;overflow:auto}.left-meta{float:left;width:112px;min-height:32px}.right-meta{float:right;width:315px;max-width:100%;min-height:28px}.meta ul{display:flex;align-items:center;gap:8px;list-style:none;padding:4px 8px;margin:0;flex-wrap:wrap}.right-meta li{font-size:13px;white-space:nowrap} .meta img{vertical-align:middle}.left-meta a{position:relative;display:inline-block}</style>`;
  const style=d.createElement('style');style.textContent=css;d.head.append(style);
  d.body.innerHTML=`<div id="body"><div class="topic"><div class="roundbox meta"><div class="left-meta"><ul><li><a href="#up" class="topic-vote-up-42"><img width="22" height="22" class="cc-ui-native" alt="Vote up"><svg class="cc-ui-svg" width="22" height="22" aria-hidden="true" style="left:0;top:0"><path d="M4 16L11 5l7 11Z"/></svg></a></li><li>+42</li><li><a href="#down" class="topic-vote-down-42"><img width="22" height="22" class="cc-ui-native" alt="Vote down"><svg class="cc-ui-svg" width="22" height="22" aria-hidden="true" style="left:0;top:0"><path d="M4 5L11 16l7-11Z"/></svg></a></li></ul></div><div class="right-meta"><ul><li><a href="#user">MikeMirzayanov</a></li><li>4 days ago</li><li><a href="#comments">323</a></li></ul></div></div></div><div class="roundbox meta" id="other">Not a topic footer</div></div>`;
  const root=d.documentElement,meta=d.querySelector('.topic>.meta'),right=meta.querySelector('.right-meta'),other=d.getElementById('other'),links=[...meta.querySelectorAll('.left-meta a')],original=meta.outerHTML;
  let clicks=0;for(const a of links)a.addEventListener('click',e=>{e.preventDefault();clicks++});
  const contained=()=>right.getBoundingClientRect().bottom<=meta.getBoundingClientRect().bottom+.5;
  for(const mode of ['dark','light']){
   root.dataset.carboncodeTheme=mode;root.dataset.carboncodeLayout='stock';
   ok(meta.scrollHeight<=meta.clientHeight+1&&meta.scrollWidth<=meta.clientWidth+1,`${width}/${mode}: no footer scrolling (${meta.clientWidth}x${meta.clientHeight} vs ${meta.scrollWidth}x${meta.scrollHeight}; height ${w.getComputedStyle(meta).height})`);
   ok(contained(),`${width}/${mode}: right metadata visible`);
   if(width>700)ok(Math.abs(meta.getBoundingClientRect().height-35)<1,'desktop native height');
   ok(Math.abs(other.getBoundingClientRect().height-35)<1,'unrelated roundbox untouched');
   for(const a of links){const img=a.querySelector('img'),r=img.getBoundingClientRect(),hit=d.elementFromPoint(r.left+r.width/2,r.top+r.height/2);ok(hit?.closest('a')===a,'native clickable hit target preserved');ok(w.getComputedStyle(a.querySelector('svg')).pointerEvents==='none','decoration never intercepts input');a.click();}
   ok(clicks===links.length*(mode==='dark'?1:2),'offline native click handlers preserved');
   ok(meta.outerHTML===original,'metadata DOM unchanged');
  }
  delete root.dataset.carboncodeTheme;
  ok(Math.abs(meta.getBoundingClientRect().height-35)<1,'original height restored');
  ok(meta.outerHTML===original,'original DOM restored');frame.remove();
 }
 result.textContent='PASS '+n;
}catch(e){result.textContent='FAIL '+n+' '+e.message;}
</script>'''


def main():
    with tempfile.TemporaryDirectory(prefix='carboncode-blog-meta-') as name:
        work=Path(name)
        for target in BROWSERS:
            archive=build(target,work)
            with ZipFile(archive) as package:
                css=package.read('carboncode.css').decode('utf-8')
            page=work/(target+'.html');page.write_text(HTML.replace('CSS_LITERAL',json.dumps(css)),encoding='utf-8')
            args=[browser_path(),'--headless=new','--disable-background-networking','--no-first-run','--disable-gpu','--no-default-browser-check',f'--user-data-dir={work/(target+"-profile")}','--dump-dom',page.as_uri()]
            proc=subprocess.run(args,capture_output=True,timeout=45,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
            match=re.search(r'<output>(.*?)</output>',proc.stdout.decode('utf-8',errors='replace'))
            outcome=html.unescape(match[1]) if match else '(no output)'
            if proc.returncode or outcome!='PASS 186':raise RuntimeError(f'{target}: {outcome}\n{proc.stderr.decode(errors="replace")[-600:]}')
            print(f'{target}: {outcome}')

if __name__=='__main__':main()
