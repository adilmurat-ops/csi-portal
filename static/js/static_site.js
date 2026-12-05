/* Static edition loader: password -> PBKDF2 -> AES-GCM decrypt -> gunzip -> in-browser router.
   The server API is emulated locally, so charts.js and app.js run unchanged. */
(function(){
const ITER = 600000, LS = 'csi-lang', SS = 'csi-pw';
let B = null, appSrc = null, chartSrc = null;
const $ = id => document.getElementById(id);
const lang = () => { try { return localStorage.getItem(LS) || 'ru'; } catch(e) { return 'ru'; } };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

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
function tableApi(name, p){
  const t = B.tables[name]; if(!t) return {status:404, body:{}};
  const nc = t.columns.length, fidx = {}; t.filters.forEach((f,i) => fidx[f] = nc + i);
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
  return {status:200, body:{columns:t.columns, rows:rows.slice((page-1)*size, page*size).map(r => r.slice(0, nc)), total:rows.length, page, pages:Math.max(1, Math.ceil(rows.length/size)),
    options, link:t.link, has_date:!!t.date_col, searchable:t.searchable}};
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
const realFetch = window.fetch.bind(window);
window.fetch = function(url, opts){
  const u = String(url);
  if(u.startsWith('/api/')){ const [path, qs] = u.split('?'), p = new URLSearchParams(qs || '');
    const r = path.startsWith('/api/table/') ? tableApi(path.slice(11), p) : path === '/api/series' ? seriesApi(p) : {status:404, body:{}};
    return Promise.resolve(new Response(JSON.stringify(r.body), {status:r.status, headers:{'Content-Type':'application/json'}})); }
  return realFetch(url, opts);
};

// ---------- search page
function searchPage(q){
  const T = B.txt; let h = `<header class="page-head"><h1>${esc(T.search_title)}</h1><p class="lede">${esc(T.search_hint)}</p></header>`;
  const toks = q.toLowerCase().split(/\s+/).filter(x => x.length > 1); if(!toks.length) return h;
  const groups = [toks];
  B.glossary.forEach(([en,ru]) => [[en,ru],[ru,en]].forEach(([a,b]) => { if(a !== b && toks.some(t => a.split(' ').includes(t) || a.startsWith(t))) groups.push(b.split(/\s+/)); }));
  const hit = s => groups.some(gr => gr.every(t => s.includes(t)));
  const res = []; for(const r of B.search){ const title = r[2].toLowerCase(); const inT = hit(title); if(inT || hit(r[3].toLowerCase())) res.push([inT ? 0 : 1, r]); if(res.length > 400) break; }
  res.sort((a,b) => a[0] - b[0]);
  if(!res.length) return h + `<p class="state">${esc(T.search_none.replace('{q}', q))}</p>`;
  h += `<p class="note">${esc(T.search_count.replace('{n}', res.length))}</p><ul class="results">`;
  res.slice(0,120).forEach(([,r]) => { h += `<li><span class="pill">${esc(r[0])}</span> <a href="${r[1]}">${esc(r[2])}</a><p>${esc(r[3].slice(0,260))}</p></li>`; });
  return h + '</ul>';
}

// ---------- router
function route(){
  let h = decodeURI(location.hash.slice(1)) || '/p/executive'; const [path, qs] = h.split('?'); const p = new URLSearchParams(qs || '');
  let main;
  if(path === '/search') main = searchPage(p.get('q') || '');
  else main = B.pages[path] ?? `<section class="state state-page"><h1>${esc(B.txt.notfound)}</h1><p>${esc(B.txt.notfound_hint)}</p></section>`;
  document.documentElement.lang = B.lang; document.body.dataset.lang = B.lang; document.body.dataset.csrf = '';
  document.body.innerHTML = B.shell; $('main').innerHTML = main;
  const pid = path.startsWith('/p/') ? path : path.startsWith('/registry/') ? '/p/registry' : path.startsWith('/problem/') ? '/p/problems' : '';
  document.querySelectorAll('.side a').forEach(a => a.getAttribute('href') === pid ? a.setAttribute('aria-current','page') : a.removeAttribute('aria-current'));
  document.querySelectorAll('.dt[data-ds]').forEach(el => { const t = B.tables[el.dataset.ds];
    if(el.dataset.ds && !t) el.outerHTML = `<p class="state restricted">${B.lang === 'ru' ? 'Построчные данные не входят в статическую версию.' : 'Row-level data is not part of the static edition.'}</p>`;
    else if(t && t.rows.length < t.full_total) el.insertAdjacentHTML('beforebegin', `<p class="note">${esc(B.txt.capped.replace('{n}', t.rows.length).replace('{t}', t.full_total))}</p>`); });
  document.querySelectorAll('#dsPick .chip').forEach(c => { if(!B.tables[c.dataset.ds]) c.remove(); });
  const sq = document.getElementById('q'); if(sq && path === '/search') sq.value = p.get('q') || '';
  document.title = (document.querySelector('main h1')?.textContent || '') + ' — Corepunk SI';
  (0, eval)(chartSrc); (0, eval)(appSrc);
  window.scrollTo(0, 0);
}
document.addEventListener('click', e => {
  if(!B) return; const a = e.target.closest('a[href]'); if(!a) return; const href = a.getAttribute('href');
  if(href.startsWith('#') || /^https?:/.test(href)) return;
  e.preventDefault();
  if(href.startsWith('/lang/')){ try { localStorage.setItem(LS, href.slice(6)); } catch(x){} location.reload(); return; }
  if(href.startsWith('/original/') || href.startsWith('/api/')) return;
  const [path, qs] = href.split('?'); const keep = new URLSearchParams(qs || ''); const q = keep.get('q');
  location.hash = path + (q ? '?q=' + encodeURIComponent(q) : '');
});
document.addEventListener('submit', e => { if(!B) return; const f = e.target;
  if(f.classList.contains('search')){ e.preventDefault(); location.hash = '/search?q=' + encodeURIComponent(f.querySelector('input').value); }
  else if(f.id !== 'gfilter'){ e.preventDefault(); } }, true);
window.addEventListener('hashchange', () => B && route());

async function start(pw, silent){
  try { await open(pw); try { sessionStorage.setItem(SS, pw); } catch(e){} route(); }
  catch(e){ try { sessionStorage.removeItem(SS); } catch(x){} if($('gerr') && !silent) $('gerr').hidden = false; if($('gload')) $('gload').hidden = true; }
}
$('gf').addEventListener('submit', e => { e.preventDefault(); $('gerr').hidden = true; $('gload').hidden = false; start($('pw').value); });
let saved = null; try { saved = sessionStorage.getItem(SS); } catch(e){}
if(saved){ $('gload').hidden = false; start(saved, true); }
})();
