/* Static edition loader: password -> PBKDF2 -> AES-GCM decrypt -> gunzip -> in-browser router.
   The server API (/api/table, /api/series, /api/rs, /api/chart) is emulated locally, so charts.js and app.js run unchanged.
   Nothing confidential lives in this file or in index.html: all titles, labels and data come from the encrypted bundle. */
(function(){
const ITER = 600000, LS = 'csi-lang', SS = 'csi-pw';
let B = null, appSrc = null, chartSrc = null;
window.__csiStatic = true;
const $ = id => document.getElementById(id);
const lang = () => { try { return localStorage.getItem(LS) || 'ru'; } catch(e) { return 'ru'; } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function decrypt(buf, pw){
  const u = new Uint8Array(buf), salt = u.slice(0,16), iv = u.slice(16,28), ct = u.slice(28);
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations: ITER, hash:'SHA-256'}, base, {name:'AES-GCM', length:256}, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv}, key, ct);
  const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}
async function open(pw){
  const r = await fetch(`site.${lang()}.enc`, {cache:'no-store'}); if(!r.ok) throw new Error('bundle');
  B = await decrypt(await r.arrayBuffer(), pw);
  if(!appSrc){ [appSrc, chartSrc] = await Promise.all(['static/js/app.js','static/js/charts.js'].map(u => fetch(u).then(x => x.text()))); }
}

// ---------- emulated API
function tableApi(t, p){
  if(!t) return {status:404, body:{}};
  if(t.available === false) return {status:200, body:{type:'table', available:false}};
  const nc = t.columns.length, fidx = {}; t.filters.forEach((f,i) => fidx[f] = t.fmap ? t.fmap[f] : nc + i);
  let rows = t.rows;
  for(const f of t.filters){ const v = p.get(f); if(v === null || v === '') continue;
    rows = rows.filter(r => t.like.includes(f) ? String(r[fidx[f]] ?? '').includes(v) : String(r[fidx[f]]) === v); }
  if(t.date_col){ const di = t.columns.findIndex(c => c.name === t.date_col), a = p.get('from'), b = p.get('to');
    if(a) rows = rows.filter(r => r[di] >= a); if(b) rows = rows.filter(r => r[di] <= b); }
  const q = (p.get('q') || '').toLowerCase().trim();
  if(q){ const toks = q.split(/\s+/); rows = rows.filter(r => { const s = r.slice(0, nc).join(' \u0001 ').toLowerCase(); return toks.every(k => s.includes(k)); }); }
  const sort = p.get('sort');
  if(sort){ const i = t.columns.findIndex(c => c.name === sort), d = p.get('dir') === 'desc' ? -1 : 1;
    if(i >= 0) rows = rows.slice().sort((x,y) => { const a = x[i], b = y[i]; if(a == null) return 1; if(b == null) return -1;
      return (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, {numeric:true})) * d; }); }
  const size = Math.min(Math.max(+(p.get('size') || 25), 1), 200), page = Math.max(+(p.get('page') || 1), 1);
  const options = {};
  if(p.get('options') === '1') for(const f of t.filters){ if(t.like.includes(f)) continue; const c = new Map();
    t.rows.forEach(r => { const v = r[fidx[f]]; if(v !== null && v !== '') c.set(v, (c.get(v) || 0) + 1); });
    options[f] = [...c].sort((a,b) => b[1] - a[1]).slice(0,150).map(x => x[0]); }
  return {status:200, body:{type:'table', columns:t.columns, rows:rows.slice((page-1)*size, page*size).map(r => r.slice(0, nc)), total:rows.length, page, pages:Math.max(1, Math.ceil(rows.length/size)),
    options, filters:t.flabels || {}, vmap:t.vmap || {}, link:t.link, has_date:!!t.date_col, searchable:t.searchable}};
}
function bucket(d, grain){
  if(grain === 'day') return d; if(grain === 'month') return d.slice(0,7) + '-01';
  const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0,10);
}
function seriesApi(p){
  const from = p.get('from') || '2026-01-01', to = p.get('to') || '2099-01-01', grain = p.get('grain') || 'week';
  const series = (p.get('m') || '').split(',').filter(m => B.series[m]).map(m => { const meta = B.series_meta[m], acc = new Map();
    B.series[m].forEach(([d,v]) => { if(d < from || d > to) return; const k = bucket(d, grain), a = acc.get(k) || [0,0]; a[0] += v; a[1]++; acc.set(k, a); });
    return {metric:m, ...meta, points:[...acc].sort().map(([k,a]) => [k, meta.agg === 'mean' ? a[0]/a[1] : a[0]])}; });
  return {status:200, body:{series, events:B.events.filter(e => e.date >= from && e.date <= to), grain}};
}
function api(path, p){
  if(path.startsWith('/api/table/')) return tableApi(B.tables[path.slice(11)], p);
  if(path === '/api/series') return seriesApi(p);
  if(path.startsWith('/api/chart/')){ const c = B.charts[path.slice(11)]; return c ? {status:200, body:c} : {status:404, body:{}}; }
  if(path.startsWith('/api/rs/')){ const r = B.rs[decodeURIComponent(path.slice(8))]; if(!r) return {status:404, body:{}}; return r.type === 'table' ? tableApi(r, p) : {status:200, body:r}; }
  return {status:404, body:{}};
}
const realFetch = window.fetch.bind(window);
window.fetch = function(url, opts){
  const u = String(url);
  if(u.startsWith('/api/')){ const [path, qs] = u.split('?'), r = api(path, new URLSearchParams(qs || ''));
    return Promise.resolve(new Response(JSON.stringify(r.body), {status:r.status, headers:{'Content-Type':'application/json'}})); }
  return realFetch(url, opts);
};

