const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/common/icons.js'), 'utf8');
const cf = '//codeforces.com/codeforces.org/s/11024/images/icons/';

// Model the actual native slot without changing its layout or interaction.
// A positioned SVG starts after the native box/margin (or at a different
// static position in RTL/flex), then receives only decorative geometry.
function fixture(src, options = {}) {
  const { profile = false, width = 16, height = width, gap = 7, rtl = false,
    scale = 1, hidden = false, classes = [], clipping = false } = options;
  const parent = { children: [] }, frames = new Map(), listeners = new Set(), handlers = new Map();
  if (clipping) Object.assign(parent, { nodeType:1, position:'static', overflowX:'auto', overflowY:'auto',
    offsetWidth:80, offsetHeight:50, clientLeft:0, clientTop:0, clientWidth:80, clientHeight:50,
    getBoundingClientRect: () => ({left:95,top:40,width:80,height:50}) });
  let frameId = 0, mutation, resized, observed = new Set();
  const setClasses = (values) => {
    const set = new Set(values);
    return { add: x => set.add(x), remove: x => set.delete(x), contains: x => set.has(x),
      [Symbol.iterator]: () => set[Symbol.iterator]() };
  };
  const rect = (left, top, w, h) => ({ left, top, width: w, height: h });
  function detach(node) {
    const i = node.parentElement?.children.indexOf(node) ?? -1;
    if (i !== -1) node.parentElement.children.splice(i, 1);
    node.parentElement = null;
  }
  function insertAfter(node, next) {
    detach(next);
    const p = node.parentElement;
    p.children.splice(p.children.indexOf(node) + 1, 0, next);
    next.parentElement = p;
  }
  const next = node => node.parentElement?.children[node.parentElement.children.indexOf(node) + 1] ?? null;
  function native(url, opts = {}) {
    const el = { tagName: 'IMG', nodeType: 1, isConnected: true, parentElement: null,
      src: url, box: rect(100, 50, width, height), hidden: false, display: hidden ? 'none' : 'inline',
      visibility: 'visible', nativeStyle: { marginInlineEnd: gap + 'px', width: width + 'px', cursor: 'pointer' },
      title: 'Native title', classList: setClasses(opts.classes ?? classes),
      get nextElementSibling() { return next(this); },
      getAttribute(x) { return x === 'src' ? this.src : x === 'title' ? this.title : null; },
      getBoundingClientRect() { return this.display === 'none' ? rect(this.box.left,this.box.top,0,0) : this.box; },
      matches(x) { return x === 'img,i' || x.includes('.cc-ui-native') && this.classList.contains('cc-ui-native'); }, querySelectorAll: () => [],
      closest(x) {
        if (x === '.user-info,.info' && profile) return this;
        if (x.startsWith('img.') && this.classList.contains(x.slice(4))) return this;
        return null;
      },
      after(svg) { insertAfter(this, svg); }
    };
    return el;
  }
  const el = native(src);
  parent.children.push(el); el.parentElement = parent;
  const shell = { nodeType: 1, matches: () => false, closest: () => null,
    querySelectorAll: (s) => parent.children.filter(x => x.matches(s)),
    contains: x => parent.children.includes(x),
    addEventListener: (x,cb) => { listeners.add(x); handlers.set(x,cb); },
    removeEventListener: (x) => { listeners.delete(x); handlers.delete(x); }
  };
  function svgNode(_ns, tag) {
    const props = new Map();
    return { tagName: tag, nodeType: 1, parentElement: null, dataset: {}, style: {},
      setAttribute: (k,v) => props.set(k,v), getAttribute: k => props.get(k),
      hasAttribute: k => props.has(k), toggleAttribute: (k,v) => v ? props.set(k,'') : props.delete(k),
      matches(s) { return s.includes('.cc-ui-svg') && (props.get('class') || '').split(' ').includes('cc-ui-svg'); }, querySelectorAll: () => [], closest: x => x.includes('.cc-ui-svg') ? {} : null,
      append(n) { this.child = n; }, remove() { detach(this); },
      getBoundingClientRect() {
        const n = this.parentElement?.children[this.parentElement.children.indexOf(this)-1];
        if (!n?.box || this.hasAttribute('data-cc-icon-hidden')) return rect(0,0,0,0);
        const match = this.style.transform?.match(/translate\(([-.\d]+)px, ([-.\d]+)px\)/);
        const w = parseFloat(this.style.width || 0) * scale, h = parseFloat(this.style.height || 0) * scale;
        return rect(n.box.left + (rtl ? -gap-w : n.box.width+gap) + Number(match?.[1] || 0)*scale,
          n.box.top + 2 + Number(match?.[2] || 0)*scale, w, h);
      }
    };
  }
  const context = { URL, location: { href: 'https://codeforces.com/profile/tourist' },
    document: { createElementNS: svgNode }, getComputedStyle: e => ({ display:e.display, visibility:e.visibility,
      position:e.position, overflowX:e.overflowX, overflowY:e.overflowY }),
    MutationObserver: class { constructor(cb) { mutation=cb; } observe() {} disconnect() { mutation=null; } },
    ResizeObserver: class { constructor(cb) { resized=cb; } observe(e) { observed.add(e); }
      unobserve(e) { observed.delete(e); } disconnect() { observed.clear(); resized=null; } },
    requestAnimationFrame: cb => { frames.set(++frameId, cb); return frameId; },
    cancelAnimationFrame: id => frames.delete(id),
    addEventListener: x => listeners.add(x), removeEventListener: x => listeners.delete(x)
  };
  vm.runInNewContext(source, context);
  const watcher = context.CarbonCodeIcons.watch(shell, null);
  function flush() { while (frames.size) { const callbacks=[...frames.values()]; frames.clear(); callbacks.forEach(f=>f()); } }
  function mutate(target=el, type='attributes', addedNodes=[]) { mutation?.([{ target,type,addedNodes }]); flush(); }
  return { el,parent,watcher,native, mutate, flush, resize() { resized?.(); flush(); },
    scroll(target=parent) { handlers.get('scroll')?.({target}); flush(); }, observed,listeners };
}
function decorated(el) { return el.nextElementSibling?.dataset.ccIcon ? el.nextElementSibling : null; }
function matchingRect(el) {
  const a = el.getBoundingClientRect(), b = decorated(el).getBoundingClientRect();
  for (const k of ['left','top','width','height']) assert(Math.abs(a[k]-b[k]) < 0.03, `${k}: ${a[k]} vs ${b[k]}`);
}
function render(src, profile = false) {
  const f = fixture(src,{profile});
  const svg=decorated(f.el);
  const result = svg ? { kind:svg.dataset.ccIcon, fill:svg.child.getAttribute('fill'), native:f.el.classList.contains('cc-ui-native') } : null;
  f.watcher.clear();
  assert.equal(f.el.classList.contains('cc-ui-native'), false);
  return result;
}
test('sidebar contribution 16px star matches the 24px profile outline', () => {
  const expected = {kind:'contribution', fill:'none', native:true};
  assert.deepEqual(render(cf+'star_blue_16.png'), expected);
  assert.deepEqual(render(cf+'star_blue_24.png', true), expected);
  assert.deepEqual(render(cf+'star_blue_24.png'), expected);
});
test('other origin and unrelated image remain native', () => {
  assert.equal(render('https://example.com/images/icons/star_blue_16.png'), null);
  assert.equal(render(cf+'unrelated.png'), null);
});
test('preserve 12/16/24px native slot and fractional margins in LTR and RTL', () => {
  for (const width of [12,16,24,9.4]) for (const rtl of [false,true]) {
    const f=fixture(cf+'star_blue_24.png',{width,height:width+1,gap:5.6,rtl});
    const style={...f.el.nativeStyle};
    matchingRect(f.el);
    assert.equal(f.el.title,'Native title');
    assert.equal(decorated(f.el).getAttribute('aria-hidden'),'true');
    assert.equal(decorated(f.el).getAttribute('focusable'),'false');
    assert.deepEqual(f.el.nativeStyle,style);
    assert.equal(f.el.parentElement,f.parent);
    f.watcher.clear();
    assert.equal(f.parent.children.length,1);
    assert.equal(f.el.classList.contains('cc-ui-native'),false);
    assert.equal(f.observed.size,0);
    assert.equal(f.listeners.size,0);
  }
});
test('scaled ancestor and changed geometry retain precise native bounds', () => {
  const f=fixture(cf+'star_blue_16.png',{width:24,height:18,scale:1.5});
  matchingRect(f.el);
  f.el.box={left:35,top:111,width:19.2,height:16.5};
  f.resize(); matchingRect(f.el);
  f.watcher.clear();
});
test('initially hidden then shown and resized, no zero-sized stale SVG', () => {
  const f=fixture(cf+'star_blue_16.png',{hidden:true});
  assert.equal(decorated(f.el).hasAttribute('data-cc-icon-hidden'),true);
  f.el.display='inline'; f.el.box={left:71,top:25,width:12,height:12};
  f.mutate(); matchingRect(f.el);
  assert.equal(decorated(f.el).hasAttribute('data-cc-icon-hidden'),false);
  f.el.visibility='hidden'; f.mutate();
  assert.equal(decorated(f.el).hasAttribute('data-cc-icon-hidden'),true);
  f.el.visibility='visible'; f.mutate(); matchingRect(f.el);
  f.watcher.clear();
});
test('native friend clone keeps event target and only current state visible', () => {
  const f=fixture(cf+'star_gray_24.png',{profile:true,width:24,classes:['friendStar','addFriend']});
  const old=decorated(f.el);
  assert.equal(old.dataset.ccIcon,'star'); matchingRect(f.el);
  const replacement=f.native(cf+'star_yellow_24.png',{classes:[...f.el.classList]});
  replacement.classList.remove('addFriend'); replacement.classList.add('removeFriend');
  replacement.title='Remove friend'; f.el.display='none';
  f.el.after(replacement); f.mutate(f.parent,'childList',[replacement]);
  assert.equal(decorated(f.el),old);
  assert.equal(old.hasAttribute('data-cc-icon-hidden'),true);
  assert.equal(decorated(replacement).dataset.ccIcon,'star-on');
  assert.equal(decorated(replacement).child.getAttribute('fill'),'currentColor');
  matchingRect(replacement);
  assert.equal(replacement.title,'Remove friend');
  replacement.src=cf+'unrelated.png'; f.mutate(replacement);
  assert.equal(decorated(replacement),null);
  assert.equal(replacement.classList.contains('cc-ui-native'),false);
  f.watcher.clear();
  assert.deepEqual(f.parent.children,[f.el,replacement]);
  assert(!f.el.classList.contains('cc-ui-native'));
});

