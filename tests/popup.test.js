const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const root = path.join(__dirname, '..', 'src', 'common');
const source = (name) => fs.readFileSync(path.join(root, name), 'utf8');

async function fixture(initial = {}, browserName = 'browser', options = {}) {
  const controls = [
    'theme',
    'layout',
    'accent',
    'winter',
    'lang',
    'countdown',
    'customTitle',
    'customDate',
    'motivation',
    'celebrate',
  ].map((name) => ({
    name,
    type: ['motivation', 'celebrate'].includes(name)
      ? 'checkbox'
      : name === 'customTitle'
        ? 'text'
        : name === 'customDate'
          ? 'datetime-local'
          : 'select',
    value: '',
    checked: false,
    disabled: false,
  }));
  const control = (name) => controls.find((c) => c.name === name);
  const feedback = { hidden: true, textContent: '' },
    custom = { hidden: true },
    callbacks = {};
  const document = {
    documentElement: { lang: 'ru' },
    querySelectorAll: (s) => (s === 'input,select' ? controls : []),
    querySelector: (s) =>
      s === '#feedback' ? feedback : s === '#custom' ? custom : control('customTitle'),
    addEventListener: (name, fn) => {
      callbacks[name] = fn;
    },
  };
  let saved = structuredClone(initial),
    failNext = 0,
    setCount = 0,
    listener,
    delayNext = false,
    delayRead = !!options.holdInitialRead,
    failReads = options.failInitialRead ? 1 : 0,
    releaseRead,
    release;
  const storage = {
    local: {
      get: async () => {
        if (failReads > 0) {
          failReads--;
          throw Error('Storage read failed');
        }
        const snapshot = structuredClone(saved);
        if (delayRead) {
          delayRead = false;
          await new Promise((resolve) => {
            releaseRead = resolve;
          });
        }
        return { settings: snapshot };
      },
      set: async (o) => {
        setCount++;
        if (delayNext) {
          delayNext = false;
          await new Promise((resolve) => {
            release = resolve;
          });
        }
        if (failNext > 0) {
          failNext--;
          throw Error('Storage write failed');
        }
        saved = structuredClone(o.settings);
        listener({ settings: { newValue: structuredClone(saved) } }, 'local');
      },
    },
    onChanged: {
      addListener: (fn) => {
        listener = fn;
      },
    },
  };
  const popupURL = 'moz-extension://settings-test/popup.html';
  let brokerListener;
  const sender = { id: 'settings-test', url: popupURL };
  const brokerRuntime = { id: sender.id, getURL: () => popupURL,
    onMessage: { addListener: fn => { brokerListener = fn; } } };
  const broker = vm.createContext({ [browserName]: { storage, runtime: brokerRuntime } });
  for (const name of ['prefs.js', 'settings-background.js']) vm.runInContext(source(name), broker);
  const dispatch = (message, reply) => {
    if (!brokerListener(message, sender, reply)) reply(undefined);
  };
  const runtime = browserName === 'browser' ? {
    sendMessage: message => new Promise(resolve => dispatch(message, resolve))
  } : {
    sendMessage: (message, reply) => dispatch(message, reply)
  };
  const ctx = vm.createContext({
    document,
    [browserName]: { storage, runtime },
    navigator: { language: 'en-US' },
  });
  for (const name of ['prefs.js', 'popup.js']) vm.runInContext(source(name), ctx);
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  await flush();
  function edit(name, value, type = 'change') {
    const target = control(name);
    if (target.type === 'checkbox') target.checked = value;
    else target.value = value;
    callbacks[type]({ type, target });
  }
  return {
    control,
    feedback,
    custom,
    document,
    edit,
    flush,
    hold: () => {
      delayNext = true;
    },
    release: () => release(),
    holdRead: () => {
      delayRead = true;
    },
    releaseRead: () => releaseRead(),
    failRead: () => {
      failReads++;
    },
    saved: () => saved,
    sets: () => setCount,
    fail: () => {
      failNext++;
    },
    external: (patch) => {
      saved = { ...saved, ...patch };
      listener({ settings: { newValue: structuredClone(saved) } }, 'local');
    },
  };
}

for (const browserName of ['browser', 'chrome']) {
  test(`${browserName}: failed save rolls back and permits direct retry`, async () => {
    const f = await fixture({}, browserName);
    f.fail();
    f.edit('theme', 'light');
    await f.flush();
    assert.equal(f.control('theme').value, 'dark');
    assert.equal(f.feedback.hidden, false);
    assert.equal(f.sets(), 1);
    f.edit('theme', 'light');
    await f.flush();
    assert.equal(f.saved().theme, 'light');
    assert.equal(f.control('theme').value, 'light');
    assert.equal(f.feedback.hidden, true);
    assert.equal(f.sets(), 2);
  });
}

