(() => {
  const extension = globalThis.browser ?? globalThis.chrome;
  const P = globalThis.CarbonCodePrefs, C = globalThis.CarbonCodeCalendar;
  const type = 'carboncode:contest-schedule';
  const origins = new Set(['https://codeforces.com', 'https://www.codeforces.com']);
  const gate = globalThis.CarbonCodeApiGate = globalThis.CarbonCodeApiRate.create(extension.storage.local);
  const source = C.create(extension.storage.local, fetch.bind(globalThis), Date.now, null,
    'https://codeforces.com/api/contest.list?gym=false', gate);
  function trusted(sender) {
    if (sender?.id !== extension.runtime.id || sender.frameId !== 0 ||
        !Number.isSafeInteger(sender.tab?.id) || sender.tab.id < 0 ||
        typeof sender.tab.incognito !== 'boolean') return false;
    try {
      const url = new URL(sender.url);
      return origins.has(url.origin) && !url.username && !url.password &&
        (!sender.origin || sender.origin === url.origin);
    } catch { return false; }
  }
  async function schedule(privateTab) {
    // Invalid/unreadable preferences must not trigger an anonymous request.
    const values = await extension.storage.local.get(P.key);
    if (!P.validStored(values[P.key])) return null;
    const prefs = P.parse(values[P.key]);
    if (prefs.theme === 'off' || prefs.countdown !== 'contest') return null;
    if (privateTab) return C.fromFreshCache((await extension.storage.local.get(C.key))[C.key]);
    return source.get();
  }
  extension.runtime.onMessage.addListener((message, sender, respond) => {
    if (!trusted(sender) || !message || typeof message !== 'object' ||
        Object.keys(message).length !== 1 || message.type !== type) return false;
    schedule(sender.tab.incognito).then(result => { try { respond(result); } catch {} },
      () => { try { respond(null); } catch {} });
    return true;
  });
})();
