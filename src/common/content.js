(() => {
  const extension = globalThis.browser ?? globalThis.chrome;
  const P = globalThis.CarbonCodePrefs,
    C = globalThis.CarbonCodeCalendar;
  const mq = matchMedia('(prefers-color-scheme: dark)');
  let prefs = P.defaults,
    ready = false,
    updated = false,
    view,
    timer,
    settingsLoaded = false;
  let contestData = null,
    contestPending = false,
    contestRevision = 0,
    contestNext = 0,
    lastContestPaint = 0;
  async function getContestSchedule() {
    let deadline;
    try {
      const result = await Promise.race([
        extension.runtime.sendMessage({ type: 'carboncode:contest-schedule' }),
        new Promise(resolve => { deadline = setTimeout(() => resolve(null), 15000); }),
      ]);
      if (result && Array.isArray(result.items) && Number.isFinite(result.next)) return result;
    } catch {} finally { clearTimeout(deadline); }
    return { items: [], error: true, next: Date.now() + 300000 };
  }
  const root = () => document.documentElement;
  const asset = (f) => extension.runtime.getURL('assets/' + f);
  const nativeLogo = 'img[src*="codeforces-logo"]:not(.cc-logo),img[alt*="codeforces" i]:not(.cc-logo)';
  const logoFiles = { normal: 'brand.png', winter: 'brand-winter.png' };
  function winterMode(now) {
    if (prefs.winter !== 'auto') return prefs.winter === 'on';
    const logo = document.querySelector('#header')?.querySelector(nativeLogo);
    return (
      /(?:^|\/)(?:ny-|new[-_]?year[-_])/i.test(logo?.getAttribute('src') || '') || C.winterOn(now)
    );
  }
  function n(tag, cls, value) {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (value) x.textContent = value;
    return x;
  }
  function picture(cls, alt, source) {
    const x = n('img', cls);
    x.alt = alt;
    x.decoding = 'async';
    if (source) x.src = asset(source);
    return x;
  }
  function logoFilter() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'cc-defs');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    const f = document.createElementNS(ns, 'filter');
    f.setAttribute('id', 'cc-dark-logo');
    f.setAttribute('color-interpolation-filters', 'sRGB');
    function primitive(type, attrs) {
      const m = document.createElementNS(ns, type);
      for (const [k, v] of Object.entries(attrs)) m.setAttribute(k, v);
      f.append(m);
    }
    primitive('feColorMatrix', {
      type: 'matrix',
      values: '0 0 0 0 .90  0 0 0 0 .91  0 0 0 0 .92  -1.6 -5.35 -.55 0 1.28',
      result: 'lit',
    });
    primitive('feComposite', { in: 'lit', in2: 'SourceAlpha', operator: 'in', result: 'ink' });
    primitive('feComposite', { in: 'ink', in2: 'SourceGraphic', operator: 'over' });
    svg.append(f);
    document.body.prepend(svg);
    return svg;
  }
  function bellIcon(header) {
    const native =
      header.querySelector(
        '.header-bell__img,.header-bell > img,.header-bell img[src*="bell" i],.lang-chooser img[src*="bell" i],.lang-chooser img[src*="/notification" i]'
      ) || header.querySelector('.header-bell > :is(i,svg):not(.cc-bell-icon)');
    if (!native) return null;
    const control = native.closest('.header-bell,button,a,[role=button]');
    const hasCount = !!native.querySelector('[class*="count"],[class*="badge"]');
    const skin = hasCount ? 'cc-bell-surface' : 'cc-bell-native';
    const icon = globalThis.CarbonCodeIcons.make('bell', 'cc-bell-icon');
    native.classList.add(skin);
    control?.classList.add('cc-bell-control');
    if (hasCount) native.prepend(icon);
    else native.after(icon);
    return { native, icon, control, skin };
  }
  function clearBell(bell) {
    if (!bell) return;
    bell.native.classList.remove(bell.skin);
    bell.control?.classList.remove('cc-bell-control');
    bell.icon.remove();
  }
  function compactBellRow(header, bell) {
    if (!bell) return null;
    const chooser = header.querySelector('.lang-chooser');
    const firstFlag = chooser?.querySelector('a[href*="locale="], a:has(img[src*="/flags/"])');
    const anchor = bell.control || bell.native;
    if (!firstFlag || !chooser.contains(anchor)) return null;
    let row = anchor.parentElement;
    while (row && row !== chooser && !row.contains(firstFlag)) row = row.parentElement;
    if (!row) return null;
    const align = row !== chooser && !row.querySelector('a[href*="/profile/"],a[href*="logout"]');
    const separated = [];
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (
        /^\s*\|\s*$/.test(text.data) &&
        anchor.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING &&
        firstFlag.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_PRECEDING &&
        !anchor.contains(text)
      ) {
        separated.push([text, text.data]);
        text.data = '';
      }
    }
    if (align) row.classList.add('cc-header-tools');
    return () => {
      if (align) row.classList.remove('cc-header-tools');
      for (const [text, data] of separated) if (!text.data) text.data = data;
    };
  }
  function watchBell(header) {
    const state = { current: bellIcon(header) };
    let restoreRow = compactBellRow(header, state.current);
    const changes = new MutationObserver(() => {
      if (state.current?.native.isConnected && state.current.icon.isConnected) return;
      restoreRow?.();
      clearBell(state.current);
      state.current = bellIcon(header);
      restoreRow = compactBellRow(header, state.current);
    });
    changes.observe(header, { childList: true, subtree: true });
    return {
      clear() {
        changes.disconnect();
        restoreRow?.();
        clearBell(state.current);
      },
    };
  }
  function invitationStates(page) {
    const marked = [];
    if (!/^\/(?:groups?(?:\/|$)|profile\/[^/]+\/groups?(?:\/|$))/i.test(location.pathname))
      return marked;
    const clean = (t) => t.trim().replace(/\s+/g, ' ').toLowerCase();
    const status = {
      принято: 'accepted',
      accepted: 'accepted',
      'ожидает ответа': 'pending',
      pending: 'pending',
      приглашён: 'pending',
      приглашен: 'pending',
      отклонено: 'declined',
      declined: 'declined',
      rejected: 'declined',
    };
    for (const table of page.querySelectorAll('table')) {
      const h = [...table.querySelectorAll('th,tr.header td')].find((x) =>
        /^(приглашение|invitation)$/.test(clean(x.textContent))
      );
      if (!h) continue;
      for (const row of table.rows) {
        const cell = row.cells[h.cellIndex];
        if (!cell || cell === h) continue;
        const state = status[clean(cell.textContent)];
        if (!state) continue;
        const nodes = [...cell.querySelectorAll('span,a,b,strong,div')].filter(
          (el) => status[clean(el.textContent)] === state
        );
        for (const node of nodes.length ? nodes : [cell]) {
          node.dataset.ccInvitation = state;
          marked.push(node);
        }
      }
    }
    return marked;
  }
  function revealActiveMenu() {
    if (!view) return;
    for (const menu of document.querySelectorAll('.cc-site-nav,.second-level-menu')) {
      if (menu.scrollWidth <= menu.clientWidth) continue;
      const link = menu.querySelector('li:is(.current,.selected,.selectedLava) a');
      if (!link) continue;
      const box = menu.getBoundingClientRect(),
        item = link.getBoundingClientRect();
      if (item.left < box.left || item.right > box.right)
        menu.scrollLeft += (item.left + item.right - box.left - box.right) / 2;
    }
  }
  function scorePanels() {
    const marked = [];
    function tag(el, kind) {
      el.dataset.ccScore = kind;
      marked.push(el);
    }
    const label = (el) => el?.textContent.replace(/\s+/g, ' ').trim() || '';
    for (const table of document.querySelectorAll('#sidebar .roundbox table')) {
      if (table.closest('form') || table.rows.length < 2) continue;
      const panel = table.closest('.roundbox');
      const rows = Array.from(table.rows).filter((r) => r.cells.length === 2);
      if (!rows.length) continue;
      const title = label(panel.querySelector('.caption')).replace(/^[→\s]+/, '');
      const head = rows[0];
      if (
        !/^(?:Баллы|Points|Score|Scores|Scoring)(?:\s|$)/i.test(title) &&
        !/^(?:Балл[ы]?|Points?|Scores?)$/i.test(label(head.cells[1]))
      )
        continue;
      if (
        !rows.some(
          (r) =>
            /^(?:Задача|Problem)\s+\S+/i.test(label(r.cells[0])) ||
            r.querySelector('a[href*="/problem/"]')
        )
      )
        continue;
      tag(panel, 'panel');
      tag(table, 'grid');
      let extra = false;
      for (const row of rows) {
        const name = label(row.cells[0]);
        if (
          row === head &&
          (!name || row.querySelector('th') || row.classList.contains('header'))
        ) {
          tag(row, name ? 'columns' : 'empty-title');
          continue;
        }
        const task =
          /^(?:Задача|Problem)\s+\S+/i.test(name) ||
          row.cells[0].querySelector('a[href*="/problem/"]');
        const sign = label(row.cells[1]);
        const penalty =
          /^[−–-]/.test(sign) ||
          /^(?:Неудач|Перепосыл|Unsuccessful|Failed|Wrong|Resubmi)/i.test(name);
        const bonus = !penalty && /^(?:Успешн|Successful)/i.test(name);
        tag(row, task ? 'task' : penalty ? 'minus' : bonus ? 'plus' : 'other');
        if (!task && !extra) {
          tag(row.cells[0], 'break');
          extra = true;
        }
      }
      for (const node of panel.children) {
        if (!node.contains(table) && !node.matches('.caption') && /^[*∗]/.test(label(node)))
          tag(node, 'note');
      }
    }
    return marked;
  }
  // Bring only the original past-contests filter next to its table on narrow
  // layouts. Moving the existing node retains native event handlers and values.
  // Only the two native Gym search/filter panels; relocate the actual nodes,
  // never cloned forms or the entire sidebar. The desktop/off placement is
  // retained via comment anchors; responsive changes preserve focus/state.
  function watchGymFilter(shell, pathname = location.pathname) {
    if (!/^\/gyms(?:\/page\/\d+)?\/?$/.test(pathname)) return null;
    const sidebar = shell.querySelector('#sidebar');
    const filters = sidebar?.querySelectorAll(
      ':scope > .roundbox:has(> #gymContestsFilter > #gym-filter-form)'
    );
    const searches = sidebar?.querySelectorAll(
      ':scope > .roundbox:has(form.searchContestByNameOrIdForm input[name="searchByNameOrIdQuery"]):has(form.searchContestByProblemForm input[name="searchByProblemQuery"])'
    );
    const tables = shell.querySelectorAll('#pageContent > .contestList > .contests-table');
    if (filters?.length !== 1 || searches?.length !== 1 || tables.length !== 1) return null;
    const filter = filters[0], search = searches[0], table = tables[0];
    if (filter === search) return null;
    const getForm = (form) => form && form.method.toLowerCase() === 'get' &&
      [null, '', '/gyms'].includes(form.getAttribute('action'));
    if (!getForm(filter.querySelector('#gym-filter-form')) ||
        filter.querySelectorAll('form').length !== 1 ||
        search.querySelectorAll('form').length !== 2 ||
        !getForm(search.querySelector('form.searchContestByNameOrIdForm')) ||
        !getForm(search.querySelector('form.searchContestByProblemForm'))) return null;
    const boxes = [...sidebar.children].filter((box) => box === filter || box === search);
    if (boxes.length !== 2) return null;
    const mq = matchMedia('(max-width: 960px), (max-width: 1024px) and (pointer: coarse)');
    let records = [];
    function move(action) {
      const focused = document.activeElement;
      const keep = focused && boxes.some((box) => box.contains(focused));
      action();
      if (keep && focused.isConnected && document.activeElement !== focused)
        focused.focus({ preventScroll: true });
    }
    function restore() {
      if (!records.length) return;
      // Reverse order recovers the original next sibling even if both anchors
      // were removed by the site between resize/disable and restoration.
      move(() => {
        for (const { box, anchor, following } of records.slice().reverse()) {
          if (box.isConnected && sidebar.isConnected) {
            if (anchor.parentNode === sidebar) anchor.replaceWith(box);
            else sidebar.insertBefore(box, following.find((node) => node.parentNode === sidebar) || null);
          }
          anchor.remove();
          box.classList.remove('cc-mobile-contest-filter', 'cc-mobile-gym-panel');
        }
      });
      records = [];
    }
    function sync() {
      if (!mq.matches) return restore();
      if (records.length || boxes.some((box) => box.parentNode !== sidebar) || !table.isConnected) return;
      const siblings = [...sidebar.childNodes];
      move(() => {
        for (const box of boxes) {
          const anchor = document.createComment('CarbonCode gym panel');
          records.push({ box, anchor, following: siblings.slice(siblings.indexOf(box) + 1) });
          box.before(anchor);
          box.classList.add('cc-mobile-contest-filter', 'cc-mobile-gym-panel');
          table.before(box);
        }
      });
    }
    mq.addEventListener('change', sync);
    sync();
    return { clear() { mq.removeEventListener('change', sync); restore(); } };
  }
  function watchContestFilter(shell) {
    if (!/^\/contests(?:\/page\/\d+)?\/?$/.test(location.pathname)) return null;
    const sidebar = shell.querySelector('#sidebar');
    const boxes = sidebar?.querySelectorAll(
      ':scope > .roundbox:has(> #gymContestsFilter > #past-contests-filter-form)'
    );
    const past = shell.querySelectorAll('#pageContent > .contestList > .contests-table');
    if (boxes?.length !== 1 || past.length !== 1) return null;
    const box = boxes[0], table = past[0];
    const mq = matchMedia('(max-width: 960px), (max-width: 1024px) and (pointer: coarse)');
    let anchor = null, next = null;
    const move = (action) => {
      const focused = document.activeElement;
      const keep = focused && box.contains(focused);
      action();
      if (keep && focused.isConnected && document.activeElement !== focused)
        focused.focus({ preventScroll: true });
    };
    function restore() {
      if (!anchor) return;
      if (box.isConnected && sidebar.isConnected)
        move(() => {
          if (anchor.parentNode === sidebar) anchor.replaceWith(box);
          else sidebar.insertBefore(box, next?.parentNode === sidebar ? next : null);
        });
      anchor.remove();
      anchor = next = null;
      box.classList.remove('cc-mobile-contest-filter');
    }
    function sync() {
      if (!mq.matches) return restore();
      if (anchor || box.parentNode !== sidebar || !table.isConnected) return;
      next = box.nextSibling;
      anchor = document.createComment('CarbonCode contest filter');
      box.before(anchor);
      box.classList.add('cc-mobile-contest-filter');
      move(() => table.before(box));
    }
    mq.addEventListener('change', sync);
    sync();
    return { clear() { mq.removeEventListener('change', sync); restore(); } };
  }
  // Custom event text belongs only to an extension-origin document. The
  // parent page sees a fixed frame, not the event title, date or remaining time.
  function syncPrivateTimer(view, enabled) {
    if (enabled === !!view.privateTimer) return;
    if (enabled) {
      const frame = n('iframe', 'cc-custom-countdown');
      frame.title = 'CarbonCode custom countdown';
      frame.src = extension.runtime.getURL('custom-countdown.html');
      frame.referrerPolicy = 'no-referrer';
      frame.width = '270';
      frame.height = '54';
      Object.assign(frame.style, { display: 'block', width: '100%', height: '54px', border: '0' });
      view.time.replaceChildren(frame);
      view.privateTimer = frame;
    } else {
      view.time.replaceChildren(view.label, view.value);
      view.privateTimer = null;
    }
  }
  // Codeforces sets the native blog listing heading to inline black !important.
  // Only adapt that exact linked heading in dark mode, never authored prose.
  function blogHeading(shell) {
    const listing = /^\/blog\/([^/]+)(?:\/page\/\d+)?\/?$/i;
    if (!listing.test(location.pathname)) return null;
    const selector = '#pageContent > div > div > h3 > a[href]';
    let saved = null, dark = false;
    function findHeading() {
      const path = location.pathname.match(listing);
      if (!path) return null;
      const home = ('/blog/' + path[1]).toLowerCase();
      return [...shell.querySelectorAll(selector)].find(
        (a) => a.origin === location.origin && a.pathname.replace(/\/$/, '').toLowerCase() === home &&
          !a.closest('.topic,.ttypography')
      );
    }
    const ownsColor = state => state.heading.style.getPropertyValue('color') === 'var(--text)' &&
      state.heading.style.getPropertyPriority('color') === 'important';
    function restore() {
      if (saved && ownsColor(saved)) {
        if (saved.heading.getAttribute('style') === saved.applied)
          saved.heading.setAttribute('style', saved.style);
        else saved.heading.style.setProperty('color', saved.color, saved.priority);
      }
      saved = null;
    }
    function sync(enabled) {
      dark = enabled;
      const heading = dark ? findHeading() : null;
      if (saved && (saved.heading !== heading || !ownsColor(saved))) restore();
      if (!heading || saved) return;
      const color = heading.style.getPropertyValue('color');
      const priority = heading.style.getPropertyPriority('color');
      if (!['black', 'rgb(0, 0, 0)'].includes(color) || priority !== 'important') return;
      saved = { heading, style: heading.getAttribute('style'), color, priority };
      heading.style.setProperty('color', 'var(--text)', 'important');
      saved.applied = heading.getAttribute('style');
    }
    // The blog listing can be inserted or rewritten after structure() ran.
    // Watch only listing pages and skip the authored article/MathJax subtree.
    const changes = new MutationObserver(records => {
      if (!dark) return;
      if (saved && (!shell.contains(saved.heading) || !ownsColor(saved))) return sync(dark);
      if (records.some(({ type, target }) => {
        if (target.nodeType !== 1) return false;
        if (type === 'attributes') return target === saved?.heading || target.matches(selector);
        return !target.closest('.topic,.ttypography') &&
          (!target.closest('#pageContent') || target.matches('#pageContent,#pageContent > div,#pageContent > div > div,#pageContent > div > div > h3'));
      })) sync(dark);
    });
    changes.observe(shell, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'style'] });
    return { sync, clear() { changes.disconnect(); restore(); } };
  }
  function structure() {
    const shell = document.querySelector('#body');
    const header = document.querySelector('#header');
    if (!shell || !header) return null;
    const nav = shell.querySelector(':scope > .menu-box');
    const page = shell.querySelector(':scope > #page');
    const siteLogo = header.querySelector(nativeLogo);
    const link = siteLogo?.closest('a');
    const existing = link && header.contains(link) ? link : null;
    const brand = existing || n('a');
    if (!existing) {
      brand.href = '/';
      header.prepend(brand);
    }
    brand.classList.add('cc-brand');
    let slot = brand;
    while (slot.parentElement !== header) slot = slot.parentElement;
    slot.classList.add('cc-brand-slot');
    siteLogo?.classList.add('cc-native-logo');
    const logo = picture('cc-logo', 'Codeforces', logoFiles.normal);
    brand.append(logo);
    const filter = logoFilter();
    const bar = n('aside', 'cc-prep');
    bar.setAttribute('aria-label', 'CarbonCode countdown');
    const left = picture('cc-art cc-art-left', 'Бро, тебе надо тренироваться!');
    const right = picture('cc-art cc-art-right', 'No thanks, I use AI');
    const time = n('div', 'cc-count');
    const label = n('a', 'cc-count-label');
    const value = n('span', 'cc-count-value');
    time.append(label, value);
    bar.append(left, time, right);
    header.append(bar);
    // Legacy group cards have build-dependent class names. Match only leaf
    // status labels within a sidebar card linked to the current group.
    const groupRoot = location.pathname.match(/^\/group\/[^/]+/)?.[0];
    const groupLabels = [];
    if (groupRoot)
      for (const card of document.querySelectorAll('#sidebar .roundbox')) {
        if (
          ![...card.querySelectorAll('a[href]')].some((a) =>
            [groupRoot, groupRoot + '/', groupRoot + '/contests'].includes(a.pathname)
          )
        )
          continue;
        for (const row of card.querySelectorAll('div,td,span')) {
          if (
            row.childElementCount === 0 &&
            /^(Участник|Не участник|Закрытая|Открытая|Member|Not a member|Closed|Open)$/i.test(
              row.textContent.trim()
            )
          ) {
            row.classList.add('cc-group-status');
            groupLabels.push(row);
          }
        }
      }
    nav?.classList.add('cc-site-nav');
    page?.classList.add('cc-workspace');
    shell.dataset.ccShell = 'on';
    header.dataset.ccHeader = 'on';
    const invites = invitationStates(page || shell);
    return {
      blogHeading: blogHeading(shell),
      profile: globalThis.CarbonCodeProfile?.watch(),
      icons: globalThis.CarbonCodeIcons.watch(shell, nav),
      bell: watchBell(header),
      invites,
      contestFilter: watchContestFilter(shell),
      gymFilter: watchGymFilter(shell),
      scoreNodes: scorePanels(),
      groupLabels,
      shell,
      header,
      nav,
      page,
      brand,
      slot,
      existing,
      siteLogo,
      logo,
      logoMode: 'normal',
      filter,
      bar,
      left,
      right,
      time,
      label,
      value,
    };
  }
  function clear() {
    if (!view) return;
    view.blogHeading?.clear();
    view.contestFilter?.clear();
    view.gymFilter?.clear();
    view.bell.clear();
    view.icons.clear();
    view.profile?.clear();
    for (const node of view.scoreNodes) delete node.dataset.ccScore;
    for (const node of view.invites) delete node.dataset.ccInvitation;
    for (const row of view.groupLabels) row.classList.remove('cc-group-status');
    view.logo.remove();
    view.filter.remove();
    view.bar.remove();
    view.siteLogo?.classList.remove('cc-native-logo');
    view.slot.classList.remove('cc-brand-slot');
    view.brand.classList.remove('cc-brand');
    view.nav?.classList.remove('cc-site-nav');
    view.page?.classList.remove('cc-workspace');
    if (!view.existing) view.brand.remove();
    delete view.shell.dataset.ccShell;
    delete view.header.dataset.ccHeader;
    view = null;
  }
  // Codeforces requests an initial scale of 0.01 even on phones.
  let viewport = null;
  function mobileViewport() {
    const mobile =
      matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) <= 1024;
    if (prefs.theme === 'off' || !mobile) {
      if (viewport) {
        const { node, original, created } = viewport;
        if (created) node.remove();
        else if (original === null) node.removeAttribute('content');
        else node.content = original;
        viewport = null;
      }
      return;
    }
    if (!document.head) return;
    const existing = document.querySelector('meta[name="viewport" i]');
    if (!existing && !ready) return;
    if (!viewport || !viewport.node.isConnected) {
      const node = existing || document.createElement('meta');
      viewport = { node, original: node.getAttribute('content'), created: !existing };
      node.name = 'viewport';
      if (!existing) document.head.append(node);
    }
    const value = 'width=device-width, initial-scale=1';
    if (viewport.node.content !== value) viewport.node.content = value;
  }
  function paint() {
    if (!settingsLoaded) return;
    mobileViewport();
    clearTimeout(timer);
    const html = root();
    if (!html) return;
    if (prefs.theme === 'off') {
      for (const k of ['carboncodeTheme', 'carboncodeLayout', 'carboncodeAccent', 'carboncodeWinter', 'carboncodeGroupContests'])
        delete html.dataset[k];
      clear();
      return;
    }
    const now = Date.now(),
      winter = winterMode(now);
    if (lastContestPaint && now < lastContestPaint - 60000) {
      contestRevision++;
      contestNext = 0;
      contestData = null;
    }
    lastContestPaint = now;
    if (contestData) {
      contestData = C.ageSchedule(contestData, now);
      if (!contestData) contestNext = 0;
    }
    let nextBoundary = now + 60000 - (now % 60000) + 15;
    html.dataset.carboncodeTheme =
      prefs.theme === 'system' ? (mq.matches ? 'dark' : 'light') : prefs.theme;
    html.dataset.carboncodeLayout = prefs.layout;
    html.dataset.carboncodeAccent = prefs.accent;
    if (/^\/group\/[^/]+\/contests(?:\/page\/\d+)?\/?$/.test(location.pathname))
      html.dataset.carboncodeGroupContests = 'on';
    else delete html.dataset.carboncodeGroupContests;
    if (winter) html.dataset.carboncodeWinter = 'on';
    else delete html.dataset.carboncodeWinter;
    if (ready) {
      if (!view) {
        view = structure();
        if (view) requestAnimationFrame(revealActiveMenu);
      }
      if (view) {
        view.blogHeading?.sync(html.dataset.carboncodeTheme === 'dark');
        view.profile?.sync();
        const logoMode = winter ? 'winter' : 'normal';
        if (view.logoMode !== logoMode) {
          view.logo.src = asset(logoFiles[logoMode]);
          view.logoMode = logoMode;
        }
        const lang = P.language(prefs),
          ru = lang === 'ru',
          modeCount = prefs.countdown;
        view.bar.setAttribute(
          'aria-label',
          ru ? 'Обратный отсчёт CarbonCode' : 'CarbonCode countdown'
        );
        view.left.alt = ru ? 'Мотивация к тренировкам' : 'Training motivation';
        view.right.alt = ru ? 'Мотивационная иллюстрация' : 'Motivational illustration';
        if (modeCount === 'contest' && settingsLoaded && !contestPending && now >= contestNext) {
          contestPending = true;
          const revision = contestRevision;
          getContestSchedule()
            .then((result) => {
              if (revision !== contestRevision) return;
              const receivedAt = Date.now();
              const incoming = C.ageSchedule(result, receivedAt) ??
                { items: [], error: true, next: receivedAt + 300000 };
              contestData = C.preferSchedule(C.ageSchedule(contestData, receivedAt), incoming, receivedAt);
              contestNext = contestData.next;
            })
            .finally(() => {
              contestPending = false;
              paint();
            });
        }
        const custom = modeCount === 'custom';
        syncPrivateTimer(view, custom);
        let state = null;
        if (modeCount === 'contest') {
          const next = contestData?.items.find((c) => c.start > now);
          if (next)
            state = {
              title: next.name,
              value: C.format(next.start, now, lang),
              start: next.start,
              href: '/contest/' + next.id,
              stale: contestData.stale,
            };
          else
            state = {
              title: ru ? 'Ближайший контест' : 'Next contest',
              value: !contestData
                ? ru
                  ? 'Загрузка…'
                  : 'Loading…'
                : contestData.error || contestData.stale
                  ? ru
                    ? 'Нет данных'
                    : 'Unavailable'
                  : ru
                    ? 'Нет анонсов'
                    : 'No upcoming',
              href: '/contests',
            };
        }
        view.time.hidden = !state && !custom;
        view.left.hidden = view.right.hidden = !prefs.motivation;
        view.bar.hidden = !state && !custom && !prefs.motivation;
        if (prefs.motivation && !view.left.hasAttribute('src')) {
          view.left.src = asset('training.png');
          view.right.src = asset('chimp.png');
        }
        if (state) {
          view.label.textContent = state.title + (state.stale ? ' · ~' : '');
          if (Number.isFinite(state.start) && state.start > now)
            nextBoundary = Math.min(nextBoundary, C.nextMinute(state.start, now));
          if (modeCount === 'contest' && contestNext > now)
            nextBoundary = Math.min(nextBoundary, contestNext + 15);
          view.label.title =
            state.title + (state.stale ? (ru ? ' · данные из кэша' : ' · cached schedule') : '');
          if (state.href) view.label.setAttribute('href', state.href);
          else view.label.removeAttribute('href');
          view.value.textContent = state.value;
          const time = Number.isFinite(state.start)
            ? new Date(state.start).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-GB')
            : '';
          view.value.title =
            time + (state.stale ? (ru ? ' · данные из кэша' : ' · cached schedule') : '');
          view.value.classList.toggle(
            'cc-count-status',
            !Number.isFinite(state.start) || state.start <= now
          );
        }
      }
    }
    timer = setTimeout(paint, Math.max(20, nextBoundary - now));
  }
  // The native winter logo precedes verdicts in the document.
  const earlyWinter = new MutationObserver(() => {
    if (!settingsLoaded) return;
    mobileViewport();
    const html = root();
    if (
      html &&
      prefs.winter === 'auto' &&
      prefs.theme !== 'off' &&
      html.hasAttribute('data-carboncode-winter') !== winterMode(Date.now())
    )
      paint();
  });
  window.addEventListener('resize', () => {
    if (view) requestAnimationFrame(revealActiveMenu);
  });
  function enter() {
    earlyWinter.disconnect();
    ready = true;
    paint();
  }
  if (document.readyState === 'loading') {
    earlyWinter.observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['src'],
    });
    paint();
    document.addEventListener('DOMContentLoaded', enter, { once: true });
  } else enter();
  function applyPreferences(value) {
    const next = P.validStored(value) ? P.parse(value) : {...P.defaults, theme:'off'};
    const active = p => p.theme !== 'off' && p.countdown === 'contest';
    if (active(next) !== active(prefs)) {
      contestRevision++;
      contestNext = 0;
      contestData = null;
    }
    prefs = next;
  }
  extension.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    let changed = false;
    if (changes[P.key]) {
      updated = true;
      settingsLoaded = true;
      if (root()) root().dataset.ccPrefsReady = 'on';
      applyPreferences(changes[P.key].newValue);
      changed = true;
    }
    if (
      changes[C.key] &&
      settingsLoaded &&
      prefs.theme !== 'off' &&
      prefs.countdown === 'contest'
    ) {
      const fresh = C.fromFreshCache(changes[C.key].newValue);
      if (fresh) {
        contestData = C.preferSchedule(contestData, fresh);
        contestNext = contestData.next;
        changed = true;
      }
    }
    if (changed) paint();
  });
  extension.storage.local
    .get(P.key)
    .then((v) => {
      if (!updated) {
        applyPreferences(v[P.key]);
        settingsLoaded = true;
      }
      if (settingsLoaded && root()) root().dataset.ccPrefsReady = 'on';
      paint();
    })
    .catch(() => {
      // A failed read is not proof that the user chose default settings.
      // Keep native Codeforces untouched until a valid storage event arrives.
    });
  mq.addEventListener('change', () => {
    if (prefs.theme === 'system') paint();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) paint();
  });
})();
