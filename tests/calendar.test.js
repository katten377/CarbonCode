const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const root = path.join(__dirname, '..', 'src', 'common');
function context(lang = 'ru-RU') {
  const ctx = vm.createContext({
    Date,
    AbortController,
    TextDecoder, TextEncoder,
    setTimeout,
    clearTimeout,
    navigator: { language: lang },
  });
  for (const name of ['prefs.js', 'calendar.js'])
    vm.runInContext(fs.readFileSync(path.join(root, name), 'utf8'), ctx);
  return { P: ctx.CarbonCodePrefs, C: ctx.CarbonCodeCalendar };
}
function fixture(C) {
  let now = Date.now(),
    db = {},
    calls = 0,
    fail = false;
  const storage = { get: async (k) => ({ [k]: db[k] }), set: async (o) => Object.assign(db, o) };
  const mk = (id, offset, phase = 'BEFORE') => ({
    id,
    name: 'Round ' + id,
    startTimeSeconds: Math.floor((now + offset) / 1000),
    phase,
  });
  let result = [mk(5, 10000000), mk(2, 1000000), mk(3, -100000), mk(7, 3000000, 'FINISHED')];
  const api = async (url, opt) => {
    calls++;
    assert.equal(url, '/api/contest.list?gym=false');
    assert.equal(opt.credentials, 'omit');
    assert.equal(opt.redirect, 'error');
    if (fail) throw Error('offline');
    return { ok: true, json: async () => ({ status: 'OK', result }) };
  };
  return {
    storage,
    api,
    clock: () => now,
    calls: () => calls,
    advance: (m) => {
      now += m;
    },
    offline: () => {
      fail = true;
    },
    db,
    setResult: (v) => {
      result = v;
    },
    mk,
    source: () => C.create(storage, api, () => now, null),
  };
}
test('defaults, migration, locale, explicit date validation', () => {
  const { P, C } = context();
  assert.equal(P.parse().countdown, 'contest');
  assert.equal(P.language(P.parse()), 'ru');
  assert.equal(P.language(P.parse({ lang: 'en' })), 'en');
  assert.equal(P.parse({ region: false }).countdown, 'off');
  assert.equal(P.parse({ customTitle: 'x'.repeat(100) }).customTitle.length, 80);
  assert.equal(P.parse({ customDate: '2027-02-31T12:30' }).customDate, '');
  assert(Number.isNaN(C.customTime('2027-02-31T12:30')));
  assert(Number.isFinite(C.customTime('2027-01-03T08:30')));
});
test('compact RU/EN countdown', () => {
  const { C } = context();
  const now = Date.now();
  assert.equal(C.format(now + 90000000, now, 'ru'), '1д 1ч');
  assert.equal(C.format(now + 90000000, now, 'en'), '1d 1h');
  assert.equal(C.format(now + 4200000, now, 'ru'), '1ч 10м');
});
test('schedule sorting, deduplication and cache hit', async () => {
  const { C } = context(),
    f = fixture(C),
    source = f.source();
  f.setResult([
    f.mk(5, 10000000),
    f.mk(2, 1000000),
    f.mk(2, 1000000),
    f.mk(3, -100000),
    f.mk(7, 3000000, 'FINISHED'),
  ]);
  const [a, b] = await Promise.all([source.get(), source.get()]);
  assert.equal(f.calls(), 1);
  assert.equal(a.items[0].id, 2);
  assert.equal(b.items[1].id, 5);
  assert.equal(a.items.length, 2);
  await source.get();
  assert.equal(f.calls(), 1);
});
test('cache retry and expiry', async () => {
  const { C } = context(),
    f = fixture(C),
    source = f.source();
  await source.get();
  f.advance(16 * 60000);
  f.offline();
  const a = await source.get();
  assert.equal(f.calls(), 2);
  assert.equal(a.stale, true);
  await source.get();
  assert.equal(f.calls(), 2);
  f.advance(7 * 3600000);
  const b = await source.get();
  assert.equal(b.error, true);
  assert.equal(b.items.length, 0);
});
test('malformed dates / API responses cannot become healthy results', () => {
  const { C } = context(),
    now = Date.now();
  assert.throws(() => C.decode({ status: 'FAILED' }, now));
  assert.equal(C.decode({ status: 'OK', result: [{ phase: 'BEFORE', id: 10, name: 'No date' }] }, now).length, 0);
  assert.throws(() => C.decode({ status: 'OK', result: [{ phase: 'BEFORE', id: 10, name: 'No date', startTimeSeconds: null }] }, now));
  const old = Array.from({ length: 105 }, (_, i) => ({
    phase: 'BEFORE',
    id: i + 1,
    name: 'Past ' + i,
    startTimeSeconds: Math.floor(now / 1000) - 100 - i,
  }));
  old.push({
    phase: 'BEFORE',
    id: 200,
    name: 'Future',
    startTimeSeconds: Math.floor(now / 1000) + 1000,
  });
  assert.equal(C.decode({ status: 'OK', result: old }, now)[0].id, 200);
  assert.throws(() => C.decode({ status: 'OK', result: [] }, now));
  assert.equal(C.decode({ status: 'OK', result: [{phase:'FINISHED'}] }, now).length, 0);
});
test('cache corruption and unavailable lock fall back to API', async () => {
  const { C } = context(),
    f = fixture(C);
  f.db[C.key] = { at: String(f.clock()), items: [] };
  const source = C.create(f.storage, f.api, f.clock, {
    request: async () => {
      throw Error('Unavailable');
    },
  });
  const a = await source.get();
  assert.equal(f.calls(), 1);
  assert.equal(typeof a.next, 'number');
  assert.equal(a.items[0].id, 2);
});
test('failed refresh cannot overwrite the successful schedule', async () => {
  const { C } = context(),
    f = fixture(C);
  const source = f.source();
  await source.get();
  const prior = JSON.stringify(f.db[C.key]);
  f.advance(16 * 60000);
  f.offline();
  await source.get();
  assert.equal(JSON.stringify(f.db[C.key]), prior);
});

