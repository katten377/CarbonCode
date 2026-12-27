(() => {
  const extension = globalThis.browser ?? globalThis.chrome;
  const area = extension.storage.session;
  const prefix = 'verdict:';
  const type = 'carboncode:verdict-marker';
  const ttl = 120000;
  const origins = new Set(['https://codeforces.com', 'https://www.codeforces.com']);
  const valid = (value, now) =>
    Number.isSafeInteger(value) && value > 0 && value <= now && now - value < ttl;
  const tabId = (id) => Number.isSafeInteger(id) && id >= 0;
  let queue = Promise.resolve();
  // Serialize all session operations, including lazy cleanup and tab removal.
  // Never rely on a worker's in-memory marker or timeout surviving suspension.
  function enqueue(task) {
    const next = queue.then(task);
    queue = next.catch(() => {});
    return next;
  }
  async function snapshot() {
    const records = await area.get(null);
    const now = Date.now();
    const expired = Object.keys(records).filter(
      (key) => key.startsWith(prefix) && !valid(records[key], now)
    );
    if (expired.length) {
      await area.remove(expired);
      for (const key of expired) delete records[key];
    }
    return records;
  }
  function trusted(sender) {
    if (
      sender?.id !== extension.runtime.id ||
      sender.frameId !== 0 ||
      !tabId(sender.tab?.id) ||
      sender.tab.incognito !== false
    ) return false;
    try {
      const url = new URL(sender.url);
      return origins.has(url.origin) && !url.username && !url.password &&
        (!sender.origin || sender.origin === url.origin);
    } catch {
      return false;
    }
  }
  function recognized(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message) || message.type !== type)
      return false;
    const keys = Object.keys(message);
    if (message.action === 'consume')
      return keys.length === 3 && keys.includes('timestamp') &&
        Number.isSafeInteger(message.timestamp) && message.timestamp > 0;
    return keys.length === 2 && ['mark', 'read', 'clear'].includes(message.action);
  }
  async function operate(id, message) {
    if (!area) return 0;
    const key = prefix + id, records = await snapshot();
    const previous = valid(records[key], Date.now()) ? records[key] : 0;
    if (message.action === 'read') return previous;
    if (message.action === 'clear') {
      await area.remove(key);
      return 0;
    }
    if (message.action === 'consume') {
      if (previous === message.timestamp) await area.remove(key);
      return 0;
    }
    let timestamp = Date.now();
    if (previous && timestamp <= previous) {
      // Distinguish two marks received in the same clock tick. If the clock
      // cannot advance, discard the marker rather than let an old consume
      // delete a newer entry with the very same timestamp.
      await new Promise((resolve) => setTimeout(resolve, 1));
      timestamp = Date.now();
      if (timestamp <= previous) {
        await area.remove(key);
        return 0;
      }
    }
    await area.set({ [key]: timestamp });
    return timestamp;
  }
  extension.runtime.onMessage.addListener((message, sender, respond) => {
    if (!trusted(sender) || !recognized(message)) return false;
    const reply = (timestamp) => {
      try { respond({ timestamp }); } catch {}
    };
    enqueue(() => operate(sender.tab.id, message)).then(reply, () => reply(0));
    return true;
  });
  // These events need no permission to inspect protected tab properties.
  extension.tabs?.onRemoved?.addListener((id) => {
    if (area && tabId(id)) enqueue(() => area.remove(prefix + id)).catch(() => {});
  });
  if (area) enqueue(snapshot).catch(() => {});
})();
