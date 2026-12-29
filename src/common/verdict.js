(() => {
  const extension = globalThis.browser ?? globalThis.chrome;
  const selector = 'tr[data-submission-id],tr[submissionid],tr[data-submissionid]';
  const accepted = '.verdict-accepted';
  const rejected = '.verdict-rejected,.verdict-wrong-answer';
  const testing = '.verdict-testing,.verdict-running';
  const pending =
    '.verdict-waiting,.verdict-testing,.verdict-running,[waiting="true"],[data-waiting="true"]';
  const handled = new Set();
  const waiting = new Set();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const ownPage = /\/(?:my|my-submissions)(?:\/|$)/.test(location.pathname);
  const schedule = (callback) => window.requestAnimationFrame(callback);
  let frame = false,
    enabled = false,
    themeActive = false,
    observer,
    ready = false,
    settingsUpdated = false,
    settingsKnown = false,
    markerPending = false,
    markerGeneration = 0,
    submittedAt = 0;
  const pulsing = new Set();
  const locked = new Map();
  // Label before paint, without replacing the native text or scored verdicts.
  function winterLabel(node) {
    const value = node.textContent.trim().replace(/\s+/g, ' ').toLowerCase();
    const next = value === 'полное решение' ? 'ru' : value === 'accepted' ? 'en' : null;
    if (next && node.dataset.ccFinalAc !== next) node.dataset.ccFinalAc = next;
    if (!next && node.hasAttribute('data-cc-final-ac')) delete node.dataset.ccFinalAc;
  }
  const winterLabels = new MutationObserver((records) => {
    for (const r of records) {
      const t = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      const parent = t?.closest(accepted);
      if (parent) winterLabel(parent);
      for (const elem of r.addedNodes) {
        if (elem.nodeType !== 1) continue;
        if (elem.matches(accepted)) winterLabel(elem);
        for (const verdict of elem.querySelectorAll(accepted)) winterLabel(verdict);
      }
    }
  });
  function watchWinter(active) {
    winterLabels.disconnect();
    if (!active) {
      for (const node of document.querySelectorAll('[data-cc-final-ac]')) delete node.dataset.ccFinalAc;
      return;
    }
    winterLabels.observe(document, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['class'],
    });
    for (const node of document.querySelectorAll(accepted)) winterLabel(node);
  }
  const validMarker = (value) => {
    const now = Date.now();
    return Number.isSafeInteger(value) && value > 0 && value <= now && now - value < 120000;
  };
  function markerMessage(action, timestamp) {
    const message = { type: 'carboncode:verdict-marker', action };
    if (action === 'consume') message.timestamp = timestamp;
    try {
      return Promise.resolve(extension.runtime.sendMessage(message)).catch(() => null);
    } catch {
      return Promise.resolve(null);
    }
  }
  function requestMarker(action) {
    const generation = ++markerGeneration;
    markerPending = true;
    submittedAt = 0;
    let timer;
    const deadline = new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), 1500);
    });
    Promise.race([markerMessage(action), deadline]).then((response) => {
      clearTimeout(timer);
      if (generation !== markerGeneration || !enabled) return;
      markerPending = false;
      submittedAt = validMarker(response?.timestamp) ? response.timestamp : 0;
      if (ready) soon();
    });
  }
  function clearMarker() {
    markerGeneration++;
    markerPending = false;
    submittedAt = 0;
    markerMessage('clear');
  }
  function consumeMarker(timestamp) {
    if (submittedAt === timestamp) submittedAt = 0;
    markerMessage('consume', timestamp);
  }
  function submissionForm(form) {
    if (!(form instanceof HTMLFormElement)) return false;
    try {
      const target = new URL(form.action, location.href);
      return (
        ['https://codeforces.com', 'https://www.codeforces.com'].includes(target.origin) &&
        !target.username && !target.password &&
        /\/(?:submit|submit-code)(?:\/|$)/.test(target.pathname) &&
        !!form.querySelector('textarea[name="source"],input[name="sourceFile"],select[name="programTypeId"]')
      );
    } catch {
      return false;
    }
  }
  document.addEventListener(
    'submit',
    (event) => {
      if (enabled && event.isTrusted && submissionForm(event.target)) requestMarker('mark');
    },
    true
  );
  function username(link) {
    try {
      const match = new URL(link.href, location.href).pathname.match(/^\/profile\/([^/]+)\/?$/);
      return match ? decodeURIComponent(match[1]).toLowerCase() : '';
    } catch {
      return '';
    }
  }
  function belongs(row, user) {
    const authors = [...row.querySelectorAll('a[href*="/profile/"]')].map(username).filter(Boolean);
    return authors.length ? ownPage || (user && authors.includes(user)) : ownPage;
  }
  function creation(row) {
    const x = row.querySelector('[data-epoch],[data-timestamp],time[datetime],.format-time');
    if (!x) return 0;
    const raw =
      x.getAttribute('data-epoch') ||
      x.getAttribute('data-timestamp') ||
      x.getAttribute('datetime') ||
      x.getAttribute('title') ||
      x.textContent.trim();
    if (/^\d{10}(?:\d{3})?$/.test(raw)) return Number(raw) * (raw.length === 10 ? 1000 : 1);
    const match = raw.match(
      /^([A-Za-z]{3})\/(\d{1,2})\/(\d{4})\s+(\d\d):(\d\d)(?::(\d\d))?(?:\s*UTC([+-]\d{1,2}))?$/
    );
    if (match) {
      const month = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ].indexOf(match[1]);
      return month < 0 || !match[7]
        ? 0
        : Date.UTC(
            +match[3],
            month,
            +match[2],
            +match[4] - Number(match[7]),
            +match[5],
            +(match[6] || 0)
          );
    }
    return /(?:Z|[+-]\d\d:\d\d)$/.test(raw) ? Date.parse(raw) || 0 : 0;
  }
  function celebrate(node) {
    if (
      !enabled ||
      motion.matches ||
      document.hidden ||
      !document.documentElement?.hasAttribute('data-carboncode-theme')
    )
      return;
    const cell = node.closest('td');
    if (cell) cell.classList.add('cc-ac-flash');
    const burst = document.createElement('span');
    burst.className = 'cf-carboncode-burst';
    burst.setAttribute('aria-hidden', 'true');
    const particles = [
      [-30, -13, '#f5e44c'],
      [-24, 14, '#87bbe4'],
      [2, -24, '#eb827c'],
      [24, -17, '#87bbe4'],
      [30, 6, '#f5e44c'],
      [12, 19, '#eb827c'],
      [-37, 0, '#a6ffd0'],
      [31, -3, '#ecfff3'],
      [-11, 20, '#a6ffd0'],
    ];
    particles.forEach(([x, y, color], i) => {
      const pix = document.createElement('i');
      pix.style.setProperty('--burst-x', x + 'px');
      pix.style.setProperty('--burst-y', y + 'px');
      pix.style.setProperty('--burst-color', color);
      pix.style.setProperty('--burst-spin', i * 43 + 'deg');
      burst.append(pix);
    });
    node.classList.add('cf-carboncode-celebrate');
    node.append(burst);
    setTimeout(() => {
      burst.remove();
      node.classList.remove('cf-carboncode-celebrate');
      cell?.classList.remove('cc-ac-flash');
    }, 780);
  }
  function shake(node) {
    if (
      !enabled ||
      motion.matches ||
      document.hidden ||
      !document.documentElement?.hasAttribute('data-carboncode-theme')
    )
      return;
    node.classList.add('cf-carboncode-shake');
    setTimeout(() => node.classList.remove('cf-carboncode-shake'), 380);
  }
  function status(row) {
    const ac = row.querySelector(accepted);
    if (ac) return ['ac', ac];
    const fail = row.querySelector(rejected);
    if (fail) {
      const code = row.getAttribute('data-verdict') || row.getAttribute('submissionverdict') || '';
      const wrong =
        code === 'WRONG_ANSWER' ||
        fail.classList.contains('verdict-wrong-answer') ||
        /wrong answer|неверный ответ|неправильный ответ/i.test(fail.textContent);
      return [wrong ? 'wa' : 'other', fail];
    }
    const test = row.querySelector(testing);
    if (test) return ['testing', test];
    const queue = row.querySelector(pending) || (row.matches(pending) ? row : null);
    if (queue) {
      const active = /testing|running|тестиру|выполня/i.test(queue.textContent);
      return [active ? 'testing' : 'pending', queue];
    }
    return [];
  }
  function lockVerdictCell(row) {
    const native = row.querySelector('td.status-verdict-cell,td.verdict-cell');
    const marker = row.querySelector(
      '.verdict-format-judged,.verdict-format-text,.verdict-waiting,.verdict-running,.verdict-testing,.verdict-accepted,.verdict-rejected,.verdict-wrong-answer'
    );
    const cell = native || marker?.closest('td');
    if (!cell) return;
    let saved = locked.get(cell);
    if (!saved) {
      saved = { addedClass: !cell.classList.contains('cc-verdict-cell'), title: null };
      locked.set(cell, saved);
    }
    if (saved.addedClass && !cell.classList.contains('cc-verdict-cell'))
      cell.classList.add('cc-verdict-cell');
    const label = cell.textContent.trim().replace(/\s+/g, ' ');
    const title = cell.getAttribute('title');
    // Do not overwrite a title independently supplied by Codeforces.
    if (saved.title !== null && title !== saved.title) {
      saved.title = null;
      delete cell.dataset.ccTooltip;
    }
    if (label && (title === null || saved.title !== null)) {
      if (title !== label) cell.title = label;
      saved.title = label;
      cell.dataset.ccTooltip = 'on';
    }
    return cell;
  }
  function unlockVerdictCell(cell, saved) {
    if (saved.addedClass) cell.classList.remove('cc-verdict-cell');
    if (saved.title !== null) {
      if (cell.getAttribute('title') === saved.title) cell.removeAttribute('title');
      delete cell.dataset.ccTooltip;
    }
    locked.delete(cell);
  }
  function scan() {
    frame = false;
    if (!themeActive) {
      for (const [cell, saved] of locked) unlockVerdictCell(cell, saved);
      for (const node of pulsing) node.classList.remove('cf-carboncode-v-testing');
      pulsing.clear(); handled.clear(); waiting.clear();
      return;
    }
    const me = [...document.querySelectorAll('#header .lang-chooser a[href*="/profile/"]')]
      .map(username)
      .find(Boolean);
    if (submittedAt && !validMarker(submittedAt)) consumeMarker(submittedAt);
    const activeNodes = new Set(), activeCells = new Set(), visible = new Set();
    const rows = [...document.querySelectorAll(selector)];
    const idOf = row => row.getAttribute('data-submission-id') || row.getAttribute('submissionid') ||
      row.getAttribute('data-submissionid');
    const submitted = enabled && validMarker(submittedAt) ? submittedAt : 0;
    let candidate = null;
    if (submitted) {
      const now = Date.now();
      for (const row of rows) {
        const id = idOf(row);
        if (!id || !belongs(row, me) || handled.has(id)) continue;
        const time = creation(row);
        if (!time || time < submitted - 20000 || time > now + 5000) continue;
        if (!candidate || time > candidate.time ||
            (time === candidate.time && Number(id) > Number(candidate.id)))
          candidate = { id, time };
      }
    }
    for (const row of rows) {
      if (themeActive) {
        const cell = lockVerdictCell(row);
        if (cell) activeCells.add(cell);
      }
      if (!belongs(row, me)) continue;
      const id = idOf(row);
      if (!id) continue;
      visible.add(id);
      const [kind, node] = status(row);
      if (!kind) continue;
      if (kind === 'pending' || kind === 'testing') {
        // A rejudge starts a new verdict cycle for the same submission ID.
        handled.delete(id);
        waiting.add(id);
        if (
          kind === 'testing' &&
          enabled &&
          document.documentElement?.hasAttribute('data-carboncode-theme')
        ) {
          if (!pulsing.has(node)) node.classList.add('cf-carboncode-v-testing');
          pulsing.add(node);
          activeNodes.add(node);
        }
        continue;
      }
      if (handled.has(id) || !settingsKnown || (enabled && markerPending)) continue;
      const fresh = candidate?.id === id && submittedAt === submitted;
      if (waiting.has(id) || fresh) {
        if (kind === 'ac') celebrate(node);
        if (kind === 'wa') shake(node);
        if (fresh) consumeMarker(submitted);
      }
      handled.add(id);
      waiting.delete(id);
    }
    for (const id of handled) if (!visible.has(id)) handled.delete(id);
    for (const id of waiting) if (!visible.has(id)) waiting.delete(id);
    for (const [cell, saved] of locked) {
      if (!activeCells.has(cell)) unlockVerdictCell(cell, saved);
    }
    for (const node of pulsing) {
      if (!activeNodes.has(node)) {
        node.classList.remove('cf-carboncode-v-testing');
        pulsing.delete(node);
      }
    }
  }
  function soon() {
    if (!frame) {
      frame = true;
      schedule(scan);
    }
  }
  function watchMain() {
    observer?.disconnect();
    observer = null;
    if (!ready || !themeActive) return;
    const target = document.querySelector('#page') || document.body;
    if (!target) return;
    observer = new MutationObserver(soon);
    observer.observe(target, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'waiting', 'data-waiting', 'data-verdict', 'submissionverdict'],
    });
    soon();
  }
  function start() {
    ready = true;
    watchMain();
  }
  const P = globalThis.CarbonCodePrefs;
  function applySettings(value) {
    const p = P.validStored(value) ? P.parse(value) : {...P.defaults, theme:'off'}, wasKnown = settingsKnown, wasEnabled = enabled;
    const wasTheme = themeActive;
    settingsKnown = true;
    themeActive = p.theme !== 'off';
    if (wasTheme !== themeActive) {
      watchWinter(themeActive);
      watchMain();
    }
    enabled = themeActive && p.celebrate;
    if (enabled && !wasEnabled) requestMarker('read');
    else if (!enabled && (!wasKnown || wasEnabled)) clearMarker();
    if (ready) soon();
  }
  extension.storage.local
    .get(P.key)
    .then((r) => {
      if (!settingsUpdated) applySettings(r[P.key]);
    })
    .catch(() => {
      if (!settingsUpdated) {
        settingsKnown = true;
        if (ready) soon();
      }
    });
  extension.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[P.key]) {
      settingsUpdated = true;
      applySettings(changes[P.key].newValue);
    }
  });
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
