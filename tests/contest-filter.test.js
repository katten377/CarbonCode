const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/common/content.js'), 'utf8');
const start = source.indexOf('  function watchContestFilter(shell) {');
const end = source.indexOf('  function structure() {', start);
assert.ok(start >= 0 && end > start);
const watcherSource = source.slice(start, end);

function fixture({ narrow = true, route = '/contests', duplicate = false } = {}) {
  const document = { activeElement: null };
  class Node {
    constructor(name) {
      this.name = name;
      this.children = [];
      this.parentNode = null;
      this._classes = new Set();
      this.classList = {
        add: (token) => this._classes.add(token),
        remove: (token) => this._classes.delete(token),
        contains: (token) => this._classes.has(token),
      };
    }
    get isConnected() {
      return this === shell || !!this.parentNode?.isConnected;
    }
    get nextSibling() {
      const siblings = this.parentNode?.children;
      return siblings ? siblings[siblings.indexOf(this) + 1] || null : null;
    }
    contains(node) {
      return this === node || this.children.some((child) => child.contains(node));
    }
    insertBefore(node, reference = null) {
      if (node === reference) return;
      node.remove();
      const position = reference === null ? this.children.length : this.children.indexOf(reference);
      assert.ok(position >= 0);
      this.children.splice(position, 0, node);
      node.parentNode = this;
    }
    append(...nodes) {
      for (const node of nodes) this.insertBefore(node);
    }
    before(node) {
      this.parentNode.insertBefore(node, this);
    }
    replaceWith(node) {
      this.before(node);
      this.remove();
    }
    remove() {
      if (!this.parentNode) return;
      if (document.activeElement && this.contains(document.activeElement))
        document.activeElement = null;
      const siblings = this.parentNode.children;
      siblings.splice(siblings.indexOf(this), 1);
      this.parentNode = null;
    }
    focus(options) {
      assert.equal(options.preventScroll, true);
      document.activeElement = this;
    }
  }

  const shell = new Node('shell'), sidebar = new Node('sidebar'), other = new Node('other'),
    box = new Node('filter panel'), tail = new Node('tail'), list = new Node('contestList'),
    upcoming = new Node('upcoming'), table = new Node('past'), form = new Node('original form'),
    field = new Node('field');
  shell.append(sidebar, list);
  sidebar.append(other, box, tail);
  list.append(upcoming, table);
  box.append(form);
  form.append(field);
  field.value = 'Div. 3';
  const nativeHandler = () => 'original';
  form.handler = nativeHandler;
  shell.querySelector = (selector) => {
    assert.equal(selector, '#sidebar');
    return sidebar;
  };
  sidebar.querySelectorAll = (selector) => {
    assert.equal(selector, ':scope > .roundbox:has(> #gymContestsFilter > #past-contests-filter-form)');
    return duplicate ? [box, box] : [box];
  };
  shell.querySelectorAll = (selector) => {
    assert.equal(selector, '#pageContent > .contestList > .contests-table');
    return [table];
  };
  document.createComment = (label) => new Node(label);
  const listeners = new Set();
  const mq = {
    matches: narrow,
    addEventListener(type, cb) { assert.equal(type, 'change'); listeners.add(cb); },
    removeEventListener(type, cb) { assert.equal(type, 'change'); listeners.delete(cb); },
    set(matches) { this.matches = matches; for (const cb of listeners) cb(); },
  };
  const ctx = {
    document, location: { pathname: route }, shell,
    matchMedia(query) {
      assert.equal(query, '(max-width: 960px), (max-width: 1024px) and (pointer: coarse)');
      return mq;
    },
  };
  const watcher = vm.runInNewContext(watcherSource + '\nwatchContestFilter(shell)', ctx);
  return { watcher, shell, sidebar, other, box, tail, list, upcoming, table, form, field, document,
    mq, listeners, nativeHandler };
}

test('narrow contests moves only the original filter between upcoming and past, restores exact order', () => {
  const f = fixture();
  assert.deepEqual(f.list.children, [f.upcoming, f.box, f.table]);
  assert.equal(f.sidebar.children[0], f.other);
  assert.equal(f.sidebar.children[2], f.tail);
  assert.equal(f.box.classList.contains('cc-mobile-contest-filter'), true);
  assert.equal(f.box.children[0], f.form);
  assert.equal(f.form.handler, f.nativeHandler);
  assert.equal(f.form.children[0].value, 'Div. 3');
  f.mq.set(true);
  assert.deepEqual(f.list.children, [f.upcoming, f.box, f.table]);
  f.field.focus({ preventScroll: true });
  f.mq.set(false);
  assert.deepEqual(f.sidebar.children, [f.other, f.box, f.tail]);
  assert.deepEqual(f.list.children, [f.upcoming, f.table]);
  assert.equal(f.document.activeElement, f.field);
  assert.equal(f.box.classList.contains('cc-mobile-contest-filter'), false);
  f.mq.set(true);
  assert.deepEqual(f.list.children, [f.upcoming, f.box, f.table]);
  assert.equal(f.document.activeElement, f.field);
  f.watcher.clear();
  f.watcher.clear();
  assert.deepEqual(f.sidebar.children, [f.other, f.box, f.tail]);
  assert.equal(f.listeners.size, 0);
  f.mq.set(true);
  assert.equal(f.box.parentNode, f.sidebar);
});

test('desktop and paged contests: no move until narrow; theme clear restores native placement', () => {
  const f = fixture({ narrow: false, route: '/contests/page/2' });
  assert.deepEqual(f.sidebar.children, [f.other, f.box, f.tail]);
  assert.equal(f.listeners.size, 1);
  f.mq.set(true);
  assert.deepEqual(f.list.children, [f.upcoming, f.box, f.table]);
  f.watcher.clear();
  assert.deepEqual(f.sidebar.children, [f.other, f.box, f.tail]);
  assert.equal(f.box.classList.contains('cc-mobile-contest-filter'), false);
  assert.equal(f.listeners.size, 0);
});

test('unrelated route and ambiguous layout never relocate anything or register watchers', () => {
  for (const opts of [{ route: '/gyms' }, { route: '/group/g/contests' }, { duplicate: true }]) {
    const f = fixture(opts);
    assert.equal(f.watcher, null);
    assert.deepEqual(f.sidebar.children, [f.other, f.box, f.tail]);
    assert.deepEqual(f.list.children, [f.upcoming, f.table]);
    assert.equal(f.listeners.size, 0);
  }
});

test('external placeholder removal restores before saved sibling; disconnected panel stays removed', () => {
  const f = fixture();
  f.sidebar.children[1].remove();
  f.watcher.clear();
  assert.deepEqual(f.sidebar.children, [f.other, f.box, f.tail]);
  const g = fixture();
  g.box.remove();
  g.watcher.clear();
  assert.deepEqual(g.sidebar.children, [g.other, g.tail]);
  assert.equal(g.box.isConnected, false);
  assert.equal(g.listeners.size, 0);
});
