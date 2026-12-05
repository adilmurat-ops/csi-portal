/* Chart module (D3 v7).
   Forms: time panels (small multiples, shared x, one measure per panel — never a dual axis), line, bar, stacked bar,
   ranked horizontal bar, heatmap / cohort, funnel. Every chart has: a legend for two or more series, a hover layer
   that mirrors what the table view shows, a "show as table" twin, an "expand" modal and a ResizeObserver redraw.
   Colour follows the source entity (Discord, YouTube, Shopify, GA4, game); other series take the validated
   categorical order --s1..--s8 and never cycle past it. Missing values stay gaps: nothing is zero-filled. */
(function(){
let TT; const T = k => (TT || (TT = JSON.parse(document.getElementById('i18n').textContent)))[k] ?? k;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const LANG = () => document.body.dataset.lang === 'ru' ? 'ru' : 'en', loc = () => LANG() === 'ru' ? 'ru-RU' : 'en-US';
const SRC = {discord:'--c-discord', youtube:'--c-youtube', yt:'--c-youtube', shopify:'--c-shopify', shop:'--c-shopify', payout:'--c-shopify', ga4:'--c-ga4', game:'--c-game', marketing:'--c-marketing', cross:'--c-cross'};
const colorOf = (s, i) => css(SRC[s && s.source] || '--s' + (Math.min(i, 7) + 1));
const el = (tag, cls, text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; return e; };
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?$/.test(v);
const toDate = v => new Date((v.length === 7 ? v + '-01' : v) + 'T00:00:00Z');
const num = v => (v === null || v === undefined || v === '' || isNaN(+v)) ? null : +v;

function fmt(v, unit, compact, frac){
  if(v === null || v === undefined || isNaN(v)) return T('na');
  if(unit === 'pct'){ const x = frac ? v * 100 : v; return new Intl.NumberFormat(loc(), {maximumFractionDigits: Math.abs(x) < 10 ? 1 : 0}).format(x) + (LANG() === 'ru' ? ' %' : '%'); }
  const o = compact && Math.abs(v) >= 10000 ? {notation:'compact', maximumFractionDigits:1} : {maximumFractionDigits: Math.abs(v) >= 100 || Number.isInteger(v) ? 0 : Math.abs(v) >= 10 ? 1 : 2};
  const s = new Intl.NumberFormat(loc(), o).format(v);
  return unit === 'eur' ? '€' + s : unit === 'hours' ? s + (LANG() === 'ru' ? ' ч' : ' h') : s;
}
const fmtDate = (d, long) => new Intl.DateTimeFormat(loc(), long ? {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'} : {month:'short', year:'2-digit', timeZone:'UTC'}).format(d);
const fmtX = v => isDate(v) ? (v.length === 7 ? new Intl.DateTimeFormat(loc(), {month:'long', year:'numeric', timeZone:'UTC'}).format(toDate(v)) : fmtDate(toDate(v), true)) : String(v ?? '');
function timeTicks(x, width){
  const [a, b] = x.domain(), days = (b - a) / 864e5, n = Math.max(2, Math.floor(width / 96));
  const f = days > 500 ? {month:'short', year:'2-digit'} : days > 100 ? {month:'short'} : {day:'numeric', month:'short'};
  return d3.axisBottom(x).ticks(n).tickSizeOuter(0).tickSize(4).tickFormat(d => new Intl.DateTimeFormat(loc(), {...f, timeZone:'UTC'}).format(d) + (days > 100 && days <= 500 && d.getUTCMonth() === 0 ? ' ' + d.getUTCFullYear() : ''));
}

// ---------- tooltip (labels are data: textContent only)
let tip;
function showTip(ev, title, rows, extra){
  if(!tip || !tip.isConnected){ tip = el('div', 'tip'); tip.setAttribute('role', 'status'); document.body.appendChild(tip); }
  tip.replaceChildren(); if(title) tip.appendChild(el('b', '', title));
  (rows || []).forEach(r => { const d = el('div', 'tv'), l = el('span'); if(r.color){ const k = el('span', 'tk'); k.style.background = r.color; l.appendChild(k); } l.appendChild(document.createTextNode(r.label || '')); d.append(el('strong', '', r.value), l); tip.appendChild(d); });
  (extra || []).forEach(t => tip.appendChild(el('i', '', t)));
  tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = ev.clientX + 14, y = ev.clientY + 14; if(x + w > innerWidth - 8) x = ev.clientX - w - 14; if(y + h > innerHeight - 8) y = ev.clientY - h - 14;
  tip.style.left = Math.max(4, x) + 'px'; tip.style.top = Math.max(4, y) + 'px';
}
const hideTip = () => { if(tip) tip.hidden = true; };

// ---------- frame: toolbar (legend, measure switch, table toggle, expand) + body that redraws on resize
function frame(host, cfg){
  // cfg: {title, draw(body,width,st), table(st) -> {head:[..], rows:[[..]], kinds:[..]}, legend(st) -> [{label,color,box}], measures:[labels], dense:bool, tall:number}
  const st = {asTable:false, measure:0, all:false, modal:false};
  host.replaceChildren(); host.classList.add('chart-ready');
  const bar = el('div', 'chart-bar'), body = el('div', 'chart-body'); host.append(bar, body);
  function tools(target, state){
    target.replaceChildren();
    if(cfg.measures && cfg.measures.length > 1){ const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', T('chart.measure'));
      cfg.measures.forEach((m, i) => { const b = el('button', '', m); b.type = 'button'; b.setAttribute('aria-pressed', state.measure === i); b.onclick = () => { state.measure = i; state.redraw(); }; seg.appendChild(b); }); target.appendChild(seg); }
    const lg = cfg.legend ? cfg.legend(state) : [];
    if(lg.length > 1 || (lg.length === 1 && lg[0].force)){ const ul = el('ul', 'legend'); lg.forEach(x => { const li = el('li'), k = el('span', 'key' + (x.box ? ' box' : '')); k.style.background = x.color; li.append(k, document.createTextNode(x.label)); ul.appendChild(li); }); target.appendChild(ul); }
    if(cfg.extra) cfg.extra(target, state);
    target.appendChild(el('span', 'grow'));
    if(cfg.unitLabel) target.appendChild(el('span', 'fig-note', cfg.unitLabel));
    const tb = el('button', 'btn btn-quiet', state.asTable ? T('chart.as_chart') : T('chart.as_table')); tb.type = 'button'; tb.dataset.act = 'table'; tb.setAttribute('aria-pressed', state.asTable); tb.onclick = () => { state.asTable = !state.asTable; state.redraw(); }; target.appendChild(tb);
    if(!state.modal){ const xb = el('button', 'btn btn-quiet', T('chart.expand')); xb.type = 'button'; xb.dataset.act = 'expand'; xb.onclick = () => expand(xb); target.appendChild(xb); }
  }
  function paint(state, barEl, bodyEl, height){
    tools(barEl, state); bodyEl.replaceChildren(); hideTip();
    if(state.asTable){ tableView(bodyEl, cfg.table(state)); return; }
    const w = Math.max(280, Math.floor(bodyEl.getBoundingClientRect().width || host.clientWidth - 32));
    cfg.draw(bodyEl, w, state, height);
  }
  st.redraw = () => paint(st, bar, body);
  let lastW = 0, tm;
  const ro = new ResizeObserver(es => { const w = Math.round(es[0].contentRect.width); if(Math.abs(w - lastW) < 4) return; lastW = w; clearTimeout(tm); tm = setTimeout(() => { if(host.isConnected) st.redraw(); else ro.disconnect(); }, 60); });
  ro.observe(body);
  host._redraw = st.redraw;
  function expand(opener){
    const back = el('div', 'backdrop'), m = el('div', 'modal'); m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', cfg.title || T('chart.expand'));
    const hd = el('header'), h = el('h2', '', cfg.title || ''), x = el('button', 'icon-btn'); x.type = 'button'; x.setAttribute('aria-label', T('table.close')); x.appendChild(el('span', 'ico ico-x'));
    hd.append(h, x); const mb = el('div', 'modal-b'), ch = el('div', 'chart'), b2 = el('div', 'chart-bar'), body2 = el('div', 'chart-body'); ch.append(b2, body2); mb.appendChild(ch); m.append(hd, mb);
    document.body.append(back, m);
    const ms = {asTable: st.asTable, measure: st.measure, all: true, modal: true};
    ms.redraw = () => paint(ms, b2, body2, Math.max(320, mb.clientHeight - 90));
    ms.redraw();
    const onResize = () => ms.redraw(); window.addEventListener('resize', onResize);
    const close = () => { back.remove(); m.remove(); window.removeEventListener('resize', onResize); document.removeEventListener('keydown', key); hideTip(); opener.focus(); };
    const key = e => { if(e.key === 'Escape') close(); if(e.key === 'Tab'){ const f = m.querySelectorAll('button, a[href], [tabindex="0"]'); if(!f.length) return; const first = f[0], last = f[f.length - 1];
      if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); } else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); } } };
    document.addEventListener('keydown', key); back.onclick = close; x.onclick = close; x.focus();
  }
  st.redraw();
}
function tableView(host, t){
  const wrap = el('div', 'plain-wrap'), tb = el('table', 'plain'), th = el('thead'), tr = el('tr');
  t.head.forEach((h, i) => { const c = el('th', i && t.kinds[i] !== 'text' ? 'n' : '', h); c.scope = 'col'; tr.appendChild(c); }); th.appendChild(tr); tb.appendChild(th);
  const body = el('tbody'); t.rows.forEach(r => { const row = el('tr'); r.forEach((v, i) => row.appendChild(el('td', i && t.kinds[i] !== 'text' ? 'n' : '', v))); body.appendChild(row); });
  tb.appendChild(body); wrap.appendChild(tb); wrap.style.maxHeight = '60vh'; wrap.style.border = '0'; host.appendChild(wrap);
}
const svgIn = (host, w, h, label) => d3.select(host).append('svg').attr('width', w).attr('height', h).attr('viewBox', `0 0 ${w} ${h}`).attr('role', 'img').attr('aria-label', label || '');
function yAxis(svg, y, x0, x1, unit, frac){
  svg.append('g').attr('class', 'axis gridl').attr('transform', `translate(${x0},0)`).call(d3.axisLeft(y).ticks(Math.max(2, Math.min(5, Math.round(Math.abs(y.range()[0] - y.range()[1]) / 48)))).tickSize(-(x1 - x0)).tickPadding(8).tickFormat(v => fmt(v, unit, true, frac))).call(g => g.select('.domain').remove());
}
// rounded data-end, square at the baseline
const barPath = (x, y, w, h, r, horiz) => { r = Math.max(0, Math.min(r, w / 2, h / 2)); return horiz
  ? `M${x},${y}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - r)}z`
  : `M${x},${y + h}v${-(h - r)}a${r},${r} 0 0 1 ${r},${-r}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - r}z`; };
