/* ===== 履歴：数字のまとめ（12/26） =====
   月ごとの表：日付｜売上｜組｜人｜ランチ｜ディナー｜21時以降。週ごとの合計（月〜日）と、月の合計。
   その日の数字は、保存のたびに R.sum={y:[時間帯ごとの売上],g:組,n:人} として日報に持たせる（ほかの端末でも見られるように）。
   まだ持っていない前の日は、この端末に残っているレジの伝票から出す。それも無ければ、売上と記録した組だけ（時間帯は「—」） */
function daySumCalc(k,o,orders){const cs=o.customers||[],ub=Object.values(o.uber||{}).filter(v=>v&&!v._del),y=SLOTS.map(()=>0);
  if(!(orders&&orders.length))return null;const own={};cs.forEach(c=>(c.sqIds||[]).forEach(id=>{own[id]=c}));const seen=new Set();let n=0;
  orders.forEach(x=>{const c=own[x.id],t=c&&c.tFix&&c.time?c.time:x.time;y[ubBand(t)]+=+x.total||0;n+=+x.guests||0;seen.add(c?'c'+c.id:x.id)});
  ub.forEach(v=>{y[ubBand(v.t)]+=+v.amt||0});
  return {y,g:seen.size+ub.length,n:n+ub.length}}
function daySum(k,o){let s=null,src='';const ubAll=Object.values(o.uber||{}).filter(v=>v&&!v._del);
  // 売上は、レジの会計の合計から出す（日報の「本日売上」は、営業の途中で保存したままの日があり、レジとずれるため。12/26）
  // 今日はこの端末の伝票（数分おきに新しくなる）。前の日は、サーバーから読んだその月の会計。無ければこの端末に残っている伝票
  try{const sv=hsDayOf(k),loc=k===R.date&&SQ&&SQ.date===k?SQ.orders:((csvStore()[k]||{}).orders||null);
    const svO=sv&&sv.length?sv.map((x,i)=>({id:x[4]||'sv'+i,time:x[0],total:x[1],guests:x[2]})):null;
    const sumT=a=>(a||[]).reduce((t,x)=>t+(+x.total||0),0);
    const od=k===todayStr()&&loc&&loc.length?loc:(svO&&sumT(svO)>=sumT(loc)?svO:(loc&&loc.length?loc:svO));
    s=daySumCalc(k,o,od);if(s)src='reg'}catch(e){}
  if(!s&&o.sum&&Array.isArray(o.sum.y)){s={y:o.sum.y.slice(),g:+o.sum.g||0,n:+o.sum.n||0};src='sum'}
  if(!s){const x=histN0(o,k);return {sales:+o.sales||0,g:(o.customers||[]).length+ubAll.length,n:x.n,y:null}}
  const tot=s.y.reduce((a,b)=>a+b,0);
  return {sales:Math.max(tot-(+o.freeAmt||0),0)||+o.sales||0,g:s.g,n:s.n||histN0(o,k).n,y:s.y}}
{const _sv=save;save=function(){try{if(SQ&&SQ.date===R.date&&SQ.orders&&SQ.orders.length){const s=daySumCalc(R.date,R,SQ.orders);if(s)R.sum=s}}catch(e){}return _sv.apply(this,arguments)}}
/* 12/26 レジの細かい数字が端末に無い日・日報が無い日は、サーバーからその月の会計（時刻・金額・人数）を読んで埋める。
   読むのは「数字の一覧」を開いたときだけ。今の月は30分に1回、終わった月は月が終わったあとに1回読めばそれを使い続ける（この端末に保存） */
const hsStore=()=>ls.get('nippov2_hsdays2',{});let hsBusy='',hsErr='';
function hsDayOf(k){const c=hsStore()[k.slice(0,7)];return c&&c.days&&c.days[k]||null}
function hsStale(m){const c=hsStore()[m];if(!c||!c.ts)return true;const y=+m.slice(0,4),mo=+m.slice(5),end=new Date(y,mo,2).getTime(); // 次の月の2日
  if(c.ts>end)return false;return Date.now()-c.ts>(Date.now()>end?6*3600e3:30*60e3)}
