// A single background queue owns *all* Codeforces API requests. A persisted
// marker is written before the network starts; a restarted worker waits a
// full interval even if the wall clock moved forwards or backwards.
globalThis.CarbonCodeApiRate = (() => {
  const interval = 2010, backoff = 30000, maxBackoff = Number.MAX_SAFE_INTEGER;
  const key = 'codeforcesApiRate';
  function waitUntil(delay, signal) {
    if (signal?.aborted) return Promise.reject(Error('Cancelled'));
    return new Promise((resolve, reject) => {
      const finish = () => { signal?.removeEventListener('abort', abort); resolve(); };
      const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(Error('Cancelled')); };
      const timer = setTimeout(finish, Math.min(60000, Math.ceil(delay)));
      signal?.addEventListener('abort', abort, { once: true });
    });
  }
  function create(storage, wall = Date.now, mono = () => performance.now(), delay = waitUntil) {
    let chain = Promise.resolve(), queued = 0, ready = false, next = -Infinity;
    async function init() {
      if (ready) return;
      const previous = (await storage.get(key))[key];
      if (previous !== undefined) {
        if (!previous || !Number.isSafeInteger(previous.at) || previous.at <= 0 ||
            !Number.isSafeInteger(previous.wait) || previous.wait < interval || previous.wait > maxBackoff)
          throw Error('Invalid API rate marker');
        const age = wall() - previous.at;
        // Never trust a forward wall-clock change to shorten the interval.
        // For a clock rollback, keep the full recorded error backoff as well.
        next = mono() + Math.max(interval, age < 0 ? previous.wait : previous.wait - age);
      }
      ready = true;
    }
    function run(task, { wait = false, signal } = {}) {
      if (!wait && queued) return Promise.resolve(null);
      queued++;
      const operation = chain.then(async () => {
        await init();
        while (next > mono()) {
          if (!wait) return null;
          await delay(next - mono(), signal);
        }
        if (signal?.aborted) throw Error('Cancelled');
        // A failed persistence operation must never permit a network request.
        await storage.set({ [key]: { at: wall(), wait: interval } });
        if (signal?.aborted) throw Error('Cancelled');
        try {
          // Both callers start their fetch synchronously before the first
          // await. Stamp *after* invoking the task so setup time cannot shave
          // milliseconds from the interval between actual network starts.
          const response = task();
          next = mono() + interval;
          // Hold the queue until the whole bounded response is read, not just headers.
          return await response;
        } catch (error) {
          const wait = Math.min(maxBackoff, Math.max(backoff, Number.isFinite(error?.retryMs) ? Math.ceil(error.retryMs) : 0));
          next = Math.max(next, mono() + wait);
          await storage.set({ [key]: { at: wall(), wait } });
          throw error;
        }
      });
      const complete = operation.finally(() => { queued--; });
      chain = complete.catch(() => {});
      return complete;
    }
    function retryIn() {
      return Math.max(queued ? 250 : 0, Math.ceil(next - mono()), 0);
    }
    return { run, retryIn };
  }
  function httpError(resp) {
    const e = Error('API unavailable');
    if (resp?.status === 429 || resp?.status === 503) {
      const retry = resp.headers?.get('Retry-After');
      if (retry && /^\d+$/.test(retry)) e.retryMs = Math.min(maxBackoff, Number(retry) * 1000);
      else if (retry) e.retryMs = Date.parse(retry) - Date.now();
    }
    return e;
  }
  return Object.freeze({ create, interval, key, httpError });
})();