test('duplicate ids do not exhaust schedule capacity', () => {
  const { C } = context(),
    now = Date.now(),
    f = fixture(C);
  const rows = [...Array.from({ length: 105 }, () => f.mk(1, 1000000)), f.mk(2, 2000000)];
  const result = C.decode({ status: 'OK', result: rows }, now);
  assert.deepEqual(
    Array.from(result, (c) => c.id),
    [1, 2]
  );
});

test('fresh cache with corrupt entries requires a live refresh', async () => {
  const { C } = context(),
    f = fixture(C);
  f.db[C.key] = { at: f.clock(), items: [{ id: 7, start: 'invalid', name: 'corrupt' }] };
  const a = await f.source().get();
  assert.equal(f.calls(), 1);
  assert.equal(a.stale, false);
  assert.equal(a.items[0].id, 2);
});
test('mixed corrupt cache cannot hide the error when refresh fails', async () => {
  const { C } = context(),
    f = fixture(C);
  f.db[C.key] = {
    at: f.clock(),
    items: [
      { id: 7, start: f.clock() + 60000, name: 'Valid' },
      { id: 8, start: 'invalid', name: 'Corrupt' },
    ],
  };
  f.offline();
  const source = f.source(),
    a = await source.get();
  assert.equal(f.calls(), 1);
  assert.equal(a.stale, false);
  assert.equal(a.error, true);
  assert.equal(a.items.length, 0);
  const b = await source.get();
  assert.equal(f.calls(), 1);
  assert.equal(b.error, true);
});
test('legitimate empty cache remains healthy', async () => {
  const { C } = context(),
    f = fixture(C);
  f.db[C.key] = { at: f.clock(), items: [] };
  const a = await f.source().get();
  assert.equal(f.calls(), 0);
  assert.equal(a.items.length, 0);
  assert.equal(a.stale, false);
  assert.equal(a.error, undefined);
});

test('lock rejects isolated callback Promise after starting refresh', async () => {
  const { C } = context(),
    f = fixture(C);
  const source = C.create(f.storage, f.api, f.clock, {
    request: async (_name, fn) => {
      fn();
      throw Error('Permission denied to access property "then"');
    },
  });
  const result = await source.get();
  assert.equal(f.calls(), 1);
  assert.equal(result.items[0].id, 2);
  assert.equal(result.error, undefined);
  await source.get();
  assert.equal(f.calls(), 1);
});

