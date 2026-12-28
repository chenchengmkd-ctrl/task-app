/* ===== 確認版だけ：日報の追加案を仮で入れる（2026-12-22） =====
   本番の六本木の日報（nippo-usen.html）には入れない。make_v2.py で proto・roppongi-preview のときだけ足す。
   ① 本日売上の下に「先週の同じ曜日」「今月の同じ曜日の平均」との差（過去の日報があるときだけ）
   ⑤ 客単価（全体・ランチ・ディナー・21時以降）
   来店経緯の各行に客単価（伝票とつながった組の売上 ÷ 人数）
   ▼新規・リピーター（組数・人数・割合）
   ▼取りこぼし（お断りの組数と理由・完売の時刻。入れた日だけ日報に出す）。締めの画面で入れる
   週報・月報（履歴の画面。今週・先週・今月・先月の文を作ってコピーできる） */
var TRIAL=true;
(()=>{const st=document.createElement('style');st.textContent=`
.loss-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.loss-chip{position:relative}.loss-chip b{margin-left:6px;color:var(--tab-on,#2563eb)}
.loss-chip .lm{display:inline-block;margin-right:6px;padding:0 6px;border-radius:8px;background:var(--g-soft,#eef4ff);font-weight:800}
.loss-chip.on b{color:inherit}.loss-chip.on .lm{background:rgba(255,255,255,.28);color:inherit}
.loss-sold{display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap}
.loss-sold input[type=time]{font-size:16px;padding:8px 10px;border-radius:10px;border:1.5px solid var(--line,#cfdbe8);background:var(--card,#fff);color:var(--ink)}
.loss-sold input[type=text]{width:8em;font-size:16px;padding:8px 10px;border-radius:10px;border:1.5px solid var(--line,#cfdbe8);background:var(--card,#fff);color:var(--ink)}
.trial-tag{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:#fff4d6;color:#8a5a00;font-size:11px;font-weight:800;vertical-align:middle}
.wk-btns{display:flex;flex-wrap:wrap;gap:8px}
.wk-out{white-space:pre-wrap;font-size:14px;line-height:1.6;background:var(--g-soft,#eef4ff);border-radius:12px;padding:12px 14px;margin-top:10px;color:var(--ink)}
.wk-copy{margin-top:10px}`;document.head.appendChild(st)})();

