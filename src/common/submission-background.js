(() => {
  const extension = globalThis.browser ?? globalThis.chrome;
  const P = globalThis.CarbonCodePrefs, S = globalThis.CarbonCodeSubmission;
  const rate = globalThis.CarbonCodeApiGate, A = globalThis.CarbonCodeApiRate;
  const type = 'carboncode:submission-progress';
  const maxBytes = 1024 * 1024;
  function recognized(message, sender) {
    if (!message || typeof message !== 'object' || Array.isArray(message) ||
        Object.keys(message).length !== 3 || message.type !== type ||
        !S.handle(message.handle) || !Array.isArray(message.rows) || !message.rows.length || message.rows.length > 30 ||
        sender?.id !== extension.runtime.id || sender.frameId !== 0 || !Number.isSafeInteger(sender.tab?.id) ||
        sender.tab.id < 0 || sender.tab.incognito !== false || sender.tab.active === false) return null;
    const page = S.url(sender.url), context = S.context(sender.url, message.handle);
    if (!context || (sender.origin && sender.origin !== page.origin)) return null;
    const seen = new Set();
    for (const row of message.rows) {
      if (!S.rowKey(row) || seen.has(row.id) || context.contestId !== null && context.contestId !== row.contestId) return null;
      seen.add(row.id);
    }
    return { owner: context.owner, rows: message.rows };
  }
  async function responseData(resp, url) {
    if (!resp.ok || (resp.status !== undefined && resp.status !== 200)) throw A.httpError(resp);
    if (resp.url && resp.url !== url) throw Error('Unexpected API endpoint');
    const length = Number(resp.headers?.get('content-length'));
    if (Number.isFinite(length) && length > maxBytes) { await resp.body?.cancel(); throw Error('API response too large'); }
    if (!resp.body?.getReader) {
      // Standard browser Responses have a streaming body. The text/json
      // fallback is only for transports used by isolated tests.
      if (typeof resp.text !== 'function') return resp.json();
      const text = await resp.text();
      if (new TextEncoder().encode(text).length > maxBytes) throw Error('API response too large');
      return JSON.parse(text);
    }
    const reader = resp.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
    let total = 0, text = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) throw Error('API response too large');
        text += decoder.decode(value, { stream: true });
      }
      return JSON.parse(text + decoder.decode());
    } catch (e) { try { await reader.cancel(); } catch {} throw e; }
    finally { reader.releaseLock(); }
  }
  async function poll({ owner, rows }) {
    const value = (await extension.storage.local.get(P.key))[P.key];
    if (!P.validStored(value) || P.parse(value).theme === 'off') return { status: 'off' };
    const result = await rate.run(async () => {
      const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 8000);
      try {
        const url = new URL('https://codeforces.com/api/user.status');
        url.searchParams.set('handle', owner);
        url.searchParams.set('from', '1');
        url.searchParams.set('count', '30');
        const response = await fetch(url.href, { redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: abort.signal });
        const raw = await responseData(response, url.href);
        const samples = S.decode(raw, owner, rows);
        const found = new Set(samples.map(s => s.id));
        // Missing recent IDs may appear later. An ID that is present but is
        // a scored/team/foreign/malformed result is explicitly ineligible;
        // do not repeatedly query it. Return no associated data.
        const blocked = rows.filter(row => !found.has(row.id) && raw.result.some(item => item?.id === row.id)).map(row => row.id);
        return blocked.length ? { rows: samples, blocked } : { rows: samples };
      } finally { clearTimeout(timer); abort.abort(); }
    });
    return result === null ? { status: 'busy', retryIn: rate.retryIn() } : { status: 'ok', ...result };
  }
  extension.runtime.onMessage.addListener((message, sender, respond) => {
    const trusted = recognized(message, sender);
    if (!trusted) return false;
    const reply = result => { try { respond(result); } catch {} };
    poll(trusted).then(reply, () => reply({ status: 'error' }));
    return true;
  });
})();
