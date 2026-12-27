(() => {
  const selector='tr[data-submission-id],tr[submissionid],tr[data-submissionid]';
  const accepted='.verdict-accepted';
  const rejected='.verdict-rejected,.verdict-wrong-answer';
  const testing='.verdict-testing,.verdict-running';
  const pending='.verdict-waiting,.verdict-testing,.verdict-running,[waiting="true"],[data-waiting="true"]';
  const handled = new Set();
  const waiting = new Set();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const ownPage = /\/(?:my|my-submissions)(?:\/|$)/.test(location.pathname);
  const marker = 'cf-flux:submitted-at';
  const schedule = callback => window.requestAnimationFrame(callback);
  let frame = false, enabled = false, observer, ready = false, settingsUpdated=false;
  const pulsing = new Set();
  // Label before paint, without replacing the native text or scored verdicts.
  function winterLabel(node) {
    const value = node.textContent.trim().replace(/\s+/g,' ').toLowerCase();
    const next = value==='полное решение' ? 'ru' : value==='accepted' ? 'en' : null;
    if (next && node.dataset.fxFinalAc!==next) node.dataset.fxFinalAc = next;
    if (!next && node.hasAttribute('data-fx-final-ac')) delete node.dataset.fxFinalAc;
  }
  const winterLabels = new MutationObserver(records => {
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
  winterLabels.observe(document,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class']});
  for (const node of document.querySelectorAll(accepted)) winterLabel(node);
  function readMark() {
    try { return Number(sessionStorage.getItem(marker)) || 0; } catch { return 0; }
  }
  function mark() {
    try { sessionStorage.setItem(marker, String(Date.now())); } catch {}
  }
  function clearMark() { try { sessionStorage.removeItem(marker); } catch {} }
  document.addEventListener('submit', event => {
    const form = event.target;
    if (form instanceof HTMLFormElement &&
        /\/(?:submit|submit-code)(?:\/|$)/.test(new URL(form.action,location.href).pathname) &&
        form.querySelector('textarea[name="source"],input[name="sourceFile"],select[name="programTypeId"]')) mark();
  }, true);
  function username(link) {
    try {
      const match = new URL(link.href,location.href).pathname.match(/^\/profile\/([^/]+)\/?$/);
      return match ? decodeURIComponent(match[1]).toLowerCase() : '';
    } catch { return ''; }
  }
  function belongs(row, user) {
    const authors = [...row.querySelectorAll('a[href*="/profile/"]')].map(username).filter(Boolean);
    return authors.length ? ownPage || (user && authors.includes(user)) : ownPage;
  }
  function creation(row) {
    const x = row.querySelector('[data-epoch],[data-timestamp],time[datetime],.format-time');
    if (!x) return 0;
    const raw = x.getAttribute('data-epoch') || x.getAttribute('data-timestamp') || x.getAttribute('datetime') ||
      x.getAttribute('title') || x.textContent.trim();
    if (/^\d{10}(?:\d{3})?$/.test(raw)) return Number(raw) * (raw.length === 10 ? 1000 : 1);
    const match = raw.match(/^([A-Za-z]{3})\/(\d{1,2})\/(\d{4})\s+(\d\d):(\d\d)(?::(\d\d))?(?:\s*UTC([+-]\d{1,2}))?$/);
    if (match) {
      const month = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].indexOf(match[1]);
      return month < 0 || !match[7] ? 0 : Date.UTC(+match[3],month,+match[2],+match[4]-Number(match[7]),+match[5],+(match[6] || 0));
    }
    return /(?:Z|[+-]\d\d:\d\d)$/.test(raw) ? Date.parse(raw) || 0 : 0;
  }
  function celebrate(node) {
    if (!enabled || motion.matches || document.hidden || !document.documentElement?.hasAttribute('data-flux-theme')) return;
    const cell = node.closest('td');
    if (cell) cell.classList.add('fx-ac-flash');
    const burst = document.createElement('span');
    burst.className = 'cf-flux-burst';
    burst.setAttribute('aria-hidden','true');
    const particles = [[-30,-13,'#f5e44c'],[-24,14,'#87bbe4'],[2,-24,'#eb827c'],[24,-17,'#87bbe4'],[30,6,'#f5e44c'],[12,19,'#eb827c'],[-37,0,'#a6ffd0'],[31,-3,'#ecfff3'],[-11,20,'#a6ffd0']];
    particles.forEach(([x,y,color],i) => {
      const pix = document.createElement('i');
      pix.style.setProperty('--burst-x',x+'px');
      pix.style.setProperty('--burst-y',y+'px');
      pix.style.setProperty('--burst-color',color);
      pix.style.setProperty('--burst-spin',(i*43)+'deg');
      burst.append(pix);
    });
    node.classList.add('cf-flux-celebrate');
    node.append(burst);
    setTimeout(() => { burst.remove(); node.classList.remove('cf-flux-celebrate'); cell?.classList.remove('fx-ac-flash'); }, 780);
  }
  function shake(node) {
    if (!enabled || motion.matches || document.hidden || !document.documentElement?.hasAttribute('data-flux-theme')) return;
    node.classList.add('cf-flux-shake');
    setTimeout(() => node.classList.remove('cf-flux-shake'),380);
  }
  function status(row) {
    const ac = row.querySelector(accepted);
    if (ac) return ['ac',ac];
    const fail = row.querySelector(rejected);
    if (fail) {
      const code = row.getAttribute('data-verdict') || row.getAttribute('submissionverdict') || '';
      const wrong = code === 'WRONG_ANSWER' || fail.classList.contains('verdict-wrong-answer') ||
        /wrong answer|неверный ответ|неправильный ответ/i.test(fail.textContent);
      return [wrong ? 'wa' : 'other',fail];
    }
    const test = row.querySelector(testing);
    if (test) return ['testing',test];
    const queue = row.querySelector(pending) || (row.matches(pending) ? row : null);
    if (queue) {
      const active = /testing|running|тестиру|выполня/i.test(queue.textContent);
      return [active ? 'testing' : 'pending',queue];
    }
    return [];
  }
  function lockVerdictCell(row) {
    const native = row.querySelector('td.status-verdict-cell,td.verdict-cell');
    const marker = row.querySelector('.verdict-format-judged,.verdict-format-text,.verdict-waiting,.verdict-running,.verdict-testing,.verdict-accepted,.verdict-rejected,.verdict-wrong-answer');
    const cell = native || marker?.closest('td');
    if (!cell) return;
    if (!cell.classList.contains('fx-verdict-cell')) cell.classList.add('fx-verdict-cell');
    const label = cell.textContent.trim().replace(/\s+/g,' ');
    if (label && (!cell.hasAttribute('title') || cell.hasAttribute('data-fx-tooltip'))) {
      if (cell.getAttribute('title') !== label) cell.title = label;
      cell.dataset.fxTooltip = 'on';
    }
  }
  function scan() {
    frame = false;
    const me = [...document.querySelectorAll('#header .lang-chooser a[href*="/profile/"]')].map(username).find(Boolean);
    const submitted = readMark();
    if (submitted && Date.now() - submitted > 120000) clearMark();
    const activeNodes = new Set();
    for (const row of document.querySelectorAll(selector)) {
      lockVerdictCell(row);
      if (!belongs(row,me)) continue;
      const id = row.getAttribute('data-submission-id') || row.getAttribute('submissionid') || row.getAttribute('data-submissionid');
      if (!id || handled.has(id)) continue;
      const [kind,node] = status(row);
      if (!kind) continue;
      if (kind === 'pending' || kind === 'testing') {
        waiting.add(id);
        if (kind === 'testing' && enabled && document.documentElement?.hasAttribute('data-flux-theme')) {
          if (!pulsing.has(node)) node.classList.add('cf-flux-v-testing');
          pulsing.add(node);
          activeNodes.add(node);
        }
        continue;
      }
      const time = submitted && Date.now() - submitted < 120000 ? creation(row) : 0;
      const fresh = time && time >= submitted - 20000 && time <= Date.now() + 5000;
      if (waiting.has(id) || fresh) {
        if (kind === 'ac') celebrate(node);
        if (kind === 'wa') shake(node);
        if (fresh) clearMark();
      }
      handled.add(id);
      waiting.delete(id);
    }
    for (const node of pulsing) {
      if (!activeNodes.has(node)) { node.classList.remove('cf-flux-v-testing'); pulsing.delete(node); }
    }
  }
  function soon() { if (!frame) { frame = true; schedule(scan); } }
  function start() {
    if (ready) return;
    const target = document.querySelector('#page') || document.body;
    if (!target) return;
    ready = true;
    observer = new MutationObserver(soon);
    observer.observe(target,{subtree:true,childList:true,attributes:true,attributeFilter:['class','waiting','data-waiting']});
    soon();
  }
  const P = globalThis.FluxPrefs;
  browser.storage.local.get(P.key).then(r => { if(!settingsUpdated){const p=P.parse(r[P.key]);enabled=p.celebrate&&p.theme!=='off';} if (ready) soon(); }).catch(() => {});
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[P.key]) { settingsUpdated=true; const p=P.parse(changes[P.key].newValue); enabled=p.celebrate&&p.theme!=='off'; soon(); }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();
