(() => {
  const extension = globalThis.browser ?? globalThis.chrome;
  const P = globalThis.CarbonCodePrefs, S = globalThis.CarbonCodeSubmission;
  const type = 'carboncode:submission-progress', attr = 'data-cc-api-progress';
  const interval = 2010, lifetime = 120000, hintAge = 7000;
  if (!/^\/(?:submissions\/[^/]+(?:\/page\/[1-9]\d*)?|contest\/[1-9]\d*\/my(?:\/page\/[1-9]\d*)?)\/?$/.test(location.pathname) ||
      extension.extension?.inIncognitoContext) return;
  const records = new Map(), seenFinal = new Set(), cycles = new Map();
  let settings = null, changed = false, started = false, scheduled = false;
  let timer, observer, context = null, generation = 0, pending = false, nextPoll = 0;
  const mono = () => performance.now();
  function clearHint(r) { r.cell.removeAttribute(attr); r.hintAt = -Infinity; }
  function clearAll() { for (const r of records.values()) clearHint(r); }
  function reset() { generation++; clearAll(); records.clear(); seenFinal.clear(); cycles.clear(); context = null; }
  function owner() {
    const links = [...document.querySelectorAll('#header .lang-chooser a[href]')];
    const names = new Set(links.map(a => S.profile(a.getAttribute('href'), location.href)).filter(Boolean));
    const logout = links.some(a => {
      const target = S.url(a.getAttribute('href'), location.href);
      return target && /^\/logout\/?$/.test(target.pathname);
    });
    return logout && names.size === 1 ? [...names][0] : '';
  }
  function contestSafe(ctx) {
    if (ctx.contestId === null) return true;
    // The contest's own sidebar must not indicate a scored/active round.
    // The API independently enforces PRACTICE even when no sidebar exists.
    const phase = document.querySelector('.contest-state-phase')?.textContent.trim().replace(/\s+/g, ' ');
    return !phase || /^(?:contest is over|contest is finished|finished|practice|соревнование завершено|соревнование окончено|завершено|дорешивание)$/i.test(phase);
  }
  function descriptor(row, ctx) {
    const id = S.id(row.getAttribute('data-submission-id'));
    if (!id) return null;
    const memberId = value => value === null ? null : /^\s*;?([1-9]\d*);?\s*$/.exec(value)?.[1] || '';
    const members = memberId(row.getAttribute('partymemberids'));
    if (members === '') return null;
    const links = [...row.querySelectorAll('td.status-party-cell a[href]')]
      .map(a => S.profile(a.getAttribute('href'), location.href)).filter(Boolean);
    if (links.length !== 1 || links[0] !== ctx.owner) return null;
    const source = row.querySelector('td.id-cell a[href]'), problem = row.querySelector('td[data-problemid] a[href]');
    const subURL = source && S.url(source.getAttribute('href'), location.href), problemURL = problem && S.url(problem.getAttribute('href'), location.href);
    const sub = subURL && /^\/contest\/([1-9]\d{0,15})\/submission\/([1-9]\d{0,15})\/?$/.exec(subURL.pathname);
    const prob = problemURL && /^(?:\/contest\/([1-9]\d{0,15})\/problem\/|\/problemset\/problem\/([1-9]\d{0,15})\/)([A-Za-z0-9]{1,8})\/?$/.exec(problemURL.pathname);
    const contestId = sub && S.id(sub[1]), index = prob && S.problemIndex(prob[3]);
    if (!contestId || S.id(sub[2]) !== id || !index || S.id(prob[1] || prob[2]) !== contestId ||
        ctx.contestId !== null && ctx.contestId !== contestId) return null;
    const cell = row.querySelector('td.status-verdict-cell[submissionid]');
    if (!cell || S.id(cell.getAttribute('submissionid')) !== id) return null;
    const wrapper = cell.querySelector('.submissionVerdictWrapper');
    if (wrapper && (S.id(wrapper.getAttribute('submissionid')) !== id || wrapper.getAttribute('contesttype') !== 'CF')) return null;
    const partyIds = [members, memberId(cell.getAttribute('partymemberids')), wrapper ? memberId(wrapper.getAttribute('partymemberids')) : null].filter(v => v !== null);
    if (partyIds.includes('') || new Set(partyIds).size > 1) return null;
    const state = cell.getAttribute('waiting');
    if (state === 'false') { seenFinal.add(id); cycles.delete(id); return null; }
    if (state !== 'true' || cell.querySelector('.verdict-accepted,.verdict-rejected,.verdict-wrong-answer')) return null;
    const verdict = cell.querySelector('.verdict-waiting,.verdict-running,.verdict-testing');
    if (!verdict) return null;
    const code = wrapper?.getAttribute('submissionverdict') || '';
    if (code && !['TESTING', 'WAITING', 'RUNNING', 'SUBMITTED'].includes(code)) return null;
    const judged = cell.querySelector('.verdict-format-judged')?.textContent.trim();
    const nativeNumber = /^\d{1,6}$/.test(judged || '') ? Number(judged) : null;
    return { id, contestId, index, row, cell, verdict, nativeNumber,
      code, fingerprint: code + '\n' + cell.textContent.trim().replace(/\s+/g, ' ') };
  }
  function newRecord(info, now, prior) {
    let cycle = cycles.get(info.id);
    if (!cycle) { cycle = { born: now, done: false, blocked: false }; cycles.set(info.id, cycle); }
    // A replacement row or an out-of-order pending push must not restart
    // the two-minute budget, or resume a completed API cycle. Only a native
    // final→pending transition clears this per-document in-memory marker.
    return { ...info, cycle, born: cycle.born, lastNative: now, hintAt: -Infinity,
      rejudge: seenFinal.has(info.id) || !!prior?.done, stopped: cycle.blocked, done: cycle.done, sawTesting: false, last: null };
  }
  function observeRows(ctx, now) {
    const found = new Map(), duplicates = new Set(), seen = new Set();
    for (const row of document.querySelectorAll('tr[data-submission-id]')) {
      const id = S.id(row.getAttribute('data-submission-id'));
      if (id && seen.has(id)) duplicates.add(id);
      if (id) seen.add(id);
      const info = descriptor(row, ctx);
      if (info) found.set(info.id, info);
    }
    for (const id of duplicates) found.delete(id);
    for (const [id, r] of records) {
      if (!found.has(id)) { clearHint(r); records.delete(id); }
    }
    for (const [id, info] of found) {
      const r = records.get(id);
      if (!r || r.row !== info.row || r.cell !== info.cell || r.contestId !== info.contestId || r.index !== info.index ||
          seenFinal.has(id) && !r.rejudge) {
        if (r) clearHint(r);
        records.set(id, newRecord(info, now, r));
      } else if (r.nativeNumber !== null && info.nativeNumber !== null && info.nativeNumber < r.nativeNumber ||
          r.code === 'TESTING' && ['WAITING', 'SUBMITTED'].includes(info.code) && info.nativeNumber === null) {
        // A visible reset is a potential rejudge: never reuse an earlier API final.
        clearHint(r); seenFinal.add(id);
        records.set(id, newRecord(info, now, r));
      } else if (r.verdict !== info.verdict || r.fingerprint !== info.fingerprint) {
        const monotonicFinal = r.done && r.last && info.nativeNumber !== null &&
          (r.nativeNumber === null || info.nativeNumber >= r.nativeNumber) && info.nativeNumber <= r.last.passed + 1;
        if (!monotonicFinal) {
          clearHint(r);
          // Do not re-paint an old final if the native change is ambiguous.
          if (r.done) r.last = null;
        }
        // A completed API result stays stopped until a distinctly new
        // native verdict cycle is observed; monotonic intermediate push
        // progress cannot erase the already reported auxiliary result.
        Object.assign(r, info, { lastNative: now });
      }
    }
  }
  function label(r, sample) {
    const ru = P.language(settings) === 'ru', pre = sample.testset === 'PRETESTS';
    if (sample.verdict === 'TESTING') {
      if (sample.passed <= 0 || r.nativeNumber !== null && sample.passed <= r.nativeNumber) return '';
      return ru ? `API: ${pre ? 'предтесты' : 'тесты'} — пройдено ${sample.passed}`
        : `API: ${sample.passed} ${pre ? 'pretests' : 'tests'} passed`;
    }
    if (sample.verdict === 'OK') return ru ? (pre ? 'API: предтесты пройдены' : 'API: решение принято')
      : (pre ? 'API: pretests passed' : 'API: Accepted');
    const verdicts = { FAILED: 'Failed', COMPILATION_ERROR: 'CE', RUNTIME_ERROR: 'RE', WRONG_ANSWER: 'WA',
      PRESENTATION_ERROR: 'PE', TIME_LIMIT_EXCEEDED: 'TLE', MEMORY_LIMIT_EXCEEDED: 'MLE', IDLENESS_LIMIT_EXCEEDED: 'ILE',
      SECURITY_VIOLATED: 'Security violation', CRASHED: 'Crashed', INPUT_PREPARATION_CRASHED: 'Input error', SKIPPED: 'Skipped', REJECTED: 'Rejected' };
    const text = verdicts[sample.verdict];
    return text ? `API: ${text}${pre ? (ru ? ' (предтесты)' : ' (pretests)') : ''}` : '';
  }
  function accept(r, sample, now) {
    if (!S.validSample(sample, r) || r.stopped || r.done) return;
    const age = Date.now() - sample.created;
    if (age < -5000) return;
    if (r.last && (r.last.testset === 'TESTS' && sample.testset === 'PRETESTS' ||
        r.last.testset === sample.testset && sample.passed < r.last.passed)) return;
    if (sample.verdict !== 'TESTING') {
      // A stale final cached by the API from an earlier rejudge is not this
      // verdict. Require a fresh submission or testing observed this cycle.
      if (!r.sawTesting && (r.rejudge || age > lifetime)) return;
      r.done = true;
      r.cycle.done = true;
    } else r.sawTesting = true;
    r.last = sample;
    const text = label(r, sample);
    if (text) { r.cell.setAttribute(attr, text); r.hintAt = now; }
    else clearHint(r);
  }
  function activeContext() {
    if (!settings || settings.theme === 'off' || document.hidden || document.visibilityState === 'hidden') return null;
    const ctx = S.context(location.href, owner());
    return ctx && contestSafe(ctx) ? ctx : null;
  }
  function soon() {
    if (scheduled) return;
    scheduled = true;
    Promise.resolve().then(() => { scheduled = false; scan(); });
  }
  function scan() {
    clearTimeout(timer);
    if (!started) return;
    const ctx = activeContext(), now = mono();
    if (!ctx) {
      clearAll();
      // A visible logout/context change invalidates every in-flight result.
      // Merely hiding a tab retains its original timeout, but paints nothing.
      if (!document.hidden && document.visibilityState !== 'hidden' && context) reset();
      return;
    }
    if (!context || ctx.href !== context.href || ctx.owner !== context.owner) { reset(); context = ctx; }
    observeRows(ctx, now);
    let next = Infinity;
    const eligible = [];
    for (const r of records.values()) {
      if (now - r.born >= lifetime) { r.stopped = true; clearHint(r); continue; }
      next = Math.min(next, r.born + lifetime);
      if (r.cell.hasAttribute(attr) && !r.done) {
        if (now - r.hintAt >= hintAge) clearHint(r);
        else next = Math.min(next, r.hintAt + hintAge);
      }
      if (r.stopped) continue;
      if (r.done) {
        if (now - r.lastNative >= interval && r.last && !r.cell.hasAttribute(attr)) {
          const text = label(r, r.last);
          if (text) { r.cell.setAttribute(attr, text); r.hintAt = now; }
        } else if (now - r.lastNative < interval) next = Math.min(next, r.lastNative + interval);
        continue;
      }
      if (now - r.lastNative >= interval) eligible.push(r);
      else next = Math.min(next, r.lastNative + interval);
    }
    if (eligible.length && !pending) {
      if (now >= nextPoll) {
        const selected = eligible.sort((a, b) => b.id - a.id).slice(0, 30);
        const snapshots = selected.map(r => ({ r, fingerprint: r.fingerprint, verdict: r.verdict, lastNative: r.lastNative }));
        const rows = selected.map(({ id, contestId, index }) => ({ id, contestId, index }));
        const sentGeneration = generation;
        pending = true;
        nextPoll = now + interval;
        let message;
        try { message = extension.runtime.sendMessage({ type, handle: ctx.owner, rows }); }
        catch { message = Promise.reject(Error('API unavailable')); }
        let deadline;
        const timeout = new Promise(resolve => { deadline = setTimeout(() => resolve({ status: 'error' }), 10000); });
        Promise.race([Promise.resolve(message).catch(() => ({ status: 'error' })), timeout]).then(reply => {
          clearTimeout(deadline);
          pending = false;
          const current = activeContext(), at = mono();
          if (sentGeneration !== generation || !current || current.href !== ctx.href || current.owner !== ctx.owner) { soon(); return; }
          // Refresh from the actual DOM before accepting a delayed response.
          observeRows(current, at);
          if (reply?.status === 'ok' && Array.isArray(reply.rows)) {
            for (const snap of snapshots) {
              const r = snap.r;
              if (records.get(r.id) !== r || r.fingerprint !== snap.fingerprint || r.verdict !== snap.verdict || r.lastNative !== snap.lastNative ||
                  r.stopped || r.done || at - r.born >= lifetime) continue;
              if (Array.isArray(reply.blocked) && reply.blocked.includes(r.id)) {
                r.stopped = true; r.cycle.blocked = true; clearHint(r); continue;
              }
              const samples = reply.rows.filter(s => s?.id === r.id);
              if (samples.length === 1) accept(r, samples[0], at);
            }
          } else if (reply?.status === 'busy') {
            // No HTTP request was made. Retry near the actual shared slot
            // instead of losing an entire interval to inter-tab scheduling.
            const wait = Number.isSafeInteger(reply.retryIn) ? reply.retryIn : interval;
            nextPoll = at + Math.max(250, Math.min(10000, wait));
          } else {
            for (const snap of snapshots) if (records.get(snap.r.id) === snap.r) clearHint(snap.r);
            nextPoll = Math.max(nextPoll, at + 10000);
          }
          soon();
        });
      } else next = Math.min(next, nextPoll);
    }
    if (Number.isFinite(next)) timer = setTimeout(soon, Math.max(1, Math.ceil(next - mono())));
  }
  function monitor() {
    observer?.disconnect();
    observer = null;
    if (!started || !settings || settings.theme === 'off') { reset(); clearTimeout(timer); return; }
    observer = new MutationObserver(changes => {
      // A fast native false→true transition is a new rejudge even if both
      // changes occur before the next asynchronous DOM scan.
      for (const change of changes) if (change.type === 'attributes' && change.attributeName === 'waiting' && change.oldValue === 'false') {
        const row = change.target.closest('tr[data-submission-id]'), id = row && S.id(row.getAttribute('data-submission-id'));
        if (id) {
          seenFinal.add(id);
          cycles.delete(id);
          const prior = records.get(id);
          if (prior) { clearHint(prior); records.delete(id); }
        }
      }
      soon();
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true,
      attributeOldValue: true, attributeFilter: ['href', 'waiting', 'submissionverdict', 'submissionid', 'data-submission-id', 'contesttype', 'partymemberids', 'class'] });
    soon();
  }
  function apply(value) {
    const next = P.validStored(value) ? P.parse(value) : null;
    const wasOn = settings && settings.theme !== 'off';
    settings = next;
    if (!settings || settings.theme === 'off' || !wasOn) { generation++; monitor(); }
    else soon();
  }
  extension.storage.local.get(P.key).then(r => { if (!changed) apply(r[P.key]); }, () => {});
  extension.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[P.key]) { changed = true; apply(changes[P.key].newValue); }
  });
  document.addEventListener('visibilitychange', () => { generation++; clearAll(); soon(); });
  document.addEventListener('DOMContentLoaded', start, { once: true });
  function start() { if (started) return; started = true; monitor(); }
  if (document.readyState !== 'loading') start();
})();
