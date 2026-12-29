(() => {
  const tones = {
    '#a00': '#49232d',
    '#f33': '#543039',
    '#f77': '#593b43',
    '#ffbb55': '#51412d',
    '#ffcc88': '#574934',
    '#f8f': '#513750',
    '#aaf': '#393851',
    '#77ddbb': '#2e4943',
    '#7f7': '#354c37',
    '#ccc': '#3b3c45',
  };
  function watch() {
    const holder = document.querySelector('#usersRatingGraphPlaceholder');
    if (!holder) return { sync() {}, clear() {} };
    let styled = null,
      scheduled = 0;
    function nativePlot() {
      const jq = window.jQuery;
      return typeof jq === 'function' ? jq(holder)?.data('plot') : null;
    }
    function repaint(plot) {
      plot.setupGrid();
      plot.draw();
    }
    function reset(redraw) {
      if (!styled) return;
      const { plot, previous } = styled;
      styled = null;
      for (const [object, key, value, applied] of previous) if (object[key] === applied) object[key] = value;
      if (redraw) repaint(plot);
    }
    function sync() {
      const dark = document.documentElement.dataset.carboncodeTheme === 'dark';
      try {
        const plot = nativePlot();
        if (styled?.plot === plot && dark) return;
        if (styled) reset(styled.plot === plot);
        if (!dark || !plot?.getOptions) return;
        const grid = plot.getOptions().grid;
        if (!grid) return;
        const previous = [];
        const set = (object, key, value) => {
          previous.push([object, key, object[key], value]);
          object[key] = value;
        };
        styled = { plot, previous };
        set(grid, 'backgroundColor', '#191b1e');
        set(grid, 'color', '#a6afbb');
        set(grid, 'borderColor', '#818a95');
        set(grid, 'tickColor', '#353a41');
        for (const marking of Array.isArray(grid.markings) ? grid.markings : []) {
          const color = tones[String(marking.color).toLowerCase()];
          if (color) set(marking, 'color', color);
        }
        for (const axis of Object.values(plot.getAxes())) {
          if (!axis?.options) continue;
          set(axis.options, 'color', '#818a95');
          set(axis.options, 'tickColor', '#353a41');
        }
        repaint(plot);
      } catch {
        try {
          reset(false);
        } catch {}
      }
    }
    const observer = new MutationObserver(() => {
      if (!scheduled)
        scheduled = requestAnimationFrame(() => {
          scheduled = 0;
          sync();
        });
    });
    observer.observe(holder, { childList: true, subtree: true });
    sync();
    return {
      sync,
      clear() {
        observer.disconnect();
        cancelAnimationFrame(scheduled);
        try {
          reset(true);
        } catch {}
      },
    };
  }
  if (!document.querySelector('#usersRatingGraphPlaceholder')) return;
  const graph = watch();
  new MutationObserver(graph.sync).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-carboncode-theme'],
  });
  window.addEventListener('load', graph.sync, { once: true });
})();
