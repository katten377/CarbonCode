const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/common/icons.js'), 'utf8');

// Exercise the actual classifier and SVG factory in isolation from the watcher/geometry
// tests. Expose the private classifier in this VM only; production API stays unchanged.
const seam = 'return Object.freeze({ make, watch });';
assert.equal(source.split(seam).length, 2);
const cf = '//codeforces.com/codeforces.org/s/11024/images/icons/';
function node() {
  const attrs = new Map();
  return {
    setAttribute(k,v) { attrs.set(k,v); },
    getAttribute(k) { return attrs.get(k); },
    append(n) { this.child = n; },
  };
}
const context = { URL, location: { href: 'https://codeforces.com/profile/tourist' },
  document: { createElementNS: node } };
vm.runInNewContext(source.replace(seam, 'return Object.freeze({ make, watch, type });'), context);
const { type, make } = context.CarbonCodeIcons;

function fixture(tagName, src = '', classes = [], { prose = false, profile = false, team = false } = {}) {
  const classSet = new Set(classes);
  return {
    tagName, src, classList: classSet,
    getAttribute(key) { return key === 'src' ? this.src : null; },
    closest(selector) {
      if (selector === '.ttypography,.problem-statement') return prose ? this : null;
      if (selector === '.user-info,.info') return profile ? this : null;
      if (selector === '.datatable td.left') return team ? this : null;
      const found = /^img\.(\w+)$/.exec(selector);
      if (found) return tagName === 'IMG' && classSet.has(found[1]) ? this : null;
      return null;
    },
    replaceClass(from,to) { classSet.delete(from); classSet.add(to); },
  };
}
function image(filename, cls=[], opts={}) { return fixture('IMG',cf+filename,cls,opts); }
function icon(kind) { return make(kind,'cc-ui-svg').child; }

test('friend star uses native add/remove state and never mistakes profile friend count for a toggle', () => {
  const friend = image('star_gray_24.png',['addFriend','friendStar'],{profile:true});
  assert.equal(type(friend),'star');
  assert.equal(icon(type(friend)).getAttribute('fill'),'none');
  friend.src = cf+'star_yellow_24.png';
  friend.replaceClass('addFriend','removeFriend');
  assert.equal(type(friend),'star-on');
  assert.equal(icon(type(friend)).getAttribute('fill'),'currentColor');
  friend.src = cf+'star_gray_24.png';
  friend.replaceClass('removeFriend','addFriend');
  assert.equal(type(friend),'star');
  // Codeforces clones the IMG (including extension markers) and then hides the old one.
  const clone = image('star_yellow_24.png',['removeFriend','friendStar','cc-ui-native'],{profile:true});
  assert.equal(type(clone),'star-on');
  assert.equal(type(friend),'star');
  assert.equal(type(image('star_yellow_24.png',[],{profile:true})),'users');
  assert.equal(type(image('star_gray_24.png',[],{profile:true})),null);
  assert.equal(type(fixture('IMG','https://example.test/images/star_gray_24.png',['addFriend','friendStar'])),null);
});

test('sidebar update, comment and help icons map exactly while author-created prose remains untouched', () => {
  assert.equal(type(image('x-update-12x12.png')),'refresh');
  assert.equal(type(image('comment-12x12.png')),'comment');
  assert.equal(type(fixture('I','',['icon-question-sign','clickable-title'])),'question');
  assert.equal(type(fixture('I','',['icon-question-sign'],{prose:true})),null);
  assert.equal(type(image('comment-12x12.png',[],{prose:true})),null);
  assert.equal(type(fixture('IMG','https://example.test/images/comment-12x12.png')),null);
  assert.notEqual(icon('question').getAttribute('d'),icon('info').getAttribute('d'));
});

test('catalog collapse and expand follow the native class transition and use distinct glyphs', () => {
  const control = fixture('I','',['_CatalogViewFrame_catalog-action-icon','icon-collapse']);
  assert.equal(type(control),'collapse');
  control.replaceClass('icon-collapse','icon-expand');
  assert.equal(type(control),'expand');
  assert.notEqual(icon('collapse').getAttribute('d'),icon('expand').getAttribute('d'));
  assert.equal(icon('collapse').getAttribute('fill'),'none');
  assert.equal(icon('expand').getAttribute('fill'),'none');
  control.replaceClass('icon-expand','icon-collapse');
  assert.equal(type(control),'collapse');
});

test('native diagnostics warning and team table service icons are exact and preserve authored images', () => {
  const hint = fixture('I','',['icon-warning-sign','diagnosticsHint','diagnostics-icon']);
  assert.equal(type(hint),'warning');
  assert.equal(type(fixture('I','',['icon-warning-sign'],{prose:true})),null);
  assert.notEqual(icon('warning').getAttribute('d'),icon('info').getAttribute('d'));
  assert.equal(type(image('team.png',[],{team:true})),'users');
  assert.equal(type(image('team.png')) ,null);
  assert.equal(type(image('team.png',[],{team:true,prose:true})),null);
  assert.equal(type(fixture('IMG','https://example.test/images/icons/team.png',[],{team:true})),null);
});