test('a concurrent failed refresh adopts another tab’s successful cache', async () => {
  const { C } = context();
  const f = fixture(C);
  let count = 0;
  let successWritten;
  const written = new Promise((resolve) => {
    successWritten = resolve;
  });
  const storage = {
    ...f.storage,
    set: async (o) => {
      await f.storage.set(o);
      if (o[C.key]) successWritten();
    },
  };
  const fetcher = async () => {
    if (++count === 1) return f.api('/api/contest.list?gym=false', { credentials: 'omit', redirect: 'error' });
    await written;
    return { ok: false, status: 429 };
  };
  const lock = {
    request: async (_name, fn) => {
      fn();
      throw Error('Permission denied to access property "then"');
    },
  };
  const sources = Array.from({ length: 5 }, () => C.create(storage, fetcher, f.clock, lock));
  const results = await Promise.all(sources.map((source) => source.get()));
  assert.equal(count, 5);
  assert(results.every((r) => !r.error && !r.stale && r.items[0].id === 2));
  assert.equal(f.db.contestCountdownRetryAt, undefined);
  await Promise.all(sources.map((source) => source.get()));
  assert.equal(count, 5);
});

test('fresh cross-tab cache observation is not overwritten by an older pending result', () => {
  const { C } = context();
  const now = Date.now();
  const valid = { at: now, items: [{ id: 8, name: 'New schedule', start: now + 60000 }] };
  const fresh = C.fromFreshCache(valid, now);
  const old = { items: [], stale: false, error: true, next: now + 300000 };
  assert.equal(C.preferSchedule(null, fresh, now), fresh);
  assert.equal(C.preferSchedule(fresh, old, now), fresh);
  assert.equal(C.preferSchedule(fresh, { items: [], stale: true, next: now + 300000 }, now), fresh);
  assert.equal(C.fromFreshCache({ ...valid, at: now - 900001 }, now), null);
  assert.equal(C.fromFreshCache({ ...valid, items: [{ id: 8, start: 'bad' }] }, now), null);
  const aged = C.preferSchedule(fresh, old, now + 900001);
  assert.equal(aged.stale, true);
  assert.equal(aged.items[0].id, 8);
  assert.equal(aged.next, now + 900001 + 300000);
  assert.equal(C.preferSchedule(fresh, old, now + 6 * 3600000), old);
  const later = C.fromFreshCache({ ...valid, at: now + 1000 }, now + 1000);
  assert.equal(C.preferSchedule(fresh, later, now + 1000), later);
});

test('earlier-started slow success cannot displace a newer shared refresh', async () => {
  const { C } = context();
  const f = fixture(C);
  const responses = [];
  const fetcher = () => new Promise((resolve) => responses.push(resolve));
  const lock = {
    request: async (_name, fn) => {
      fn();
      throw Error('Permission denied to access property "then"');
    },
  };
  const makeSource = () => C.create(f.storage, fetcher, f.clock, lock);
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const older = makeSource().get();
  await tick();
  assert.equal(responses.length, 1);
  f.advance(1000);
  const newerStart = f.clock();
  const newer = makeSource().get();
  await tick();
  assert.equal(responses.length, 2);
  f.advance(1000);
  responses[1]({ ok: true, json: async () => ({ status: 'OK', result: [f.mk(9, 600000)] }) });
  const result = await newer;
  assert.equal(result.items[0].id, 9);
  assert.equal(f.db[C.key].at, newerStart);
  const newerCache = JSON.stringify(f.db[C.key]);
  f.advance(1000);
  responses[0]({ ok: true, json: async () => ({ status: 'OK', result: [f.mk(3, 600000)] }) });
  const delayed = await older;
  assert.equal(delayed.items[0].id, 9);
  assert.equal(JSON.stringify(f.db[C.key]), newerCache);
  assert.equal(C.preferSchedule(result, delayed, f.clock()).items[0].id, 9);
  assert.equal(responses.length, 2);
  await makeSource().get();
  assert.equal(responses.length, 2);
});

