const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../src/common', name), 'utf8');
const minute = 60000;

// Run the actual content-script paint function with its real calendar module,
// deterministic wall clock, minimal view, and delayed broker messages.
function fixture() {
  let now = Date.UTC(2030, 0, 1, 12), requests = [];
  class Clock extends Date { static now() { return now; } }
  const element = () => ({ setAttribute(){}, removeAttribute(){}, hasAttribute(){ return true; },
    classList:{toggle(){}} });
  const view = Object.fromEntries(['bar','left','right','time','label','value'].map(k => [k, element()]));
  view.logo = element(); view.logoMode = 'normal';
  const html = {dataset:{}};
  const ctx = vm.createContext({ Date:Clock, ready:true, settingsLoaded:true, view,
    prefs:{theme:'dark',layout:'stock',accent:'amber',countdown:'contest',motivation:false},
    contestData:null, contestPending:false, contestRevision:0, contestNext:0, lastContestPaint:0,
    timer:null, root:()=>html, mobileViewport(){}, winterMode:()=>false, logoFiles:{normal:'brand.png',winter:'brand-winter.png'}, asset:f=>'assets/'+f,
    syncPrivateTimer(){}, location:{pathname:'/contests'}, P:{language:()=> 'en'},
    setTimeout:()=>1, clearTimeout(){}, getContestSchedule:()=>new Promise(resolve => requests.push(resolve)) });
  vm.runInContext(source('calendar.js'), ctx);
  ctx.C = ctx.CarbonCodeCalendar;
  const content = source('content.js'), start=content.indexOf('  function paint()'),
    end=content.indexOf('  // The native winter logo', start);
  assert.ok(start >= 0 && end > start);
  const paint = vm.runInContext(content.slice(start,end)+'\npaint', ctx);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { ctx, paint, view, requests, now:()=>now, setNow:value=>{now=value;}, flush,
    schedule(at=now) { return ctx.C.fromFreshCache({at,items:[{id:7,name:'Round from prior clock',start:at+10*60*minute}]},at); } };
}

test('a late pending response cannot restore the schedule invalidated by clock rollback', async () => {
  const f=fixture(), before=f.now(), old=f.schedule(before);
  f.paint(); assert.equal(f.requests.length,1);
  f.setNow(before-2*minute); f.paint();
  assert.equal(f.view.value.textContent,'Loading…');
  f.requests[0](old); await f.flush();
  assert.equal(f.view.value.textContent,'Loading…');
  assert.equal(f.requests.length,2,'a fresh request must replace the invalidated one');
});

test('while a refresh is pending, an aged tab cache is marked stale after 15 min', async () => {
  const f=fixture(), before=f.now();
  f.paint(); f.requests[0](f.schedule()); await f.flush();
  assert.equal(f.view.label.textContent,'Round from prior clock');
  f.setNow(before+16*minute); f.paint();
  assert.equal(f.requests.length,2);
  assert.match(f.view.label.title,/cached schedule/);
});

test('after sleep beyond the six-hour cache lifetime, a pending refresh never paints expired data', async () => {
  const f=fixture(), before=f.now();
  f.paint(); f.requests[0](f.schedule()); await f.flush();
  f.setNow(before+7*60*minute); f.paint();
  assert.equal(f.requests.length,2);
  assert.equal(f.view.value.textContent,'Loading…');
  assert.equal(f.view.label.textContent,'Next contest');
});

test('age uses the original cache time, not the retry deadline; old fresh replies remain compatible', () => {
  const f=fixture(), at=f.now(), fresh=f.schedule();
  const C=f.ctx.C;
  const stale={...fresh,stale:true,next:at+6*60*minute+5*minute};
  assert.equal(C.ageSchedule(stale,at+6*60*minute-1),stale);
  assert.equal(C.ageSchedule(stale,at+6*60*minute),null);
  assert.equal(C.ageSchedule(fresh,at-1),null);
  const {at:_,...legacy}=fresh;
  assert.equal(C.ageSchedule(legacy,at),legacy);
  assert.equal(C.ageSchedule(legacy,at+15*minute).at,at);
  assert.equal(C.ageSchedule(legacy,at+15*minute).stale,true);
  assert.equal(C.ageSchedule({...legacy,stale:true},at),null);
});


test('a broker timeout preserves the valid stale tab cache without busy looping', async () => {
  const f=fixture(), before=f.now();
  f.paint(); f.requests[0](f.schedule()); await f.flush();
  f.setNow(before+16*minute); f.paint();
  const retry=f.now()+5*minute;
  f.requests[1]({items:[],error:true,next:retry}); await f.flush();
  assert.match(f.view.label.title,/cached schedule/);
  assert.equal(f.ctx.contestData.items[0].id,7);
  assert.equal(f.ctx.contestNext,retry);
  assert.equal(f.requests.length,2);
  f.setNow(retry-1); f.paint(); assert.equal(f.requests.length,2);
  f.setNow(retry); f.paint(); assert.equal(f.requests.length,3);
  f.setNow(before+6*60*minute-1);
  f.requests[2]({items:[],error:true,next:f.now()+5*minute}); await f.flush();
  assert.equal(f.ctx.contestNext,before+6*60*minute);
  f.setNow(before+6*60*minute); f.paint();
  assert.match(f.view.value.textContent,/^Loading/);
  assert.equal(f.requests.length,4);
});

test('a delayed older stale schedule cannot replace a newer stale snapshot', () => {
  const f=fixture(), now=f.now(), C=f.ctx.C;
  const newer=C.ageSchedule(f.schedule(now-20*minute),now);
  const older=C.ageSchedule(f.schedule(now-30*minute),now);
  const next=now+5*minute;
  assert.equal(C.preferSchedule(newer,{...older,next},now).at,newer.at);
  assert.equal(C.preferSchedule(newer,{...older,next},now).next,next);
  assert.equal(C.preferSchedule(older,{...newer,next},now).at,newer.at);
});