// ---------- 共通 ----------
const trNum=s=>+String(s||'').replace(/[^\d.-]/g,'')||0;
const trYen=n=>'¥'+Math.round(n||0).toLocaleString();
const trPct=(a,b)=>b>0?((a-b)/b*100):null;
const trSign=n=>(n>0?'+':n<0?'−':'±')+Math.abs(Math.round(n)).toLocaleString();
const trWd=d=>'日月火水木金土'[new Date(d+'T00:00').getDay()];
const trAdd=(d,n)=>{const x=new Date(d+'T00:00');x.setDate(x.getDate()+n);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')};
const trZen=x=>String(x).replace(/[!-~]/g,ch=>String.fromCharCode(ch.charCodeAt(0)+0xFEE0)).replace(/ /g,'　');
function trOrders(d){const s=(d===R.date&&SQ&&SQ.date===d)?SQ:((typeof csvStore==='function'?csvStore():{})[d]||null);return s&&s.orders?s.orders:null}
// その日の数字（売上・組・人）。今日は画面の数字、前の日は保存した日報（とその日の伝票）から
function trDay(d){const r=d===R.date?R:(allReports()[d]||null);const os=trOrders(d);
  let sales=r?trNum(r.sales):0;if(!sales&&os)sales=os.reduce((s,o)=>s+(+o.total||0),0);
  const cs=(r&&r.customers)||[];
  const people=os&&os.length?os.reduce((s,o)=>s+(+o.guests||0),0)||cs.reduce((s,c)=>s+(+c.n||0),0):cs.reduce((s,c)=>s+(+c.n||0),0);
  const groups=os&&os.length?os.length:cs.length;
  return {d,sales,people,groups,r,os}}
// 組ごとの売上（伝票とつながっている分。無償のご招待は除いた金額）
function trCustSales(cs,os){const m={};if(!os)return m;const by={};os.forEach(o=>{by[o.id]=o});
  cs.forEach(c=>{let s=0,hit=false;(c.sqIds||[]).forEach(id=>{const o=by[id];if(o){hit=true;s+=+o.total||0}});
    if(c.free)s=c.paid>0?Math.min(s,+c.paid):0;if(hit)m[c.id]=s});return m}
// 組の来店経緯 → {経緯:人数}
const trSrcs=c=>c.srcs&&Object.keys(c.srcs).some(k=>+c.srcs[k]>0)?Object.fromEntries(Object.entries(c.srcs).filter(([k,v])=>+v>0)):(c.src?{[c.src]:+c.n||1}:{});
const trRep=c=>{const s=trSrcs(c),n=Object.values(s).reduce((a,b)=>a+(+b||0),0)||1;return (+s['リピーター']||0)/n>=0.5};

// ---------- 日報の文 ----------
{const _rtX=reportText;reportText=function(){let t=_rtX.apply(this,arguments);
  try{t=trCompare(t)}catch(e){}
  try{t=trUnit(t)}catch(e){}
  try{t=trSrcUnit(t)}catch(e){}
  try{t=trNewRep(t)}catch(e){}
  try{t=trLossText(t)}catch(e){}
  return t}}

// ① 先週の同じ曜日・今月の同じ曜日の平均との差
function trCompare(t){const m=t.match(/本日売上：¥([\d,]+)/);if(!m)return t;const v=trNum(m[1]);if(!(v>0))return t;
  const L=[];const lw=trDay(trAdd(R.date,-7));
  if(lw.sales>0){const p=trPct(v,lw.sales);L.push(`　 先週${trWd(R.date)}曜比：${trSign(v-lw.sales)}円（${p>=0?'+':'−'}${Math.abs(p).toFixed(1)}%）`)}
  const ds=[];for(let d=trAdd(R.date,-7);d.slice(0,7)===R.date.slice(0,7);d=trAdd(d,-7)){const x=trDay(d);if(x.sales>0)ds.push(x.sales)}
  if(ds.length){const av=ds.reduce((a,b)=>a+b,0)/ds.length,p=trPct(v,av);L.push(`　 今月${trWd(R.date)}曜平均比：${trSign(v-av)}円（${p>=0?'+':'−'}${Math.abs(p).toFixed(1)}%・平均${trYen(av)}・${ds.length}日）`)}
  if(!L.length)return t;
  // ①のかたまり（下の └・内訳の行を含む）のあとに入れる
  return t.replace(/^(① [^\n]*(?:\n　[^\n]*)*)/m,`$1\n${L.join('\n')}`)}

// ⑤ 客単価：全体と、①・③に並んでいる時間帯ごと
function trUnit(t){const a=t.match(/^① [^\n]*?：¥([\d,]+)/m),b=t.match(/^③ [^\n]*?：(?:\d+組)?(\d+)人/m);if(!a||!b)return t;
  const v=trNum(a[1]);let n=+b[1];if(!(typeof repSlots==='function'&&repSlots()))n-=R.customers.filter(c=>c.free&&!(+c.paid>0)).reduce((s,c)=>s+(+c.n||0),0);
  if(!(v>0&&n>0))return t;
  const blk=re=>{const m=t.match(re);return m?m[0].split('\n').slice(1):[]};
  const sL=blk(/^① [^\n]*(?:\n　 [^\n]*)*/m),pL=blk(/^③ [^\n]*(?:\n　 [^\n]*)*/m);
  const P={};pL.forEach(l=>{const m=l.match(/^　 (.+?)[　 ]*：(?:\d+組)?(\d+)人/);if(m)P[m[1]]=+m[2]});
  const sub=[];sL.forEach(l=>{const m=l.match(/^(　 (.+?)[　 ]*)：¥([\d,]+)/);if(m&&P[m[2]]>0&&!/本日/.test(m[2]))sub.push(`${m[1]}：${trYen(trNum(m[3])/P[m[2]])}`)});
  const lines=[`⑤ 客単価　：${trYen(v/n)}`].concat(sub);
  const re=/^④ [^\n]*$/m.test(t)?/^(④ [^\n]*)$/m:/^(③ [^\n]*(?:\n　[^\n]*)*)/m;
  return t.replace(re,`$1\n${lines.join('\n')}`)}

// 来店経緯の行に客単価（伝票とつながった組だけで出す）
function trSrcUnit(t){const os=trOrders(R.date);if(!os)return t;const sl=typeof repSlots==='function'?repSlots():null;
  const cs=R.customers.filter(c=>!sl||inSl(c.time,sl)),cm=trCustSales(cs,os),S={},N={};
  cs.forEach(c=>{if(!(c.id in cm))return;const s=trSrcs(c),tot=Object.values(s).reduce((a,b)=>a+(+b||0),0)||1;
    Object.entries(s).forEach(([k,p])=>{S[k]=(S[k]||0)+cm[c.id]*p/tot;N[k]=(N[k]||0)+(+p)})});
  const U={};Object.keys(S).forEach(k=>{if(N[k]>0&&S[k]>0){U[k]=U[trZen(k)]=S[k]/N[k]}});
  return t.replace(/(▼来店経緯\n)((?:[^\n＝▼]*：[^\n]*人\n)+)/,(m,h,b)=>h+b.replace(/^([^\n：]*?)([　 ]*)：([^\n]*人)$/gm,(l,name,pad,rest)=>U[name]?`${name}${pad}：${rest}（${trYen(U[name])}）`:l))}

// ▼新規・リピーター（来店経緯のかたまりの下）
function trNewRep(t){const sl=typeof repSlots==='function'?repSlots():null;const cs=R.customers.filter(c=>!sl||inSl(c.time,sl));if(!cs.length)return t;
  const rp=cs.filter(trRep),nw=cs.filter(c=>!trRep(c)),np=x=>x.reduce((s,c)=>s+(+c.n||0),0),pc=x=>Math.round(x.length/cs.length*100);
  const L=['▼新規・リピーター',`新規　　　：${nw.length}組${np(nw)}人（${pc(nw)}%）`,`リピーター：${rp.length}組${np(rp)}人（${pc(rp)}%）`];
  const i=t.indexOf('▼来店経緯'),j=i<0?-1:t.indexOf('\n＝',i);if(j<0)return t;
  return t.slice(0,j)+'\n＝＝＝＝＝＝＝＝＝＝＝＝＝\n'+L.join('\n')+t.slice(j)}

// ---------- 取りこぼし ----------
const LOSS_R=['満席','鰻完売','閉店間際','人数が多い','その他'];
const lossOf=()=>R.loss||{ref:{},sold:[]};
function lossHas(l){l=l||lossOf();return Object.values(l.ref||{}).some(v=>+v>0)||(l.sold||[]).some(s=>s&&s.item&&s.t)}
function trLossText(t){const l=lossOf();if(!lossHas(l))return t;const L=['▼取りこぼし'];
  const ks=Object.keys(l.ref||{}).filter(k=>+l.ref[k]>0).sort((a,b)=>l.ref[b]-l.ref[a]),tot=ks.reduce((s,k)=>s+(+l.ref[k]),0);
  if(tot)L.push(`お断り：${tot}組（${ks.map(k=>k+(ks.length>1||l.ref[k]>1?l.ref[k]:'')).join('・')}）`);
  (l.sold||[]).filter(s=>s&&s.item&&s.t).forEach(s=>L.push(`完売：${s.item} ${s.t}`));
  const i=t.indexOf('▼申し送り事項');if(i<0)return t+'\n＝＝＝＝＝＝＝＝＝＝＝＝＝\n'+L.join('\n');
  const k=t.lastIndexOf('\n＝',i);const at=k>=0&&i-k<30?k:i;
  return t.slice(0,at)+'\n＝＝＝＝＝＝＝＝＝＝＝＝＝\n'+L.join('\n')+(at===i?'\n':'')+t.slice(at)}
function lossSave(l){R.loss=l;save();drawLoss();if(typeof renderSummary==='function')try{renderSummary()}catch(e){}}
function drawLoss(){let c=$('lossCard');const hc=$('handover')&&$('handover').closest('.card');if(!hc)return;
  if(!c){c=document.createElement('div');c.className='card';c.id='lossCard';hc.parentNode.insertBefore(c,hc)}
  const l=lossOf();c.innerHTML=`<h2>取りこぼし<span class="trial-tag">確認版</span><span class="sub">あった日だけ日報に出ます</span></h2>
    <div class="q-label">お断りした組（理由を押すと1組増える・「−」で減る）</div><div class="loss-row" id="lossRef"></div>
    <div class="q-label" style="margin-top:12px">完売した時刻</div><div id="lossSold"></div><button type="button" class="link" id="lossAdd">＋ほかの品の完売</button>`;
  const rf=c.querySelector('#lossRef');LOSS_R.forEach(k=>{const n=+(l.ref||{})[k]||0;const b=document.createElement('button');b.type='button';b.className='chip loss-chip'+(n?' on':'');
    b.innerHTML=(n?'<span class="lm" data-m="1">−</span>':'')+k+(n?`<b>${n}</b>`:'');
    b.onclick=e=>{const L2=JSON.parse(JSON.stringify(lossOf()));L2.ref=L2.ref||{};L2.sold=L2.sold||[];if(e.target.dataset.m)L2.ref[k]=Math.max(0,(+L2.ref[k]||0)-1);else L2.ref[k]=(+L2.ref[k]||0)+1;if(!L2.ref[k])delete L2.ref[k];lossSave(L2)};rf.appendChild(b)});
  const sd=c.querySelector('#lossSold');const sold=(l.sold&&l.sold.length?l.sold:[{item:'鰻',t:''}]);
  sold.forEach((s,i)=>{const r=document.createElement('div');r.className='loss-sold';
    r.innerHTML=`<input type="text" value="${esc(s.item||'')}" placeholder="品名"><input type="time" value="${esc(s.t||'')}"><button type="button" class="small-btn">今の時刻</button>${s.t?'<button type="button" class="link" data-x="1">消す</button>':''}`;
    const [it,tm]=r.querySelectorAll('input');const put=()=>{const L2=JSON.parse(JSON.stringify(lossOf()));L2.ref=L2.ref||{};L2.sold=(L2.sold&&L2.sold.length?L2.sold:[{item:'鰻',t:''}]);L2.sold[i]={item:it.value.trim(),t:tm.value};lossSave(L2)};
    it.onchange=put;tm.onchange=put;r.querySelector('.small-btn').onclick=()=>{tm.value=new Date().toTimeString().slice(0,5);put()};
    const x=r.querySelector('[data-x]');if(x)x.onclick=()=>{const L2=JSON.parse(JSON.stringify(lossOf()));L2.sold=(L2.sold||[]).filter((_,j)=>j!==i);lossSave(L2)};sd.appendChild(r)});
  c.querySelector('#lossAdd').onclick=()=>{const L2=JSON.parse(JSON.stringify(lossOf()));L2.ref=L2.ref||{};L2.sold=(L2.sold&&L2.sold.length?L2.sold:[{item:'鰻',t:''}]).concat([{item:'',t:''}]);lossSave(L2)}}
{const _ld=load;load=function(){const r=_ld.apply(this,arguments);try{drawLoss()}catch(e){}return r}}
{const _go=go;go=function(p){const r=_go.apply(this,arguments);if(p==='end')try{drawLoss()}catch(e){}if(p==='hist')try{drawWeek()}catch(e){}return r}}
setTimeout(()=>{try{drawLoss()}catch(e){}try{drawWeek()}catch(e){}},0);

// ---------- 週報・月報 ----------
let wkSel='lastweek';
function wkRange(k){const t=todayStr(),x=new Date(t+'T00:00'),dow=(x.getDay()+6)%7;const mon=trAdd(t,-dow);
  if(k==='week')return [mon,trAdd(mon,6),'週報'];if(k==='lastweek')return [trAdd(mon,-7),trAdd(mon,-1),'週報'];
  const ym=t.slice(0,7),f=y=>y.getFullYear()+'-'+String(y.getMonth()+1).padStart(2,'0')+'-01';if(k==='month')return [ym+'-01',trAdd(f(new Date(x.getFullYear(),x.getMonth()+1,1)),-1),'月報'];
  const pm=new Date(x.getFullYear(),x.getMonth()-1,1),pk=pm.getFullYear()+'-'+String(pm.getMonth()+1).padStart(2,'0');return [pk+'-01',trAdd(ym+'-01',-1),'月報']}
function wkText(k){const [a,b,name]=wkRange(k);const days=[];for(let d=a;d<=b;d=trAdd(d,1)){const x=trDay(d);if(x.sales>0||(x.r&&(x.r.customers||[]).length))days.push(x)}
  const md=d=>(+d.slice(5,7))+'/'+(+d.slice(8,10))+'（'+trWd(d)+'）';
  if(!days.length)return `【${name}】${md(a)}〜${md(b)}\nこの期間の日報がまだありません`;
  const sum=(f)=>days.reduce((s,x)=>s+f(x),0),S=sum(x=>x.sales),P=sum(x=>x.people),G=sum(x=>x.groups);
  // 客単価は、人数が分かる日（記録か伝票がある日）だけで出す
  const kd=days.filter(x=>x.people>0),KS=kd.reduce((s,x)=>s+x.sales,0),KP=kd.reduce((s,x)=>s+x.people,0),miss=days.length-kd.length;
  const L=[`【${name}】${md(a)}〜${md(b)}`,'＝＝＝＝＝＝＝＝＝＝＝＝＝','▼実績（税込）',`売上　　：${trYen(S)}`,`客数　　：${G}組${P}人${miss?`（人数が分からない日 ${miss}日）`:''}`,`客単価　：${KP?trYen(KS/KP):'—'}${miss&&KP?`（人数が分かる${kd.length}日分）`:''}`,`営業日数：${days.length}日（1日平均 ${trYen(S/days.length)}）`];
  // 前の期間との比較
  const span=Math.round((new Date(b)-new Date(a))/864e5)+1;let pa,pb;if(name==='週報'){pa=trAdd(a,-7);pb=trAdd(b,-7)}else{const pm=new Date(a+'T00:00');pm.setMonth(pm.getMonth()-1);pa=pm.getFullYear()+'-'+String(pm.getMonth()+1).padStart(2,'0')+'-01';pb=trAdd(a,-1)}
  let PS=0;for(let d=pa;d<=pb;d=trAdd(d,1))PS+=trDay(d).sales;
  if(PS>0){const p=trPct(S,PS);L.push(`${name==='週報'?'前週比':'前月比'}　：${trSign(S-PS)}円（${p>=0?'+':'−'}${Math.abs(p).toFixed(1)}%）`)}
  if(name==='週報'){L.push('','▼曜日別');days.forEach(x=>L.push(`${md(x.d)}：${trYen(x.sales)}${x.people?`・${x.groups}組${x.people}人`:''}`))}
  else{const best=days.slice().sort((x,y)=>y.sales-x.sales);L.push(`いちばん良かった日：${md(best[0].d)} ${trYen(best[0].sales)}`);
    const wd={};days.forEach(x=>{const w=trWd(x.d);(wd[w]=wd[w]||[]).push(x.sales)});L.push('','▼曜日ごとの平均');
    '月火水木金土日'.split('').filter(w=>wd[w]).forEach(w=>L.push(`${w}曜：${trYen(wd[w].reduce((a,b)=>a+b,0)/wd[w].length)}（${wd[w].length}日）`))}
  // 新規・リピーター／来店経緯
  const cs=[].concat(...days.map(x=>((x.r&&x.r.customers)||[]).map(c=>({c,os:x.os,all:(x.r&&x.r.customers)||[]}))));
  if(cs.length){const rp=cs.filter(o=>trRep(o.c)),np=x=>x.reduce((s,o)=>s+(+o.c.n||0),0);
    L.push('','▼新規・リピーター',`新規　　　：${cs.length-rp.length}組${np(cs)-np(rp)}人（${Math.round((cs.length-rp.length)/cs.length*100)}%）`,`リピーター：${rp.length}組${np(rp)}人（${Math.round(rp.length/cs.length*100)}%）`);
    const g={},n={},s={},sn={};days.forEach(x=>{const list=(x.r&&x.r.customers)||[];const cm=trCustSales(list,x.os);list.forEach(c=>{const ss=trSrcs(c),tot=Object.values(ss).reduce((a,b)=>a+(+b||0),0)||1;
      Object.entries(ss).forEach(([k,p])=>{g[k]=(g[k]||0)+1;n[k]=(n[k]||0)+(+p);if(c.id in cm){s[k]=(s[k]||0)+cm[c.id]*p/tot;sn[k]=(sn[k]||0)+(+p)}})})});
    const ks=Object.keys(n).sort((a,b)=>n[b]-n[a]);const W=Math.max(...ks.map(k=>[...trZen(k)].length));
    L.push('','▼来店経緯（組・人・客単価）');ks.forEach(k=>{const z=trZen(k);L.push(`${z}${'　'.repeat(W-[...z].length)}：${g[k]}組${n[k]}人${sn[k]>0&&s[k]>0?'（'+trYen(s[k]/sn[k])+'）':''}`)})}
  // インバウンド
  const ig={},ip={};cs.forEach(o=>{const m=typeof ctyOf==='function'?ctyOf(o.c):{};Object.entries(m).forEach(([k,v])=>{ig[k]=(ig[k]||0)+1;ip[k]=(ip[k]||0)+(+v||0)})});
  const ik=Object.keys(ip).sort((a,b)=>ip[b]-ip[a]);if(ik.length)L.push('','▼インバウンド',ik.map(k=>`${k} ${ig[k]}組${ip[k]}名`).join('・'));
  // ご予約
  let rv=0,rx=0,rn=0,now=0;days.forEach(x=>{const rs=Object.values((x.r&&x.r.rsvs)||{}).filter(v=>v&&!v._del);rv+=rs.length;rx+=rs.filter(v=>v.cx&&!v.no).length;rn+=rs.filter(v=>v.no).length;now+=((x.r&&x.r.customers)||[]).filter(c=>c.rsv==='直前電話').length});
  if(rv||now){L.push('','▼ご予約');if(rv)L.push(`【予約】${rv}組（キャンセル（連絡あり）${rx}組・キャンセル（連絡なし）${rn}組）`);if(now)L.push(`【直前電話】${now}組`)}
  // 取りこぼし
  const rf={};const so=[];days.forEach(x=>{const l=(x.r&&x.r.loss)||{};Object.entries(l.ref||{}).forEach(([k,v])=>{rf[k]=(rf[k]||0)+(+v||0)});(l.sold||[]).filter(s=>s&&s.item&&s.t).forEach(s=>so.push(md(x.d)+' '+s.item+' '+s.t))});
  const rk=Object.keys(rf).filter(k=>rf[k]>0).sort((a,b)=>rf[b]-rf[a]);
  if(rk.length||so.length){L.push('','▼取りこぼし');if(rk.length)L.push(`お断り：${rk.reduce((s,k)=>s+rf[k],0)}組（${rk.map(k=>k+rf[k]).join('・')}）`);if(so.length)L.push('完売：'+so.join('、'))}
  return L.join('\n')}
function drawWeek(){const hl=$('histList');if(!hl)return;let c=$('wkCard');
  if(!c){c=document.createElement('div');c.className='card';c.id='wkCard';hl.closest('.card').before(c)}
  c.innerHTML=`<h2>週報・月報<span class="trial-tag">確認版</span><span class="sub">保存した日報から作ります（この端末にある日の分）</span></h2>
    <div class="wk-btns">${[['week','今週'],['lastweek','先週'],['month','今月'],['lastmonth','先月']].map(([k,t])=>`<button type="button" class="chip${wkSel===k?' on':''}" data-k="${k}">${t}</button>`).join('')}</div>
    <div class="wk-out" id="wkOut"></div><button type="button" class="small-btn wk-copy" id="wkCopy">コピーする</button>`;
  c.querySelectorAll('.wk-btns .chip').forEach(b=>b.onclick=()=>{wkSel=b.dataset.k;drawWeek()});
  const tx=wkText(wkSel);c.querySelector('#wkOut').textContent=tx;
  c.querySelector('#wkCopy').onclick=async()=>{try{await navigator.clipboard.writeText(tx);toast('コピーしました')}catch(e){toast('コピーできませんでした')}}}
