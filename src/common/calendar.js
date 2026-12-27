globalThis.FluxCalendar = (() => {
  const local = iso => Date.parse(iso + '+03:00');
  const winterStart = local('2026-12-31T00:00:00');
  const winterEnd = local('2027-01-11T00:00:00');
  const key='contestCountdownCache', retryKey='contestCountdownRetryAt', ttl=15*60*1000, retry=5*60*1000, maxAge=6*60*60*1000;
  function customTime(s) {
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s))return NaN;
    const d=new Date(s);
    if(!Number.isFinite(+d))return NaN;
    const str=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')+'T'+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
    return str===s?+d:NaN;
  }
  function format(start,now,lang='ru'){
    const [day,hour,min]=lang==='ru'?['д','ч','м']:['d','h','m'];
    const m=Math.max(0,Math.ceil((start-now)/60000)), d=Math.floor(m/1440), h=Math.floor(m%1440/60);
    return d?d+day+' '+h+hour:h?h+hour+' '+m%60+min:m+min;
  }
  function clean(items,api=false,after=-1) {
    if(!Array.isArray(items))return [];
    return items.flatMap(c=>{
      const start=api?c?.startTimeSeconds*1000:c?.start;
      if(!c||api&&c.phase!=='BEFORE'||!Number.isSafeInteger(c.id)||c.id<=0||!Number.isSafeInteger(start)||start<0||start<=after||typeof c.name!=='string'||!c.name.trim())return [];
      return [{id:c.id,name:c.name.trim().slice(0,200),start}];
    }).sort((a,b)=>a.start-b.start||a.id-b.id).slice(0,100);
  }
  function decode(raw,now){
    if(raw?.status!=='OK'||!Array.isArray(raw.result))throw Error('Invalid API response');
    const before=raw.result.filter(c=>c?.phase==='BEFORE');
    if(before.some(c=>!Number.isSafeInteger(c.id)||c.id<=0||!Number.isSafeInteger(c.startTimeSeconds)||c.startTimeSeconds<=0||typeof c.name!=='string'||!c.name.trim()))throw Error('Incomplete schedule');
    return clean(before,true,now);
  }
  function create(storage,fetcher,clock=Date.now,locks=globalThis.navigator?.locks){
    let pending=null;
    async function run(){
      let old,attempted;
      try{old=(await storage.get(key))[key];attempted=(await storage.get(retryKey))[retryKey];}catch{}
      const now=clock(), stamp=v=>Number.isSafeInteger(v)&&v>0&&v<=now?v:0;
      const at=stamp(old?.at), age=at?now-at:Infinity, valid=age<maxAge&&Array.isArray(old?.items);
      const items=valid?clean(old.items):[], previous=Math.max(stamp(attempted),stamp(old?.attempt)), wait=previous?now-previous:Infinity;
      if(valid&&age<ttl)return {items,stale:false,next:at+ttl};
      if(wait<retry)return {items,stale:valid,error:!valid,next:previous+retry};
      try{
        const abort=new AbortController(), timer=setTimeout(()=>abort.abort(),10000);
        let fresh;
        try{
          const resp=await fetcher('/api/contest.list?gym=false',{credentials:'omit',cache:'no-store',signal:abort.signal});
          if(!resp.ok)throw Error('API unavailable');
          fresh=decode(await resp.json(),clock());
        }finally{clearTimeout(timer);}
        const at=clock();
        try{await storage.set({[key]:{at,items:fresh}});}catch{}
        return {items:fresh,stale:false,next:at+ttl};
      }catch{
        const attempt=clock();
        try{await storage.set({[retryKey]:attempt});}catch{}
        return {items,stale:valid,error:!valid,next:attempt+retry};
      }
    }
    function get(){
      if(!pending){
        pending=Promise.resolve().then(async()=>{
          if(!locks?.request)return run();
          let started=false;
          try{return await locks.request('carboncode-contest-list',()=>{started=true;return run();});}
          catch(e){if(!started)return run();throw e;}
        }).catch(()=>({items:[],error:true,next:clock()+retry})).finally(()=>{pending=null;});
      }
      return pending;
    }
    return {get};
  }
  return Object.freeze({customTime,format,clean,decode,create,key,winterOn:(now=Date.now())=>now>=winterStart&&now<winterEnd});
})();
