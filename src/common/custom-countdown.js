(() => {
  // Only render in an embedded extension document. Nothing is sent to its host.
  if (window.top === window) return;
  const extension = globalThis.browser ?? globalThis.chrome;
  const P = globalThis.CarbonCodePrefs;
  const C = globalThis.CarbonCodeCalendar;
  const mq = matchMedia('(prefers-color-scheme: dark)');
  const count = document.getElementById('count');
  const label = document.getElementById('label');
  const value = document.getElementById('value');
  const remaining = document.getElementById('remaining');
  let prefs = null, receivedUpdate = false, timer;

  function paint() {
    clearTimeout(timer);
    if (!prefs || prefs.theme === 'off' || prefs.countdown !== 'custom') {
      count.hidden = true;
      label.textContent = label.title = remaining.textContent = value.title = '';
      return;
    }
    const lang = P.language(prefs), ru = lang === 'ru';
    const root = document.documentElement;
    root.lang = lang;
    root.dataset.theme = prefs.theme === 'system' ? (mq.matches ? 'dark' : 'light') : prefs.theme;
    root.dataset.accent = prefs.accent;
    const now = Date.now(), start = C.customTime(prefs.customDate);
    const valid = Number.isFinite(start), future = valid && start > now;
    label.textContent = label.title = prefs.customTitle.trim() || (ru ? 'Моё событие' : 'My event');
    remaining.textContent = future
      ? C.format(start, now, lang)
      : valid
        ? (ru ? 'Наступило' : 'Reached')
        : (ru ? 'Укажите дату' : 'Set date');
    value.title = valid ? new Date(start).toLocaleString(ru ? 'ru-RU' : 'en-GB') : '';
    value.classList.toggle('status', !future);
    count.hidden = false;
    const minute = now + 60000 - (now % 60000) + 15;
    timer = setTimeout(paint, Math.max(20, (future ? Math.min(minute, start + 15) : minute) - now));
  }
  extension.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[P.key]) return;
    receivedUpdate = true;
    prefs = P.validStored(changes[P.key].newValue) ? P.parse(changes[P.key].newValue) : null;
    paint();
  });
  extension.storage.local.get(P.key).then((values) => {
    if (receivedUpdate) return;
    prefs = P.validStored(values[P.key]) ? P.parse(values[P.key]) : null;
    paint();
  }).catch(() => {});
  mq.addEventListener('change', () => { if (prefs?.theme === 'system') paint(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) paint(); });
})();
