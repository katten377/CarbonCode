const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/common/verdict-marker.js'), 'utf8');
const type = 'carboncode:verdict-marker';
const origin = 'https://codeforces.com';
const sender = (tab = 7, extra = {}) => ({
  id: 'carboncode-fixture', frameId: 0, url: origin + '/contest/42/my',
  origin, tab: { id: tab, incognito: false }, ...extra,
});
function worker(browser, data = {}, clock = { now: 1800000000000 }, faults = {}) {
  let listener, removed;
  const calls = [];
  const area = {
    async get(key) {
      calls.push(['get', key]);
      if (faults.get) throw Error('fixture get');
      return { ...data };
    },
    async set(entries) {
      calls.push(['set', Object.keys(entries)]);
      if (faults.set) throw Error('fixture set');
      Object.assign(data, entries);
    },
    async remove(keys) {
      calls.push(['remove', keys]);
      if (faults.remove) throw Error('fixture remove');
      for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key];
    },
  };
  const api = {
    runtime: { id: 'carboncode-fixture', onMessage: { addListener: (fn) => { listener = fn; } } },
    storage: { session: area },
    tabs: { onRemoved: { addListener: (fn) => { removed = fn; } } },
  };
  vm.runInNewContext(source, {
    [browser === 'firefox' ? 'browser' : 'chrome']: api, URL,
    Date: { now: () => clock.now },
    // Advance the clock for same-tick marks without allowing a real timer.
    setTimeout: (cb) => { clock.now++; queueMicrotask(cb); },
  });
  const send = (msg, from = sender()) => new Promise((resolve) => {
    const accepted = listener(msg, from, (result) => resolve(result.timestamp));
    if (accepted !== true) resolve(null);
  });
  return { data, clock, faults, calls, send, close: (id) => removed(id),
    action: (action, from = sender(), timestamp) => send(
      action === 'consume' ? { type, action, timestamp } : { type, action }, from
    ),
  };
}
for (const browser of ['firefox', 'chromium']) {
  test(browser + ' marker is scoped to the authorized tab and survives worker restart only', async () => {
    const a = worker(browser);
    const stamp = await a.action('mark');
    assert.equal(stamp, a.clock.now);
    assert.deepEqual(a.data, { 'verdict:7': stamp });
    assert.equal(await a.action('read', sender(8)), 0);
    const restarted = worker(browser, a.data, a.clock);
    assert.equal(await restarted.action('read'), stamp);
    const freshSession = worker(browser, {}, a.clock);
    assert.equal(await freshSession.action('read'), 0);
  });
  test(browser + ' rejects wrong origin, identity, subframes, private tabs and forged fields', async () => {
    const a = worker(browser);
    for (const bad of [
      sender(7, { id: 'other' }), sender(7, { frameId: 1 }),
      sender(7, { url: 'http://codeforces.com/x' }),
      sender(7, { url: 'https://codeforces.com.evil.example/x', origin: undefined }),
      sender(7, { url: 'https://codeforces.com:81/x', origin: undefined }),
      sender(7, { url: 'https://www.codeforces.com/x', origin: 'https://evil.example' }),
      sender(7, { url: 'https://evil@codeforces.com/x' }),
      sender(7, { tab: { id: 7, incognito: true } }),
      sender(7, { tab: { id: 7 } }), sender(7, { tab: { id: -1, incognito: false } }),
      sender(7, { tab: { id: '7', incognito: false } }), sender(7, { frameId: undefined }),
    ]) assert.equal(await a.action('mark', bad), null);
    assert.equal(await a.send({ type, action: 'mark', tabId: 7 }), null);
    assert.equal(await a.send({ type, action: 'mark', url: origin }), null);
    assert.equal(await a.send({ type, action: 'consume', timestamp: '123' }), null);
    assert.equal(await a.send({ type, action: 'bad' }), null);
    assert.equal(await a.send({ type: 'other', action: 'mark' }), null);
    assert.deepEqual(a.data, {});
    assert.equal(await a.action('mark', sender(9, {
      url: 'https://www.codeforces.com/contest/42/my', origin: 'https://www.codeforces.com',
      tab: { id: 9, incognito: false },
    })), a.clock.now);
    assert.deepEqual(Object.keys(a.data), ['verdict:9']);
  });
  test(browser + ' queued same-tick marks distinguish a stale consume and clear safely', async () => {
    const a = worker(browser);
    const first = await a.action('mark');
    const [second] = await Promise.all([
      a.action('mark'), a.action('consume', sender(), first),
    ]);
    assert.ok(second > first);
    assert.equal(await a.action('read'), second);
    await a.action('consume', sender(), second);
    assert.equal(await a.action('read'), 0);
    await a.action('mark');
    await a.action('clear');
    assert.deepEqual(a.data, {});
  });
  test(browser + ' expiry, future/corrupt records, and tab-close cleanup leave unrelated keys', async () => {
    const clock = { now: 1800000000000 };
    const a = worker(browser, {
      'verdict:7': clock.now - 120000, 'verdict:8': clock.now + 1,
      'verdict:9': 'fake', untouched: 123,
    }, clock);
    assert.equal(await a.action('read'), 0);
    assert.deepEqual(a.data, { untouched: 123 });
    await a.action('mark');
    await a.action('mark', sender(8));
    a.close(7);
    assert.equal(await a.action('read'), 0);
    assert.ok(await a.action('read', sender(8)));
    clock.now += 120000;
    assert.equal(await a.action('read', sender(8)), 0);
    assert.deepEqual(a.data, { untouched: 123 });
  });
  test(browser + ' storage failures fail closed and the queue recovers', async () => {
    const a = worker(browser, {}, { now: 1800000000000 }, { set: true });
    assert.equal(await a.action('mark'), 0);
    assert.deepEqual(a.data, {});
    a.faults.set = false;
    const stamp = await a.action('mark');
    a.faults.get = true;
    assert.equal(await a.action('read'), 0);
    a.faults.get = false;
    assert.equal(await a.action('read'), stamp);
    a.faults.remove = true;
    assert.equal(await a.action('clear'), 0);
    a.faults.remove = false;
    await a.action('clear');
    assert.deepEqual(a.data, {});
  });
}
