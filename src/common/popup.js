(() => {
  const P = globalThis.CarbonCodePrefs;
  const controls = [...document.querySelectorAll('input,select')];
  const feedback = document.querySelector('#feedback'),
    custom = document.querySelector('#custom');
  const en = {
    theme: 'Theme',
    dark: 'Carbon',
    light: 'Light',
    system: 'System',
    off: 'Original CF',
    layout: 'Site width',
    stock: 'Original Codeforces',
    roomy: 'Slightly wider',
    accent: 'Accent',
    amber: 'Sport yellow',
    mist: 'Amethyst',
    steel: 'Steel blue',
    mint: 'Mint',
    brick: 'Copper red',
    winter: 'Winter decoration',
    auto: 'Automatic',
    on: 'Always',
    disabled: 'Off',
    language: 'Language',
    countdown: 'Countdown',
    contest: 'Next contest',
    custom: 'Custom event',
    customTitle: 'Event name',
    customDate: 'Date and time',
    motivation: 'Motivation',
    celebrate: 'Verdict animations',
    note: 'Local time. The event is shown in a private extension frame. Avoid sensitive details.',
    placeholder: 'e.g. Olympiad',
  };
  const labels = [...document.querySelectorAll('[data-i18n]')].map((e) => [e, e.textContent]);
  let prefs = { ...P.defaults },
    confirmed = prefs,
    queue = Promise.resolve();
  const pending = new Map(),
    failed = new Set();
  let editingDate = false,
    invalidDate = false;
  let refreshGeneration = 0,
    appliedGeneration = -1;
  const isEn = () => P.language(prefs) === 'en';
  function error(ru, en) {
    feedback.textContent = isEn() ? en : ru;
    feedback.hidden = false;
  }
  function updateFeedback() {
    if (invalidDate) error('Некорректная дата или время.', 'Invalid date or time.');
    else if (failed.size) error('Не удалось сохранить настройки.', 'Could not save settings.');
    else feedback.hidden = true;
  }
  function translate() {
    document.documentElement.lang = P.language(prefs);
    for (const [el, ru] of labels) el.textContent = isEn() ? en[el.dataset.i18n] || ru : ru;
    document.querySelector('[name=customTitle]').placeholder = isEn()
      ? en.placeholder
      : 'Например, олимпиада';
  }
  function visibility() {
    custom.hidden = prefs.countdown !== 'custom';
  }
  function render() {
    for (const input of controls) {
      if (input.name === 'customDate' && editingDate && input === document.activeElement) continue;
      if (input.type === 'checkbox') {
        if (input.checked !== prefs[input.name]) input.checked = prefs[input.name];
      } else if (input.value !== (prefs[input.name] ?? '')) input.value = prefs[input.name] ?? '';
    }
    translate();
    visibility();
  }
  function reconcile() {
    prefs = P.parse({
      ...confirmed,
      ...Object.fromEntries([...pending.values()].map(({ name, value }) => [name, value])),
    });
    render();
  }
  for (const input of controls) input.disabled = true;
  const storage = globalThis.browser?.storage || globalThis.chrome.storage;
  function applySnapshot(value, generation) {
    if (generation < appliedGeneration) return;
    appliedGeneration = generation;
    confirmed = P.parse(value);
    reconcile();
    for (const input of controls) input.disabled = false;
    updateFeedback();
  }
  storage.local
    .get(P.key)
    .then((result) => applySnapshot(result[P.key], 0))
    .catch(() => {
      if (appliedGeneration < 0)
        error('Не удалось прочитать настройки.', 'Could not read settings.');
    });
  function change(event) {
    const input = event.target;
    if (!controls.includes(input)) return;
    if (input.name === 'customDate') {
      if (event.type === 'input') {
        editingDate = true;
        return;
      }
      editingDate = false;
      invalidDate = !!input.validity?.badInput || (!!input.value && !P.validDate(input.value));
      if (invalidDate) {
        reconcile();
        updateFeedback();
        return;
      }
      updateFeedback();
    } else if (event.type === 'input' && input.name !== 'customTitle') return;
    if (input.name === 'customTitle' && input.value.length > 80)
      input.value = input.value.slice(0, 80);
    const value = input.type === 'checkbox' ? input.checked : input.value;
    if (prefs[input.name] === value) return;
    const name = input.name,
      edit = { name, value };
    pending.set(name, edit);
    reconcile();
    const save = async () => {
      const latest = await storage.local.get(P.key);
      confirmed = P.parse(latest[P.key]);
      const next = P.parse({ ...confirmed, [name]: value });
      await storage.local.set({ [P.key]: next });
      confirmed = next;
    };
    queue = queue
      .catch(() => {})
      .then(async () => {
        if (!globalThis.navigator?.locks?.request) return save();
        let started = false;
        try {
          return await navigator.locks.request('carboncode-settings', () => {
            started = true;
            return save();
          });
        } catch (e) {
          if (!started) return save();
          throw e;
        }
      })
      .then(
        () => {
          failed.delete(name);
          if (pending.get(name) === edit) pending.delete(name);
          reconcile();
          updateFeedback();
        },
        async () => {
          failed.add(name);
          try {
            confirmed = P.parse((await storage.local.get(P.key))[P.key]);
          } catch {}
          if (pending.get(name) === edit) pending.delete(name);
          reconcile();
          updateFeedback();
        }
      );
  }
  document.addEventListener('input', change);
  document.addEventListener('change', change);
  storage.onChanged?.addListener((changes, area) => {
    if (area !== 'local' || !changes[P.key]) return;
    const observedQueue = queue,
      generation = ++refreshGeneration;
    const isCurrent = () => queue === observedQueue && generation === refreshGeneration;
    observedQueue
      .then(() => storage.local.get(P.key))
      .then((result) => {
        if (isCurrent()) applySnapshot(result[P.key], generation);
      })
      .catch(() => {
        // A storage event carries a snapshot even when the initial read fails.
        if (isCurrent() && appliedGeneration < 0)
          applySnapshot(changes[P.key].newValue, generation);
      });
  });
})();
