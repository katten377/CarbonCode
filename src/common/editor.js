// Codeforces' legacy jquery.wysiwyg writes a separate same-origin document.
(() => {
  const selector = 'div.wysiwyg > iframe';
  const editors = new Map();
  const css = `:root, body { color-scheme: dark; background: #191b1e !important; color: #d8dade !important; }
body { border-color: #191b1e !important; }
a:any-link { color: #7cbded; }
::selection { color: #d8dade; background: #35331e; }`;
  const dark = () => document.documentElement?.dataset.carboncodeTheme === 'dark';
  function localEditor(frame) {
    const src = (frame.getAttribute('src') || '').trim().toLowerCase();
    return frame.isConnected && frame.matches(selector) && !frame.hasAttribute('srcdoc') &&
      (src === '' || src === 'about:blank' || /^javascript:false;?$/.test(src));
  }
  function clear(entry) {
    entry.style?.remove();
    entry.style = null;
  }
  function apply(frame, entry) {
    if (!dark() || !localEditor(frame)) { clear(entry); return; }
    let doc;
    try { doc = frame.contentDocument; } catch { clear(entry); return; }
    if (!doc?.head) { clear(entry); return; }
    if (entry.style?.isConnected && entry.style.ownerDocument === doc) return;
    clear(entry);
    // The WYSIWYG serializes body.innerHTML; styles in head never enter a draft/message.
    const style = doc.createElement('style');
    style.textContent = css;
    doc.head.append(style);
    entry.style = style;
  }
  function sync() {
    for (const [frame, entry] of editors) {
      if (!dark() || !localEditor(frame)) {
        clear(entry);
        frame.removeEventListener('load', entry.onLoad);
        editors.delete(frame);
      }
    }
    if (!dark()) return;
    for (const frame of document.querySelectorAll(selector)) {
      if (!localEditor(frame)) continue;
      let entry = editors.get(frame);
      if (!entry) {
        entry = { style: null, onLoad: () => apply(frame, entry) };
        editors.set(frame, entry);
        frame.addEventListener('load', entry.onLoad);
      }
      apply(frame, entry);
    }
  }
  const relevant = node => node.nodeType === 1 &&
    (node.matches('iframe,div.wysiwyg') || !!node.querySelector('iframe,div.wysiwyg'));
  const observer = new MutationObserver(records => {
    if (records.some(record => record.type === 'attributes'
      ? record.target === document.documentElement || record.target.matches(selector) || editors.has(record.target)
      : [...record.addedNodes, ...record.removedNodes].some(relevant))) sync();
  });
  observer.observe(document, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-carboncode-theme', 'src', 'srcdoc'] });
  sync();
})();
