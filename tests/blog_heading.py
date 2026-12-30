"""Exercise native blog-heading contrast and restoration through packed content.js."""
import html
import os
import re
import subprocess
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile
from problem_rows import browser_path, BROWSERS, build

HTML = r'''<!doctype html><meta charset="utf-8"><title>Native blog heading fixture</title>
<link rel="stylesheet" href="/carboncode.css"><style>body{background:white;color:black}</style>
<div id="body"><div id="header"><a href="/"><img alt="Codeforces" src="/assets/brand.png"></a><div class="lang-chooser">RU | EN</div></div><div id="page"><div id="pageContent">
<div style="margin-top:0em;"><div><h3><a id="native" href="/blog/greateric" style="text-decoration:none;color:black !important;">Блог пользователя greateric</a></h3></div></div>
<div><div><h3><a id="foreign" href="https://example.invalid/blog/greateric" style="color:black !important">Foreign</a></h3></div></div>
<div><div><h3><a id="other" href="/blog/other" style="color:black !important">Other blog</a></h3></div></div>
<div class="topic"><div class="ttypography"><h3><a id="authored" href="/blog/greateric" style="color:black !important">Author's deliberate black</a></h3><p style="color:rgb(200,20,20)" id="red">Authored red text</p></div></div>
</div></div></div><output>WAIT</output>
<script src="/prefs.js"></script><script src="/calendar.js"></script><script src="/icons.js"></script>
<script>
let settings={theme:'off',winter:'off',countdown:'off',motivation:false}, changed;
const matchMediaNative=window.matchMedia.bind(window), listeners=new Set();
const system={matches:false,addEventListener:(type,fn)=>{if(type==='change')listeners.add(fn)},removeEventListener:(type,fn)=>listeners.delete(fn)};
window.matchMedia=query=>query==='(prefers-color-scheme: dark)'?system:matchMediaNative(query);
const systemDark=matches=>{system.matches=matches;for(const listener of listeners)listener({matches})};
window.browser={runtime:{getURL:f=>new URL('/'+f,location.href).href},storage:{local:{get:async()=>({settings})},onChanged:{addListener:fn=>{changed=fn}}}};
const change=patch=>{settings={...settings,...patch};changed({settings:{newValue:settings}},'local')};
</script><script src="/content.js"></script><script>
addEventListener('load',async()=>{const out=document.querySelector('output'); let n=0;
try {const ok=(b,m)=>{if(!b)throw Error(m);n++};const node=id=>document.getElementById(id); const native=node('native'),original=native.getAttribute('style');const color=e=>getComputedStyle(e).color;
const unrelated=['foreign','other','authored','red'].map(id=>[node(id),node(id).getAttribute('style')]);const untouched=()=>unrelated.every(([e,style])=>e.getAttribute('style')===style);
const nativeBlack=()=>color(native)==='rgb(0, 0, 0)'&&native.getAttribute('style')===original;
const darkText=()=>color(native)==='rgb(216, 218, 222)'&&native.style.getPropertyPriority('color')==='important';
const isBlog=/^\/blog\/greateric(?:\/page\/\d+)?\/?$/i.test(location.pathname);
await new Promise(r=>setTimeout(r,50));
ok(nativeBlack(),'initial original');change({theme:'dark'});
if(isBlog){
 ok(darkText(),'dark heading color');ok(native.style.textDecoration==='none','native decoration preserved');ok(untouched(),'unrelated colors untouched');
 change({accent:'steel'});ok(darkText(),'dark accent change');change({theme:'light'});ok(nativeBlack(),'light exact restore');
 change({theme:'system'});ok(nativeBlack(),'system light remains native');systemDark(true);ok(darkText(),'system dark');systemDark(false);ok(nativeBlack(),'system light restores exact');systemDark(true);ok(darkText(),'system dark again');change({theme:'off'});ok(nativeBlack(),'original exact restore');
 change({theme:'dark'});ok(darkText(),'re-enable');native.style.setProperty('margin-left','7px');change({theme:'off'});
 ok(color(native)==='rgb(0, 0, 0)'&&native.style.getPropertyPriority('color')==='important','native priority restored after unrelated mutation');ok(native.style.marginLeft==='7px'&&native.style.textDecoration==='none','concurrent unrelated styles preserved');
 change({theme:'dark'});ok(darkText(),'re-enable after unrelated mutation');native.style.setProperty('color','red','important');change({theme:'off'});ok(color(native)==='rgb(255, 0, 0)'&&native.style.marginLeft==='7px','external color preserved');change({theme:'dark'});ok(color(native)==='rgb(255, 0, 0)','nonblack native style untouched');
 change({theme:'off'});native.setAttribute('style',original);change({theme:'dark'});ok(darkText(),'fresh native black recolored');change({theme:'off'});ok(nativeBlack(),'fresh exact restore');ok(untouched(),'all authored/external links untouched');
}else{
 ok(nativeBlack(),'not a blog listing: untouched dark');change({theme:'light'});ok(nativeBlack(),'not listing: light untouched');change({theme:'off'});ok(nativeBlack(),'not listing: original untouched');ok(untouched(),'not listing: links untouched');
}
out.textContent=`PASS ${n}`;
} catch(e){out.textContent='FAIL '+e.message;}});
</script>'''

