const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path=require('node:path'), vm=require('node:vm');
const root=path.join(__dirname,'..','src','common');
function fixture(browser, db={}) {
  let listener, calls=0, settingsFail=false, now=Date.now();
  class Clock extends Date { static now(){return now;} }
  const runtime={id:'test-id',onMessage:{addListener:fn=>{listener=fn;}}};
  const storage={local:{get:async k=>{if(settingsFail&&k==='settings')throw Error('offline');return {[k]:db[k]};},set:async o=>Object.assign(db,o)}};
  const api={runtime,storage};
  const ctx=vm.createContext({[browser]:api,Date:Clock,performance:{now:()=>now},URL,AbortController,TextDecoder,TextEncoder,setTimeout,clearTimeout,
    fetch:async(url,opt)=>{
      calls++; assert.equal(url,'https://codeforces.com/api/contest.list?gym=false');
      assert.equal(opt.credentials,'omit'); assert.equal(opt.redirect,'error'); assert.equal(opt.referrerPolicy,'no-referrer');
      return {ok:true,status:200,url,json:async()=>({status:'OK',result:[{id:7,name:'Round',phase:'BEFORE',startTimeSeconds:Math.floor(now/1000)+3600}]})};
    }});
  for(const name of ['prefs.js','calendar.js','api-rate.js','schedule-background.js'])
    vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),ctx);
  const sender={id:'test-id',frameId:0,tab:{id:42,incognito:false},url:'https://codeforces.com/contests'};
  const message={type:'carboncode:contest-schedule'};
  const send=(s=sender,m=message)=>new Promise(resolve=>{if(!listener(m,s,resolve))resolve(null);});
  return {send,sender,message,calls:()=>calls,db,fail:()=>{settingsFail=true;},advance:n=>{now+=n;}};
}
for(const browser of ['browser','chrome']){
  test(browser+' broker merges concurrent tabs, uses only fixed public request and reuses cache',async()=>{
    const f=fixture(browser);
    const results=await Promise.all(Array.from({length:8},(_,id)=>f.send({...f.sender,tab:{id,incognito:false}})));
    assert.equal(f.calls(),1); assert(results.every(r=>r.items[0].id===7));
    assert.deepEqual(Object.keys(f.db).sort(),['codeforcesApiRate','contestCountdownAttemptAt','contestCountdownCache']);
    const restarted=fixture(browser,f.db); assert.equal((await restarted.send()).items[0].id,7);assert.equal(restarted.calls(),0);
  });
  test(browser+' broker denies untrusted origins, forged URLs, disabled mode and private-only refresh',async()=>{
    const f=fixture(browser);
    assert.equal(await f.send({...f.sender,url:'https://evil.example/'}),null);
    assert.equal(await f.send({...f.sender,frameId:1}),null);
    assert.equal(await f.send(f.sender,{...f.message,url:'https://evil.example'}),null);
    assert.equal(await f.send({...f.sender,tab:{id:1,incognito:true}}),null);
    for(const invalid of ['garbage',[],{theme:'bad'},{countdown:'bad'}]){f.db.settings=invalid;assert.equal(await f.send(),null);}
    f.db.settings={theme:'off'}; assert.equal(await f.send(),null);
    f.db.settings={countdown:'custom'}; assert.equal(await f.send(),null);
    f.fail();assert.equal(await f.send(),null);
    assert.equal(f.calls(),0);assert.deepEqual(Object.keys(f.db),['settings']);
  });
}
