/* ===== 履歴：数字のまとめ（12/26） =====
   月ごとの表：日付｜売上｜組｜人｜ランチ｜ディナー｜21時以降。週ごとの合計（月〜日）と、月の合計。
   その日の数字は、保存のたびに R.sum={y:[時間帯ごとの売上],g:組,n:人} として日報に持たせる（ほかの端末でも見られるように）。
   まだ持っていない前の日は、この端末に残っているレジの伝票から出す。それも無ければ、売上と記録した組だけ（時間帯は「—」） */
function daySumCalc(k,o,orders){const cs=o.customers||[],ub=Object.values(o.uber||{}).filter(v=>v&&!v._del),y=SLOTS.map(()=>0);
  if(!(orders&&orders.length))return null;const own={};cs.forEach(c=>(c.sqIds||[]).forEach(id=>{own[id]=c}));const seen=new Set();let n=0;
  orders.forEach(x=>{const c=own[x.id],t=c&&c.tFix&&c.time?c.time:x.time;y[ubBand(t)]+=+x.total||0;n+=+x.guests||0;seen.add(c?'c'+c.id:x.id)});
  ub.forEach(v=>{y[ubBand(v.t)]+=+v.amt||0});
  return {y,g:seen.size+ub.length,n:n+ub.length}}
