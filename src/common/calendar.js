globalThis.CarbonCodeCalendar = (() => {
  const local = (iso) => Date.parse(iso + '+03:00');
  const winterStart = local('2026-12-31T00:00:00');
  const winterEnd = local('2027-01-11T00:00:00');
  const key = 'contestCountdownCache',
    retryKey = 'contestCountdownRetryAt',
    ttl = 15 * 60 * 1000,
    retry = 5 * 60 * 1000,
    maxAge = 6 * 60 * 60 * 1000;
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
      start > 0 &&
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
    if (raw?.status !== 'OK' || !Array.isArray(raw.result)) throw Error('Invalid API response');
    const before = raw.result.filter((c) => c?.phase === 'BEFORE');
    if (
      before.some(
        (c) => !Number.isSafeInteger(c.startTimeSeconds) || !validItem(c, c.startTimeSeconds * 1000)
      )
    )
      throw Error('Incomplete schedule');
    return clean(before, true, now);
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
    return { at, age, items: clean(raw.items) };
  }
  function freshResult(cache) {
    return { items: cache.items, stale: false, next: cache.at + ttl };
  }
  function fromFreshCache(raw, now = Date.now()) {
    const cache = cacheSnapshot(raw, now);
    return cache && cache.age < ttl ? freshResult(cache) : null;
  }
  function preferSchedule(current, result, now = Date.now()) {
    if (
      current &&
      !current.error &&
      !current.stale &&
      current.next > now &&
      (result.error || result.stale || result.next < current.next)
    )
      return current;
    return result;
  }
  function create(storage, fetcher, clock = Date.now, locks = globalThis.navigator?.locks) {
    let pending = null;
    async function run() {
      let old, attempted;
      try {
        old = (await storage.get(key))[key];
        attempted = (await storage.get(retryKey))[retryKey];
      } catch {}
      const now = clock();
      const cached = cacheSnapshot(old, now);
      const items = cached?.items ?? [],
        previous = Math.max(stamp(attempted, now), stamp(old?.attempt, now)),
        wait = previous ? now - previous : Infinity;
      if (cached && cached.age < ttl) return freshResult(cached);
      if (wait < retry) return { items, stale: !!cached, error: !cached, next: previous + retry };
      try {
        const startedAt = clock();
        const abort = new AbortController(),
          timer = setTimeout(() => abort.abort(), 10000);
        let fresh;
        try {
          const resp = await fetcher('/api/contest.list?gym=false', {
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            cache: 'no-store',
            signal: abort.signal,
          });
          if (!resp.ok) throw Error('API unavailable');
          fresh = decode(await resp.json(), clock());
        } finally {
          clearTimeout(timer);
        }
        // A slow response must not replace a more recently started refresh
        // already saved by another tab. Preserve the first cache on equal timestamps.
        let latest;
        try {
          latest = (await storage.get(key))[key];
        } catch {}
        const completedAt = clock();
        const at = Math.min(startedAt, completedAt);
        const observed = cacheSnapshot(latest, completedAt);
        if (observed && observed.age < ttl && observed.at >= at) return freshResult(observed);
        try {
          await storage.set({ [key]: { at, items: fresh } });
        } catch {}
        return { items: fresh, stale: false, next: at + ttl };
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
          next: attempt + retry,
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
    clean,
    decode,
    fromFreshCache,
    preferSchedule,
    create,
    key,
    winterOn: (now = Date.now()) => now >= winterStart && now < winterEnd,
  });
})();
