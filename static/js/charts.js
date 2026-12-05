/* Small-multiple time series: one panel per metric (never a dual axis), colour by source entity,
   crosshair tooltip, event markers, and a table view of the same numbers. */
(function(){
const L = () => JSON.parse(document.getElementById('i18n').textContent);
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const SRC = {discord:'--c-discord', yt:'--c-youtube', shop:'--c-shopify', payout:'--c-shopify', ga4:'--c-ga4', game:'--c-game'};
const lang = () => document.body.dataset.lang === 'ru' ? 'ru-RU' : 'en-US';
const nf = (v, unit) => v == null ? L().na : (unit === 'eur' ? '€' : '') + new Intl.NumberFormat(lang(), {maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2}).format(v);
const df = d => new Intl.DateTimeFormat(lang(), {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}).format(d);
let tip;
function showTip(ev, html){ if(!tip){tip=document.createElement('div');tip.className='tip';tip.setAttribute('role','status');document.body.appendChild(tip);} tip.innerHTML=html; tip.hidden=false;
  const x=Math.min(ev.clientX+14, innerWidth-330), y=Math.min(ev.clientY+14, innerHeight-90); tip.style.left=x+'px'; tip.style.top=y+'px'; }
function hideTip(){ if(tip) tip.hidden=true; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function panel(host, s, events, x0, x1, kind){
  const W=560, H=190, m={t:8,r:14,b:24,l:54};
  const pts = s.points.map(p => [new Date(p[0]+'T00:00:00Z'), p[1]]);
  const div = document.createElement('div'); div.className='cp';
  div.innerHTML = `<h3><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${css(SRC[s.source]||'--c-cross')}"></i>${esc(s.label)} <small>${s.agg==='mean'?L().mean:L().sum}</small></h3>`;
  host.appendChild(div);
  if(!pts.length){ div.insertAdjacentHTML('beforeend', `<p class="state">${L().empty}</p>`); return; }
  const svg = d3.select(div).append('svg').attr('viewBox',`0 0 ${W} ${H}`).attr('role','img').attr('aria-label', s.label);
  const x = d3.scaleUtc().domain([x0,x1]).range([m.l, W-m.r]);
  const y = d3.scaleLinear().domain([0, d3.max(pts, d=>d[1])||1]).nice(4).range([H-m.b, m.t]);
  svg.append('g').attr('transform',`translate(0,${H-m.b})`).call(d3.axisBottom(x).ticks(6).tickSizeOuter(0).tickFormat(d => new Intl.DateTimeFormat(lang(),{month:'short',timeZone:'UTC'}).format(d)));
  svg.append('g').attr('transform',`translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W-m.l-m.r)).tickFormat(v => new Intl.NumberFormat(lang(),{notation:'compact'}).format(v))).call(g=>g.select('.domain').remove());
  const col = css(SRC[s.source]||'--c-cross');
  events.forEach(e => { const d=new Date(e.date+'T00:00:00Z'); if(d<x0||d>x1) return;
    svg.append('line').attr('x1',x(d)).attr('x2',x(d)).attr('y1',m.t).attr('y2',H-m.b).attr('stroke',css(e.kind==='wipe'?'--l3':'--axis')).attr('stroke-width',e.kind==='wipe'?1.5:1).attr('stroke-dasharray',e.kind==='wipe'?null:'2 3'); });
  if(kind==='bar'){ const bw=Math.max(1,(W-m.l-m.r)/pts.length-2);
    svg.append('g').selectAll('rect').data(pts).join('rect').attr('x',d=>x(d[0])-bw/2).attr('y',d=>y(d[1])).attr('width',bw).attr('height',d=>y(0)-y(d[1])).attr('fill',col).attr('rx',2);
  } else {
    svg.append('path').datum(pts).attr('fill','none').attr('stroke',col).attr('stroke-width',2).attr('stroke-linejoin','round').attr('d', d3.line().x(d=>x(d[0])).y(d=>y(d[1])));
  }
  const dot = svg.append('circle').attr('r',4).attr('fill',col).attr('stroke',css('--surface')).attr('stroke-width',2).attr('visibility','hidden');
  const rule = svg.append('line').attr('y1',m.t).attr('y2',H-m.b).attr('stroke',css('--ink-2')).attr('visibility','hidden');
  const bis = d3.bisector(d=>d[0]).center;
  svg.append('rect').attr('x',m.l).attr('y',m.t).attr('width',W-m.l-m.r).attr('height',H-m.t-m.b).attr('fill','transparent')
    .on('mousemove', ev => { const [px]=d3.pointer(ev); const i=bis(pts, x.invert(px)); const p=pts[i]; if(!p) return;
      dot.attr('cx',x(p[0])).attr('cy',y(p[1])).attr('visibility','visible'); rule.attr('x1',x(p[0])).attr('x2',x(p[0])).attr('visibility','visible');
      const near = events.filter(e => Math.abs(new Date(e.date+'T00:00:00Z')-p[0]) < 4*864e5).map(e=>esc(e.title)).join('<br>');
      showTip(ev, `<b>${df(p[0])}</b>${esc(s.label)}: ${nf(p[1], s.unit)}${near?'<br><i>'+near+'</i>':''}`); })
    .on('mouseleave', () => { dot.attr('visibility','hidden'); rule.attr('visibility','hidden'); hideTip(); });
}
function tableView(host, data){
  const dates=[...new Set(data.series.flatMap(s=>s.points.map(p=>p[0])))].sort();
  const maps=data.series.map(s=>new Map(s.points));
  let h=`<div class="dt-wrap" style="grid-column:1/-1"><table><thead><tr><th>${L().date}</th>${data.series.map(s=>`<th class="n">${esc(s.label)}</th>`).join('')}</tr></thead><tbody>`;
  dates.forEach(d=>{ h+=`<tr><td>${d}</td>${maps.map((m,i)=>`<td class="n">${m.has(d)?nf(m.get(d),data.series[i].unit):L().na}</td>`).join('')}</tr>`; });
  host.insertAdjacentHTML('beforeend', h+'</tbody></table></div>');
}
async function load(el){
  const q = new URLSearchParams(location.search);
  const from = q.get('from') || el.dataset.start, to = q.get('to') || '';
  const u = `/api/series?m=${el.dataset.metrics}&grain=${el.dataset.grain}&from=${from}${to?'&to='+to:''}`;
  try{
    const r = await fetch(u, {headers:{Accept:'application/json'}});
    if(r.status===403){ el.innerHTML=`<p class="state restricted">${L().restricted}</p>`; return; }
    if(!r.ok) throw new Error(r.status);
    const data = await r.json(); let asTable=false;
    const draw = () => { el.innerHTML='';
      const tools=document.createElement('div'); tools.className='chart-tools';
      const b=document.createElement('button'); b.className='btn btn-quiet'; b.textContent=asTable?L().asChart:L().asTable; b.onclick=()=>{asTable=!asTable;draw();}; tools.appendChild(b); el.appendChild(tools);
      const all=data.series.flatMap(s=>s.points.map(p=>new Date(p[0]+'T00:00:00Z')));
      if(!all.length){ el.insertAdjacentHTML('beforeend', `<p class="state">${L().empty}</p>`); return; }
      if(asTable){ tableView(el, data); return; }
      const x0=d3.min(all), x1=d3.max(all), ev = el.dataset.events==='1' ? data.events : [];
      data.series.forEach(s => panel(el, s, ev, x0, x1, el.dataset.kind)); };
    draw();
  }catch(e){ el.innerHTML=`<p class="state error">${L().error}</p>`; }
}
function iseries(fig){
  const s = JSON.parse(fig.dataset.series), host = fig.querySelector('.iplot'), pts = (s.points||[]).filter(p=>p.y!=null && !isNaN(+p.y));
  if(!pts.length){ host.innerHTML=`<p class="state">${L().empty}</p>`; return; }
  const W=560,H=200,m={t:8,r:14,b:44,l:56}, col=css('--c-game');
  const svg=d3.select(host).append('svg').attr('viewBox',`0 0 ${W} ${H}`).attr('role','img').attr('aria-label', s['title_'+document.body.dataset.lang]||s.id);
  const x=d3.scaleBand().domain(pts.map(p=>String(p.x))).range([m.l,W-m.r]).padding(.18);
  const y=d3.scaleLinear().domain([Math.min(0,d3.min(pts,p=>+p.y)), d3.max(pts,p=>+p.y)||1]).nice(4).range([H-m.b,m.t]);
  const step=Math.ceil(pts.length/10);
  svg.append('g').attr('transform',`translate(0,${H-m.b})`).call(d3.axisBottom(x).tickSizeOuter(0).tickValues(x.domain().filter((d,i)=>i%step===0))).selectAll('text').attr('transform','rotate(-28)').style('text-anchor','end');
  svg.append('g').attr('transform',`translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W-m.l-m.r)).tickFormat(v=>new Intl.NumberFormat(lang(),{notation:'compact'}).format(v))).call(g=>g.select('.domain').remove());
  svg.append('g').selectAll('rect').data(pts).join('rect').attr('x',p=>x(String(p.x))).attr('width',x.bandwidth()).attr('y',p=>Math.min(y(+p.y),y(0))).attr('height',p=>Math.abs(y(0)-y(+p.y))).attr('fill',col).attr('rx',2)
    .on('mousemove',(ev,p)=>showTip(ev,`<b>${esc(p.x)}</b>${nf(+p.y)}`)).on('mouseleave',hideTip);
}
window.CSICharts = {init(){ document.querySelectorAll('.chart[data-metrics]').forEach(load); document.querySelectorAll('.iseries').forEach(iseries); }};
})();