test('rejected edit does not discard queued unrelated or later edits', async () => {
  const f = await fixture();
  f.fail();
  f.edit('theme', 'light');
  f.edit('accent', 'mist');
  f.edit('customTitle', 'A', 'input');
  f.edit('customTitle', 'AB', 'input');
  await f.flush();
  assert.equal(f.control('theme').value, 'dark');
  assert.equal(f.saved().theme, 'dark');
  assert.equal(f.saved().accent, 'mist');
  assert.equal(f.saved().customTitle, 'AB');
  assert.equal(f.control('customTitle').value, 'AB');
  assert.equal(f.feedback.hidden, false);
  f.edit('theme', 'light');
  await f.flush();
  assert.equal(f.saved().theme, 'light');
  assert.equal(f.feedback.hidden, true);
});

test('same-field later queued edit supersedes earlier rejection', async () => {
  const f = await fixture();
  f.fail();
  f.edit('theme', 'light');
  f.edit('theme', 'system');
  await f.flush();
  assert.equal(f.saved().theme, 'system');
  assert.equal(f.control('theme').value, 'system');
  assert.equal(f.feedback.hidden, true);
});

test('local settings changes reflect in the popup and retain external changes', async () => {
  const f = await fixture({ lang: 'ru', layout: 'roomy' });
  assert.equal(f.document.documentElement.lang, 'ru');
  f.external({ theme: 'light', accent: 'brick' });
  await f.flush();
  assert.equal(f.control('theme').value, 'light');
  assert.equal(f.control('accent').value, 'brick');
  f.edit('lang', 'en');
  f.edit('countdown', 'custom');
  await f.flush();
  assert.equal(f.document.documentElement.lang, 'en');
  assert.equal(f.custom.hidden, false);
  assert.equal(f.saved().theme, 'light');
  assert.equal(f.saved().accent, 'brick');
  assert.equal(f.saved().layout, 'roomy');
});

test('uncommitted date survives completion of unrelated settings write', async () => {
  const f = await fixture();
  f.hold();
  f.edit('countdown', 'custom');
  await f.flush();
  f.document.activeElement = f.control('customDate');
  f.edit('customDate', '2027-01-03T08:30', 'input');
  f.release();
  await f.flush();
  assert.equal(f.control('customDate').value, '2027-01-03T08:30');
  assert.equal(f.saved().customDate, '');
  f.edit('customDate', '2027-01-03T08:30');
  await f.flush();
  assert.equal(f.saved().customDate, '2027-01-03T08:30');
});

test('invalid date is rejected visibly, valid date retry succeeds', async () => {
  const f = await fixture({ countdown: 'custom', customDate: '2027-01-03T08:30' });
  f.document.activeElement = f.control('customDate');
  f.edit('customDate', '2027-02-31T12:30');
  await f.flush();
  assert.equal(f.control('customDate').value, '2027-01-03T08:30');
  assert.equal(f.saved().customDate, '2027-01-03T08:30');
  assert.equal(f.feedback.hidden, false);
  assert.equal(f.feedback.textContent, 'Invalid date or time.');
  assert.equal(f.sets(), 0);
  f.edit('customDate', '2027-01-04T08:30');
  await f.flush();
  assert.equal(f.saved().customDate, '2027-01-04T08:30');
  assert.equal(f.feedback.hidden, true);
});
test('native badInput is not interpreted as clearing a date', async () => {
  const f = await fixture({ countdown: 'custom', customDate: '2027-01-03T08:30' });
  const date = f.control('customDate');
  date.validity = { badInput: true };
  f.document.activeElement = date;
  f.edit('customDate', '');
  await f.flush();
  assert.equal(f.saved().customDate, '2027-01-03T08:30');
  assert.equal(f.feedback.hidden, false);
  assert.equal(f.sets(), 0);
  date.validity = { badInput: false };
  f.edit('customDate', '');
  await f.flush();
  assert.equal(f.saved().customDate, '');
  assert.equal(f.feedback.hidden, true);
});

test('out-of-order external refresh reads cannot overwrite newer settings', async () => {
  const f = await fixture();
  f.holdRead();
  f.external({ customTitle: 'A' });
  await f.flush();
  f.external({ customTitle: 'AB' });
  await f.flush();
  assert.equal(f.control('customTitle').value, 'AB');
  f.releaseRead();
  await f.flush();
  assert.equal(f.saved().customTitle, 'AB');
  assert.equal(f.control('customTitle').value, 'AB');
});