test('unpositioned overflow parent clips the decoration and scroll updates only that port', () => {
  const f=fixture(cf+'star_blue_16.png',{clipping:true});
  f.el.box={left:100,top:78,width:16,height:16}; f.resize();
  matchingRect(f.el);
  assert.equal(decorated(f.el).style.clipPath,'inset(0px 0px 4px 0px)');
  f.el.box={left:100,top:32,width:16,height:16}; f.scroll();
  matchingRect(f.el);
  assert.equal(decorated(f.el).style.clipPath,'inset(8px 0px 0px 0px)');
  f.el.box={left:100,top:22,width:16,height:16}; f.scroll();
  assert.equal(decorated(f.el).style.clipPath,'inset(50%)');
  f.el.box={left:100,top:50,width:16,height:16}; f.scroll();
  assert.equal(decorated(f.el).style.clipPath,''); matchingRect(f.el);
  f.watcher.clear();
});

test('cloning a decorated subtree does not leave duplicate or orphan SVG',()=>{
  const f=fixture(cf+'star_blue_16.png');
  const old=decorated(f.el);
  const clone=f.native(cf+'star_blue_16.png',{classes:[...f.el.classList]});
  const copy={...old,dataset:{...old.dataset},style:{...old.style},parentElement:null};
  f.el.after(clone); clone.after(copy);
  f.mutate(f.parent,'childList',[clone,copy]);
  assert.equal(f.parent.children.filter(x=>x.dataset?.ccIcon).length,2);
  f.watcher.clear();
  assert.deepEqual(f.parent.children,[f.el,clone]);
});

test('turning off before the clone observer fires still cleans copied decorations',()=>{
  const f=fixture(cf+'star_blue_16.png');
  const old=decorated(f.el);
  const clone=f.native(cf+'star_blue_16.png',{classes:[...f.el.classList]});
  const copy={...old,dataset:{...old.dataset},style:{...old.style},parentElement:null};
  f.el.after(clone); clone.after(copy);
  f.watcher.clear();
  assert.deepEqual(f.parent.children,[f.el,clone]);
  assert.equal(clone.classList.contains('cc-ui-native'),false);
});