async function hsFetch(m){const key=ls.get('nippov2_sqkey','');if(!key||hsBusy||!hsStale(m))return;hsBusy=m;hsErr='';drawHistSum();
  try{const res=await fetch(API.replace('nippo_usen_sales','nippo_usen_days'),{method:'POST',headers:{'Content-Type':'application/json','X-App-Token':key},body:JSON.stringify({month:m})});
    const j=await res.json();if(!res.ok||!j.ok)throw new Error(j.error||res.status);
    const st=hsStore();st[m]={ts:Date.now(),days:j.days||{}};Object.keys(st).sort().slice(0,-14).forEach(k=>delete st[k]);ls.set('nippov2_hsdays2',st)}
  catch(e){hsErr=e.message||'通信エラー';const st=hsStore();st[m]=Object.assign(st[m]||{days:{}},{ts:Date.now()-25*60e3});ls.set('nippov2_hsdays2',st)} // 失敗したら5分はもう行かない
  hsBusy='';drawHistSum()}
let hsMonth='',hsOpen=false,hsWeek=''; // hsWeek：週報を出している週（その週の月曜） // 12/26 ふだんは過去の日報だけ。「数字の一覧」を押すと表が出る
const hsMon=d=>{const x=new Date(d+'T00:00'),w=(x.getDay()+6)%7;x.setDate(x.getDate()-w);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')}; // その週の月曜
function drawHistSum(){try{const pg=$('p-hist');if(!pg)return;let c=$('histSum');
  if(!c){c=document.createElement('div');c.className='card';c.id='histSum';pg.querySelector('.pagehead').after(c)}
  const a=allReports(),keys=Object.keys(a).filter(k=>{const o=a[k];return (o.customers||[]).length||+o.sales>0}).sort();
  // 「過去の日報」の見出しの右に、表を出すボタン
  {const h=$('histList')&&$('histList').closest('.card').querySelector('h2');if(h){let b=$('hsBtn');if(!b){const sp=document.createElement('span');sp.className='r';b=document.createElement('button');b.type='button';b.className='small-btn';b.id='hsBtn';sp.appendChild(b);h.appendChild(sp);
      b.onclick=()=>{hsOpen=!hsOpen;drawHistSum();if(hsOpen)$('histSum').scrollIntoView({block:'start',behavior:'smooth'})}}
    b.textContent=hsOpen?'数字の一覧 ▴':'数字の一覧 ▾';b.style.display=keys.length?'':'none'}}
  if(!keys.length||!hsOpen){c.style.display='none';return}c.style.display='';
  const months=[...new Set(keys.map(k=>k.slice(0,7)))];if(!months.includes(hsMonth))hsMonth=months.includes(R.date.slice(0,7))?R.date.slice(0,7):months[months.length-1];
  const mi=months.indexOf(hsMonth),days=keys.filter(k=>k.slice(0,7)===hsMonth).reverse(),bn=ubBands(),NB=bn.length;
  const sv=(hsStore()[hsMonth]||{}).days||{},extra=Object.keys(sv).filter(k=>!days.includes(k)&&k.slice(0,7)===hsMonth&&sv[k].some(x=>+x[1]>0));
  const rows=days.concat(extra).sort().reverse().map(k=>a[k]&&days.includes(k)?Object.assign({k},daySum(k,a[k])):Object.assign({k,noRep:true},(()=>{const d=daySum(k,{customers:[]});return d.y?d:{sales:0,g:0,n:0,y:null}})()));
  if(hsOpen)setTimeout(()=>hsFetch(hsMonth),0);
  const tot=rs=>{const t={sales:0,g:0,n:0,y:bn.map(()=>0),part:false,d:rs.length};rs.forEach(r=>{t.sales+=r.sales;t.g+=r.g;t.n+=r.n;if(r.y)r.y.forEach((v,i)=>{t.y[i]+=v});else t.part=true});return t};
  const Y=v=>v?yen(v):'¥0',cell=(r,i)=>r.y?Y(r.y[i]):'—',tcell=(t,i)=>Y(t.y[i])+(t.part?'<i>＊</i>':'');
  const M=tot(rows),avg=M.g?Math.round(M.sales/M.g):0,per=M.n?Math.round(M.sales/M.n):0;
  let body='',wk=null,buf=[];
  const flush=()=>{if(!buf.length)return;const t=tot(buf),f=buf[buf.length-1].k,l=buf[0].k;
    body+=`<tr class="hs-w" data-w="${hsMon(f)}"><td>週の合計<small>${+f.slice(5,7)}/${+f.slice(8)}〜${+l.slice(5,7)}/${+l.slice(8)}・${t.d}日</small><em class="hs-wk">週報 ›</em></td><td>${Y(t.sales)}</td><td>${t.g}</td><td>${t.n}</td>${bn.map((_,i)=>`<td>${tcell(t,i)}</td>`).join('')}</tr>`;buf=[]};
  rows.forEach(r=>{const w=hsMon(r.k);if(wk!==null&&w!==wk)flush();wk=w;buf.push(r);
    body+=`<tr${r.noRep?' class="hs-nr"':` data-k="${r.k}"`}><td>${+r.k.slice(5,7)}/${+r.k.slice(8)}<small>${wdOf(r.k)}${r.noRep?'・日報なし':''}</small></td><td>${Y(r.sales)}</td><td>${r.g||(r.y?0:'—')}</td><td>${r.n||(r.y?0:'—')}</td>${bn.map((_,i)=>`<td>${cell(r,i)}</td>`).join('')}</tr>`});flush();
  c.innerHTML=`<h2>数字の一覧<span class="r hs-nav"><button type="button" class="small-btn" id="hsPrev"${mi<=0?' disabled':''}>‹</button><b>${+hsMonth.slice(0,4)}年${+hsMonth.slice(5)}月</b><button type="button" class="small-btn" id="hsNext"${mi>=months.length-1?' disabled':''}>›</button></span></h2>
    <div class="hs-tiles"><div><small>月の売上</small><b>${Y(M.sales)}</b></div><div><small>組数</small><b>${M.g}</b></div><div><small>客数</small><b>${M.n}</b></div><div><small>1日あたり</small><b>${Y(M.d?Math.round(M.sales/M.d):0)}</b></div><div><small>客単価</small><b>${Y(per)}</b></div></div>
    ${hsWeek?`<div class="hs-rep" id="hsRep"><div class="hs-rep-h"><b>週報</b><span class="r"><button type="button" class="small-btn" id="hsRepCopy">コピーする</button><button type="button" class="small-btn" id="hsRepX">閉じる</button></span></div><div class="wk-out no-ic" id="hsRepOut"></div><div class="hint">数字はUSENレジと保存した日報から作っています。コピーしてLINEに貼り、気づいたことを書き足して送れます</div></div>`:''}
    <div class="hs-scroll"><table class="hs-t"><thead><tr><th>日付</th><th>売上</th><th>組数</th><th>客数</th>${bn.map(b=>`<th>${b}</th>`).join('')}</tr></thead>
    <tbody><tr class="hs-m"><td>月の合計<small>${M.d}日</small></td><td>${Y(M.sales)}</td><td>${M.g}</td><td>${M.n}</td>${bn.map((_,i)=>`<td>${tcell(M,i)}</td>`).join('')}</tr>${body}</tbody></table></div>
    <div class="hint">${hsBusy?'USENレジを読込中…　':hsErr?'⚠️ USENレジを読めませんでした（'+esc(hsErr)+'）。しばらくしてから開き直してください。　':''}日付を押すと、その日の日報が開きます。「日報なし」の日は、USENレジの数字だけを出しています。${M.part?'「—」は、USENレジをまだ読み込んでいない日です（＊の合計には入っていません）。':''}売上はUSENレジの会計の合計です（Uber Eatsを足しています）</div>`;
  {const x=document.createElement('button');x.type='button';x.className='link';x.textContent='閉じる';x.style.marginTop='8px';x.onclick=()=>{hsOpen=false;drawHistSum()};c.appendChild(x)}
  if(hsWeek){const tx=weekText(hsWeek);$('hsRepOut').textContent=tx;$('hsRepX').onclick=()=>{hsWeek='';drawHistSum()};
    $('hsRepCopy').onclick=async()=>{try{await navigator.clipboard.writeText(tx);toast('コピーしました')}catch(e){toast('コピーできませんでした')}}}
  c.querySelectorAll('tr.hs-w[data-w]').forEach(tr=>tr.onclick=()=>{hsWeek=tr.dataset.w;drawHistSum();weekNeed(hsWeek);const e=$('hsRep');if(e)e.scrollIntoView({block:'start',behavior:'smooth'})});
  $('hsPrev').onclick=()=>{hsMonth=months[mi-1];drawHistSum()};$('hsNext').onclick=()=>{hsMonth=months[mi+1];drawHistSum()};
  {const hd=['日付','売上','組数','客数'].concat(bn);c.querySelectorAll('.hs-t tbody tr').forEach(tr=>[...tr.children].forEach((td,i)=>{td.dataset.l=hd[i]||''}))}
  c.querySelectorAll('tr[data-k]').forEach(tr=>tr.onclick=()=>{const o=allReports()[tr.dataset.k];if(!o)return;autoToday=false;SQ=null;load(o);go('form')})}catch(e){}}
{const _rh=renderHist;renderHist=function(){const r=_rh.apply(this,arguments);drawHistSum();return r}}
{const _go=go;go=function(pg){if(pg!=='hist'){hsOpen=false;hsWeek=''}return _go.apply(this,arguments)}} // ほかの画面に行ったら、表は閉じておく

/* ===== 週報（12/27） =====
   数字の一覧の「週の合計」の行を押すと、その週（月〜日）の週報の文が出る。コピーしてLINEに貼る。
   売上・組数・客数・時間帯はレジ（数字の一覧と同じ出し方）。お客さんの内訳・予約・お断り・口コミは、保存した日報の記録から */
const wkAdd=(d,n)=>{const x=new Date(d+'T00:00');x.setDate(x.getDate()+n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
const wkMd=d=>(+d.slice(5,7))+'/'+(+d.slice(8))+'（'+wdOf(d)+'）';
const wkSrcs=c=>c.srcs&&Object.keys(c.srcs).some(k=>+c.srcs[k]>0)?Object.fromEntries(Object.entries(c.srcs).filter(([k,v])=>+v>0)):(c.src?{[c.src]:+c.n||1}:{});
function wkDays(mon){const a=allReports(),out=[];for(let i=0;i<7;i++){const k=wkAdd(mon,i);if(k>todayStr())break;const o=k===R.date?R:a[k];const x=daySum(k,o||{customers:[]});
    if(x.sales>0||(o&&(o.customers||[]).length))out.push(Object.assign({k,o:o||null},x))}return out}
async function weekNeed(mon){const ms=[...new Set([wkAdd(mon,-7),mon,wkAdd(mon,6)].map(d=>d.slice(0,7)))];for(const m of ms){try{await hsFetch(m)}catch(e){}}}
function weekText(mon){const days=wkDays(mon),end=wkAdd(mon,6),bn=ubBands(),sign=n=>(n>0?'+':n<0?'−':'±')+yen(Math.abs(Math.round(n)));
  const L=[`【週報】${wkMd(mon)}〜${wkMd(end)}`,'＝＝＝＝＝＝＝＝＝＝＝＝＝'];
  if(!days.length){L.push('この週の数字がまだありません');return L.join('\n')}
  const sum=f=>days.reduce((t,x)=>t+(f(x)||0),0),S=sum(x=>x.sales),G=sum(x=>x.g),N=sum(x=>x.n);
  const prev=wkDays(wkAdd(mon,-7)).filter(x=>days.some(d=>wkAdd(x.k,7)===d.k)),PS=prev.reduce((t,x)=>t+x.sales,0); // 前の週の、同じ曜日どうしで比べる
  L.push('▼実績（税込）',`売上　　：${yen(S)}`);
  if(PS>0)L.push(`前週比　：${sign(S-PS)}（${S>=PS?'+':'−'}${Math.abs((S-PS)/PS*100).toFixed(1)}%）${prev.length<7?'※同じ曜日どうし':''}`);
  L.push(`客数　　：${G}組${N}人`,`客単価　：${N?yen(Math.round(S/N)):'—'}`,`営業日数：${days.length}日（1日平均 ${yen(Math.round(S/days.length))}）`);
  const yd=days.filter(x=>x.y);if(yd.length){L.push('','▼時間帯ごとの売上');bn.forEach((b,i)=>{const v=yd.reduce((t,x)=>t+(x.y[i]||0),0),all=yd.reduce((t,x)=>t+x.y.reduce((p,q)=>p+q,0),0);L.push(`${b}：${yen(v)}${all?`（${Math.round(v/all*100)}%）`:''}`)})}
  L.push('','▼日ごと');days.forEach(x=>L.push(`${wkMd(x.k)}：${yen(x.sales)}・${x.g}組${x.n}人`));
  if(days.length>1){const b=days.slice().sort((x,y)=>y.sales-x.sales);L.push(`いちばん良かった日：${wkMd(b[0].k)}／いちばん少なかった日：${wkMd(b[b.length-1].k)}`)}
  // ここから下は、日報に記録した分
  const reps=days.filter(x=>x.o),cs=[].concat(...reps.map(x=>x.o.customers||[]));
  if(cs.length){const pn=c=>+c.n||1;let ng=0,nn=0,rg=0,rn=0;const sg={},sn={};
    cs.forEach(c=>{const m=wkSrcs(c),tot=Object.values(m).reduce((a,b)=>a+(+b||0),0),rp=+m['リピーター']||0;
      if(!tot)return;if(rp/tot>=0.5){rg++}else ng++;rn+=rp;nn+=tot-rp;
      Object.entries(m).forEach(([k,v])=>{if(k==='リピーター')return;sg[k]=(sg[k]||0)+1;sn[k]=(sn[k]||0)+(+v||0)})});
    if(ng+rg){L.push('',`▼新規・リピーター（日報に記録した${ng+rg}組）`,`新規　　　：${ng}組${nn}人（${Math.round(ng/(ng+rg)*100)}%）`,`リピーター：${rg}組${rn}人（${Math.round(rg/(ng+rg)*100)}%）`)}
    const ks=Object.keys(sn).sort((a,b)=>sn[b]-sn[a]);if(ks.length){L.push('','▼新規の来店経緯');ks.slice(0,8).forEach(k=>L.push(`${k}：${sg[k]}組${sn[k]}人`))}
    const ig={},ip={};cs.forEach(c=>{let m={};try{m=ctyOf(c)}catch(e){}Object.entries(m).forEach(([k,v])=>{if(k==='日本')return;ig[k]=(ig[k]||0)+1;ip[k]=(ip[k]||0)+(+v||0)})});
    const ik=Object.keys(ip).sort((a,b)=>ip[b]-ip[a]);if(ik.length)L.push('','▼海外のお客さん',`${ik.reduce((t,k)=>t+ip[k],0)}人（${ik.map(k=>k+ip[k]+'人').join('・')}）`)}
  let rv=0,rx=0,rno=0;reps.forEach(x=>{const rs=Object.values(x.o.rsvs||{}).filter(v=>v&&!v._del);rv+=rs.length;rx+=rs.filter(v=>v.cx&&!v.no).length;rno+=rs.filter(v=>v.no).length});
  if(rv)L.push('','▼ご予約',`${rv}組${rx||rno?`（うちキャンセル ${rx}組・来店なし ${rno}組）`:''}`);
  let fg=0,fn=0,fa=false;const fw=[];reps.forEach(x=>{const o=x.o.refuseDay;if(!o)return;let g=+o.g||0,n=+o.n||0,why=typeof o.why==='string'?o.why:Array.isArray(o.why)?o.why.join('・'):'';
    if(o.by){const ks=Object.keys(o.by).filter(k=>+o.by[k].g>0);g=ks.reduce((t,k)=>t+(+o.by[k].g),0);n=ks.reduce((t,k)=>t+(+o.by[k].n||0),0);why=ks.join('・')}
    if(!g&&!n)return;fg+=g;fn+=n;if(o.about)fa=true;fw.push(`${wkMd(x.k)} ${g}組${n?n+'名':''}${why?'（'+why+'）':''}`)});
  if(fg||fn){L.push('',`▼お断り：${fa?'約':''}${fg}組${fn}名`);fw.forEach(t=>L.push(t))}
  try{let ask=0,got=0;reps.forEach(x=>{const st=revStats(x.o);ask+=+st.askG||0;got+=+st.got||0});if(ask||got)L.push('','▼口コミ',`お願いした：${ask}組／増えた口コミ：${got}件`)}catch(e){}
  const nr=days.length-reps.length;if(nr)L.push('',`※日報がない日が${nr}日あります（その日はレジの数字だけです）`);
  L.push('','▼気づいたこと・来週やること','');
  return L.join('\n')}
