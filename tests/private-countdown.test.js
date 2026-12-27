const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../src/common', name), 'utf8');
const content = source('content.js');
const frameCode = source('custom-countdown.js');
const html = source('custom-countdown.html');
const fixtureDate = new Date(2030, 0, 1, 12, 0).getTime();
const dateString = '2030-01-02T13:00';
const privateTitle = '<img src=x onerror=alert(1)> Private appointment';

function parent() {
  const frameSrc = 'moz-extension://test-origin/custom-countdown.html';
  const view = { label: {textContent:'Public contest'}, value: {textContent:'3h 1m'}, time: {
    replaceChildren(...children) { this.children = children; }
  }};
  view.time.replaceChildren(view.label, view.value);
  const context = {
    view,
    extension: { runtime: {getURL: file => {assert.equal(file, 'custom-countdown.html'); return frameSrc;}} },
    n: (tag, cls) => ({tag, className:cls, style:{}}),
  };
  const start = content.indexOf('  function syncPrivateTimer(');
  const end = content.indexOf('  function structure()', start);
  assert.ok(start >= 0 && end > start);
  const sync = vm.runInNewContext(content.slice(start,end)+'\nsyncPrivateTimer', context);
  return {view, frameSrc, sync};
}

test('parent frame is data-independent, stable and removed upon switching', () => {
  const {view, frameSrc, sync} = parent();
  sync(view,true);
  const frame = view.privateTimer;
  assert.deepEqual(view.time.children, [frame]);
  assert.equal(frame.tag,'iframe');
  assert.equal(frame.src,frameSrc);
  assert.equal(frame.title,'CarbonCode custom countdown');
  assert.equal(frame.referrerPolicy,'no-referrer');
  assert.deepEqual(frame.style,{display:'block',width:'100%',height:'54px',border:'0'});
  sync(view,true);
  assert.equal(view.privateTimer,frame);
  sync(view,false);
  assert.equal(view.privateTimer,null);
  assert.deepEqual(view.time.children,[view.label,view.value]);
  assert.notEqual(view.label.textContent,privateTitle);
  assert.doesNotMatch(content,/prefs\.custom(?:Title|Date)|postMessage\s*\(/);
});

function embedded({ topLevel = false, autoResolve = true } = {}) {
  const elements = Object.fromEntries(['count','label','value','remaining'].map(id=>[id,{
    hidden:id==='count', title:'', textContent:'', classList:{toggle:(key,state)=>{ elements[id][key]=state; }}
  }]));
  const root = {lang:'en',dataset:{}};
  const documentListeners = {};
  const mqListeners = {};
  const document = { documentElement:root, getElementById:id=>elements[id],
    addEventListener:(type,cb)=>{documentListeners[type]=cb;}, hidden:false };
  const mq = {matches:true, addEventListener:(type,cb)=>{mqListeners[type]=cb;}};
  let storageListener, resolve, reject, now = fixtureDate, activeTimer;
  const storageResult = new Promise((a,b)=>{resolve=a; reject=b;});
  const window = {};
  window.top = topLevel ? window : {};
  const clock = class extends Date { static now(){return now;} };
  const ctx=vm.createContext({window,document,matchMedia:()=>mq,navigator:{language:'en-US'}, Date:clock,
    chrome:{storage:{onChanged:{addListener:cb=>{storageListener=cb;}},local:{get:key=>{
      assert.equal(key,'settings');return storageResult;
    }}}},
    setTimeout:(cb,ms)=>{activeTimer={cb,ms};return 1;},clearTimeout:()=>{activeTimer=null;},
    fetch:()=>assert.fail('Private document must not fetch'),postMessage:()=>assert.fail('No private messages')});
  vm.runInContext(source('prefs.js'),ctx); vm.runInContext(source('calendar.js'),ctx);
  vm.runInContext(frameCode,ctx);
  const prefs = {theme:'dark',accent:'mist',countdown:'custom',customTitle:privateTitle,customDate:dateString,lang:'en'};
  if(autoResolve) resolve({settings:prefs});
  const flush=()=>new Promise(r=>setImmediate(r));
  return {elements,root,mq,prefs,resolve,reject,flush,update(settings, area='local'){
    storageListener?.({settings:{newValue:settings}},area);
  }, changeSystem(matches){mq.matches=matches; mqListeners.change?.();},
  setNow(value){now=value;}, tick(){activeTimer?.cb();}, visible(){documentListeners.visibilitychange?.();},
  get timer(){return activeTimer;}, get listening(){return !!storageListener;}};
}

test('iframe reads its own settings, uses literal text/tooltip and correct minute boundary', async () => {
  const f=embedded(); await f.flush();
  assert.equal(f.elements.count.hidden,false);
  assert.equal(f.elements.label.textContent,privateTitle);
  assert.equal(f.elements.label.title,privateTitle);
  assert.equal(f.elements.remaining.textContent,'1d 1h');
  assert.equal(f.elements.value.status,false);
  assert.match(f.elements.value.title,/2030/);
  assert.equal(f.root.dataset.theme,'dark');
  assert.equal(f.root.dataset.accent,'mist');
  assert.equal(f.timer.ms,60015);
  f.setNow(new Date(2030,0,2,12,59,45).getTime()); f.visible();
  assert.equal(f.elements.remaining.textContent,'1m');
  assert.equal(f.timer.ms,15015);
  f.setNow(new Date(2030,0,2,13,0,0,15).getTime()); f.tick();
  assert.equal(f.elements.remaining.textContent,'Reached');
  assert.equal(f.elements.value.status,true);
});

test('invalid date, RU/EN, long titles, system theme, disabled mode', async () => {
  const f=embedded(); await f.flush();
  f.update({...f.prefs,customTitle:'',customDate:'2030-02-31T12:00',lang:'ru',theme:'system'});
  assert.equal(f.elements.label.textContent,'Моё событие');
  assert.equal(f.elements.remaining.textContent,'Укажите дату');
  assert.equal(f.elements.value.title,'');
  assert.equal(f.root.lang,'ru');
  f.changeSystem(false);
  assert.equal(f.root.dataset.theme,'light');
  f.update({...f.prefs,customTitle:'x'.repeat(100),theme:'light',accent:'steel'});
  assert.equal(f.elements.label.textContent.length,80);
  assert.equal(f.root.dataset.accent,'steel');
  f.update({...f.prefs,countdown:'contest'});
  assert.equal(f.elements.count.hidden,true);
  for(const id of ['label','value','remaining']){
    assert.equal(f.elements[id].textContent,''); assert.equal(f.elements[id].title,'');
  }
  assert.equal(f.timer,null);
  f.update({...f.prefs,theme:'off'});
  assert.equal(f.elements.count.hidden,true);
});

test('late read cannot overwrite current settings, rejection and top-level are fail-closed', async () => {
  const f=embedded({autoResolve:false});
  f.update({...f.prefs,customTitle:'New private title'});
  f.resolve({settings:f.prefs}); await f.flush();
  assert.equal(f.elements.label.textContent,'New private title');
  f.update({...f.prefs,customTitle:'ignored'},'sync');
  assert.equal(f.elements.label.textContent,'New private title');
  const bad=embedded({autoResolve:false}); bad.reject(Error('Storage unavailable')); await bad.flush();
  assert.equal(bad.elements.count.hidden,true);
  assert.equal(bad.elements.label.textContent,'');
  const standalone=embedded({topLevel:true}); await standalone.flush();
  assert.equal(standalone.elements.count.hidden,true);
  assert.equal(standalone.listening,false);
});

test('private page CSP, local dependencies and non-content-dependent frame dimensions',()=>{
  assert.match(html,/connect-src 'none'/);
  assert.match(html,/default-src 'none'/);
  assert.deepEqual([...html.matchAll(/<script defer src="([^\"]+)"/g)].map(m=>m[1]),['prefs.js','calendar.js','custom-countdown.js']);
  assert.doesNotMatch(frameCode,/\b(?:fetch|postMessage|XMLHttpRequest|sendMessage|innerHTML)\s*\(/);
  assert.match(html,/<main id="count" hidden>/);
  assert.match(source('custom-countdown.css'),/text-overflow: ellipsis/);
});
