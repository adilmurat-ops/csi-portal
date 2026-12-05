(function(){
const T = JSON.parse(document.getElementById('i18n').textContent);
const lang = document.body.dataset.lang, loc = lang === 'ru' ? 'ru-RU' : 'en-US';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const qs = () => new URLSearchParams(location.search);
// theme
document.getElementById('themeBtn')?.addEventListener('click', () => { const h=document.documentElement, t=h.dataset.theme==='dark'?'light':'dark'; h.dataset.theme=t; try{localStorage.setItem('csi-theme',t)}catch(e){} window.CSICharts&&location.reload(); });
// mobile nav
const mb=document.getElementById('menuBtn'), side=document.getElementById('side');
mb?.addEventListener('click', () => { const o=side.classList.toggle('open'); mb.setAttribute('aria-expanded', o); });
// global period filter: lives in the URL so every table, chart and export shares it
const gf=document.getElementById('gfilter');
if(gf){ const q=qs(), f=document.getElementById('gfrom'), t=document.getElementById('gto'), p=document.getElementById('gphase');
  f.value=q.get('from')||''; t.value=q.get('to')||''; p.value=(f.value&&t.value)?`${f.value}|${t.value}`:''; if(p.selectedIndex<0) p.value='';
  p.addEventListener('change', () => { if(p.value){ [f.value,t.value]=p.value.split('|'); } });
  gf.addEventListener('submit', e => { e.preventDefault(); const q=qs(); f.value?q.set('from',f.value):q.delete('from'); t.value?q.set('to',t.value):q.delete('to'); location.search=q.toString(); });
  document.querySelectorAll('a[data-keepq]').forEach(a => { const q=qs(), k=new URLSearchParams(); ['from','to'].forEach(n=>q.get(n)&&k.set(n,q.get(n))); if([...k].length) a.href += '?'+k; });
}
const fmt = (v, kind) => { if(v===null||v===undefined||v==='') return `<span class="na">${T.na}</span>`;
  if(kind==='num'||kind==='money'||kind==='pct'){ const x=+v; if(isNaN(x)) return esc(v);
    if(kind==='pct') return new Intl.NumberFormat(loc,{style:'percent',maximumFractionDigits:1}).format(x);
    return (kind==='money'?'€':'')+new Intl.NumberFormat(loc,{maximumFractionDigits: Number.isInteger(x)||Math.abs(x)>=1000?0:2}).format(x); }
  if(kind==='status') return `<span class="status s-${esc(v)}">${esc(v)}</span>`;
  if(kind==='strength') return `<span class="strength st-${esc(v)}">${esc(v)}</span>`;
  return esc(v); };
// server-side tables
function table(el){
  const st = {ds: el.dataset.ds, fixed: JSON.parse(el.dataset.fixed||'{}'), page:1, size:25, sort:'', dir:'', q:'', f:{}, first:true};
  const pageQ = qs(); if(pageQ.get('q') && !el.dataset.explorer) st.q = pageQ.get('q');
  const params = (extra={}) => { const p=new URLSearchParams({...st.fixed, ...st.f, page:st.page, size:st.size, ...extra}); if(st.sort){p.set('sort',st.sort);p.set('dir',st.dir);} if(st.q) p.set('q',st.q);
    ['from','to'].forEach(n=>pageQ.get(n)&&p.set(n,pageQ.get(n))); return p; };
  async function load(){
    if(!st.ds) return;
    if(st.first) el.innerHTML=`<p class="state">${T.loading}</p>`;
    let r; try{ r=await fetch(`/api/table/${st.ds}?${params(st.first?{options:1}:{})}`); }catch(e){ el.innerHTML=`<p class="state error">${T.error}</p>`; return; }
    if(r.status===403){ el.innerHTML=`<p class="state restricted">${T.restricted}</p>`; return; }
    if(!r.ok){ el.innerHTML=`<p class="state error">${T.error}</p>`; return; }
    const d=await r.json(); if(st.first){ st.opts=d.options; st.first=false; }
    let h='<div class="dt-bar">';
    if(d.searchable) h+=`<label class="vh" for="s-${st.ds}">${T.search}</label><input id="s-${st.ds}" type="search" class="dt-q" placeholder="${T.search}" value="${esc(st.q)}">`;
    for(const [k,vals] of Object.entries(st.opts||{})){ if(k in st.fixed || !vals.length) continue;
      h+=`<select data-f="${k}" aria-label="${k}"><option value="">${k}: ${T.all}</option>${vals.map(v=>`<option ${st.f[k]==v?'selected':''}>${esc(v)}</option>`).join('')}</select>`; }
    h+='<span class="grow"></span>';
    if(el.dataset.export==='1') h+=`<label>${T.export} <select class="dt-exp"><option value="">…</option>${['csv','xlsx'].flatMap(x=>[['ru','RU'],['en','EN'],['both',T.both]].map(([l,n])=>`<option value="${x}|${l}">${x.toUpperCase()} ${n}</option>`)).join('')}</select></label>`;
    h+='</div><div class="dt-wrap"><table><thead><tr>';
    d.columns.forEach(c => { const a = st.sort===c.name ? ` aria-sort="${st.dir==='desc'?'descending':'ascending'}"` : '';
      h+=`<th${a} class="${['num','money','pct'].includes(c.kind)?'n':''}"><button data-sort="${c.name}">${esc(c.label)}</button></th>`; });
    h+='</tr></thead><tbody>';
    if(!d.rows.length) h+=`<tr><td colspan="${d.columns.length}" class="state">${T.empty}</td></tr>`;
    d.rows.forEach(row => { h+='<tr>'; row.forEach((v,i) => { const c=d.columns[i]; let cell=fmt(v,c.kind);
      if(d.link && c.name==='id') cell=`<a href="${d.link}${encodeURIComponent(v)}">${esc(v)}</a>`;
      const cls=['num','money','pct'].includes(c.kind)?'n':(c.kind==='long'||(c.kind==='i18n'&&String(v||'').length>90)?'long clip':'');
      h+=`<td class="${cls}"${cls.includes('clip')?' tabindex="0" title="'+T.more+'"':''}>${cell}</td>`; }); h+='</tr>'; });
    h+=`</tbody></table></div><div class="dt-foot"><span>${new Intl.NumberFormat(loc).format(d.total)} ${T.rows}</span><span><button class="btn btn-quiet" data-pg="-1" ${d.page<=1?'disabled':''}>${T.prev}</button> ${T.page} ${d.page} ${T.of} ${d.pages} <button class="btn btn-quiet" data-pg="1" ${d.page>=d.pages?'disabled':''}>${T.next}</button></span></div>`;
    el.innerHTML=h;
    el.querySelectorAll('[data-sort]').forEach(b => b.onclick=()=>{ const n=b.dataset.sort; st.dir = st.sort===n && st.dir==='asc' ? 'desc' : 'asc'; st.sort=n; st.page=1; load(); });
    el.querySelectorAll('[data-pg]').forEach(b => b.onclick=()=>{ st.page+= +b.dataset.pg; load(); });
    el.querySelectorAll('[data-f]').forEach(s => s.onchange=()=>{ s.value?st.f[s.dataset.f]=s.value:delete st.f[s.dataset.f]; st.page=1; load(); });
    const q=el.querySelector('.dt-q'); if(q){ let tm; q.oninput=()=>{ clearTimeout(tm); tm=setTimeout(()=>{ st.q=q.value; st.page=1; load().then(()=>{ const n=el.querySelector('.dt-q'); n.focus(); n.setSelectionRange(n.value.length,n.value.length); }); }, 350); }; }
    const ex=el.querySelector('.dt-exp'); if(ex) ex.onchange=()=>{ if(!ex.value) return; const [x,l]=ex.value.split('|'); const p=params({lang:l}); p.delete('page'); p.delete('size'); location.href=`/api/export/${st.ds}.${x}?${p}`; ex.value=''; };
    el.querySelectorAll('td.clip').forEach(td => { const tg=()=>td.classList.toggle('clip'); td.onclick=tg; td.onkeydown=e=>{ if(e.key==='Enter') tg(); }; });
  }
  el._load = ds => { st.ds=ds; st.page=1; st.sort=''; st.q=''; st.f={}; st.first=true; load(); };
  load();
}
document.querySelectorAll('.dt').forEach(table);
// explorer
document.querySelectorAll('#dsPick .chip').forEach(c => c.onclick=()=>{ document.querySelectorAll('#dsPick .chip').forEach(x=>x.setAttribute('aria-pressed', x===c)); document.getElementById('explorerTable')._load(c.dataset.ds); history.replaceState(null,'','?ds='+c.dataset.ds); });
const pre=qs().get('ds'); if(pre) document.querySelector(`#dsPick .chip[data-ds="${CSS.escape(pre)}"]`)?.click();
// audience filter for recommendations
document.querySelectorAll('[data-aud]').forEach(b => b.onclick=()=>{ document.querySelectorAll('[data-aud]').forEach(x=>x.setAttribute('aria-pressed', x===b));
  document.querySelectorAll('.ev[data-audience]').forEach(e => e.hidden = b.dataset.aud!=='all' && !e.dataset.audience.split(',').includes(b.dataset.aud)); });
window.CSICharts && window.CSICharts.init();
})();