test('delayed initial read cannot overwrite a later successful storage refresh', async () => {
  const f = await fixture({}, 'browser', { holdInitialRead: true });
  assert.equal(f.control('theme').disabled, true);
  f.external({ theme: 'light' });
  await f.flush();
  assert.equal(f.control('theme').value, 'light');
  assert.equal(f.control('theme').disabled, false);
  f.releaseRead();
  await f.flush();
  assert.equal(f.saved().theme, 'light');
  assert.equal(f.control('theme').value, 'light');
});

test('failed newer refresh cannot leave a delayed initial popup disabled', async () => {
  const f = await fixture({}, 'browser', { holdInitialRead: true });
  f.failRead();
  f.external({ theme: 'light' });
  await f.flush();
  assert.equal(f.control('theme').value, 'light');
  assert.equal(f.control('theme').disabled, false);
  f.releaseRead();
  await f.flush();
  assert.equal(f.control('theme').value, 'light');
});

test('initial read failure is recoverable after a successful external refresh', async () => {
  const f = await fixture({}, 'browser', { failInitialRead: true });
  assert.equal(f.control('theme').disabled, true);
  assert.equal(f.feedback.hidden, false);
  assert.equal(f.document.documentElement.lang,'en');
  assert.equal(f.feedback.textContent,'Could not read settings.');
  assert.equal(f.sets(),0);
  f.external({ theme: 'light' });
  await f.flush();
  assert.equal(f.control('theme').value, 'light');
  assert.equal(f.control('theme').disabled, false);
  assert.equal(f.feedback.hidden, true);
});

test('initial and newer read failures recover from the latest storage event', async () => {
  const f = await fixture({}, 'browser', { failInitialRead: true });
  assert.equal(f.control('theme').disabled, true);
  f.failRead();
  f.external({ theme: 'light' });
  await f.flush();
  assert.equal(f.control('theme').value, 'light');
  assert.equal(f.control('theme').disabled, false);
  assert.equal(f.feedback.hidden, true);
});

test('Mint preference persists and survives theme changes in both browsers', async () => {
  for (const browserName of ['browser', 'chrome']) {
    const f = await fixture({}, browserName);
    f.edit('accent', 'mint');
    await f.flush();
    assert.equal(f.saved().accent, 'mint');
    f.edit('theme', 'light');
    await f.flush();
    assert.equal(f.saved().accent, 'mint');
    assert.equal(f.control('accent').value, 'mint');
  }
  assert.match(source('popup.html'), /value="mint" data-i18n="mint">Мята/);
  assert.match(source('popup.js'), /mint: 'Mint'/);
  for (const theme of ['dark', 'light']) {
    assert.ok(source('carboncode.css').includes('[data-carboncode-theme='+theme+'][data-carboncode-accent=mint]'));
  }
  assert.match(source('custom-countdown.css'), /data-accent="mint"/);
});

test('external event snapshot survives a failed refresh after initialization',async()=>{
  const f=await fixture(); f.failRead(); f.external({theme:'light'}); await f.flush();
  assert.equal(f.control('theme').value,'light');
});


test('corrupt stored theme or countdown displays original mode and can be repaired directly', async () => {
  for (const bad of [{theme:'bogus',countdown:'custom'}, {theme:'dark',countdown:'bogus'}]) {
    const f = await fixture({...bad, customTitle:'retained'});
    assert.equal(f.control('theme').value, 'off');
    f.edit('theme','dark'); await f.flush();
    assert.equal(f.saved().theme,'dark'); assert.equal(f.saved().customTitle,'retained');
    assert.equal(f.control('theme').value,'dark'); assert.equal(f.sets(),1);
  }
});

test('editing unrelated setting with corrupt storage cannot silently turn on theme', async () => {
  const f=await fixture({theme:'bad',accent:'amber'});
  assert.equal(f.control('theme').value,'off');
  f.edit('accent','mint'); await f.flush();
  assert.equal(f.saved().theme,'off'); assert.equal(f.saved().accent,'mint');
  assert.equal(f.control('theme').value,'off');
});

test('failed theme repair rolls back to original mode and allows retry', async () => {
  const f=await fixture({theme:'bad'});
  f.fail(); f.edit('theme','dark'); await f.flush();
  assert.equal(f.control('theme').value,'off'); assert.equal(f.feedback.hidden,false);
  f.edit('theme','dark'); await f.flush();
  assert.equal(f.saved().theme,'dark'); assert.equal(f.feedback.hidden,true);
});
