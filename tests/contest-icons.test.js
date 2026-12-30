const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname,'../src/common/icons.js'), 'utf8');
const seam = 'return Object.freeze({ make, watch });';
assert.ok(src.includes(seam));
function node() {
  const values = new Map();
  return { setAttribute:(k,v)=>values.set(k,v),getAttribute:k=>values.get(k),append(n){this.child=n;} };
}
const location = { href:'https://codeforces.com/gyms?locale=en' };
const context = { URL, location, document:{createElementNS:node} };
vm.runInNewContext(src.replace(seam,'return Object.freeze({ make, watch, type });'),context);
const {make,type}=context.CarbonCodeIcons;
const cf='//codeforces.com/codeforces.org/s/82807/images/icons/';
function icon(kind){return make(kind,'cc-ui-svg').child;}
function fixture(tagName, classes=[], source='', options={}) {
  const cls=new Set(classes);
  return {tagName,classList:cls,getAttribute:(k)=>k==='src'?source:null,
    closest:(s)=>s==='.ttypography,.problem-statement'&&options.prose||
                 s==='.datatable td.right > div[title] > img'&&options.level ? {} : null,
    switch(from,to){cls.delete(from);cls.add(to);}
  };
}
test('real catalog folder and file glyphs preserve independent shapes and native class state',()=>{
  let folder=fixture('I',['icon-folder-open-alt']);
  assert.equal(type(folder),'folderOpen');
  folder.switch('icon-folder-open-alt','icon-folder-close-alt');
  assert.equal(type(folder),'folder');
  assert.notEqual(icon('folderOpen').getAttribute('d'),icon('folder').getAttribute('d'));
  assert.equal(type(fixture('I',['icon-file-text-alt'])),'note');
  assert.notEqual(icon('folderOpen').getAttribute('d'),icon('note').getAttribute('d'));
  assert.equal(type(fixture('I',['icon-folder-open-alt'],'',{prose:true})),null);
});
test('native sidebar chevrons track all four directions distinctly',()=>{
  const el=fixture('I',['sidebar-caption-icon','las','la-angle-down']);
  const paths=new Set;
  for(const [prior,current,kind] of [['la-angle-down','la-angle-down','down'],['la-angle-down','la-angle-up','chevronUp'],['la-angle-up','la-angle-left','chevronLeft'],['la-angle-left','la-angle-right','chevronRight']]){
    el.switch(prior,current);assert.equal(type(el),kind);paths.add(icon(kind).getAttribute('d'));
  }
  assert.equal(paths.size,4);
  assert.equal(type(fixture('I',['las','la-angle-down'],'',{prose:true})),null);
});
test('gym/group difficulty stars exact native asset and list scope, never a favorite',()=>{
  const el=fixture('IMG',[],cf+'star_yellow_16.png',{level:true});
  for(const pathname of ['/gym','/gyms','/gyms/page/2','/group/MWSDmqGsZm/contests']){
    location.href='https://codeforces.com'+pathname+'?locale=en';
    assert.equal(type(el),'contest-level-star');
  }
  assert.equal(icon('contest-level-star').getAttribute('fill'),'currentColor');
  location.href='https://codeforces.com/profile/tourist';
  assert.equal(type(el),null);
  location.href='https://codeforces.com/group/MWSDmqGsZm/contests';
  assert.equal(type(fixture('IMG',[],cf+'star_yellow_16.png')),null);
  assert.equal(type(fixture('IMG',[],cf+'star_yellow_16.png',{level:true,prose:true})),null);
  assert.equal(type(fixture('IMG',[],'https://example.test/images/icons/star_yellow_16.png',{level:true})),null);
  assert.equal(type(fixture('IMG',[],cf+'star_yellow_24.png',{level:true})),'users');
});
