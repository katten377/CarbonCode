const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..','src','common');
function context(lang='ru-RU'){
  const ctx=vm.createContext({Date,AbortController,setTimeout,clearTimeout,navigator:{language:lang}});
  for(const name of ['prefs.js','calendar.js'])vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),ctx);
  return {P:ctx.FluxPrefs,C:ctx.FluxCalendar};
}
function fixture(C){
  let now=Date.now(), db={},calls=0,fail=false;
  const storage={get:async k=>({[k]:db[k]}),set:async o=>Object.assign(db,o)};
  const mk=(id,offset,phase='BEFORE')=>({id,name:'Round '+id,startTimeSeconds:Math.floor((now+offset)/1000),phase});
  let result=[mk(5,10000000),mk(2,1000000),mk(3,-100000),mk(7,3000000,'FINISHED')];
  const api=async(url,opt)=>{calls++;assert.equal(url,'/api/contest.list?gym=false');assert.equal(opt.credentials,'omit');if(fail)throw Error('offline');return{ok:true,json:async()=>({status:'OK',result})};};
  return {storage,api,clock:()=>now,calls:()=>calls,advance:m=>{now+=m;},offline:()=>{fail=true;},db,setResult:v=>{result=v;},mk,source:()=>C.create(storage,api,()=>now,null)};
}
test('defaults, migration, locale, explicit date validation',()=>{
 const {P,C}=context();assert.equal(P.parse().countdown,'contest');assert.equal(P.language(P.parse()),'ru');
 assert.equal(P.language(P.parse({lang:'en'})),'en');assert.equal(P.parse({region:false}).countdown,'off');
 assert.equal(P.parse({customTitle:'x'.repeat(100)}).customTitle.length,80);
 assert.equal(P.parse({customDate:'2027-02-31T12:30'}).customDate,'');
 assert(Number.isNaN(C.customTime('2027-02-31T12:30')));assert(Number.isFinite(C.customTime('2027-01-03T08:30')));
});
test('compact RU/EN countdown',()=>{
 const {C}=context();const now=Date.now();assert.equal(C.format(now+90000000,now,'ru'),'1д 1ч');
 assert.equal(C.format(now+90000000,now,'en'),'1d 1h');assert.equal(C.format(now+4200000,now,'ru'),'1ч 10м');
});
test('schedule sorting, deduplication and cache hit',async()=>{
 const {C}=context(),f=fixture(C),source=f.source();
 const [a,b]=await Promise.all([source.get(),source.get()]);assert.equal(f.calls(),1);assert.equal(a.items[0].id,2);assert.equal(b.items[1].id,5);
 assert.equal(a.items.length,2);await source.get();assert.equal(f.calls(),1);
});
test('cache retry and expiry',async()=>{
 const {C}=context(),f=fixture(C),source=f.source();await source.get();f.advance(16*60000);f.offline();
 const a=await source.get();assert.equal(f.calls(),2);assert.equal(a.stale,true);await source.get();assert.equal(f.calls(),2);
 f.advance(7*3600000);const b=await source.get();assert.equal(b.error,true);assert.equal(b.items.length,0);
});
test('malformed dates / API responses cannot become healthy results',()=>{
 const {C}=context(),now=Date.now();assert.throws(()=>C.decode({status:'FAILED'},now));
 assert.throws(()=>C.decode({status:'OK',result:[{phase:'BEFORE',id:10,name:'No date'}]},now));
 const old=Array.from({length:105},(_,i)=>({phase:'BEFORE',id:i+1,name:'Past '+i,startTimeSeconds:Math.floor(now/1000)-100-i}));
 old.push({phase:'BEFORE',id:200,name:'Future',startTimeSeconds:Math.floor(now/1000)+1000});
 assert.equal(C.decode({status:'OK',result:old},now)[0].id,200);
 assert.equal(C.decode({status:'OK',result:[]},now).length,0);
});
test('cache corruption and unavailable lock fall back to API',async()=>{
 const {C}=context(),f=fixture(C);f.db[C.key]={at:String(f.clock()),items:[]};
 const source=C.create(f.storage,f.api,f.clock,{request:async()=>{throw Error('Unavailable')}});
 const a=await source.get();assert.equal(f.calls(),1);assert.equal(typeof a.next,'number');assert.equal(a.items[0].id,2);
});
test('failed refresh cannot overwrite the successful schedule',async()=>{
 const {C}=context(),f=fixture(C);const source=f.source();await source.get();const prior=JSON.stringify(f.db[C.key]);
 f.advance(16*60000);f.offline();await source.get();assert.equal(JSON.stringify(f.db[C.key]),prior);
});
