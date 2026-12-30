globalThis.CarbonCodeCalendar = (() => {
  const local = (iso) => Date.parse(iso + '+03:00');
  const winterStart = local('2026-12-31T00:00:00');
  const winterEnd = local('2027-01-11T00:00:00');
  const key = 'contestCountdownCache',
    retryKey = 'contestCountdownRetryAt', attemptKey = 'contestCountdownAttemptAt',
    ttl = 15 * 60 * 1000,
    retry = 5 * 60 * 1000,
    maxAge = 6 * 60 * 60 * 1000;
  const maxBytes = 32 * 1024 * 1024;
  const maxStart = 253402300799000;
  const phases = new Set(['BEFORE', 'CODING', 'PENDING_SYSTEM_TEST', 'SYSTEM_TEST', 'FINISHED']);
  const endpoint = '/api/contest.list?gym=false';
  function customTime(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return NaN;
    const d = new Date(s);
    if (!Number.isFinite(+d)) return NaN;
    const str =
      [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0'),
      ].join('-') +
      'T' +
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0');
    return str === s ? +d : NaN;
  }
  function format(start, now, lang = 'ru') {
    const [day, hour, min] = lang === 'ru' ? ['д', 'ч', 'м'] : ['d', 'h', 'm'];
    const m = Math.max(0, Math.ceil((start - now) / 60000)),
      d = Math.floor(m / 1440),
      h = Math.floor((m % 1440) / 60);
    return d ? d + day + ' ' + h + hour : h ? h + hour + ' ' + (m % 60) + min : m + min;
  }
  function validItem(c, start) {
    return (
      !!c &&
      Number.isSafeInteger(c.id) &&
      c.id > 0 &&
      Number.isSafeInteger(start) &&
      start > 0 && start <= maxStart &&
      typeof c.name === 'string' &&
      !!c.name.trim()
    );
  }
  function clean(items, api = false, after = -1) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    return items
      .flatMap((c) => {
        const start = api ? c?.startTimeSeconds * 1000 : c?.start;
        if (!validItem(c, start) || (api && c.phase !== 'BEFORE') || start <= after) return [];
        return [{ id: c.id, name: c.name.trim().slice(0, 200), start }];
      })
      .sort((a, b) => a.start - b.start || a.id - b.id)
      .filter((c) => {
        if (seen.has(c.id)) return false;
        seen.add(c.id);
        return true;
      })
      .slice(0, 100);
  }
  function decode(raw, now) {
    if (raw?.status !== 'OK' || !Array.isArray(raw.result) || !raw.result.length)
      throw Error('Invalid API history');
    const seen = new Map(), before = [];
    for (const c of raw.result) {
      if (!phases.has(c?.phase)) throw Error('Unknown contest phase');
      // Older minimal history records may omit IDs. Identifiable records in
      // every phase must agree about the phase of a particular contest.
      if (c.phase !== 'BEFORE' && !Object.hasOwn(c, 'id')) continue;
      if (!Number.isSafeInteger(c.id) || c.id <= 0) throw Error('Invalid contest ID');
      const prior = seen.get(c.id);
      if (prior && prior.phase !== c.phase) throw Error('Conflicting contest phase');
      if (c.phase !== 'BEFORE') {
        if (!prior) seen.set(c.id, { phase: c.phase });
        continue;
      }
      if (typeof c.name !== 'string' ||
          !c.name.trim() || c.name.length > 1024)
        throw Error('Incomplete contest');
      const timed = Object.hasOwn(c, 'startTimeSeconds');
      if (timed && (!Number.isSafeInteger(c.startTimeSeconds) || !validItem(c, c.startTimeSeconds * 1000)))
        throw Error('Invalid contest time');
      const start = timed ? c.startTimeSeconds * 1000 : null;
      if (prior && (prior.start !== start || prior.name !== c.name.trim()))
        throw Error('Conflicting contest');
      if (prior) continue;
      seen.set(c.id, { phase: c.phase, start, name: c.name.trim() });
      if (timed) before.push(c);
    }
    return clean(before, true, now);
  }
  async function responseData(resp, url) {
    if (!resp.ok || (resp.status !== undefined && resp.status !== 200))
      throw Error('API unavailable');
    if (resp.url && url.startsWith('https://') && resp.url !== url)
      throw Error('Unexpected API endpoint');
    const length = Number(resp.headers?.get('content-length'));
    if (Number.isFinite(length) && length > maxBytes) {
      await resp.body?.cancel();
      throw Error('API response too large');
    }
    if (!resp.body?.getReader) {
      if (typeof resp.text === 'function') {
        const text = await resp.text();
        if (new TextEncoder().encode(text).length > maxBytes) throw Error('API response too large');
        return JSON.parse(text);
      }
      // Only test transports omit the standard Response body/text methods.
      return resp.json();
    }
    const reader = resp.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
    let count = 0, text = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        count += value.byteLength;
        if (count > maxBytes) throw Error('API response too large');
        text += decoder.decode(value, { stream: true });
      }
      return JSON.parse(text + decoder.decode());
    } catch (error) {
      try { await reader.cancel(); } catch {}
      throw error;
    } finally { reader.releaseLock(); }
  }
  function nextMinute(start, now) {
    return start - (Math.ceil((start - now) / 60000) - 1) * 60000 + 15;
  }
  function stamp(v, now) {
    return Number.isSafeInteger(v) && v > 0 && v <= now ? v : 0;
  }
  function cacheSnapshot(raw, now) {
    const at = stamp(raw?.at, now);
    const age = at ? now - at : Infinity;
    if (
      age >= maxAge ||
      !Array.isArray(raw?.items) ||
      !raw.items.every((c) => validItem(c, c?.start))
    )
      return null;
    const seen = new Map();
    for (const item of raw.items) {
      const prior = seen.get(item.id);
      if (prior && (prior.start !== item.start || prior.name !== item.name)) return null;
      seen.set(item.id, item);
    }
    return { at, age, items: clean(raw.items) };
  }
  function freshResult(cache) {
    return { items: cache.items, stale: false, next: cache.at + ttl, at: cache.at };
  }
  function fromFreshCache(raw, now = Date.now()) {
    const cache = cacheSnapshot(raw, now);
    return cache && cache.age < ttl ? freshResult(cache) : null;
  }
  // A tab can sleep or await a broker message long after the cache was read.
  // Carry the original timestamp, not the retry deadline, to age it at paint time.
  function ageSchedule(result, now = Date.now()) {
    if (!result || result.error) return result;
    const at = stamp(result.at ?? (!result.stale ? result.next - ttl : 0), now);
    if (!at || now - at >= maxAge) return null;
    if (!result.stale && now - at >= ttl) return { ...result, at, stale: true };
    return result;
  }
  function preferSchedule(current, result, now = Date.now()) {
    current = ageSchedule(current, now);
    result = ageSchedule(result, now) ?? { items: [], error: true, next: now + retry };
    if (
      current &&
      !current.error &&
      !current.stale &&
      current.next > now &&
      (result.error || result.stale || result.next < current.next)
    )
      return current;
    if (current?.stale && (result.error || (result.stale && current.at > result.at))) {
      // A transport failure or older delayed result cannot erase a newer valid
      // stale snapshot. Respect the retry deadline and never extend its lifetime.
      const deadline = result.next > now ? result.next : now + retry;
      return { ...current, next: Math.min(deadline, current.at + maxAge) };
    }
    return result;
  }
  function create(storage, fetcher, clock = Date.now, locks = null, url = endpoint, rate = null) {
    let pending = null;
    async function run() {
      let old, attempted, started;
      try {
        old = (await storage.get(key))[key];
        attempted = (await storage.get(retryKey))[retryKey];
        if (url !== endpoint) started = (await storage.get(attemptKey))[attemptKey];
      } catch {}
      const now = clock();
      const cached = cacheSnapshot(old, now);
      const items = cached?.items ?? [],
        previous = Math.max(stamp(attempted, now), stamp(old?.attempt, now)),
        wait = previous ? now - previous : Infinity;
      if (cached && cached.age < ttl) return freshResult(cached);
      if (wait < retry) return { items, stale: !!cached, error: !cached, at: cached?.at ?? 0,
        next: Math.min(previous + retry, cached ? cached.at + maxAge : Infinity) };
      const lastStart = stamp(started, now);
      if (lastStart && now - lastStart < 2500)
        return { items, stale: !!cached, error: !cached, at: cached?.at ?? 0, next: lastStart + 2500 };
      try {
        const startedAt = clock();
        if (url !== endpoint) await storage.set({ [attemptKey]: startedAt });
        const abort = new AbortController(),
          timer = setTimeout(() => abort.abort(), 10000);
        let raw;
        try {
          const load = async () => {
            const resp = await fetcher(url, {
              redirect: 'error',
              credentials: 'omit',
              referrerPolicy: 'no-referrer',
              cache: 'no-store',
              signal: abort.signal,
            });
            if (rate && !resp.ok) throw globalThis.CarbonCodeApiRate.httpError(resp);
            const data = await responseData(resp, url);
            if (rate && data?.status !== 'OK') throw Error('API unavailable');
            return data;
          };
          raw = rate ? await rate.run(load, { wait: true, signal: abort.signal }) : await load();
        } finally {
          clearTimeout(timer);
          abort.abort();
        }
        // A slow response must not replace a more recently started refresh
        // already saved by another tab. Preserve the first cache on equal timestamps.
        let latest;
        try {
          latest = (await storage.get(key))[key];
        } catch {}
        const completedAt = clock();
        // Filter upcoming rounds against the same clock used to stamp the cache.
        // A rollback during the asynchronous storage read must not lose rounds.
        const at = Math.min(startedAt, completedAt);
        const fresh = decode(raw, at);
        const observed = cacheSnapshot(latest, completedAt);
        if (observed && observed.age < ttl && observed.at >= at) return freshResult(observed);
        try {
          await storage.set({ [key]: { at, items: fresh } });
        } catch {}
        return freshResult({ items: fresh, at });
      } catch {
        // Another tab may already have completed a refresh while this request failed.
        // Prefer its fresh result, and only record backoff when no fresh data is available.
        let latest;
        try {
          latest = (await storage.get(key))[key];
        } catch {}
        const attempt = clock();
        const previousCache = cacheSnapshot(old, attempt);
        const latestCache = cacheSnapshot(latest, attempt);
        const fallback =
          latestCache && (!previousCache || latestCache.at >= previousCache.at)
            ? latestCache
            : previousCache;
        if (fallback && fallback.age < ttl) return freshResult(fallback);
        try {
          await storage.set({ [retryKey]: attempt });
        } catch {}
        return {
          items: fallback?.items ?? [],
          stale: !!fallback,
          error: !fallback,
          at: fallback?.at ?? 0,
          next: Math.min(attempt + retry, fallback ? fallback.at + maxAge : Infinity),
        };
      }
    }
    function get() {
      if (!pending) {
        pending = Promise.resolve()
          .then(async () => {
            if (!locks?.request) return run();
            let runPromise;
            try {
              return await locks.request('carboncode-contest-list', () => {
                runPromise = run();
                return runPromise;
              });
            } catch (e) {
              // Firefox may reject the callback Promise across content-script realms.
              // Continue the refresh already in flight; do not discard it or fetch twice.
              return runPromise ?? run();
            }
          })
          .catch(() => ({ items: [], error: true, next: clock() + retry }))
          .finally(() => {
            pending = null;
          });
      }
      return pending;
    }
    return { get };
  }
  return Object.freeze({
    customTime,
    format,
    nextMinute,
    clean,
    decode,
    fromFreshCache,
    ageSchedule,
    preferSchedule,
    create,
    key,
    winterOn: (now = Date.now()) => now >= winterStart && now < winterEnd,
  });
})();