test('strict history, conflicting dates, optional untimed round and bounded dates', () => {
  const { C } = context(), f = fixture(C), now=f.clock();
  const timed=f.mk(1,600000);
  const untimed={id:2, name:'Unscheduled', phase:'BEFORE'};
  assert.equal(C.decode({status:'OK',result:[timed,untimed]},now).length,1);
  for(const rows of [[{phase:'TYPO'}],[timed,{...timed,startTimeSeconds:timed.startTimeSeconds+1}],
    [timed,{id:1,name:timed.name,phase:'BEFORE'}],[{...timed,startTimeSeconds:253402300800}]]){
    assert.throws(()=>C.decode({status:'OK',result:rows},now));
  }
  const start=Date.UTC(2027,0,1,12,0,30);
  assert.equal(C.nextMinute(start,start-90000), start-60000+15);
});
test('conflicting phases for the same contest ID are rejected in either order', () => {
  const { C } = context(), f = fixture(C), now = f.clock();
  const timed = f.mk(7, 600000);
  const untimed = { id: 7, name: 'Unscheduled', phase: 'BEFORE' };
  for (const phase of ['CODING', 'PENDING_SYSTEM_TEST', 'SYSTEM_TEST', 'FINISHED']) {
    const historical = { id: 7, phase };
    for (const upcoming of [timed, untimed]) {
      assert.throws(() => C.decode({ status: 'OK', result: [upcoming, historical] }, now), /Conflicting contest phase/);
      assert.throws(() => C.decode({ status: 'OK', result: [historical, upcoming] }, now), /Conflicting contest phase/);
    }
  }
  const old = { id: 8, phase: 'FINISHED' };
  assert.throws(() => C.decode({ status: 'OK', result: [old, { id: 8, phase: 'CODING' }] }, now), /Conflicting contest phase/);
  for (const id of [0, -1, '8', 8.5, null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => C.decode({ status: 'OK', result: [{ id, phase: 'FINISHED' }] }, now), /Invalid contest ID/);
  }
  // Historical rows do not need names/dates, identical phase duplicates are harmless,
  // and a legacy anonymous history row cannot conflict with an identifiable round.
  assert.deepEqual(Array.from(C.decode({ status: 'OK', result: [old, old, { phase: 'FINISHED' }, timed] }, now), c => c.id), [7]);
});
test('contradictory contest phases cannot replace the last good cache', async () => {
  const { C } = context(), f = fixture(C), source = f.source();
  await source.get();
  const prior = JSON.stringify(f.db[C.key]);
  f.advance(16 * 60000);
  f.setResult([f.mk(7, 600000), { id: 7, phase: 'FINISHED' }]);
  const result = await source.get();
  assert.equal(result.stale, true);
  assert.equal(JSON.stringify(f.db[C.key]), prior);
});
test('malformed succeeding history cannot replace the last good cache', async()=>{
  const {C}=context(), f=fixture(C); const source=f.source();
  await source.get(); const prior=JSON.stringify(f.db[C.key]);
  f.advance(16*60000); f.setResult([]);
  const result=await source.get();
  assert.equal(result.stale,true); assert.equal(JSON.stringify(f.db[C.key]),prior);
});
test('oversized real response stream is cancelled and never cached',async()=>{
  const {C}=context(), f=fixture(C); let cancelled=false;
  const response={ok:true,status:200,body:{getReader:()=>({
    read:async()=>({done:false,value:new Uint8Array(32*1024*1024+1)}),
    cancel:async()=>{cancelled=true;}, releaseLock() {}
  })}};
  const result=await C.create(f.storage,async()=>response,f.clock,null).get();
  assert.equal(result.error,true); assert.equal(cancelled,true); assert.equal(f.db[C.key],undefined);
});

test('conflicting duplicate cache is not reported as fresh',()=>{
  const {C}=context(),now=Date.now();
  assert.equal(C.fromFreshCache({at:now,items:[{id:1,start:now+60000,name:'Round'},{id:1,start:now+120000,name:'Round'}]},now),null);
});


test('rollback during latest-cache read cannot omit a now-upcoming contest', async () => {
  const { C } = context();
  const f = fixture(C);
  const soon = f.mk(7, -10 * 60000);
  f.setResult([soon]);
  let cacheReads = 0;
  const storage = {
    ...f.storage,
    get: async k => {
      if (k === C.key && ++cacheReads === 2) f.advance(-20 * 60000);
      return f.storage.get(k);
    },
  };
  const source = C.create(storage, f.api, f.clock);
  const result = await source.get();
  assert.equal(result.stale, false);
  assert.equal(result.items[0].id, 7);
  assert.equal(result.at, f.clock());
  assert.equal((await source.get()).items[0].id, 7);
  assert.equal(f.calls(), 1);
});


test('rollback after response does not omit a round that passed during fetch', async () => {
  const { C } = context(), f = fixture(C);
  f.setResult([f.mk(7, 5000)]);
  const delayed = async (url, opts) => {
    const response = await f.api(url, opts);
    f.advance(9000);
    return response;
  };
  const source = C.create(f.storage, delayed, f.clock);
  const first = await source.get();
  assert.equal(first.items.find(c => c.start > f.clock()), undefined);
  f.advance(-7000);
  const next = await source.get();
  assert.equal(next.items.find(c => c.start > f.clock())?.id, 7);
  assert.equal(f.calls(), 1);
});