// ---------- search page: same grouping, word families and highlighting as the server
function searchPage(q){
  const T = B.txt; let h = `<header class="page-head"><h1>${esc(q ? T.search_for.replace('{q}', q) : T.search_title)}</h1><p class="lede">${esc(T.search_hint)}</p></header>`;
  const toks = (q.toLowerCase().match(/[\p{L}\p{N}_-]{2,}/gu) || []).slice(0, 8); if(!toks.length) return h + `<p class="state">${esc(T.search_empty)}</p>`;
  const groups = [toks];
  if(toks.length === 1) (B.synonyms || []).forEach(fam => { if(fam.some(x => toks[0].startsWith(x) || (x.startsWith(toks[0]) && toks[0].length >= 4))) fam.forEach(x => groups.push([x])); });
  B.glossary.forEach(([en,ru]) => [[en,ru],[ru,en]].forEach(([a,b]) => { if(a !== b && toks.some(t => a.split(' ').includes(t) || a.startsWith(t))) groups.push(b.match(/[\p{L}\p{N}_-]{2,}/gu) || []); }));
  const rx = t => new RegExp('(?<![\\p{L}\\p{N}_])' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
  const grx = groups.filter(g => g.length).map(g => g.map(rx)), hit = s => grx.some(g => g.every(r => r.test(s)));
  const all = new RegExp('(?<![\\p{L}\\p{N}_])(' + groups.flat().map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')[\\p{L}\\p{N}_-]*', 'giu');
  const snip = s => { s = String(s || ''); all.lastIndex = 0; const m = all.exec(s), st = Math.max(0, (m ? m.index : 0) - 70), cut = s.slice(st, st + 230); let out = '', pos = 0; all.lastIndex = 0;
    for(const mm of cut.matchAll(all)){ out += esc(cut.slice(pos, mm.index)) + '<mark>' + esc(mm[0]) + '</mark>'; pos = mm.index + mm[0].length; } return (st ? '… ' : '') + out + esc(cut.slice(pos)) + (st + 230 < s.length ? ' …' : ''); };
  const res = {}, seen = new Set(); let total = 0;
  for(const e of B.search){ if(!hit(e.x)) continue; if(e.sec){ if(e.sub && seen.has(e.sec)) continue; seen.add(e.sec); } (res[e.g] = res[e.g] || []).push(e); total++; }
  if(!total) return h + `<p class="state">${esc(T.search_none.replace('{q}', q))}</p>`;
  h += `<nav class="sgroups" aria-label="${esc(T.search_jump)}"><span class="sg-total">${esc(T.search_count.replace('{n}', total))}</span>` + B.groups.filter(([k]) => res[k]).map(([k, l]) => `<a href="#sg-${k}">${esc(l)} <b>${res[k].length}</b></a>`).join('') + '</nav><div class="sres">';
  for(const [k, l] of B.groups){ const list = res[k]; if(!list) continue; list.sort((a, b) => (hit(b.t) ? 1 : 0) - (hit(a.t) ? 1 : 0));
    h += `<section class="sgroup" id="sg-${k}"><h2>${esc(l)} <span class="sg-n">${list.length}</span></h2><ul class="results">`;
    list.slice(0, 40).forEach(e => { const href = e.q ? e.h + (e.h.includes('?') ? '&' : '?') + 'q=' + encodeURIComponent(q) : e.h;
      h += `<li><a class="res-t" href="${esc(href)}">${esc(e.t)}</a><p class="res-s">${snip(hit(e.s) ? e.s : (e.s || e.x))}</p><p class="res-m">${esc(e.m)}<span class="az"> · <code>${esc(e.r)}</code></span></p></li>`; });
    h += '</ul>' + (list.length > 40 ? `<p class="fig-note">${esc(T.search_more.replace('{n}', list.length - 40))}</p>` : '') + '</section>'; }
  return h + '</div>';
}

// ---------- router
function route(){
  let h = decodeURIComponent(location.hash.slice(1)) || '/p/executive'; let frag = '';
  const fi = h.indexOf('#'); if(fi >= 0){ frag = h.slice(fi + 1); h = h.slice(0, fi); }
  const [path, qs] = h.split('?'); const p = new URLSearchParams(qs || '');
  window.__csiSearch = [qs || '', location.search.slice(1)].filter(Boolean).join('&'); window.__csiFrag = frag;
  let main;
  if(path === '/search') main = searchPage(p.get('q') || '');
  else main = B.pages[path] ?? `<section class="state state-page"><h1>${esc(B.txt.notfound)}</h1><p>${esc(B.txt.notfound_hint)}</p></section>`;
  document.documentElement.lang = B.lang; document.body.dataset.lang = B.lang; document.body.dataset.csrf = '';
  document.body.innerHTML = B.shell; $('main').innerHTML = main;
  const act = B.active[path] || '';
  document.querySelectorAll('.side .ng').forEach(g => { let here = false; g.querySelectorAll('a').forEach(a => { if(a.getAttribute('href') === act){ a.setAttribute('aria-current','page'); here = true; } else a.removeAttribute('aria-current'); }); g.classList.toggle('ng-here', here); });
  document.querySelectorAll('.dt[data-ds]').forEach(el => { const t = B.tables[el.dataset.ds];
    if(el.dataset.ds && !t) el.outerHTML = `<p class="state restricted">${B.lang === 'ru' ? 'Построчные данные не входят в статическую версию.' : 'Row-level data is not part of the static edition.'}</p>`;
    else if(t && t.rows.length < t.full_total) el.insertAdjacentHTML('beforebegin', `<p class="fig-note">${esc(B.txt.capped.replace('{n}', t.rows.length).replace('{t}', t.full_total))}</p>`); });
  document.querySelectorAll('.dt[data-rs]').forEach(el => { el.dataset.export = '0'; });
  document.querySelectorAll('#dsPick .chip').forEach(c => { if(!B.tables[c.dataset.ds]) c.remove(); });
  const sq = document.getElementById('q'); if(sq && path === '/search') sq.value = p.get('q') || '';
  document.title = (document.querySelector('main h1')?.textContent || '') + ' — Corepunk SI';
  (0, eval)(chartSrc); (0, eval)(appSrc);
  if(!frag) window.scrollTo(0, 0);
}
document.addEventListener('click', e => {
  if(!B) return; const a = e.target.closest('a[href]'); if(!a) return; const href = a.getAttribute('href') || (a.href && a.href.baseVal) || '';
  if(href.startsWith('#') || /^https?:/.test(href) || /^mailto:/.test(href)) return;
  e.preventDefault();
  if(href.startsWith('/lang/')){ try { localStorage.setItem(LS, href.slice(6)); } catch(x){} location.reload(); return; }
  if(href.startsWith('/original/') || href.startsWith('/api/')) return;
  location.hash = href;
});
document.addEventListener('submit', e => { if(!B) return; const f = e.target;
  if(f.classList.contains('search')){ e.preventDefault(); location.hash = '/search?q=' + encodeURIComponent(f.querySelector('input').value); }
  else if(f.id !== 'gfilter' && f.id !== 'rfilter'){ e.preventDefault(); } }, true);
window.addEventListener('hashchange', () => B && route());

async function start(pw, silent){
  try { await open(pw); try { sessionStorage.setItem(SS, pw); } catch(e){} route(); }
  catch(e){ try { sessionStorage.removeItem(SS); } catch(x){} if($('gerr') && !silent) $('gerr').hidden = false; if($('gload')) $('gload').hidden = true; }
}
$('gf').addEventListener('submit', e => { e.preventDefault(); $('gerr').hidden = true; $('gload').hidden = false; start($('pw').value); });
let saved = null; try { saved = sessionStorage.getItem(SS); } catch(e){}
if(saved){ $('gload').hidden = false; start(saved, true); }
})();