LATE_HTML = r'''<!doctype html><meta charset="utf-8"><title>Late native blog heading fixture</title>
<link rel="stylesheet" href="/carboncode.css"><style>body{background:white;color:black}</style>
<div id="body"><div id="header"><a href="/"><img alt="Codeforces" src="/assets/brand.png"></a><div class="lang-chooser">RU | EN</div></div><div id="page"></div></div><output>WAIT</output>
<script src="/prefs.js"></script><script src="/calendar.js"></script><script src="/icons.js"></script>
<script>
let settings={theme:'dark',winter:'off',countdown:'off',motivation:false},changed;
window.browser={runtime:{getURL:f=>new URL('/'+f,location.href).href},storage:{local:{get:async()=>({settings})},onChanged:{addListener:fn=>{changed=fn}}}};
const change=patch=>{settings={...settings,...patch};changed({settings:{newValue:settings}},'local')};
</script><script src="/content.js"></script><script>
addEventListener('load',async()=>{const out=document.querySelector('output'); let n=0;
try {const ok=(b,m)=>{if(!b)throw Error(m);n++};const pause=()=>new Promise(r=>setTimeout(r,40));const original='text-decoration:none;color:black !important;';
const markup=`<div id="pageContent"><div><div><h3><a href="/blog/wrusc" style="${original}">Blog user wrusc</a></h3></div></div><div class="topic"><div class="ttypography"><h3><a href="/blog/wrusc" style="color:black !important">Authored</a></h3></div></div></div>`;
const find=()=>document.querySelector('#pageContent > div > div > h3 > a');const color=e=>getComputedStyle(e).color;const dark=e=>color(e)==='rgb(216, 218, 222)'&&e.style.getPropertyPriority('color')==='important';const black=e=>color(e)==='rgb(0, 0, 0)'&&e.getAttribute('style')===original;
await pause();ok(!!document.querySelector('.cc-prep')&&!find(),'structure initialized before native heading');
document.querySelector('#page').innerHTML=markup;await pause();let a=find();ok(dark(a),'late page/header is themed');
a.setAttribute('style',original);await pause();ok(dark(a),'native rewritten black recolored');
a.style.marginLeft='7px';await pause();ok(dark(a)&&a.style.marginLeft==='7px','concurrent unrelated style retained');
a.style.setProperty('color','red','important');await pause();ok(color(a)==='rgb(255, 0, 0)','external nonblack retained');
a.setAttribute('style',original);await pause();ok(dark(a),'fresh native black recolored');
const previous=a,replacement=a.cloneNode(true);replacement.setAttribute('style',original);a.replaceWith(replacement);a=replacement;await pause();ok(dark(a),'replacement is themed');ok(previous.getAttribute('style')===original,'detached previous restored');
a.setAttribute('href','/blog/other');await pause();ok(black(a),'foreign destination restores');a.setAttribute('href','/blog/wrusc');await pause();ok(dark(a),'same-blog destination restored');
change({theme:'light'});ok(black(a),'light exact style restore');const prevLight=a;document.querySelector('#page').innerHTML=markup;await pause();a=find();ok(black(a)&&prevLight.getAttribute('style')===original,'late replacement stays native in light');
change({theme:'dark'});ok(dark(a),'dark after light');change({theme:'off'});ok(black(a),'original exact restore');document.querySelector('#page').innerHTML=markup;await pause();ok(black(find()),'late heading untouched after disable');
ok(document.querySelector('.ttypography a').getAttribute('style')==='color:black !important','authored style untouched');
out.textContent=`PASS ${n}`;
} catch(e){out.textContent='FAIL '+e.message;}});
</script>'''
class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path.lower().startswith(('/blog/', '/profile/')):
            body = (LATE_HTML if 'late=true' in self.path else HTML).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()
    def log_message(self, *_):
        pass


def main():
    with tempfile.TemporaryDirectory(prefix='carboncode-blog-') as name:
        work=Path(name)
        for target in BROWSERS:
            archive=build(target,work)
            folder=work/target
            folder.mkdir()
            with ZipFile(archive) as package:
                package.extractall(folder)
            server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=str(folder)))
            worker=threading.Thread(target=server.serve_forever,daemon=True)
            worker.start()
            total=0
            try:
                for i,(path,count) in enumerate([('/blog/greateric?locale=ru',20),('/blog/Greateric/page/2?locale=en',20),('/blog/entry/123',5),('/profile/greateric',5),('/blog/wrusc?late=true',16)]):
                    url=f'http://127.0.0.1:{server.server_port}'+path
                    args=[browser_path(),'--headless=new','--disable-background-networking','--no-first-run','--disable-gpu','--no-default-browser-check',f'--user-data-dir={work/(target+str(i)+"-profile")}','--virtual-time-budget=3000','--dump-dom',url]
                    proc=subprocess.run(args,capture_output=True,timeout=45,creationflags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0)
                    result=re.search(r'<output>(.*?)</output>',proc.stdout.decode('utf-8',errors='replace'))
                    outcome=html.unescape(result[1]) if result else '(missing output)'
                    if proc.returncode or outcome!=f'PASS {count}':
                        raise RuntimeError(f'{target} {path}: {outcome}\n{proc.stderr.decode(errors="replace")[-600:]}')
                    total+=count
                print(f'{target}: PASS {total}')
            finally:
                server.shutdown()
                server.server_close()
                worker.join()

if __name__=='__main__': main()
