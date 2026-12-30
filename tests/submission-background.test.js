const test = require('node:test'), assert = require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..','src','common');
const load=(ctx, names)=>{for(const n of names) vm.runInContext(fs.readFileSync(path.join(root,n),'utf8'),ctx);};
const obj=v=>JSON.parse(JSON.stringify(v));
const row={id:123,contestId:2301,index:'C'};
const record=(patch={})=>({...row,verdict:'TESTING',testset:'TESTS',passedTestCount:8,creationTimeSeconds:1700000000,
  author:{contestId:2301,participantType:'PRACTICE',ghost:false,members:[{handle:'MyHandle'}]},
  problem:{contestId:2301,index:'C',type:'PROGRAMMING'},...patch});
function fixture(browser='browser',db={}) {
  let wall=1700000000000,mono=0,result={status:'OK',result:[record()]},failure=null, failWrite=false;
  const listeners=[],calls=[];
  class Clock extends Date {static now(){return wall;}}
  const storage={get:async k=>({[k]:db[k]}),set:async o=>{if(failWrite)throw Error('storage');Object.assign(db,o);}};
  const api={runtime:{id:'test-id',onMessage:{addListener:fn=>listeners.push(fn)}},storage:{local:storage}};
  const ctx=vm.createContext({[browser]:api,URL,Date:Clock,performance:{now:()=>mono},AbortController,TextDecoder,TextEncoder,setTimeout,clearTimeout,
    fetch:async(url,opt)=>{
      calls.push({url,mono});assert.equal(opt.credentials,'omit');assert.equal(opt.redirect,'error');assert.equal(opt.referrerPolicy,'no-referrer');assert.equal(opt.cache,'no-store');
      if(failure instanceof Error)throw failure;
      if(failure)return {ok:false,status:failure.code,url,headers:{get:k=>k.toLowerCase()==='retry-after'?failure.retry:null}};
      const raw=url.includes('contest.list')?{status:'OK',result:[{id:8,name:'Round',phase:'BEFORE',startTimeSeconds:Math.floor(wall/1000)+3600}]}:result;
      return {ok:true,status:200,url,json:async()=>raw};
    }});
  load(ctx,['prefs.js','calendar.js','api-rate.js','submission-api.js','schedule-background.js','submission-background.js']);
  const sender={id:'test-id',frameId:0,tab:{id:42,incognito:false,active:true},url:'https://codeforces.com/submissions/MyHandle'};
  const message={type:'carboncode:submission-progress',handle:'MyHandle',rows:[row]};
  const send=(s=sender,m=message)=>new Promise(resolve=>{for(const fn of listeners)if(fn(m,s,resolve))return;resolve(null);});
  return {ctx,db,calls,sender,message,send,advance:n=>{wall+=n;mono+=n;},wall:n=>{wall+=n;},result:r=>result=r,fail:e=>failure=e,failWrite:()=>failWrite=true};
}
for(const browser of ['browser','chrome']){
  test(browser+' actual broker: 2010 ms global across tabs and schedule, restart with clock jumps',async()=>{
    const f=fixture(browser);
    assert.deepEqual(obj(await f.send()),{status:'ok',rows:[{...row,verdict:'TESTING',testset:'TESTS',passed:8,created:1700000000000}]});
    assert.equal(f.calls[0].url,'https://codeforces.com/api/user.status?handle=myhandle&from=1&count=30');
    assert.equal((await f.send({...f.sender,tab:{id:43,incognito:false,active:true}})).status,'busy');
    f.wall(9000000);f.advance(2009);assert.equal((await f.send()).status,'busy');f.advance(1);
    assert.equal((await f.send()).status,'ok');assert.equal(f.calls[1].mono-f.calls[0].mono,2010);
    f.advance(2010);assert.equal((await f.send({...f.sender,url:'https://codeforces.com/contests'},{type:'carboncode:contest-schedule'})).items[0].id,8);
    assert.equal((await f.send()).status,'busy');
    const persisted=JSON.stringify(f.db); assert(!/myhandle|MyHandle|123:2301|passedTestCount/.test(persisted));
    const restart=fixture(browser,f.db);assert.equal((await restart.send()).status,'busy');restart.advance(2009);assert.equal((await restart.send()).status,'busy');
    // The restart clock is earlier than the persisted stamp: conservative full interval.
    restart.advance(1);assert.equal((await restart.send()).status,'ok');
    assert.equal(restart.calls.length,1);
  });
  test(browser+' sender, own path, settings and context fail closed',async()=>{
    const f=fixture(browser),s=f.sender,m=f.message;
    const invalid=[
      [{...s,id:'other'},m],[{...s,frameId:1},m],[{...s,tab:{id:42,incognito:true,active:true}},m],
      [{...s,tab:{id:42,incognito:false,active:false}},m],[{...s,url:'https://evil.example/submissions/MyHandle'},m],
      [{...s,origin:'https://evil.example'},m],[{...s,url:'https://codeforces.com/submissions/Other'},m],
      [{...s,url:'https://codeforces.com/group/ABC/contest/2301/my'},m],[{...s,url:'https://codeforces.com/gym/2301/my'},m],
      [{...s,url:'https://codeforces.com/contest/2302/my'},m],[{...s,url:'https://codeforces.com/contest/2301/status'},m],
      [{...s,url:'https://codeforces.com/submissions/MyHandle?groupCode=ABC'},m],
      [s,{...m,handle:'Other'}],[s,{...m,handle:'x&apiKey=secret'}],[s,{...m,rows:[row,row]}],
      [s,{...m,rows:[{...row,index:'C?x'}]}],[s,{...m,url:'https://evil.example'}],
    ];
    for(const [sender,msg] of invalid)assert.equal(await f.send(sender,msg),null);
    for(const settings of [{theme:'off'},{theme:'invalid'},'garbage']){f.db.settings=settings;assert.equal((await f.send()).status,'off');}
    assert.equal(f.calls.length,0);assert.equal(f.db.codeforcesApiRate,undefined);
    f.db.settings={theme:'dark'};assert.equal((await f.send({...s,url:'https://codeforces.com/contest/2301/my'})).status,'ok');
  });
  test(browser+' API verifies owner/solo practice/problem and ignores contradictory records',async()=>{
    const f=fixture(browser);const S=f.ctx.CarbonCodeSubmission;
    const invalid=[
      record({author:{participantType:'CONTESTANT',members:[{handle:'MyHandle'}]}}),
      record({author:{participantType:'PRACTICE',teamId:5,members:[{handle:'MyHandle'}]}}),
      record({author:{participantType:'PRACTICE',ghost:true,members:[{handle:'MyHandle'}]}}),
      record({author:{participantType:'PRACTICE',members:[{handle:'Other'}]}}),
      record({author:{participantType:'PRACTICE',members:[{handle:'MyHandle'},{handle:'Other'}]}}),
      record({contestId:42}),record({problem:{contestId:2301,index:'D',type:'PROGRAMMING'}}),
      record({problem:{contestId:2301,index:'C',type:'QUESTION'}}),record({passedTestCount:-1}),record({passedTestCount:1.2}),
      record({testset:'SAMPLES'}),record({verdict:'PARTIAL'}),record({creationTimeSeconds:NaN}),
    ];
    for(const bad of invalid)assert.equal(S.decode({status:'OK',result:[bad]},'myhandle',[row]).length,0);
    for(const pair of [[record(),record({verdict:'OK'})],[invalid[0],record()],[record(),invalid[0]]])assert.equal(S.decode({status:'OK',result:pair},'myhandle',[row]).length,0);
    f.result({status:'OK',result:[record({verdict:'OK',testset:'PRETESTS'}),record({id:900})]});
    assert.deepEqual(obj((await f.send()).rows),[{...row,verdict:'OK',testset:'PRETESTS',passed:8,created:1700000000000}]);
    f.advance(2010);f.result({status:'OK',result:[invalid[0]]});assert.deepEqual(obj(await f.send()),{status:'ok',rows:[],blocked:[123]});
  });
  test(browser+' FAILED, 429 Retry-After, network abort and storage failure back off safely',async()=>{
    const f=fixture(browser);f.result({status:'FAILED',comment:'rate limit'});assert.equal((await f.send()).status,'error');
    f.advance(29999);assert.equal((await f.send()).status,'busy');f.advance(1);f.fail({code:429,retry:'600'});assert.equal((await f.send()).status,'error');
    f.advance(599999);assert.equal((await f.send()).status,'busy');f.advance(1);f.fail(new Error('AbortError'));assert.equal((await f.send()).status,'error');
    f.advance(30000);f.fail(null);f.failWrite();assert.equal((await f.send()).status,'error');assert.equal(f.calls.length,3);
  });
}
test('rate queue holds complete response, never overlaps, sleeps exactly until 2010 monotonic ms',async()=>{
 const ctx=vm.createContext({Date,performance: {now:()=>0},setTimeout,clearTimeout});load(ctx,['api-rate.js']);
 let mono=0,wall=1700000000000,db={},release,started=[];
 const gate=ctx.CarbonCodeApiRate.create({get:async k=>({[k]:db[k]}),set:async x=>Object.assign(db,x)},()=>wall,()=>mono,async n=>{mono+=n;});
 const first=gate.run(()=>{started.push(mono);return new Promise(r=>release=r);});
 while(!release)await new Promise(r=>setImmediate(r));
 const second=gate.run(()=>{started.push(mono);return 'second';},{wait:true});
 assert.equal(await gate.run(()=>{throw Error('overlap');}),null);
 assert.deepEqual(started,[0]);mono=100;wall+=100;release('first');assert.equal(await first,'first');assert.equal(await second,'second');
 assert.deepEqual(started,[0,2010]);
});