function daySum(k,o){let s=null;try{const od=k===R.date&&SQ&&SQ.date===k?SQ.orders:((csvStore()[k]||{}).orders||null);s=daySumCalc(k,o,od)}catch(e){}
  if(!s&&o.sum&&Array.isArray(o.sum.y))s={y:o.sum.y.slice(),g:+o.sum.g||0,n:+o.sum.n||0};
  const sales=+o.sales||0;
  if(!s){const x=histN0(o,k);return {sales,g:(o.customers||[]).length+Object.values(o.uber||{}).filter(v=>v&&!v._del).length,n:x.n,y:null}}
  return {sales:sales||s.y.reduce((a,b)=>a+b,0),g:s.g,n:s.n||histN0(o,k).n,y:s.y}}
{const _sv=save;save=function(){try{if(SQ&&SQ.date===R.date&&SQ.orders&&SQ.orders.length){const s=daySumCalc(R.date,R,SQ.orders);if(s)R.sum=s}}catch(e){}return _sv.apply(this,arguments)}}
let hsMonth='',hsOpen=false; // 12/26 ふだんは過去の日報だけ。「数字の一覧」を押すと表が出る
const hsMon=d=>{const x=new Date(d+'T00:00'),w=(x.getDay()+6)%7;x.setDate(x.getDate()-w);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')}; // その週の月曜
function drawHistSum(){try{const pg=$('p-hist');if(!pg)return;let c=$('histSum');
  if(!c){c=document.createElement('div');c.className='card';c.id='histSum';pg.querySelector('.pagehead').after(c)}
  const a=allReports(),keys=Object.keys(a).filter(k=>{const o=a[k];return (o.customers||[]).length||+o.sales>0}).sort();
  // 「過去の日報」の見出しの右に、表を出すボタン
  {const h=$('histList')&&$('histList').closest('.card').querySelector('h2');if(h){let b=$('hsBtn');if(!b){const sp=document.createElement('span');sp.className='r';b=document.createElement('button');b.type='button';b.className='small-btn';b.id='hsBtn';sp.appendChild(b);h.appendChild(sp);
      b.onclick=()=>{hsOpen=!hsOpen;drawHistSum();if(hsOpen)$('histSum').scrollIntoView({block:'start',behavior:'smooth'})}}
    b.textContent=hsOpen?'数字の一覧を閉じる':'📊 数字の一覧';b.style.display=keys.length?'':'none'}}
  if(!keys.length||!hsOpen){c.style.display='none';return}c.style.display='';
  const months=[...new Set(keys.map(k=>k.slice(0,7)))];if(!months.includes(hsMonth))hsMonth=months.includes(R.date.slice(0,7))?R.date.slice(0,7):months[months.length-1];
  const mi=months.indexOf(hsMonth),days=keys.filter(k=>k.slice(0,7)===hsMonth).reverse(),bn=ubBands(),NB=bn.length;
  const rows=days.map(k=>Object.assign({k},daySum(k,a[k])));
  const tot=rs=>{const t={sales:0,g:0,n:0,y:bn.map(()=>0),part:false,d:rs.length};rs.forEach(r=>{t.sales+=r.sales;t.g+=r.g;t.n+=r.n;if(r.y)r.y.forEach((v,i)=>{t.y[i]+=v});else t.part=true});return t};
  const Y=v=>v?yen(v):'¥0',cell=(r,i)=>r.y?Y(r.y[i]):'—',tcell=(t,i)=>Y(t.y[i])+(t.part?'<i>＊</i>':'');
  const M=tot(rows),avg=M.g?Math.round(M.sales/M.g):0,per=M.n?Math.round(M.sales/M.n):0;
  let body='',wk=null,buf=[];
  const flush=()=>{if(!buf.length)return;const t=tot(buf),f=buf[buf.length-1].k,l=buf[0].k;
    body+=`<tr class="hs-w"><td>週の合計<small>${+f.slice(5,7)}/${+f.slice(8)}〜${+l.slice(5,7)}/${+l.slice(8)}・${t.d}日</small></td><td>${Y(t.sales)}</td><td>${t.g}</td><td>${t.n}</td>${bn.map((_,i)=>`<td>${tcell(t,i)}</td>`).join('')}</tr>`;buf=[]};
  rows.forEach(r=>{const w=hsMon(r.k);if(wk!==null&&w!==wk)flush();wk=w;buf.push(r);
    body+=`<tr data-k="${r.k}"><td>${+r.k.slice(5,7)}/${+r.k.slice(8)}<small>${wdOf(r.k)}</small></td><td>${Y(r.sales)}</td><td>${r.g||(r.y?0:'—')}</td><td>${r.n||(r.y?0:'—')}</td>${bn.map((_,i)=>`<td>${cell(r,i)}</td>`).join('')}</tr>`});flush();
  c.innerHTML=`<h2>数字の一覧<span class="r hs-nav"><button type="button" class="small-btn" id="hsPrev"${mi<=0?' disabled':''}>‹</button><b>${+hsMonth.slice(0,4)}年${+hsMonth.slice(5)}月</b><button type="button" class="small-btn" id="hsNext"${mi>=months.length-1?' disabled':''}>›</button></span></h2>
    <div class="hs-tiles"><div><small>月の売上</small><b>${Y(M.sales)}</b></div><div><small>組</small><b>${M.g}</b></div><div><small>人</small><b>${M.n}</b></div><div><small>1日あたり</small><b>${Y(M.d?Math.round(M.sales/M.d):0)}</b></div><div><small>客単価</small><b>${Y(per)}</b></div></div>
    <div class="hs-scroll"><table class="hs-t"><thead><tr><th>日付</th><th>売上</th><th>組</th><th>人</th>${bn.map(b=>`<th>${b}</th>`).join('')}</tr></thead>
    <tbody><tr class="hs-m"><td>月の合計<small>${M.d}日</small></td><td>${Y(M.sales)}</td><td>${M.g}</td><td>${M.n}</td>${bn.map((_,i)=>`<td>${tcell(M,i)}</td>`).join('')}</tr>${body}</tbody></table></div>
    <div class="hint">日付を押すと、その日の日報が開きます。${M.part?'「—」は、レジの細かい数字が残っていない前の日です（＊の合計には入っていません。組・人は、記録した分だけです）。':''}売上は日報の「本日売上」と同じ数字です</div>`;
  {const x=document.createElement('button');x.type='button';x.className='link';x.textContent='閉じる';x.style.marginTop='8px';x.onclick=()=>{hsOpen=false;drawHistSum()};c.appendChild(x)}
  $('hsPrev').onclick=()=>{hsMonth=months[mi-1];drawHistSum()};$('hsNext').onclick=()=>{hsMonth=months[mi+1];drawHistSum()};
  {const hd=['日付','売上','組','人'].concat(bn);c.querySelectorAll('.hs-t tbody tr').forEach(tr=>[...tr.children].forEach((td,i)=>{td.dataset.l=hd[i]||''}))}
  c.querySelectorAll('tr[data-k]').forEach(tr=>tr.onclick=()=>{const o=allReports()[tr.dataset.k];if(!o)return;autoToday=false;SQ=null;load(o);go('form')})}catch(e){}}
{const _rh=renderHist;renderHist=function(){const r=_rh.apply(this,arguments);drawHistSum();return r}}
