const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');

const source = (browser) =>
  fs.readFileSync(path.join(__dirname, '..', 'src', 'common', 'verdict.js'), 'utf8');
const marker = 'verdict:42';
function cell(text = 'Accepted', title = null) {
  const attributes = new Map(),
    classes = new Set();
  if (title !== null) attributes.set('title', title);
  return {
    textContent: text,
    dataset: {},
    classList: {
      contains: (k) => classes.has(k),
      add: (k) => classes.add(k),
      remove: (k) => classes.delete(k),
    },
    hasAttribute: (k) => attributes.has(k),
    getAttribute: (k) => attributes.get(k) ?? null,
    removeAttribute: (k) => attributes.delete(k),
    get title() {
      return this.getAttribute('title');
    },
    set title(v) {
      attributes.set('title', v);
    },
  };
}
function row(c) {
  return {
    querySelector: (s) => (s.startsWith('td.status-verdict-cell') ? c : null),
    querySelectorAll: () => [],
    getAttribute: () => null,
  };
}
async function fixture(browser, theme = 'off', celebrate = true, ownPage = false, options = {}) {
  const rows = [],
    observers = [],
    listeners = {},
    frames = [],
    timers = [],
    session = new Map([[marker, options.timestamp ?? 123]]),
    messages = [],
    markerTimers = new Set(),
    deferredReads = [];
  let websiteReads = 0;
  let onChanged;
  const page = {},
    doc = {
      querySelector: (s) => (s === '#page' ? page : null),
      querySelectorAll: (s) => (s.startsWith('tr[') ? rows : []),
      addEventListener: (name, fn) => {
        listeners[name] = fn;
      },
      readyState: 'complete',
      documentElement: { hasAttribute: () => theme !== 'off' },
      hidden: false,
      createElement: () => ({
        style: { setProperty() {} }, setAttribute() {}, append() {}, remove() {},
      }),
    };
  class MutationObserver {
    constructor(cb) {
      this.cb = cb;
    }
    observe(target, options) {
      observers.push({ target, options, cb: this.cb, instance: this });
    }
    disconnect() {for(let i=observers.length-1;i>=0;i--)if(observers[i].instance===this)observers.splice(i,1);}
  }
  class HTMLFormElement {
    action = 'https://codeforces.com/contest/42/submit';
    querySelector() {
      return {};
    }
  }
  const api = {
    runtime: {
      sendMessage(message) {
        messages.push({ ...message });
        assert.equal(message.type, 'carboncode:verdict-marker');
        if (message.action === 'mark') {
          const stamp = Date.now();
          session.set(marker, stamp);
          return Promise.resolve({ timestamp: stamp });
        }
        if (message.action === 'read') {
          if (options.deferRead) return new Promise((resolve) => deferredReads.push(resolve));
          return Promise.resolve({ timestamp: session.get(marker) || 0 });
        }
        if (message.action === 'clear' ||
            (message.action === 'consume' && session.get(marker) === message.timestamp))
          session.delete(marker);
        return Promise.resolve({ timestamp: 0 });
      },
    },
    storage: {
      local: { get: async () => ({ settings: { theme, celebrate } }) },
      onChanged: {
        addListener: (cb) => {
          onChanged = cb;
        },
      },
    },
  };
  const ctx = vm.createContext({
    [browser === 'firefox' ? 'browser' : 'chrome']: api,
    CarbonCodePrefs: { key: 'settings', parse: (v) => v, validStored: () => true },
    MutationObserver,
    HTMLFormElement,
    URL,
    document: doc,
    location: {
      href: 'https://codeforces.com/contest/42/status',
      pathname: ownPage ? '/contest/42/my' : '/contest/42/status',
    },
    window: {
      requestAnimationFrame: (cb) => {
        frames.push(cb);
      },
    },
    matchMedia: () => ({ matches: false }),
    setTimeout: (cb, delay) => {
      if (delay === 1500) markerTimers.add(cb);
      else timers.push(cb);
      return cb;
    },
    clearTimeout: (cb) => { markerTimers.delete(cb); },
    sessionStorage: {
      getItem() { websiteReads++; throw Error('website storage access'); },
      setItem() { websiteReads++; throw Error('website storage access'); },
      removeItem() { websiteReads++; throw Error('website storage access'); },
    },
  });
  vm.runInContext(source(browser), ctx);
  await new Promise((resolve) => setImmediate(resolve));
  function flush() {
    while (frames.length) frames.shift()();
  }
  function mutate(type, attributeName) {
    for (const o of observers.filter((o) => o.target === page)) {
      if (
        o.options[type] &&
        (type !== 'attributes' || o.options.attributeFilter.includes(attributeName))
      )
        o.cb([]);
    }
    flush();
  }
  return {
    rows,
    session,
    messages,
    flush,
    websiteStorageReads: () => websiteReads,
    async settle() { await new Promise((resolve) => setImmediate(resolve)); flush(); },
    async resolveRead(stamp) {
      assert.ok(deferredReads.length); deferredReads.shift()({ timestamp: stamp });
      await new Promise((resolve) => setImmediate(resolve)); flush();
    },
    async expireMarker() {
      for (const cb of [...markerTimers]) cb();
      await new Promise((resolve) => setImmediate(resolve)); flush();
    },
    mutate,
    timers,
    update: (nextTheme, nextCelebration = true) => {
      theme = nextTheme;
      onChanged({ settings: { newValue: { theme, celebrate: nextCelebration } } }, 'local');
      flush();
    },
    submit: (trusted = true, action) => {
      const target = new HTMLFormElement(); if (action) target.action = action;
      listeners.submit({ target, isTrusted: trusted });
    },
  };
}
for (const browser of ['firefox', 'chromium']) {
  test(
    browser + ' initial off leaves cells native and clears marker; turning on adds and restores',
    async () => {
      const f = await fixture(browser, 'off');
      const c = cell(),
        native = cell('Wrong answer', 'Codeforces native title');
      f.rows.push(row(c), row(native));
      f.flush();
      assert.equal(c.title, null);
      assert.equal(c.classList.contains('cc-verdict-cell'), false);
      assert.equal(c.dataset.ccTooltip, undefined);
      assert.equal(f.session.has(marker), false);
      f.submit();
      assert.equal(f.session.has(marker), false);
      f.update('dark');
      assert.equal(c.title, 'Accepted');
      assert.equal(c.dataset.ccTooltip, 'on');
      assert.equal(native.title, 'Codeforces native title');
      assert.equal(c.classList.contains('cc-verdict-cell'), true);
      f.submit();
      assert(f.session.has(marker));
      f.update('off');
      assert.equal(c.title, null);
      assert.equal(c.dataset.ccTooltip, undefined);
      assert.equal(native.title, 'Codeforces native title');
      assert.equal(c.classList.contains('cc-verdict-cell'), false);
      assert.equal(native.classList.contains('cc-verdict-cell'), false);
      assert.equal(f.session.has(marker), false);
    }
  );
  test(browser + ' text-only mutations refresh title, no animation needed', async () => {
    const f = await fixture(browser, 'dark', false),
      c = cell('Testing');
    f.rows.push(row(c));
    f.flush();
    assert.equal(c.title, 'Testing');
    assert.equal(c.classList.contains('cc-verdict-cell'), true);
    f.submit();
    assert.equal(f.session.has(marker), false);
    c.textContent = 'Accepted';
    f.mutate('characterData');
    assert.equal(c.title, 'Accepted');
    c.textContent = 'Wrong answer';
    f.mutate('attributes', 'data-verdict');
    assert.equal(c.title, 'Wrong answer');
    c.textContent = 'Time limit exceeded';
    f.mutate('attributes', 'submissionverdict');
    assert.equal(c.title, 'Time limit exceeded');
  });
  test(browser + ' normal testing to wrong-answer animation is preserved', async () => {
    const f = await fixture(browser, 'dark', true, true),
      c = cell('Testing'),
      verdict = cell('Testing');
    const base = row(c);
    let testing = true;
    f.rows.push({
      ...base,
      getAttribute: (k) => (k === 'data-submission-id' ? '123' : null),
      querySelector: (s) => {
        if (s === '.verdict-testing,.verdict-running' && testing) return verdict;
        if (s === '.verdict-rejected,.verdict-wrong-answer' && !testing) return verdict;
        return base.querySelector(s);
      },
    });
    f.flush();
    assert.equal(verdict.classList.contains('cf-carboncode-v-testing'), true);
    testing = false;
    verdict.textContent = c.textContent = 'Wrong answer';
    f.mutate('characterData');
    assert.equal(verdict.classList.contains('cf-carboncode-v-testing'), false);
    assert.equal(verdict.classList.contains('cf-carboncode-shake'), true);
    assert.equal(f.timers.length, 1);
    f.timers.shift()();
    assert.equal(verdict.classList.contains('cf-carboncode-shake'), false);
    f.mutate('childList');
    assert.equal(f.timers.length, 0);
  });
  test(browser + ' rejudged verdict animates per pending cycle, never on duplicate final', async () => {
    const f = await fixture(browser, 'dark', true, true),
      c = cell('Accepted'), verdict = cell('Accepted');
    const base = row(c);
    let status = 'ac';
    f.rows.push({
      ...base,
      getAttribute: (k) => (k === 'data-submission-id' ? '123' : null),
      querySelector: (s) => {
        if (s === '.verdict-accepted' && status === 'ac') return verdict;
        if (s === '.verdict-testing,.verdict-running' && status === 'testing') return verdict;
        if (s === '.verdict-rejected,.verdict-wrong-answer' && status === 'wa') return verdict;
        return base.querySelector(s);
      },
    });
    f.flush();
    assert.equal(f.timers.length, 0);
    for (let i = 0; i < 2; i++) {
      status = 'testing';
      verdict.textContent = c.textContent = 'Testing';
      f.mutate('characterData');
      assert.equal(verdict.classList.contains('cf-carboncode-v-testing'), true);
      f.mutate('childList');
      assert.equal(f.timers.length, 0);
      status = 'wa';
      verdict.textContent = c.textContent = 'Wrong answer';
      f.mutate('characterData');
      assert.equal(verdict.classList.contains('cf-carboncode-v-testing'), false);
      assert.equal(verdict.classList.contains('cf-carboncode-shake'), true);
      assert.equal(f.timers.length, 1);
      f.mutate('childList');
      assert.equal(f.timers.length, 1);
      f.timers.shift()();
      assert.equal(verdict.classList.contains('cf-carboncode-shake'), false);
      f.mutate('attributes', 'data-verdict');
      assert.equal(f.timers.length, 0);
      assert.equal(verdict.classList.contains('cf-carboncode-shake'), false);
    }
  });
  test(
    browser + ' preserves independent native title update and releases detached cell',
    async () => {
      const f = await fixture(browser, 'light'),
        c = cell();
      f.rows.push(row(c));
      f.flush();
      c.title = 'Codeforces independently assigned title';
      f.mutate('childList');
      assert.equal(c.title, 'Codeforces independently assigned title');
      assert.equal(c.dataset.ccTooltip, undefined);
      f.rows.length = 0;
      f.mutate('childList');
      assert.equal(c.classList.contains('cc-verdict-cell'), false);
      assert.equal(c.title, 'Codeforces independently assigned title');
    }
  );
}

