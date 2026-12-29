globalThis.CarbonCodePrefs = Object.freeze({
  key: 'settings',
  defaults: Object.freeze({
    theme: 'dark',
    layout: 'stock',
    accent: 'amber',
    winter: 'auto',
    countdown: 'contest',
    customTitle: '',
    customDate: '',
    lang: 'auto',
    motivation: true,
    celebrate: true,
  }),
  language(prefs) {
    return prefs?.lang === 'ru' || prefs?.lang === 'en'
      ? prefs.lang
      : globalThis.navigator?.language?.toLowerCase().startsWith('ru')
        ? 'ru'
        : 'en';
  },
  validDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return '';
    const d = new Date(s);
    if (!Number.isFinite(+d)) return '';
    const local =
      [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0'),
      ].join('-') +
      'T' +
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0');
    return local === s ? s : '';
  },
  validStored(value) {
    return value === undefined || (!!value && typeof value === 'object' && !Array.isArray(value) &&
      (!Object.hasOwn(value, 'theme') || ['dark', 'light', 'system', 'off'].includes(value.theme)) &&
      (!Object.hasOwn(value, 'countdown') || ['contest', 'custom', 'off'].includes(value.countdown)));
  },
  parse(input = {}) {
    const s = input || {};
    return {
      theme: ['dark', 'light', 'system', 'off'].includes(s.theme) ? s.theme : 'dark',
      layout: s.layout === 'roomy' ? 'roomy' : 'stock',
      accent: ['amber', 'mist', 'steel', 'brick', 'mint'].includes(s.accent)
        ? s.accent
        : s.accent === 'blue'
          ? 'steel'
          : 'amber',
      winter: s.winter === false ? 'off' : ['on', 'off'].includes(s.winter) ? s.winter : 'auto',
      countdown: ['contest', 'custom', 'off'].includes(s.countdown)
        ? s.countdown
        : s.region === false
          ? 'off'
          : 'contest',
      customTitle: typeof s.customTitle === 'string' ? s.customTitle.slice(0, 80) : '',
      customDate: globalThis.CarbonCodePrefs.validDate(s.customDate),
      lang: ['auto', 'ru', 'en'].includes(s.lang) ? s.lang : 'auto',
      motivation: s.motivation !== false,
      celebrate: s.celebrate !== false,
    };
  },
});
