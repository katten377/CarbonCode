// Save requests outlive the transient toolbar popup that created them.
(() => {
  const extension = globalThis.browser ?? globalThis.chrome;
  const P = globalThis.CarbonCodePrefs;
  const type = 'carboncode:save-setting';
  const popupURL = extension.runtime.getURL('popup.html');
  const popupOrigin = popupURL.slice(0, -'/popup.html'.length);
  let queue = Promise.resolve();
  function trusted(sender) {
    return sender?.id === extension.runtime.id && sender.url === popupURL &&
      (sender.frameId === undefined || sender.frameId === 0) &&
      (!sender.origin || sender.origin === popupOrigin);
  }
  function recognized(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message) ||
        Object.keys(message).length !== 3 || message.type !== type ||
        typeof message.name !== 'string' || !Object.hasOwn(P.defaults, message.name) ||
        !Object.hasOwn(message, 'value')) return false;
    return P.parse({ [message.name]: message.value })[message.name] === message.value;
  }
  async function save({ name, value }) {
    const write = async () => {
      const stored = (await extension.storage.local.get(P.key))[P.key];
      const base = P.validStored(stored) ? P.parse(stored) : { ...P.parse(stored), theme: 'off' };
      const next = P.parse({ ...base, [name]: value });
      await extension.storage.local.set({ [P.key]: next });
      return next;
    };
    // The background queue serializes new requests. Retain the same lock as
    // earlier popups for compatibility, but never retry a started write.
    if (!globalThis.navigator?.locks?.request) return write();
    let started = false;
    try {
      return await navigator.locks.request('carboncode-settings', () => {
        started = true;
        return write();
      });
    } catch (e) {
      if (!started) return write();
      throw e;
    }
  }
  extension.runtime.onMessage.addListener((message, sender, respond) => {
    if (!trusted(sender) || !recognized(message)) return false;
    const operation = queue.then(() => save({ name: message.name, value: message.value }));
    queue = operation.catch(() => {});
    const reply = result => { try { respond(result); } catch {} };
    operation.then(settings => reply({ ok: true, settings }), () => reply({ ok: false }));
    return true;
  });
})();
