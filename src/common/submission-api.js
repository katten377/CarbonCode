// Only these ordinary personal submission views are eligible. No group, gym,
// arbitrary status list, or foreign profile can trigger the fallback.
globalThis.CarbonCodeSubmission = (() => {
  const origins = new Set(['https://codeforces.com', 'https://www.codeforces.com']);
  const handle = value => typeof value === 'string' && /^[A-Za-z0-9._-]{1,24}$/.test(value) ? value.toLowerCase() : '';
  const number = value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
  const id = value => typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value) && String(Number(value)) === value ? number(Number(value)) : null;
  const problemIndex = value => typeof value === 'string' && /^[A-Za-z0-9]{1,8}$/.test(value) ? value : '';
  const finalVerdicts = new Set(['OK', 'FAILED', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'WRONG_ANSWER', 'PRESENTATION_ERROR', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'IDLENESS_LIMIT_EXCEEDED', 'SECURITY_VIOLATED', 'CRASHED', 'INPUT_PREPARATION_CRASHED', 'SKIPPED', 'REJECTED']);
  function url(value, base) {
    try {
      const parsed = new URL(value, base);
      return origins.has(parsed.origin) && !parsed.username && !parsed.password ? parsed : null;
    } catch { return null; }
  }
  function context(value, owner) {
    const page = url(value);
    if (!page || !handle(owner) || [...page.searchParams.keys()].some(k => k !== 'locale')) return null;
    const contest = /^\/contest\/([1-9]\d{0,15})\/my(?:\/page\/[1-9]\d*)?\/?$/.exec(page.pathname);
    if (contest && id(contest[1])) return { contestId: id(contest[1]), owner: handle(owner), href: page.href };
    const submissions = /^\/submissions\/([^/]+)(?:\/page\/[1-9]\d*)?\/?$/.exec(page.pathname);
    if (!submissions) return null;
    try {
      return handle(decodeURIComponent(submissions[1])) === handle(owner) ? { contestId: null, owner: handle(owner), href: page.href } : null;
    } catch { return null; }
  }
  function profile(value, base) {
    const parsed = url(value, base), match = parsed && /^\/profile\/([^/]+)\/?$/.exec(parsed.pathname);
    try { return match ? handle(decodeURIComponent(match[1])) : ''; } catch { return ''; }
  }
  function rowKey(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 3 ||
        !number(value.id) || !number(value.contestId) || !problemIndex(value.index)) return null;
    return `${value.id}:${value.contestId}:${value.index}`;
  }
  // The public API must independently agree about the author, exact submission,
  // contest, problem and testset. Only solo PRACTICE results, never a scored
  // contest/team/virtual submission or an approximate match.
  function decode(raw, owner, wanted) {
    if (raw?.status !== 'OK' || !Array.isArray(raw.result) || raw.result.length > 30) throw Error('Invalid submission API');
    const targets = new Map(wanted.map(row => [row.id, row])), found = new Map(), duplicates = new Set();
    for (const item of raw.result) {
      if (!item || !targets.has(item.id)) continue;
      if (found.has(item.id) || duplicates.has(item.id)) { found.delete(item.id); duplicates.add(item.id); continue; }
      // Any invalid duplicate must not allow a conflicting later copy.
      duplicates.add(item.id);
      const row = targets.get(item.id), a = item.author, p = item.problem;
      if (item.contestId !== row.contestId || p?.contestId !== row.contestId || p.index !== row.index ||
          p.type !== 'PROGRAMMING' || (a?.contestId !== undefined && a.contestId !== row.contestId) ||
          a?.participantType !== 'PRACTICE' || a.ghost === true || a.teamId !== undefined ||
          !Array.isArray(a.members) || a.members.length !== 1 || handle(a.members[0]?.handle) !== owner ||
          !['TESTS', 'PRETESTS'].includes(item.testset) ||
          (item.verdict !== 'TESTING' && !finalVerdicts.has(item.verdict)) ||
          !Number.isSafeInteger(item.passedTestCount) || item.passedTestCount < 0 || item.passedTestCount > 100000 ||
          !number(item.creationTimeSeconds) || item.creationTimeSeconds > 253402300799) continue;
      found.set(item.id, { ...row, verdict: item.verdict, testset: item.testset,
        passed: item.passedTestCount, created: item.creationTimeSeconds * 1000 });
    }
    return [...found.values()];
  }
  function validSample(sample, row) {
    return !!sample && sample.id === row.id && sample.contestId === row.contestId && sample.index === row.index &&
      ['TESTS', 'PRETESTS'].includes(sample.testset) && (sample.verdict === 'TESTING' || finalVerdicts.has(sample.verdict)) &&
      Number.isSafeInteger(sample.passed) && sample.passed >= 0 && sample.passed <= 100000 &&
      Number.isSafeInteger(sample.created) && sample.created > 0 && sample.created <= 253402300799000;
  }
  return Object.freeze({ url, context, profile, handle, number, id, problemIndex, rowKey, decode, validSample });
})();