function fit(textSel, max){ textSel.each(function(){ const n = d3.select(this), full = n.text(); if(this.getComputedTextLength() <= max) return; let s = full; while(s.length > 3 && this.getComputedTextLength() > max){ s = s.slice(0, -2); n.text(s.trimEnd() + '…'); } n.append('title').text(full); }); }

// label on one line, or wrapped onto two (the second truncated with the full text in <title>)
function wrap2(t, full, max){
  t.text(full).attr('dy', '.35em'); if(t.node().getComputedTextLength() <= max) return;
  const words = full.split(/\s+/); let l1 = ''; t.text('');
  const a = t.append('tspan').attr('x', t.attr('x')).attr('dy', '-.3em');
  for(let i = 0; i < words.length; i++){ a.text((l1 + ' ' + words[i]).trim()); if(a.node().getComputedTextLength() > max && l1){ a.text(l1); const b = t.append('tspan').attr('x', t.attr('x')).attr('dy', '1.2em').text(words.slice(i).join(' ')); fit(b, max); t.append('title').text(full); return; } l1 = (l1 + ' ' + words[i]).trim(); }
  fit(a, max);
}
// ---------- time panels (/api/series): small multiples with a shared x axis and one synchronised crosshair
function withGaps(points, grain){
  const step = grain === 'day' ? 1 : grain === 'week' ? 7 : 31, out = [];
  points.forEach((p, i) => { const d = toDate(p[0]); if(i){ const prev = out[out.length - 1][0]; if((d - prev) / 864e5 > step * 1.5) out.push([new Date((+prev + +d) / 2), null]); } out.push([d, num(p[1])]); });
  return out;
}
function timePanels(host, data, opt){
  const series = data.series.map(s => ({...s, pts: withGaps(s.points, data.grain)}));
  const all = series.flatMap(s => s.pts.filter(p => p[1] !== null).map(p => p[0]));
  if(!all.length){ host.replaceChildren(el('p', 'state', T('chart.no_data'))); return; }
  const events = opt.events ? data.events.map(e => ({...e, d: toDate(e.date)})) : [];
  const dates = [...new Set(series.flatMap(s => s.points.map(p => p[0])))].sort();
  frame(host, {title: opt.title,
    legend: () => events.length ? [{label: T('chart.events'), color: css('--event'), force:true}, {label: T('chart.wipe'), color: css('--wipe')}] : [],
    table: () => ({head: [T('col.date'), ...series.map(s => s.label)], kinds: ['text', ...series.map(() => 'num')],
      rows: dates.map(d => [d, ...series.map(s => { const p = s.points.find(q => q[0] === d); return p ? fmt(num(p[1]), s.unit) : T('na'); })])}),
    draw(body, W, st, forced){
      const n = series.length, m = {t: events.length ? 22 : 6, r: 18, b: 26, l: 56}, head = 22, gap = 14;
      const ph = forced ? Math.max(120, (forced - m.t - m.b) / n - head - gap) : n === 1 ? (opt.hero ? 380 : 320) : n === 2 ? (opt.hero ? 230 : 200) : 150;
      const H = m.t + n * (head + ph) + (n - 1) * gap + m.b;
      const x0 = d3.min(all), x1 = d3.max(all), x = d3.scaleUtc().domain([x0, x1]).range([m.l, W - m.r]);
      const svg = svgIn(body, W, H, opt.title);
      const panels = series.map((s, i) => { const top = m.t + i * (head + ph + gap) + head, vals = s.pts.map(p => p[1]).filter(v => v !== null);
        const y = d3.scaleLinear().domain([Math.min(0, d3.min(vals)), d3.max(vals) || 1]).nice(4).range([top + ph, top]); return {s, top, y, col: colorOf({source: s.source}, i)}; });
      panels.forEach(p => {
        yAxis(svg, p.y, m.l, W - m.r, p.s.unit);
        const g = svg.append('g'); g.append('rect').attr('x', m.l).attr('y', p.top - 15).attr('width', 9).attr('height', 9).attr('rx', 2).attr('fill', p.col);
        g.append('text').attr('class', 'clabel').attr('x', m.l + 15).attr('y', p.top - 7).style('font-weight', 500).text(p.s.label).append('tspan').attr('fill', css('--ink-3')).style('font-weight', 400).text('  ' + (p.s.agg === 'mean' ? T('chart.mean') : T('chart.sum')));
        svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', p.y(0)).attr('y2', p.y(0)).attr('stroke', css('--axis'));
        const pts = p.s.pts;
        if(n === 1) svg.append('path').datum(pts).attr('fill', p.col).attr('opacity', .1).attr('d', d3.area().defined(d => d[1] !== null).x(d => x(d[0])).y0(p.y(0)).y1(d => p.y(d[1])));
        svg.append('path').datum(pts).attr('fill', 'none').attr('stroke', p.col).attr('stroke-width', 2).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('d', d3.line().defined(d => d[1] !== null).x(d => x(d[0])).y(d => p.y(d[1])));
        const real = pts.filter(d => d[1] !== null); if(real.length === 1) svg.append('circle').attr('cx', x(real[0][0])).attr('cy', p.y(real[0][1])).attr('r', 4).attr('fill', p.col);
        p.dot = svg.append('circle').attr('r', 4.5).attr('fill', p.col).attr('stroke', css('--surface')).attr('stroke-width', 2).attr('visibility', 'hidden');
      });
      const bottom = H - m.b;
      svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${bottom})`).call(timeTicks(x, W - m.l - m.r));
      // event markers: the wipe is a solid highlighted line with a label, other events are thin lines; names are in the hover
      let lastFlag = -1e9, lastWipe = -1e9;
      events.filter(e => e.d >= x0 && e.d <= x1).forEach(e => { const wipe = e.kind === 'wipe', px = x(e.d);
        svg.append('line').attr('x1', px).attr('x2', px).attr('y1', m.t - 4).attr('y2', bottom).attr('stroke', css(wipe ? '--wipe' : '--event')).attr('stroke-width', wipe ? 1.5 : 1).attr('opacity', wipe ? .9 : .45);
        if(wipe && px - lastWipe > 60){ lastWipe = px; const right = px + 70 > W - m.r; svg.append('text').attr('class', 'ev-flag wipe').attr('x', px + (right ? -5 : 5)).attr('y', m.t - 9).attr('text-anchor', right ? 'end' : 'start').text(T('chart.wipe')); }
        else if(px - lastFlag > 9){ svg.append('circle').attr('cx', px).attr('cy', m.t - 8).attr('r', 3).attr('fill', css('--event')); lastFlag = px; } });
      const rule = svg.append('line').attr('y1', m.t - 4).attr('y2', bottom).attr('stroke', css('--ink-2')).attr('stroke-width', 1).attr('visibility', 'hidden');
      const uniq = [...new Set(all.map(d => +d))].sort((a, b) => a - b), bis = d3.bisector(d => d).center;
      const move = ev => { const [px] = d3.pointer(ev, svg.node()), t = uniq[bis(uniq, +x.invert(px))]; if(t === undefined) return; const rows = [];
        rule.attr('x1', x(t)).attr('x2', x(t)).attr('visibility', 'visible');
        panels.forEach(p => { const pt = p.s.pts.find(d => +d[0] === t && d[1] !== null); if(pt){ p.dot.attr('cx', x(t)).attr('cy', p.y(pt[1])).attr('visibility', 'visible'); } else p.dot.attr('visibility', 'hidden');
          rows.push({label: p.s.label, value: pt ? fmt(pt[1], p.s.unit) : T('na'), color: p.col}); });
        const win = data.grain === 'day' ? 1.5 : data.grain === 'week' ? 6.5 : 30;
        const near = events.filter(e => e.d - t >= -864e5 * (data.grain === 'day' ? win : 0) && e.d - t <= 864e5 * win).map(e => fmtDate(e.d, true) + ' — ' + e.title);
        showTip(ev, fmtDate(new Date(t), true), rows, near); };
      svg.append('rect').attr('x', m.l).attr('y', 0).attr('width', W - m.l - m.r).attr('height', bottom).attr('fill', 'transparent')
        .on('pointermove', move).on('pointerleave', () => { rule.attr('visibility', 'hidden'); panels.forEach(p => p.dot.attr('visibility', 'hidden')); hideTip(); });
    }});
}

// ---------- generic payload charts
function prep(p){
  const rows = (p.rows || []).map(r => ({...r})), series = p.series || [];
  const vals = rows.flatMap(r => series.map(s => num(r[s.col]))).filter(v => v !== null);
  const frac = p.unit === 'pct' && (p.pct_scale ? p.pct_scale === 'fraction' : vals.length > 0 && vals.every(v => Math.abs(v) <= 1.0001));
  return {rows, series, frac, time: rows.length > 1 && rows.every(r => isDate(r.x))};
}
function genericTable(p, d, onlySeries){
  const ser = onlySeries || d.series;
  return {head: [p.xLabel || '', ...ser.map(s => s.label)], kinds: ['text', ...ser.map(() => 'num')], rows: d.rows.map(r => [fmtX(r.x), ...ser.map(s => fmt(num(r[s.col]), p.unit, false, d.frac))])};
}
function lineOrBars(host, p, opt, mode){
  const d = prep(p), cols = d.series.map((s, i) => colorOf(s, i));
  if(d.time) d.rows.sort((a, b) => a.x < b.x ? -1 : 1);
  frame(host, {title: opt.title, unitLabel: opt.unitLabel, legend: () => d.series.map((s, i) => ({label: s.label, color: cols[i], box: mode !== 'line'})), table: () => genericTable(p, d),
    draw(body, W, st, forced){
      const m = {t: 10, r: 18, b: d.time ? 26 : 46, l: 56}, H = forced || opt.height || 340, plotW = W - m.l - m.r;
      const svg = svgIn(body, W, H, opt.title), keys = d.rows.map(r => String(r.x));
      const vals = d.rows.flatMap(r => d.series.map(s => num(r[s.col]))).filter(v => v !== null);
      const tot = mode === 'stacked' ? d.rows.map(r => d3.sum(d.series, s => Math.max(0, num(r[s.col]) || 0))) : vals;
      const low = mode === 'stacked' ? d3.min(d.rows, r => d3.sum(d.series, s => Math.min(0, num(r[s.col]) || 0))) : d3.min(vals);
      const y = d3.scaleLinear().domain([Math.min(0, low ?? 0), Math.max(0, d3.max(tot) ?? 0) || 1]).nice(5).range([H - m.b, m.t]);
      yAxis(svg, y, m.l, W - m.r, p.unit, d.frac);
      let xpos, band = 0;
      if(mode === 'line' && d.time){ const xs = d3.scaleUtc().domain(d3.extent(d.rows, r => toDate(r.x))).range([m.l, W - m.r]); xpos = r => xs(toDate(r.x));
        svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(timeTicks(xs, plotW)); }
      else { const xb = d3.scaleBand().domain(keys).range([m.l, W - m.r]).paddingInner(mode === 'line' ? 1 : .28).paddingOuter(mode === 'line' ? .5 : .14); band = xb.bandwidth(); xpos = r => xb(String(r.x)) + band / 2;
        const every = Math.max(1, Math.ceil(keys.length * 64 / plotW)), short = v => d.time ? fmtDate(toDate(v)) : String(v);
        const ax = svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(xb).tickSizeOuter(0).tickSize(4).tickValues(keys.filter((k, i) => i % every === 0)).tickFormat(short));
        const maxW = Math.max(40, plotW / Math.ceil(keys.length / every) - 6); fit(ax.selectAll('text'), maxW); }
      svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', css('--axis'));
      const tipRow = (ev, r) => showTip(ev, fmtX(r.x), d.series.map((s, i) => ({label: s.label, value: fmt(num(r[s.col]), p.unit, false, d.frac), color: cols[i]})));
      if(mode === 'line'){
        d.series.forEach((s, i) => { const pts = d.rows.map(r => [xpos(r), num(r[s.col])]);
          svg.append('path').datum(pts).attr('fill', 'none').attr('stroke', cols[i]).attr('stroke-width', 2).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('d', d3.line().defined(q => q[1] !== null).x(q => q[0]).y(q => y(q[1])));
          if(d.rows.length <= 40) svg.append('g').selectAll('circle').data(pts.filter(q => q[1] !== null)).join('circle').attr('cx', q => q[0]).attr('cy', q => y(q[1])).attr('r', 3).attr('fill', cols[i]).attr('stroke', css('--surface')).attr('stroke-width', 1.5); });
        const rule = svg.append('line').attr('y1', m.t).attr('y2', H - m.b).attr('stroke', css('--ink-2')).attr('visibility', 'hidden'), xsAll = d.rows.map(xpos);
        svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', plotW).attr('height', H - m.t - m.b).attr('fill', 'transparent')
          .on('pointermove', ev => { const [px] = d3.pointer(ev, svg.node()); const i = d3.leastIndex(xsAll, v => Math.abs(v - px)); rule.attr('x1', xsAll[i]).attr('x2', xsAll[i]).attr('visibility', 'visible'); tipRow(ev, d.rows[i]); })
          .on('pointerleave', () => { rule.attr('visibility', 'hidden'); hideTip(); });
      } else {
        const k = mode === 'stacked' ? 1 : d.series.length, bw = Math.max(1, Math.min(24, (band - (k - 1) * 2) / k)), groupW = k * bw + (k - 1) * 2;
        d.rows.forEach(r => { const g = svg.append('g'), cx = xpos(r); let acc = 0, accN = 0;
          d.series.forEach((s, i) => { const v = num(r[s.col]); if(v === null) return;
            if(mode === 'stacked'){ let top, h; if(v >= 0){ top = y(acc + v); h = y(acc) - top - 2; acc += v; } else { top = y(accN) + 2; h = y(accN + v) - y(accN) - 2; accN += v; }
              if(h > 0) g.append('rect').attr('x', cx - bw / 2).attr('y', top).attr('width', bw).attr('height', h).attr('rx', 1).attr('fill', cols[i]); }
            else { const top = Math.min(y(v), y(0)), h = Math.abs(y(v) - y(0)); g.append('path').attr('d', barPath(cx - groupW / 2 + i * (bw + 2), top, bw, h, 4)).attr('fill', cols[i]).attr('transform', v < 0 ? `translate(0,${2 * top + h}) scale(1,-1)` : null); } });
          g.append('rect').attr('x', cx - Math.max(band, 24) / 2).attr('y', m.t).attr('width', Math.max(band, 24)).attr('height', H - m.t - m.b).attr('fill', 'transparent').attr('tabindex', 0).attr('aria-label', fmtX(r.x) + ': ' + d.series.map(s => s.label + ' ' + fmt(num(r[s.col]), p.unit, false, d.frac)).join(', '))
            .on('pointermove', ev => { g.attr('opacity', .8); tipRow(ev, r); }).on('pointerleave', () => { g.attr('opacity', 1); hideTip(); })
            .on('focus', function(){ const b = this.getBoundingClientRect(); tipRow({clientX: b.x + b.width / 2, clientY: b.y + 20}, r); }).on('blur', hideTip); });
        if(d.series.length === 1 && d.rows.length <= 16 && band >= 34) d.rows.forEach(r => { const v = num(r[d.series[0].col]); if(v !== null) svg.append('text').attr('class', 'vlabel').attr('text-anchor', 'middle').attr('x', xpos(r)).attr('y', Math.min(y(v), y(0)) - 5).text(fmt(v, p.unit, true, d.frac)); });
      }
    }});
}
function hbar(host, p, opt, funnel){
  // one measure at a time (switchable) or, for side-by-side comparisons, grouped bars per row — measures are never stacked or summed
  const d = prep(p), limit = p.limit || (funnel ? 99 : 30), grouped = !funnel && !p.switch && d.series.length > 1;
  const pick = st => grouped ? d.series : [d.series[Math.min(st.measure, d.series.length - 1)]];
  frame(host, {title: opt.title, unitLabel: opt.unitLabel, measures: funnel || grouped ? null : d.series.map(s => s.label),
    legend: () => grouped ? d.series.map((s, i) => ({label: s.label, color: colorOf(s, i), box: true})) : [],
    table: () => genericTable(p, d),
    extra(target, st){ if(!funnel && !st.modal && d.rows.length > limit){ const b = el('button', 'btn btn-quiet', st.all ? T('chart.show_top') : T('chart.show_all') + ' (' + d.rows.length + ')'); b.type = 'button'; b.onclick = () => { st.all = !st.all; st.redraw(); }; target.appendChild(b); } },
    draw(body, W, st){
      const act = pick(st), cols = act.map((s, i) => colorOf(s, grouped ? i : 0));
      let rows = d.rows.map(r => ({r, vs: act.map(s => num(r[s.col]))})).filter(q => q.vs.some(v => v !== null));
      if(p.switch) rows.sort((a, b) => (b.vs[0] ?? -Infinity) - (a.vs[0] ?? -Infinity));
      if(!funnel && !st.all) rows = rows.slice(0, limit);
      if(!rows.length){ body.appendChild(el('p', 'state', T('chart.no_data'))); return; }
      const all = rows.flatMap(q => q.vs).filter(v => v !== null), lo = Math.min(0, d3.min(all)), hi = Math.max(0, d3.max(all));
      const longest = d3.max(rows, q => String(q.r.x).length) || 10, bh = funnel ? 22 : grouped ? 11 : 16, rowH = funnel ? 46 : Math.max(38, act.length * (bh + 2) + 14);
      const labW = Math.min(Math.max(110, W * .4), 460, longest * 7.4 + 26), valW = funnel ? 200 : 76, negPad = lo < 0 ? 64 : 0, m = {t: 4, b: 6}, H = m.t + rows.length * rowH + m.b;
      const svg = svgIn(body, W, H, opt.title), x = d3.scaleLinear().domain([lo, hi || (lo < 0 ? 0 : 1)]).range([negPad, Math.max(negPad + 40, W - labW - valW - 12)]), zero = labW + x(0);
      if(lo < 0) svg.append('line').attr('x1', zero).attr('x2', zero).attr('y1', m.t).attr('y2', H - m.b).attr('stroke', css('--axis'));
      const first = rows[0].vs[0];
      rows.forEach((q, i) => { const cy = m.t + i * rowH + rowH / 2, g = svg.append('g'), blockH = act.length * bh + (act.length - 1) * 2;
        const parent = q.r.href ? g.append('a').attr('href', q.r.href) : g;
        wrap2(parent.append('text').attr('class', 'clabel').attr('x', labW - 10).attr('y', cy).attr('text-anchor', 'end'), String(q.r.x), labW - 14);
        q.vs.forEach((v, k) => { if(v === null) return; const by = cy - blockH / 2 + k * (bh + 2), w = Math.max(1, Math.abs(x(v) - x(0)));
          g.append('path').attr('class', 'hb').attr('d', barPath(zero, by, w, bh, 4, true)).attr('fill', cols[k]).attr('transform', v < 0 ? `translate(${2 * zero},0) scale(-1,1)` : null);
          const vt = g.append('text').attr('class', 'vlabel').attr('x', v < 0 ? zero - w - 6 : zero + w + 8).attr('y', by + bh / 2).attr('dy', '.35em').attr('text-anchor', v < 0 ? 'end' : 'start').style('font-size', grouped ? '10.5px' : null).text(fmt(v, p.unit, false, d.frac));
          if(funnel && first && i) vt.append('tspan').attr('fill', css('--ink-2')).text('   ' + fmt(v / first * 100, 'pct') + ' ' + T('chart.of_first')); });
        const tipf = ev => { const tr = act.map((s, k) => ({label: s.label, value: fmt(q.vs[k], p.unit, false, d.frac), color: cols[k]}));
          if(funnel && i && first){ tr.push({label: T('chart.of_first'), value: fmt(q.vs[0] / first * 100, 'pct')}); if(rows[i - 1].vs[0]) tr.push({label: T('chart.of_prev'), value: fmt(q.vs[0] / rows[i - 1].vs[0] * 100, 'pct')}); }
          showTip(ev, String(q.r.x), tr); };
        g.append('rect').attr('x', 0).attr('y', cy - rowH / 2).attr('width', W).attr('height', rowH).attr('fill', 'transparent').style('pointer-events', q.r.href ? 'none' : 'all');
        g.on('pointermove', ev => { g.selectAll('path.hb').attr('opacity', .8); tipf(ev); }).on('pointerleave', () => { g.selectAll('path.hb').attr('opacity', 1); hideTip(); }); });
    }});
}
function heatmap(host, p, opt){
  const rows = (p.rows || []).map(r => ({x: String(r.x), y: String(r.y), v: num(r.v)}));
  const xs = [...new Set(rows.map(r => r.x))], ys = [...new Set(rows.map(r => r.y))], by = new Map(rows.map(r => [r.x + '\u0001' + r.y, r.v]));
  const vals = rows.map(r => r.v).filter(v => v !== null), frac = p.unit === 'pct' && (p.pct_scale ? p.pct_scale === 'fraction' : vals.every(v => Math.abs(v) <= 1.0001)), lo = d3.min(vals) ?? 0, hi = d3.max(vals) ?? 1;
  const F = v => fmt(v, p.unit, false, frac);
  frame(host, {title: opt.title, unitLabel: opt.unitLabel, legend: () => [],
    extra(target){ const l = el('span', 'heat-legend'); l.append(document.createTextNode(F(lo)), el('i'), document.createTextNode(F(hi))); target.appendChild(l); },
    table: () => ({head: ['', ...xs.map(fmtX)], kinds: ['text', ...xs.map(() => 'num')], rows: ys.map(yv => [fmtX(yv), ...xs.map(xv => { const v = by.get(xv + '\u0001' + yv); return v === undefined || v === null ? T('na') : F(v); })])}),
    draw(body, W, st, forced){
      const labW = Math.min(240, Math.max(80, d3.max(ys, s => fmtX(s).length) * 7.2 + 18)), m = {t: 6, r: 6, b: 40}, cw = (W - labW - m.r) / xs.length, chh = forced ? Math.max(18, (forced - m.b - m.t) / ys.length) : Math.max(22, Math.min(38, 420 / ys.length));
      const H = m.t + ys.length * chh + m.b, svg = svgIn(body, W, H, opt.title), c = d3.scaleSequential(d3.interpolateRgb(css('--seq-lo'), css('--seq-hi'))).domain(lo === hi ? [lo - 1, hi] : [lo, hi]);
      const dark = document.documentElement.dataset.theme === 'dark';
      ys.forEach((yv, j) => { const t = svg.append('text').attr('class', 'clabel').attr('x', labW - 8).attr('y', m.t + j * chh + chh / 2).attr('dy', '.35em').attr('text-anchor', 'end').text(fmtX(yv)); fit(t, labW - 10);
        xs.forEach((xv, i) => { const v = by.get(xv + '\u0001' + yv), has = v !== undefined && v !== null, g = svg.append('g');
          g.append('rect').attr('x', labW + i * cw + 1).attr('y', m.t + j * chh + 1).attr('width', Math.max(1, cw - 2)).attr('height', chh - 2).attr('rx', 2).attr('fill', has ? c(v) : 'none').attr('stroke', has ? 'none' : css('--grid'));
          if(has && cw >= 44 && chh >= 18){ const tnorm = (v - lo) / ((hi - lo) || 1), lightText = dark ? tnorm < .55 : tnorm > .55;
            g.append('text').attr('x', labW + i * cw + cw / 2).attr('y', m.t + j * chh + chh / 2).attr('dy', '.35em').attr('text-anchor', 'middle').style('font-size', '11px').style('font-variant-numeric', 'tabular-nums').attr('fill', lightText ? '#fff' : '#18212c').text(fmt(v, p.unit, true, frac)); }
          g.on('pointermove', ev => { g.select('rect').attr('stroke', css('--ink')); showTip(ev, fmtX(yv) + ' · ' + fmtX(xv), [{label: p.value_label || '', value: has ? F(v) : T('na')}]); }).on('pointerleave', () => { g.select('rect').attr('stroke', has ? 'none' : css('--grid')); hideTip(); }); }); });
      const every = Math.max(1, Math.ceil(xs.length * 56 / (W - labW)));
      xs.forEach((xv, i) => { if(i % every) return; const t = svg.append('text').attr('class', 'clabel').attr('fill', css('--ink-2')).attr('x', labW + i * cw + cw / 2).attr('y', H - m.b + 16).attr('text-anchor', 'middle').style('font-size', '11.5px').text(isDate(xv) ? fmtDate(toDate(xv)) : xv); fit(t, cw * every - 4); });
    }});
}
function render(host, p, opt){
  opt = opt || {};
  if(!p || p.available === false){ host.replaceChildren(el('p', 'state', T('state.rs_unavailable'))); return; }
  if(!(p.rows || []).length){ host.replaceChildren(el('p', 'state', T('chart.no_data'))); return; }
  const u = p.unit && p.unit !== 'count' ? T('unit.' + p.unit) : ''; if(u && !opt.unitLabel) opt.unitLabel = u;
  if(host.classList.contains('chart-tall') && !opt.height) opt.height = 400;
  const c = p.chart;
  if(c === 'heatmap' || c === 'cohort') heatmap(host, p, opt);
  else if(c === 'hbar') hbar(host, p, opt, false);
  else if(c === 'funnel') hbar(host, p, opt, true);
  else if(c === 'bar' && p.rows.length > 5 && !p.rows.every(r => isDate(String(r.x)) || /^-?[\d.]+$/.test(String(r.x))) && d3.max(p.rows, r => String(r.x).length) > 10) hbar(host, {...p, sorted: true}, opt, false);   // long category names read better as horizontal bars
  else lineOrBars(host, p, opt, c === 'stacked' ? 'stacked' : c === 'line' ? 'line' : 'bar');
}

// ---------- loaders
async function getJSON(url, host){
  try { const r = await fetch(url, {headers: {Accept: 'application/json'}});
    if(r.status === 403){ host.replaceChildren(el('p', 'state restricted', T('state.restricted'))); return null; }
    if(!r.ok) throw new Error(r.status); return await r.json();
  } catch(e){ host.replaceChildren(el('p', 'state error', T('state.error'))); return null; }
}
async function loadSeries(host){
  const q = new URLSearchParams(window.__csiSearch ?? location.search), from = q.get('from') || host.dataset.start, to = q.get('to') || '';
  const data = await getJSON(`/api/series?m=${host.dataset.metrics}&grain=${host.dataset.grain}&from=${from}${to ? '&to=' + to : ''}`, host);
  if(data) timePanels(host, data, {events: host.dataset.events === '1', title: host.dataset.title, hero: !!host.closest('.fig-hero')});
}
async function loadPayload(host, url){ const p = await getJSON(url, host); if(p) render(host, p, {title: host.dataset.title}); }
function iseries(fig){
  const s = JSON.parse(fig.dataset.series), host = fig.querySelector('.chart'), L = LANG();
  const pts = (s.points || []).filter(q => q.y !== null && q.y !== undefined && !isNaN(+q.y));
  if(!pts.length){ host.replaceChildren(el('p', 'state', T('state.empty'))); return; }
  const names = [...new Set(pts.map(q => q.series).filter(v => v !== undefined && v !== null))];
  let series, rows;
  if(names.length){ // several rows per x: one line / bar group per named series (same unit), never collapsed into one bar
    series = names.map((n, i) => ({col: 's' + i, label: String(n)})); const by = new Map();
    pts.forEach(q => { const k = String(q.x); if(!by.has(k)) by.set(k, {x: q.x}); by.get(k)['s' + names.indexOf(q.series)] = +q.y; }); rows = [...by.values()];
  } else { series = [{col: 's0', label: s['y_label_' + L] || s.y_label_en || '', source: 'game'}]; rows = pts.map(q => ({x: q.x, s0: +q.y})); }
  const allDate = rows.every(r => isDate(String(r.x))), allNum = rows.every(r => typeof r.x === 'number' || /^-?\d+(\.\d+)?$/.test(String(r.x)));
  rows.forEach(r => { r.x = String(r.x); });
  const longLabels = !allDate && !allNum;
  if(longLabels) rows.forEach(r => { r.x = r.x.replace(/^\d+\s+/, ''); });
  render(host, {chart: allDate ? 'line' : longLabels ? 'hbar' : 'bar', unit: 'count', rows, series, sorted: true, available: true, xLabel: s.x_label || ''},
    {title: host.dataset.title, unitLabel: s['y_label_' + L] || s.y_label_en || '', height: host.classList.contains('chart-tall') ? 400 : 260});
}
function init(root){
  root = root || document;
  root.querySelectorAll('.chart[data-metrics]').forEach(loadSeries);
  root.querySelectorAll('.chart[data-rs]').forEach(h => loadPayload(h, '/api/rs/' + h.dataset.rs));
  root.querySelectorAll('.chart[data-dchart]').forEach(h => loadPayload(h, '/api/chart/' + h.dataset.dchart));
  root.querySelectorAll('.iseries').forEach(iseries);
}
window.CSICharts = {init, render, redrawAll(){ document.querySelectorAll('.chart-ready').forEach(h => h._redraw && h._redraw()); }};
})();
