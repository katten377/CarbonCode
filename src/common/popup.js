(() => {
  const P=globalThis.FluxPrefs;
  const controls=[...document.querySelectorAll('input,select')];
  const feedback=document.querySelector('#feedback'), custom=document.querySelector('#custom');
  const en={
    theme:'Theme',dark:'Carbon',light:'Light',system:'System',off:'Original CF',layout:'Site width',stock:'Original Codeforces',roomy:'Slightly wider',
    accent:'Accent',amber:'Sport yellow',mist:'Amethyst',steel:'Steel blue',brick:'Copper red',
    winter:'Winter decoration',auto:'Automatic',on:'Always',disabled:'Off',
    language:'Language',countdown:'Countdown',contest:'Next contest',custom:'Custom event',
    customTitle:'Event name',customDate:'Date and time',motivation:'Motivation',celebrate:'Verdict animations',
    note:'Local time. The event appears on Codeforces; avoid sensitive details.',placeholder:'e.g. Olympiad'
  };
  const labels=[...document.querySelectorAll('[data-i18n]')].map(e=>[e,e.textContent]);
  let prefs={...P.defaults}, queue=Promise.resolve();
  const isEn=()=>P.language(prefs)==='en';
  function error(ru,en){feedback.textContent=isEn()?en:ru;feedback.hidden=false;}
  function translate(){
    document.documentElement.lang=P.language(prefs);
    for(const [el,ru] of labels)el.textContent=isEn()?(en[el.dataset.i18n]||ru):ru;
    document.querySelector('[name=customTitle]').placeholder=isEn()?en.placeholder:'Например, олимпиада';
  }
  function visibility(){custom.hidden=prefs.countdown!=='custom';}
  function render(){
    for(const input of controls){
      if(input.type==='checkbox')input.checked=prefs[input.name];
      else input.value=prefs[input.name]??'';
    }
    translate();visibility();
  }
  for(const input of controls)input.disabled=true;
  const storage=globalThis.browser?.storage||globalThis.chrome.storage;
  storage.local.get(P.key).then(result=>{
    prefs=P.parse(result[P.key]);render();
    for(const input of controls)input.disabled=false;
  }).catch(()=>error('Не удалось прочитать настройки.','Could not read settings.'));
  function change(event){
    const input=event.target;
    if(!controls.includes(input)||event.type==='input'&&input.name!=='customTitle')return;
    if(input.name==='customTitle'&&input.value.length>80)input.value=input.value.slice(0,80);
    const value=input.type==='checkbox'?input.checked:input.value;
    if(prefs[input.name]===value)return;
    const patch={[input.name]:value};
    prefs=P.parse({...prefs,...patch});
    translate();visibility();
    const save=async()=>{
      const latest=await storage.local.get(P.key);
      await storage.local.set({[P.key]:P.parse({...P.parse(latest[P.key]),...patch})});
    };
    queue=queue.catch(()=>{}).then(async()=>{
      if(!globalThis.navigator?.locks?.request)return save();
      let started=false;
      try{return await navigator.locks.request('carboncode-settings',()=>{started=true;return save();});}
      catch(e){if(!started)return save();throw e;}
    });
    queue.then(()=>{feedback.hidden=true;},()=>error('Не удалось сохранить настройки.','Could not save settings.'));
  }
  document.addEventListener('input',change);
  document.addEventListener('change',change);
  storage.onChanged?.addListener((changes,area)=>{
    if(area!=='local'||!changes[P.key])return;
    queue.then(()=>storage.local.get(P.key)).then(result=>{
      prefs=P.parse(result[P.key]);
      for(const input of controls){if(input===document.activeElement)continue;if(input.type==='checkbox')input.checked=prefs[input.name];else input.value=prefs[input.name]??'';}
      translate();visibility();
    }).catch(()=>{});
  });
})();
