/* Interface behaviour: navigation, period filter, Analyst view, data tables, tabs, research library filter.
   The static edition re-evaluates this file after every route change, so nothing here registers
   document- or window-level listeners that would pile up; listeners live on elements that are re-created. */
(function(){
const T = JSON.parse(document.getElementById('i18n').textContent), t = (k, o) => { let s = T[k] ?? k; if(o) for(const [a, b] of Object.entries(o)) s = s.replace('{' + a + '}', b); return s; };
const lang = document.body.dataset.lang, loc = lang === 'ru' ? 'ru-RU' : 'en-US', H = document.documentElement;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const qs = () => new URLSearchParams(window.__csiSearch ?? location.search), STATIC = !!window.__csiStatic;   // static edition: the query lives in the hash
const store = { get(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }, set(k, v){ try { localStorage.setItem(k, v); } catch(e){} } };
const $ = id => document.getElementById(id);
const analyst = () => H.dataset.analyst === '1';
const tables = [];

// ---------- theme, Analyst view
$('themeBtn')?.addEventListener('click', () => { const v = H.dataset.theme === 'dark' ? 'light' : 'dark'; H.dataset.theme = v; store.set('csi-theme', v); window.CSICharts && window.CSICharts.redrawAll(); });
const ab = $('analystBtn');
if(ab){ ab.setAttribute('aria-checked', analyst());
  ab.addEventListener('click', () => { const on = !analyst(); on ? H.dataset.analyst = '1' : delete H.dataset.analyst; store.set('csi-analyst', on ? '1' : '0'); ab.setAttribute('aria-checked', on); tables.forEach(r => r()); }); }

// ---------- navigation: collapsible groups, the current one always open
const mb = $('menuBtn'), side = $('side');
mb?.addEventListener('click', () => { const o = side.classList.toggle('open'); mb.setAttribute('aria-expanded', o); });
let navState = {}; try { navState = JSON.parse(store.get('csi-nav') || '{}'); } catch(e){}
document.querySelectorAll('.ng').forEach((g, i) => { const b = g.querySelector('.ng-h'), key = g.dataset.group, here = g.classList.contains('ng-here');
  const set = open => { b.setAttribute('aria-expanded', open); g.classList.toggle('closed', !open); };
  set(here || (key in navState ? navState[key] : i === 0));
  b.addEventListener('click', () => { const open = b.getAttribute('aria-expanded') !== 'true'; set(open); navState[key] = open; store.set('csi-nav', JSON.stringify(navState)); }); });

// ---------- global period: lives in the URL so every chart, table and export shares it
const gf = $('gfilter');
if(gf){ const q = qs(), f = $('gfrom'), to = $('gto'), p = $('gphase'), pf = $('pf');
  f.value = q.get('from') || ''; to.value = q.get('to') || ''; p.value = (f.value && to.value) ? `${f.value}|${to.value}` : ''; if(p.selectedIndex < 0) p.value = '';
  if(f.value || to.value) $('pfv').textContent = p.value ? p.options[p.selectedIndex].textContent : t('pf.custom', {a: f.value || '…', b: to.value || '…'});
  p.addEventListener('change', () => { if(p.value){ [f.value, to.value] = p.value.split('|'); } });
  const go = () => { const q = qs(); f.value ? q.set('from', f.value) : q.delete('from'); to.value ? q.set('to', to.value) : q.delete('to'); if(STATIC){ location.hash = location.hash.slice(1).split('?')[0] + (q.toString() ? '?' + q : ''); } else location.search = q.toString(); };
  gf.addEventListener('submit', e => { e.preventDefault(); go(); });
  $('pfReset').addEventListener('click', () => { f.value = to.value = ''; go(); });
  pf.addEventListener('keydown', e => { if(e.key === 'Escape'){ pf.open = false; pf.querySelector('summary').focus(); } });
  document.querySelectorAll('a[data-keepq]').forEach(a => { const k = new URLSearchParams(); ['from', 'to'].forEach(n => q.get(n) && k.set(n, q.get(n))); if([...k].length) a.href += '?' + k; });
}

// ---------- formatting
const nf = (x, d) => new Intl.NumberFormat(loc, {maximumFractionDigits: d}).format(x);
const NUMK = ['num', 'money', 'pct'];
function fmtCell(v, c, vmap){
  if(v === null || v === undefined || v === '') return `<span class="na">${esc(T.na)}</span>`;
  if(NUMK.includes(c.kind)){ const x = +v; if(isNaN(x)) return esc(v);
    if(c.kind === 'pct') return new Intl.NumberFormat(loc, {style: 'percent', maximumFractionDigits: 1}).format(c.scale === 'percent' ? x / 100 : x);
    return (c.kind === 'money' ? '€' : '') + nf(x, Number.isInteger(x) || Math.abs(x) >= 1000 ? 0 : 2); }
  const m = vmap && vmap[c.name]; const s = m && m[v] !== undefined ? m[v] : v;
  if(c.kind === 'status') return `<span class="status s-${esc(v)}">${esc(s)}</span>`;
  return esc(s);
}
const AUTO = new Set(['theme', 'sentiment', 'kw_tone', 'pv_intent', 'topics_l3', 'pv_l3']);

// ---------- drawer (row details)
function drawer(title, build, opener){
  const back = document.createElement('div'); back.className = 'backdrop';
  const d = document.createElement('aside'); d.className = 'drawer'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', title);
  d.innerHTML = `<header><h2>${esc(title)}</h2><button type="button" class="icon-btn" aria-label="${esc(t('table.close'))}"><span class="ico ico-x"></span></button></header><div class="drawer-b"></div>`;
  build(d.querySelector('.drawer-b')); document.body.append(back, d);
  const x = d.querySelector('button');
  const close = () => { back.remove(); d.remove(); opener && opener.focus(); };
  d.addEventListener('keydown', e => { if(e.key === 'Escape') close();
    if(e.key === 'Tab'){ const f = d.querySelectorAll('button, a[href]'); const a = f[0], z = f[f.length - 1]; if(e.shiftKey && document.activeElement === a){ e.preventDefault(); z.focus(); } else if(!e.shiftKey && document.activeElement === z){ e.preventDefault(); a.focus(); } } });
  back.onclick = close; x.onclick = close; x.focus();
}

// ---------- data table
function table(el){
  const rs = el.dataset.rs, st = {ds: el.dataset.ds, fixed: JSON.parse(el.dataset.fixed || '{}'), page: 1, size: +(store.get('csi-size') || 25), sort: '', dir: '', q: '', f: {}, from: '', to: '', first: true, data: null,
    dense: store.get('csi-dense') === '1', fs: false};
  const uid = 'dt' + Math.random().toString(36).slice(2, 8);
  const pageQ = qs(); if(pageQ.get('q') && !rs) st.q = pageQ.get('q');
  const base = () => rs ? `/api/rs/${rs}` : `/api/table/${st.ds}`;
  const params = (extra = {}) => { const p = new URLSearchParams({...st.fixed, ...st.f, page: st.page, size: st.size, ...extra}); if(st.sort){ p.set('sort', st.sort); p.set('dir', st.dir); } if(st.q) p.set('q', st.q);
    const a = st.from || pageQ.get('from'), b = st.to || pageQ.get('to'); if(a) p.set('from', a); if(b) p.set('to', b); return p; };
  async function load(focus){
    if(!st.ds && !rs) return;
    if(st.first) el.innerHTML = `<p class="state">${esc(T['state.loading'])}</p>`; else el.classList.add('busy');
    let r; try { r = await fetch(`${base()}?${params(st.first ? {options: 1} : {})}`); } catch(e){ el.innerHTML = `<p class="state error">${esc(T['state.error'])}</p>`; return; }
    el.classList.remove('busy');
    if(r.status === 403){ el.innerHTML = `<p class="state restricted">${esc(T['state.restricted'])}</p>`; return; }
    if(!r.ok){ el.innerHTML = `<p class="state error">${esc(T['state.error'])}</p>`; return; }
    const d = await r.json(); if(d.available === false){ el.innerHTML = `<p class="state">${esc(T['state.rs_unavailable'])}</p>`; return; }
    if(st.first){ st.opts = d.options || {}; st.flabels = d.filters || {}; st.first = false; }
    st.data = d; render(focus);
  }
  function render(focus){
    const d = st.data; if(!d) return;
    const names = d.columns.map(c => c.name), quoteLike = ['orig', 'ru', 'en'].every(n => names.includes(n));
    const vis = d.columns.map((c, i) => i).filter(i => { const c = d.columns[i]; if(c.tech && !analyst()) return false; if(quoteLike && !analyst() && (c.name === (lang === 'ru' ? 'en' : 'ru'))) return false; return true; });
    const idIdx = names.indexOf('id'), vmap = d.vmap || {};
    const MAIN = ['title', 'name', 'request', 'event', 'tbl', 'term_ru', 'product_group', 'country', 'topic', 'game'];
    const firstText = vis.find(i => MAIN.includes(d.columns[i].name)) ?? vis.find(i => d.columns[i].kind === 'i18n') ?? -1, linkCol = firstText >= 0 ? firstText : vis.find(i => !NUMK.includes(d.columns[i].kind)) ?? vis[0];
    const active = st.q || Object.keys(st.f).length || st.from || st.to;
    let h = '<div class="dt-bar">';
    if(d.searchable) h += `<label class="vh" for="${uid}q">${esc(T['table.search'])}</label><input id="${uid}q" type="search" class="dt-q" placeholder="${esc(T['table.search'])}" value="${esc(st.q)}">`;
    for(const [k, vals] of Object.entries(st.opts || {})){ if(k in st.fixed || !vals.length) continue; const lab = st.flabels[k] || k, col = k.startsWith('f_') ? k.slice(2) : k, vm = vmap[col] || vmap[k] || {};
      h += `<select data-f="${esc(k)}" aria-label="${esc(lab)}"><option value="">${esc(lab)}: ${esc(T['filter.all'])}</option>${vals.map(v => `<option value="${esc(v)}" ${String(st.f[k]) === String(v) ? 'selected' : ''}>${esc(vm[v] ?? v)}</option>`).join('')}</select>`; }
    if(d.has_date) h += `<label>${esc(T['filter.from'])} <input type="date" data-d="from" value="${esc(st.from || pageQ.get('from') || '')}"></label><label>${esc(T['filter.to'])} <input type="date" data-d="to" value="${esc(st.to || pageQ.get('to') || '')}"></label>`;
    if(active) h += `<button type="button" class="btn btn-quiet" data-act="reset">${esc(T['table.reset'])}</button>`;
    h += '<span class="grow"></span>';
    h += `<button type="button" class="btn btn-quiet" data-act="dense" aria-pressed="${st.dense}">${esc(T['table.density'])}</button>`;
    h += `<button type="button" class="btn btn-quiet" data-act="fs" aria-pressed="${st.fs}">${esc(st.fs ? T['table.exit_fullscreen'] : T['table.fullscreen'])}</button>`;
    if(el.dataset.export === '1') h += `<select class="dt-exp" aria-label="${esc(T['export.title'])}"><option value="">${esc(T['export.title'])}</option>${['csv', 'xlsx'].flatMap(x => [['ru', 'RU'], ['en', 'EN'], ['both', T['export.both']]].map(([l, n]) => `<option value="${x}|${l}">${x.toUpperCase()} · ${esc(n)}</option>`)).join('')}</select>`;
    h += `</div><div class="dt-wrap" tabindex="0" role="region" aria-label="${esc(el.dataset.title || '')}"><table><thead><tr>`;
    const cls = i => { const c = d.columns[i]; return NUMK.includes(c.kind) ? 'n c-num' : c.kind === 'date' ? 'c-date' : i === firstText ? 'c-first' : (c.kind === 'long' ? 'c-long' : 'c-text'); };
    vis.forEach(i => { const c = d.columns[i], a = st.sort === c.name ? ` aria-sort="${st.dir === 'desc' ? 'descending' : 'ascending'}"` : '';
      h += `<th${a} class="${cls(i)}" scope="col"><button type="button" data-sort="${esc(c.name)}">${esc(c.label)}</button></th>`; });
    h += '</tr></thead><tbody>';
    if(!d.rows.length) h += `<tr><td colspan="${vis.length}" class="state">${esc(T['state.empty'])}</td></tr>`;
    d.rows.forEach((row, ri) => { h += `<tr data-i="${ri}" tabindex="0">`; vis.forEach(i => { const c = d.columns[i], v = row[i]; let cell = fmtCell(v, c, vmap);
      if(i === linkCol && d.link && idIdx >= 0) cell = `<a href="${esc(d.link + encodeURIComponent(row[idIdx]))}">${cell}</a>`;
      const k = cls(i); h += `<td class="${k}">${k.startsWith('c-') && k !== 'c-date' ? `<div class="clamp">${cell}</div>` : cell}</td>`; }); h += '</tr>'; });
    const a = d.total ? (d.page - 1) * st.size + 1 : 0, b = Math.min(d.total, d.page * st.size);
    h += `</tbody></table></div><div class="dt-foot"><span class="dt-count">${esc(t('table.shown', {a: nf(a, 0), b: nf(b, 0), n: nf(d.total, 0)}))}</span><span class="pg"><label>${esc(T['table.page_size'])} <select data-act="size">${[10, 25, 50, 100, 200].map(n => `<option ${n === st.size ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <button type="button" class="btn btn-quiet" data-pg="-1" ${d.page <= 1 ? 'disabled' : ''}>${esc(T['table.prev'])}</button><span>${esc(T['table.page'])} ${d.page} ${esc(T['table.of'])} ${nf(d.pages, 0)}</span><button type="button" class="btn btn-quiet" data-pg="1" ${d.page >= d.pages ? 'disabled' : ''}>${esc(T['table.next'])}</button></span></div>`;
    el.innerHTML = h; el.classList.toggle('dense', st.dense); el.classList.toggle('fs', st.fs);
    el.querySelectorAll('[data-sort]').forEach(bt => bt.onclick = () => { const n = bt.dataset.sort; st.dir = st.sort === n && st.dir === 'asc' ? 'desc' : 'asc'; st.sort = n; st.page = 1; load(); });
    el.querySelectorAll('[data-pg]').forEach(bt => bt.onclick = () => { st.page += +bt.dataset.pg; load(); });
    el.querySelectorAll('[data-f]').forEach(s => s.onchange = () => { s.value ? st.f[s.dataset.f] = s.value : delete st.f[s.dataset.f]; st.page = 1; load(); });
    el.querySelectorAll('[data-d]').forEach(s => s.onchange = () => { st[s.dataset.d] = s.value; st.page = 1; load(); });
    const on = (act, fn) => { const x = el.querySelector(`[data-act="${act}"]`); if(x) x[x.tagName === 'SELECT' ? 'onchange' : 'onclick'] = () => fn(x); };
    on('reset', () => { st.q = ''; st.f = {}; st.from = st.to = ''; st.page = 1; load(); });
    on('dense', () => { st.dense = !st.dense; store.set('csi-dense', st.dense ? '1' : '0'); render(); });
    on('fs', () => { st.fs = !st.fs; render(); el.querySelector('[data-act="fs"]').focus(); });
    on('size', x => { st.size = +x.value; store.set('csi-size', st.size); st.page = 1; load(); });
    el.onkeydown = e => { if(e.key === 'Escape' && st.fs){ st.fs = false; render(); el.querySelector('[data-act="fs"]').focus(); } };
    const q = el.querySelector('.dt-q'); if(q){ let tm; q.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { st.q = q.value; st.page = 1; load(true); }, 350); };
      if(focus){ q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
    const ex = el.querySelector('.dt-exp'); if(ex) ex.onchange = () => { if(!ex.value) return; const [x, l] = ex.value.split('|'); const p = params({lang: l}); p.delete('page'); p.delete('size'); location.href = rs ? `/api/rs/${rs}/export.${x}?${p}` : `/api/export/${st.ds}.${x}?${p}`; ex.value = ''; };
    el.querySelectorAll('tbody tr[data-i]').forEach(tr => { const open = () => details(d, d.rows[+tr.dataset.i], tr, quoteLike, vmap, idIdx);
      tr.onclick = e => { if(e.target.closest('a')) return; open(); }; tr.onkeydown = e => { if(e.key === 'Enter' && e.target === tr){ e.preventDefault(); open(); } }; });
  }
  function details(d, row, opener, quoteLike, vmap, idIdx){
    drawer(el.dataset.title || t('table.row_details'), body => { const dl = document.createElement('dl');
      d.columns.forEach((c, i) => { if(c.tech && !analyst()) return; const v = row[i]; let label = c.label;
        if(quoteLike && c.name === 'orig'){ const li = d.columns.findIndex(x => x.name === 'lang'); label = t('ev.orig_lang', {lang: String(li >= 0 ? row[li] || '' : '').toUpperCase()}); }
        if(quoteLike && c.name === 'ru') label = t('ev.tr_ru'); if(quoteLike && c.name === 'en') label = t('ev.tr_en');
        if(AUTO.has(c.name)) label += ' · ' + t('ev.autolabel');
        const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = label; dd.innerHTML = fmtCell(v, c, vmap); dl.append(dt, dd); });
      body.appendChild(dl);
      if(d.link && idIdx >= 0){ const p = document.createElement('p'); p.style.marginTop = '20px'; const a = document.createElement('a'); a.className = 'btn btn-primary'; a.href = d.link + encodeURIComponent(row[idIdx]); a.textContent = t('table.open'); p.appendChild(a); body.appendChild(p); } }, opener);
  }
  el._load = (ds, q) => { st.ds = ds; st.page = 1; st.sort = ''; st.q = q || ''; st.f = {}; st.from = st.to = ''; st.first = true; el.dataset.title = ''; load(); };
  tables.push(() => render());
  load();
}
document.querySelectorAll('.dt').forEach(table);

// ---------- explorer
document.querySelectorAll('#dsPick .chip').forEach(c => c.onclick = () => { document.querySelectorAll('#dsPick .chip').forEach(x => x.setAttribute('aria-pressed', x === c)); const et = $('explorerTable'); et._load(c.dataset.ds, c._q); c._q = ''; et.dataset.title = c.textContent.trim(); if(!STATIC) history.replaceState(null, '', location.pathname + '?ds=' + c.dataset.ds); });
const pre = qs().get('ds'); if(pre){ const c = document.querySelector(`#dsPick .chip[data-ds="${CSS.escape(pre)}"]`); if(c){ c._q = qs().get('q') || ''; c.click(); } }

// ---------- audience filter for proposals
document.querySelectorAll('[data-aud]').forEach(b => b.onclick = () => { document.querySelectorAll('[data-aud]').forEach(x => x.setAttribute('aria-pressed', x === b));
  document.querySelectorAll('.st[data-audience]').forEach(e => e.hidden = b.dataset.aud !== 'all' && !e.dataset.audience.split(',').includes(b.dataset.aud)); });

// ---------- tabs (WAI-ARIA: arrows move, the panel follows)
document.querySelectorAll('[data-tabs]').forEach(box => { const tabs = [...box.querySelectorAll('[role=tab]')];
  const pick = (tb, focus) => { tabs.forEach(x => { const on = x === tb; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $(x.getAttribute('aria-controls')).hidden = !on; }); if(focus) tb.focus();
    window.CSICharts && window.CSICharts.redrawAll(); };
  tabs.forEach((tb, i) => { tb.onclick = () => { pick(tb); if(!STATIC){ const q = qs(); q.set('tab', tb.dataset.tab); history.replaceState(null, '', location.pathname + '?' + q + location.hash); } };
    tb.onkeydown = e => { const k = {ArrowRight: 1, ArrowLeft: -1}[e.key]; if(k){ e.preventDefault(); pick(tabs[(i + k + tabs.length) % tabs.length], true); } if(e.key === 'Home'){ e.preventDefault(); pick(tabs[0], true); } if(e.key === 'End'){ e.preventDefault(); pick(tabs[tabs.length - 1], true); } }; });
  const want = qs().get('tab'); const tb = tabs.find(x => x.dataset.tab === want); if(tb) pick(tb); });

// ---------- research library: instant client-side filter
const rf = $('rfilter');
if(rf){ const items = [...document.querySelectorAll('#rlib .ritem')], g = id => $(id), val = id => (g(id)?.value || '');
  const apply = () => { const q = val('rq').toLowerCase().trim().split(/\s+/).filter(Boolean), s = val('rsrc'), c = val('rcat'), tg = val('rtag'), y = val('ryear'); let n = 0;
    items.forEach(it => { const ok = (!s || it.dataset.source === s) && (!c || it.dataset.cat === c) && (!tg || it.dataset.tags.split('|').includes(tg)) && (!y || it.dataset.years.includes(y)) && q.every(k => it.dataset.text.includes(k)); it.hidden = !ok; if(ok) n++; });
    g('rcount').textContent = t('research.count', {n}); g('rnone').hidden = n > 0; };
  rf.addEventListener('input', apply); rf.addEventListener('change', apply); rf.addEventListener('submit', e => e.preventDefault()); apply(); }

// ---------- long documents: contents rail built from the section headings
document.querySelectorAll('main .prose').forEach(pr => { const hs = [...pr.querySelectorAll(':scope > h2[id]')]; if(hs.length < 4 || pr.closest('.detail')) return;
  const wrap = document.createElement('div'); wrap.className = 'doc-layout'; pr.replaceWith(wrap); const nav = document.createElement('nav'); nav.className = 'toc'; nav.setAttribute('aria-label', t('doc.toc'));
  const h = document.createElement('h2'); h.textContent = t('doc.toc'); const ol = document.createElement('ol');
  hs.forEach(x => { const li = document.createElement('li'), a = document.createElement('a'); a.href = '#' + x.id; a.textContent = x.textContent; li.appendChild(a); ol.appendChild(li); });
  nav.append(h, ol); wrap.append(pr, nav); });
// in-page anchors scroll without touching the URL hash (the static edition routes on the hash)
document.querySelectorAll('main a[href^="#"]').forEach(a => a.addEventListener('click', e => { const tg = document.getElementById(decodeURIComponent(a.getAttribute('href').slice(1))); if(tg){ e.preventDefault(); e.stopPropagation(); tg.scrollIntoView({block: 'start'}); tg.tabIndex = -1; tg.focus({preventScroll: true}); } }));

window.CSICharts && window.CSICharts.init();
const frag = STATIC ? window.__csiFrag : (/^#[\w-]+$/.test(location.hash) ? location.hash.slice(1) : '');
if(frag) setTimeout(() => document.getElementById(frag)?.scrollIntoView(), 450);
})();
