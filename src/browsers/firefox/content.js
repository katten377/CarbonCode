(() => {
  const P=globalThis.FluxPrefs,C=globalThis.FluxCalendar;
  const mq=matchMedia('(prefers-color-scheme: dark)');
  let prefs=P.defaults,ready=false,updated=false,view,timer,settingsLoaded=false;
  let contestData=null,contestPending=false,contestNext=0,lastContestPaint=0;
  const contestSource=C.create(browser.storage.local,fetch.bind(globalThis));
  const files={normal:'brand.png',winter:'brand-winter.png'};
  const root=()=>document.documentElement;
  const asset=f=>browser.runtime.getURL('assets/'+f);
  const nativeLogo='img[src*="codeforces-logo"],img[alt*="codeforces" i]:not(.fx-logo)';
  function winterMode(now) {
    if(prefs.winter!=='auto')return prefs.winter==='on';
    const logo=document.querySelector('#header')?.querySelector(nativeLogo);
    return /(?:^|\/)(?:ny-|new[-_]?year[-_])/i.test(logo?.getAttribute('src')||'')||C.winterOn(now);
  }
  function n(tag,cls,value) {
    const x=document.createElement(tag); if(cls)x.className=cls;if(value)x.textContent=value;return x;
  }
  function picture(cls,alt,source) {
    const x=n('img',cls);x.alt=alt;x.decoding='async';if(source)x.src=asset(source);return x;
  }
  function logoFilter() {
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('class','fx-defs');svg.setAttribute('width','0');svg.setAttribute('height','0');svg.setAttribute('aria-hidden','true');
    const f=document.createElementNS(ns,'filter');f.setAttribute('id','fx-dark-logo');
    f.setAttribute('color-interpolation-filters','sRGB');
    function primitive(type,attrs){const m=document.createElementNS(ns,type);for(const [k,v] of Object.entries(attrs))m.setAttribute(k,v);f.append(m);}
    primitive('feColorMatrix',{type:'matrix',values:'0 0 0 0 .90  0 0 0 0 .91  0 0 0 0 .92  -1.6 -5.35 -.55 0 1.28',result:'lit'});
    primitive('feComposite',{in:'lit',in2:'SourceAlpha',operator:'in',result:'ink'});
    primitive('feComposite',{in:'ink',in2:'SourceGraphic',operator:'over'});
    svg.append(f);document.body.prepend(svg);return svg;
  }
  function bellIcon(header) {
    const native=header.querySelector('.header-bell__img,.header-bell > img,.header-bell img[src*="bell" i],.lang-chooser img[src*="bell" i],.lang-chooser img[src*="/notification" i]')||
      header.querySelector('.header-bell > :is(i,svg):not(.fx-bell-icon)');
    if(!native)return null;
    const control=native.closest('.header-bell,button,a,[role=button]');
    const hasCount=!!native.querySelector('[class*="count"],[class*="badge"]');
    const skin=hasCount?'fx-bell-surface':'fx-bell-native';
    const icon=globalThis.FluxIcons.make('bell','fx-bell-icon');
    native.classList.add(skin);
    control?.classList.add('fx-bell-control');
    if(hasCount)native.prepend(icon);else native.after(icon);
    return {native,icon,control,skin};
  }
  function clearBell(bell) {
    if(!bell)return;
    bell.native.classList.remove(bell.skin);
    bell.control?.classList.remove('fx-bell-control');
    bell.icon.remove();
  }
  function compactBellRow(header,bell) {
    if(!bell)return null;
    const chooser=header.querySelector('.lang-chooser');
    const firstFlag=chooser?.querySelector('a[href*="locale="], a:has(img[src*="/flags/"])');
    const anchor=bell.control||bell.native;
    if(!firstFlag||!chooser.contains(anchor))return null;
    let row=anchor.parentElement;
    while(row&&row!==chooser&&!row.contains(firstFlag))row=row.parentElement;
    if(!row)return null;
    const align=row!==chooser&&!row.querySelector('a[href*="/profile/"],a[href*="logout"]');
    const separated=[];
    const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);
    for(let text=walker.nextNode();text;text=walker.nextNode()){
      if(/^\s*\|\s*$/.test(text.data)&&(anchor.compareDocumentPosition(text)&Node.DOCUMENT_POSITION_FOLLOWING)&&
          (firstFlag.compareDocumentPosition(text)&Node.DOCUMENT_POSITION_PRECEDING)&&!anchor.contains(text)){
        separated.push([text,text.data]);text.data='';
      }
    }
    if(align)row.classList.add('fx-header-tools');
    return ()=>{if(align)row.classList.remove('fx-header-tools');for(const [text,data] of separated)if(!text.data)text.data=data;};
  }
  function watchBell(header) {
    const state={current:bellIcon(header)};
    let restoreRow=compactBellRow(header,state.current);
    const changes=new MutationObserver(()=>{
      if(state.current?.native.isConnected&&state.current.icon.isConnected)return;
      restoreRow?.();clearBell(state.current);
      state.current=bellIcon(header);
      restoreRow=compactBellRow(header,state.current);
    });
    changes.observe(header,{childList:true,subtree:true});
    return {clear(){changes.disconnect();restoreRow?.();clearBell(state.current);}};
  }
  function invitationStates(page) {
    const marked=[];
    if(!/^\/(?:groups?(?:\/|$)|profile\/[^/]+\/groups?(?:\/|$))/i.test(location.pathname))return marked;
    const clean=t=>t.trim().replace(/\s+/g,' ').toLowerCase();
    const status={
      'принято':'accepted','accepted':'accepted',
      'ожидает ответа':'pending','pending':'pending','приглашён':'pending','приглашен':'pending',
      'отклонено':'declined','declined':'declined','rejected':'declined',
    };
    for(const table of page.querySelectorAll('table')){
      const h=[...table.querySelectorAll('th,tr.header td')].find(x=>/^(приглашение|invitation)$/.test(clean(x.textContent)));
      if(!h)continue;
      for(const row of table.rows){
        const cell=row.cells[h.cellIndex];
        if(!cell||cell===h)continue;
        const state=status[clean(cell.textContent)];
        if(!state)continue;
        const nodes=[...cell.querySelectorAll('span,a,b,strong,div')].filter(el=>status[clean(el.textContent)]===state);
        for(const node of nodes.length?nodes:[cell]){
          node.dataset.fxInvitation=state;marked.push(node);
        }
      }
    }
    return marked;
  }
  function revealActiveMenu() {
    if(!view)return;
    for(const menu of document.querySelectorAll('.fx-site-nav,.second-level-menu')){
      if(menu.scrollWidth<=menu.clientWidth) continue;
      const link=menu.querySelector('li:is(.current,.selected,.selectedLava) a');
      if(!link)continue;
      const box=menu.getBoundingClientRect(), item=link.getBoundingClientRect();
      if(item.left<box.left||item.right>box.right)
        menu.scrollLeft+=(item.left+item.right-box.left-box.right)/2;
    }
  }
  function scorePanels() {
    const marked=[];
    function tag(el,kind){el.dataset.fxScore=kind;marked.push(el);}
    const label=el=>el?.textContent.replace(/\s+/g,' ').trim()||'';
    for(const table of document.querySelectorAll('#sidebar .roundbox table')){
      if(table.closest('form')||table.rows.length<2)continue;
      const panel=table.closest('.roundbox');
      const rows=Array.from(table.rows).filter(r=>r.cells.length===2);
      if(!rows.length)continue;
      const title=label(panel.querySelector('.caption')).replace(/^[→\s]+/,'');
      const head=rows[0];
      if(!/^(?:Баллы|Points|Score|Scores|Scoring)(?:\s|$)/i.test(title) &&
         !/^(?:Балл[ы]?|Points?|Scores?)$/i.test(label(head.cells[1])))continue;
      if(!rows.some(r=>/^(?:Задача|Problem)\s+\S+/i.test(label(r.cells[0]))||r.querySelector('a[href*="/problem/"]')))continue;
      tag(panel,'panel');tag(table,'grid');
      let extra=false;
      for(const row of rows){
        const name=label(row.cells[0]);
        if(row===head && (!name||row.querySelector('th')||row.classList.contains('header'))){
          tag(row,name?'columns':'empty-title');continue;
        }
        const task=/^(?:Задача|Problem)\s+\S+/i.test(name)||row.cells[0].querySelector('a[href*="/problem/"]');
        const sign=label(row.cells[1]);
        const penalty=/^[−–-]/.test(sign)||/^(?:Неудач|Перепосыл|Unsuccessful|Failed|Wrong|Resubmi)/i.test(name);
        const bonus=!penalty&&/^(?:Успешн|Successful)/i.test(name);
        tag(row,task?'task':penalty?'minus':bonus?'plus':'other');
        if(!task&&!extra){tag(row.cells[0],'break');extra=true;}
      }
      for(const node of panel.children){
        if(!node.contains(table)&&!node.matches('.caption')&&/^[*∗]/.test(label(node)))tag(node,'note');
      }
    }
    return marked;
  }
  function structure() {
    const shell=document.querySelector('#body');
    const header=document.querySelector('#header');
    if(!shell||!header)return null;
    const nav=shell.querySelector(':scope > .menu-box');
    const page=shell.querySelector(':scope > #page');
    const siteLogo=header.querySelector(nativeLogo);
    const link=siteLogo?.closest('a');
    const existing=link&&header.contains(link)?link:null;
    const brand=existing||n('a');
    if(!existing){brand.href='/';header.prepend(brand);}
    brand.classList.add('fx-brand');
    let slot=brand;while(slot.parentElement!==header)slot=slot.parentElement;
    slot.classList.add('fx-brand-slot');
    siteLogo?.classList.add('fx-native-logo');
    const logo=picture('fx-logo','Codeforces',files.normal);
    brand.append(logo); const filter=logoFilter();
    const bar=n('aside','fx-prep');bar.setAttribute('aria-label','CarbonCode countdown');
    const left=picture('fx-art fx-art-left','Бро, тебе надо тренироваться!');
    const right=picture('fx-art fx-art-right','No thanks, I use AI');
    const time=n('div','fx-count');
    const label=n('a','fx-count-label');
    const value=n('span','fx-count-value');
    time.append(label,value);bar.append(left,time,right);header.append(bar);
    // Legacy group cards have build-dependent class names. Match only leaf
    // status labels within a sidebar card linked to the current group.
    const groupRoot=location.pathname.match(/^\/group\/[^/]+/)?.[0];
    const groupLabels=[];
    if(groupRoot)for(const card of document.querySelectorAll('#sidebar .roundbox')){
      if(![...card.querySelectorAll('a[href]')].some(a=>[groupRoot,groupRoot+'/',groupRoot+'/contests'].includes(a.pathname)))continue;
      for(const row of card.querySelectorAll('div,td,span')){
        if(row.childElementCount===0&&/^(Участник|Не участник|Закрытая|Открытая|Member|Not a member|Closed|Open)$/i.test(row.textContent.trim())){
          row.classList.add('fx-group-status');groupLabels.push(row);
        }
      }
    }
    nav?.classList.add('fx-site-nav');page?.classList.add('fx-workspace');
    shell.dataset.fxShell='on';
    header.dataset.fxHeader='on';
    const invites=invitationStates(page||shell);
    return {profile:globalThis.FluxProfile.watch(),icons:globalThis.FluxIcons.watch(shell,nav),bell:watchBell(header),invites,scoreNodes:scorePanels(),groupLabels,shell,header,nav,page,brand,slot,existing,siteLogo,logo,filter,bar,left,right,time,label,value,logoMode:'normal'};
  }
  function clear() {
    if(!view)return;
    view.bell.clear();view.icons.clear();view.profile.clear();
    for(const node of view.scoreNodes)delete node.dataset.fxScore;
    for(const node of view.invites)delete node.dataset.fxInvitation;
    for(const row of view.groupLabels)row.classList.remove('fx-group-status');
    view.logo.remove();view.filter.remove();view.bar.remove();view.siteLogo?.classList.remove('fx-native-logo');
    view.slot.classList.remove('fx-brand-slot');view.brand.classList.remove('fx-brand');
    view.nav?.classList.remove('fx-site-nav');view.page?.classList.remove('fx-workspace');
    if(!view.existing)view.brand.remove();
    delete view.shell.dataset.fxShell;delete view.header.dataset.fxHeader;view=null;
  }
  // Codeforces requests an initial scale of 0.01 even on phones.
  let viewport=null;
  function mobileViewport(){
    const mobile=matchMedia('(pointer:coarse)').matches && Math.min(screen.width,screen.height)<=1024;
    if(prefs.theme==='off'||!mobile){
      if(viewport){
        const {node,original,created}=viewport;
        if(created)node.remove();
        else if(original===null)node.removeAttribute('content');
        else node.content=original;
        viewport=null;
      }
      return;
    }
    if(!document.head)return;
    const existing=document.querySelector('meta[name="viewport" i]');
    if(!existing&&!ready)return;
    if(!viewport||!viewport.node.isConnected){
      const node=existing||document.createElement('meta');
      viewport={node,original:node.getAttribute('content'),created:!existing};
      node.name='viewport';
      if(!existing)document.head.append(node);
    }
    const value='width=device-width, initial-scale=1';
    if(viewport.node.content!==value)viewport.node.content=value;
  }
  function paint() {
    if(!settingsLoaded)return;
    mobileViewport();
    clearTimeout(timer);
    const html=root();if(!html)return;
    if(prefs.theme==='off'){
      for(const k of ['fluxTheme','fluxLayout','fluxAccent','fluxWinter','fluxGroupContests'])delete html.dataset[k];
      clear();return;
    }
    const now=Date.now(),winter=winterMode(now);
    if(lastContestPaint&&now<lastContestPaint-60000){contestNext=0;contestData=null;}
    lastContestPaint=now;
    let nextBoundary=now+60000-now%60000+15;
    html.dataset.fluxTheme=prefs.theme==='system'?(mq.matches?'dark':'light'):prefs.theme;
    html.dataset.fluxLayout=prefs.layout;
    html.dataset.fluxAccent=prefs.accent;
    if (/^\/group\/[^/]+\/contests(?:\/page\/\d+)?\/?$/.test(location.pathname)) html.dataset.fluxGroupContests='on';
    if(winter)html.dataset.fluxWinter='on';else delete html.dataset.fluxWinter;
    if(ready){
      if(!view){view=structure();if(view)requestAnimationFrame(revealActiveMenu);}
      if(view){
        view.profile.sync();
        const mode=winter?'winter':'normal';
        if(view.logoMode!==mode){view.logo.src=asset(files[mode]);view.logoMode=mode;}
        const lang=P.language(prefs), ru=lang==='ru', modeCount=prefs.countdown;
        view.bar.setAttribute('aria-label',ru?'Обратный отсчёт CarbonCode':'CarbonCode countdown');
        view.left.alt=ru?'Мотивация к тренировкам':'Training motivation';
        view.right.alt=ru?'Мотивационная иллюстрация':'Motivational illustration';
        if(modeCount==='contest'&&settingsLoaded&&!contestPending&&now>=contestNext){
          contestPending=true;
          contestSource.get().then(result=>{
            contestData=result;contestNext=result.next;
          }).finally(()=>{contestPending=false;paint();});
        }
        let state=null;
        if(modeCount==='custom'){
          const start=C.customTime(prefs.customDate);
          const title=prefs.customTitle.trim()||(ru?'Моё событие':'My event');
          state={title,value:Number.isFinite(start)?start>now?C.format(start,now,lang):(ru?'Наступило':'Reached'):(ru?'Задайте дату':'Set date'),start};
        }else if(modeCount==='contest'){
          const next=contestData?.items.find(c=>c.start>now);
          if(next)state={title:next.name,value:C.format(next.start,now,lang),start:next.start,href:'/contest/'+next.id,stale:contestData.stale};
          else state={title:ru?'Ближайший контест':'Next contest',value:!contestData?(ru?'Загрузка…':'Loading…'):contestData.error||contestData.stale?(ru?'Нет данных':'Unavailable'):(ru?'Нет анонсов':'No upcoming'),href:'/contests'};
        }
        view.time.hidden=!state;
        view.left.hidden=view.right.hidden=!prefs.motivation;
        view.bar.hidden=!state&&!prefs.motivation;
        if(prefs.motivation&&!view.left.hasAttribute('src')){
          view.left.src=asset('training.png');view.right.src=asset('chimp.png');
        }
        if(state){
          view.label.textContent=state.title+(state.stale?' · ~':'');
          if(Number.isFinite(state.start)&&state.start>now)nextBoundary=Math.min(nextBoundary,state.start+15);
          if(modeCount==='contest'&&contestNext>now)nextBoundary=Math.min(nextBoundary,contestNext+15);
          view.label.title=state.title+(state.stale?(ru?' · данные из кэша':' · cached schedule'):'');
          if(state.href)view.label.setAttribute('href',state.href);else view.label.removeAttribute('href');
          view.value.textContent=state.value;
          const time=Number.isFinite(state.start)?new Date(state.start).toLocaleString(lang==='ru'?'ru-RU':'en-GB'):'';
          view.value.title=time+(state.stale?(ru?' · данные из кэша':' · cached schedule'):'');
          view.value.classList.toggle('fx-count-status',!Number.isFinite(state.start)||state.start<=now);
        }
      }
    }
    timer=setTimeout(paint,Math.max(20,nextBoundary-now));
  }
  // The native winter logo precedes verdicts in the document.
  const earlyWinter = new MutationObserver(() => {
    if(!settingsLoaded)return;
    mobileViewport();
    const html=root();
    if (html && prefs.winter==='auto' && prefs.theme!=='off' &&
        html.hasAttribute('data-flux-winter')!==winterMode(Date.now())) paint();
  });
  window.addEventListener('resize',()=>{if(view)requestAnimationFrame(revealActiveMenu);});
  function enter(){earlyWinter.disconnect();ready=true;paint();}
  if(document.readyState==='loading'){
    earlyWinter.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['src']});
    paint();
    document.addEventListener('DOMContentLoaded',enter,{once:true});
  }else enter();
  browser.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local'||!changes[P.key])return;
    updated=true;settingsLoaded=true;prefs=P.parse(changes[P.key].newValue);paint();
  });
  browser.storage.local.get(P.key).then(v=>{if(!updated){prefs=P.parse(v[P.key]);paint();}}).catch(()=>{}).finally(()=>{settingsLoaded=true;if(root())root().dataset.fxPrefsReady='on';paint();});
  mq.addEventListener('change',()=>{if(prefs.theme==='system')paint();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)paint();});
})();