// Instant verdicts remain eligible until the once-per-document read settles.
for (const browser of ['firefox', 'chromium']) {
  function wrongRow(id, stamp) {
    const c = cell('Wrong answer'), verdict = cell('Wrong answer');
    const base = row(c);
    return {
      c, verdict,
      row: {
        ...base,
        getAttribute: (k) => (k === 'data-submission-id' ? String(id) : null),
        querySelector: (s) => {
          if (s === '.verdict-rejected,.verdict-wrong-answer') return verdict;
          if (s === '[data-epoch],[data-timestamp],time[datetime],.format-time')
            return { getAttribute: (k) => k === 'data-epoch' ? String(stamp) : null };
          return base.querySelector(s);
        },
      },
    };
  }
  test(browser + ' delayed private marker allows only one instant final and consumes matching timestamp', async () => {
    const stamp = Date.now() - 1000;
    const f = await fixture(browser, 'dark', true, true, { timestamp: stamp, deferRead: true });
    const first = wrongRow(123, stamp), second = wrongRow(124, stamp);
    f.rows.push(first.row, second.row);
    f.flush();
    assert.equal(first.c.title, 'Wrong answer');
    assert.equal(first.verdict.classList.contains('cf-carboncode-shake'), false);
    await f.resolveRead(stamp);
    assert.equal(first.verdict.classList.contains('cf-carboncode-shake'), false);
    assert.equal(second.verdict.classList.contains('cf-carboncode-shake'), true);
    assert.equal(f.messages.filter((m) => m.action === 'consume').length, 1);
    assert.equal(f.messages.find((m) => m.action === 'consume').timestamp, stamp);
    assert.equal(f.session.has(marker), false);
    f.mutate('childList');
    assert.equal(f.timers.length, 1);
  });
  test(browser + ' disable during marker read or timeout cannot revive instant animation', async () => {
    for (const disable of [true, false]) {
      const stamp = Date.now() - 1000;
      const f = await fixture(browser, 'dark', true, true, { timestamp: stamp, deferRead: true });
      const entry = wrongRow(123, stamp);
      f.rows.push(entry.row);
      f.flush();
      if (disable) f.update('off');
      else await f.expireMarker();
      await f.resolveRead(stamp);
      assert.equal(entry.verdict.classList.contains('cf-carboncode-shake'), false);
      assert.equal(f.timers.length, 0);
    }
  });
  test(browser + ' newer mark wins over delayed read and untrusted or external submit is ignored', async () => {
    const old = Date.now() - 300000;
    const f = await fixture(browser, 'dark', true, true, { timestamp: old, deferRead: true });
    f.submit(false);
    f.submit(true, 'https://other.example/contest/42/submit');
    assert.equal(f.messages.filter((m) => m.action === 'mark').length, 0);
    f.submit();
    await f.settle();
    const stamp = f.session.get(marker);
    assert.ok(stamp > old);
    const entry = wrongRow(123, stamp);
    f.rows.push(entry.row);
    await f.resolveRead(old);
    f.mutate('childList');
    assert.equal(entry.verdict.classList.contains('cf-carboncode-shake'), true);
    assert.equal(f.websiteStorageReads(), 0);
  });
  test(browser + ' delayed valid marker celebrates one instant accepted verdict without website storage', async () => {
    const stamp = Date.now() - 1000;
    const f = await fixture(browser, 'dark', true, true, { timestamp: stamp, deferRead: true });
    const c = cell('Accepted'), verdict = cell('Accepted'), base = row(c);
    verdict.closest = () => c;
    verdict.append = () => {};
    f.rows.push({
      ...base,
      getAttribute: (k) => k === 'data-submission-id' ? '123' : null,
      querySelector: (s) => {
        if (s === '.verdict-accepted') return verdict;
        if (s === '[data-epoch],[data-timestamp],time[datetime],.format-time')
          return { getAttribute: (k) => k === 'data-epoch' ? String(stamp) : null };
        return base.querySelector(s);
      },
    });
    f.flush();
    assert.equal(verdict.classList.contains('cf-carboncode-celebrate'), false);
    await f.resolveRead(stamp);
    assert.equal(verdict.classList.contains('cf-carboncode-celebrate'), true);
    assert.equal(c.classList.contains('cc-ac-flash'), true);
    assert.equal(f.websiteStorageReads(), 0);
    f.timers.shift()();
    assert.equal(verdict.classList.contains('cf-carboncode-celebrate'), false);
    assert.equal(c.classList.contains('cc-ac-flash'), false);
    f.mutate('childList');
    assert.equal(f.timers.length, 0);
  });
}

