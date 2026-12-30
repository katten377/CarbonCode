const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..', 'src', 'common');
function fixture(browserName, initial) {
  let listener, saved = structuredClone(initial), writes = 0, fail = false, hold = false, release;
  const popupOrigin = (browserName === 'chrome' ? 'chrome-extension' : 'moz-extension') + '://test-id';
  const popupURL = popupOrigin + '/popup.html';
  const runtime = { id: 'test-id', getURL: file => popupOrigin + '/' + file,
    onMessage: { addListener: fn => { listener = fn; } } };
  const storage = { local: { get: async () => ({ settings: structuredClone(saved) }), set: async value => {
    writes++;
    if (hold) { hold = false; await new Promise(resolve => { release = resolve; }); }
    if (fail) { fail = false; throw Error('write failed'); }
    saved = structuredClone(value.settings);
  } } };
  const ctx = vm.createContext({ [browserName]: { runtime, storage } });
  for (const file of ['prefs.js','settings-background.js'])
    vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx);
  const sender = { id: runtime.id, url: popupURL }, msg = (name,value) => ({ type: 'carboncode:save-setting',name,value });
  const send = (message, from=sender) => new Promise(resolve => { if (!listener(message,from,resolve)) resolve(null); });
  return { send, msg, sender, popupOrigin, saved: () => saved, writes: () => writes,
    fail: () => { fail=true; }, hold: () => { hold=true; }, release: () => release(),
    flush: () => new Promise(resolve=>setImmediate(resolve)),
    closeBeforeReply: message => listener(message,sender,()=>{throw Error('popup closed');}) };
}
for (const name of ['browser','chrome']) {
  test(name+': settings broker accepts only exact popup sender and valid named values', async()=>{
    const f=fixture(name,{}), message=f.msg('theme','light');
    for (const sender of [{...f.sender,id:'other'}, {...f.sender,url:'https://codeforces.com/'},
      {...f.sender,url:f.popupOrigin+'/custom-countdown.html'}, {...f.sender,url:f.sender.url+'?x=1'},
      {...f.sender,frameId:2}, {...f.sender,origin:'https://codeforces.com'}]) assert.equal(await f.send(message,sender),null);
    for(const bad of [null, [], {...message, extra:1}, f.msg('__proto__','x'), f.msg('theme','bad'),
      f.msg('layout','wide'), f.msg('motivation','true'), f.msg('customTitle','x'.repeat(81)), f.msg('customDate','2027-02-31T12:30')])
      assert.equal(await f.send(bad),null);
    assert.equal(f.writes(),0);
    assert.equal((await f.send(message,{...f.sender,frameId:0,origin:f.popupOrigin})).ok,true);
    assert.equal(f.saved().theme,'light');
  });
  test(name+': accepted writes survive closed popup and serialize merged changes', async()=>{
    const f=fixture(name,{theme:'dark',layout:'roomy'});
    f.hold(); assert.equal(f.closeBeforeReply(f.msg('theme','light')),true);
    const next=f.send(f.msg('accent','mint')), title=f.send(f.msg('customTitle','A')), last=f.send(f.msg('customTitle','AB'));
    await f.flush(); assert.equal(f.writes(),1); assert.equal(f.saved().theme,'dark'); f.release();
    assert((await Promise.all([next,title,last])).every(result=>result.ok));
    assert.equal(f.saved().theme,'light'); assert.equal(f.saved().layout,'roomy');
    assert.equal(f.saved().accent,'mint'); assert.equal(f.saved().customTitle,'AB');
  });
  test(name+': failed write is not replayed; corrupt settings repair remains fail-closed', async()=>{
    const f=fixture(name,{theme:'bad',accent:'steel',customTitle:'retained'});
    f.fail();const failed=f.send(f.msg('theme','dark')), unrelated=f.send(f.msg('accent','mint'));
    assert.equal((await failed).ok,false); assert.equal((await unrelated).ok,true);
    assert.equal(f.saved().theme,'off');assert.equal(f.saved().customTitle,'retained');assert.equal(f.saved().accent,'mint');
    assert.equal((await f.send(f.msg('theme','dark'))).ok,true);assert.equal(f.saved().theme,'dark');assert.equal(f.writes(),3);
  });
}
