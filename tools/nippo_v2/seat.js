/* ===== 会計前の伝票（仮の伝票・12/19） =====
   USENレジの「テーブル状況」から、席に着いたけれどまだ会計していない卓を「会計前」の伝票として並べる（卓・人数・入店の時刻と、その時点の合計金額。注文の明細はUSENの管理画面に無い）。
   ・その場でメモ（🎤）を残したり、記録したりできる
   ・会計が済んで本物の伝票が来たら、卓と入店の時刻が同じ伝票に自動で付け替える（記録・メモ・途中の内容も一緒に移る）。金額と注文はそのとき入る
   ・売上・客数・組数は、今までどおり会計済みの伝票だけで数える（会計前の卓は数えない）
   ・読み込むのは今までのUSEN更新と同じとき（サーバーが伝票と一緒に返す） */
let seatP=null;
{const _f=window.fetch;window.fetch=function(u,o){const p=_f.apply(this,arguments);
  if(String(u).includes('nippo_usen_sales'))seatP=p.then(r=>r.clone().json()).then(j=>j&&j.ok?{date:j.date,list:Array.isArray(j.seated)?j.seated:null}:null).catch(()=>null);
  return p}}
const seatList=()=>SQ&&SQ.date===R.date&&Array.isArray(SQ.seated)?SQ.seated:[];
const isSeat=id=>String(id||'').startsWith('seat-');
const seatId=x=>'seat-'+x.table+'-'+String(x.in).replace(':','');
const seatOfId=id=>{const s=String(id).slice(5),i=s.lastIndexOf('-'),t=s.slice(i+1);return {id,table:s.slice(0,i),in:t.slice(0,-2).padStart(2,'0')+':'+t.slice(-2)}};
const tMin=t=>{const m=/(\d{1,2}):(\d{2})/.exec(t||'');if(!m)return -999;let h=+m[1];if(h<5)h+=24;return h*60+ +m[2]};
const tblKey=t=>String(t||'').replace(/\s+/g,'').toUpperCase();
// 伝票の一覧から、この卓の会計済みの伝票を探す（同じ卓で、入店の時刻が2分以内）
function seatPaid(p,taken){if(!SQ||!Array.isArray(SQ.orders))return null;
  const c=SQ.orders.filter(o=>!taken.has(o.id)&&o.in&&Math.abs(tMin(o.in)-tMin(p.in))<=2);
  return c.find(o=>tblKey(o.table)===tblKey(p.table))||(c.length===1&&!o_tbl(c[0])&&+c[0].guests===+p.guests?c[0]:null)}
const o_tbl=o=>!!String(o.table||'').trim();
// 会計前の伝票も、ほかの伝票と同じように探せるようにする（人数などを入れるところが SQ.orders.find を使う）
function seatFind(){if(!SQ||!Array.isArray(SQ.orders)||SQ.orders.__seat)return;
  Object.defineProperty(SQ.orders,'find',{value:function(f){const r=Array.prototype.find.call(this,f);return r!==undefined?r:seatList().find(f)},enumerable:false,configurable:true});
  Object.defineProperty(SQ.orders,'__seat',{value:true,enumerable:false})}
// 付け替え：会計前の伝票ID → 会計済みの伝票ID（記録・メモ・メモの読み取り・途中の内容）
// 会計が済んだら、その組に注文（食べたもの）と持ち帰りを入れる。人数は、会計前の人数のままなら会計の人数に合わせる
function seatFill(c,was){const os=(c.sqIds||[]).map(id=>SQ.orders.find(o=>o.id===id));if(os.some(o=>!o||o.prov))return;
  const ord={},other=[];let take=false;os.forEach(o=>{const m=mapItems(o.items||[]);Object.keys(m.ord).forEach(k=>ord[k]=(ord[k]||0)+m.ord[k]);if(m.other)other.push(m.other);if(o.takeout)take=true});
  if(!Object.keys(c.ord||{}).length&&!c.other){c.ord=ord;c.other=other.join('・')}if(take)c.takeout=true;
  const g=os.reduce((a,o)=>a+(+o.guests||0),0);if(g&&(!was||+c.n===+was.guests))c.n=g;
  c.time=os.map(o=>o.time).sort()[0]||c.time}
function seatMove(from,to,newTime){let ch=false;
  R.customers.forEach(c=>{const a=c.sqIds||[];if(a.includes(from)){const was=seatList().find(x=>x.id===from);c.sqIds=a.map(x=>x===from?to:x);if(c.sqId===from)c.sqId=to;if(newTime&&c.time===seatOfId(from).in)c.time=newTime;seatFill(c,was);ch=true}});
  if(R.memos&&R.memos[from]){const m=Object.assign({},R.memos);if(!m[to])m[to]=m[from];delete m[from];R.memos=m;ch=true}
  if(R.memoFill&&R.memoFill[from]){const m=Object.assign({},R.memoFill);if(!m[to])m[to]=m[from];delete m[from];R.memoFill=m;ch=true}
  try{if(typeof dfAll==='function'){const it=dfAll();if(it['o'+from]){if(!it['o'+to])it['o'+to]=it['o'+from];delete it['o'+from];dfPut(it)}}}catch(e){}
  if(qSqs&&qSqs.includes(from))qSqs=qSqs.map(x=>x===from?to:x);
  return ch}
function seatSync(raw){if(!SQ||SQ.date!==R.date)return false;
  if(raw)SQ.seated=raw.filter(x=>x&&x.table&&x.in).map(x=>({id:seatId(x),table:x.table,guests:+x.guests||0,in:x.in,time:x.in,out:'',total:0,cur:+x.cur||0,items:[],prov:true,date:R.date}));
  const taken=new Set();R.customers.forEach(c=>(c.sqIds||[]).forEach(id=>{if(!isSeat(id))taken.add(id)}));
  let ch=false;const ids=new Set();R.customers.forEach(c=>(c.sqIds||[]).forEach(id=>{if(isSeat(id))ids.add(id)}));
  Object.keys(R.memos||{}).forEach(id=>{if(isSeat(id))ids.add(id)});seatList().forEach(p=>ids.add(p.id));
  ids.forEach(id=>{const p=seatList().find(x=>x.id===id)||seatOfId(id),o=seatPaid(p,taken);if(!o)return;taken.add(o.id);
    if(seatMove(id,o.id,o.in||o.time))ch=true;if(SQ.seated)SQ.seated=SQ.seated.filter(x=>x.id!==id)});
  seatFind();if(ch){save();renderCustomers()}return ch}
{const _fs=fetchSquare;fetchSquare=async function(){const r=await _fs.apply(this,arguments);
  try{const sp=seatP;seatP=null;const j=sp?await sp:null;
    if(j&&SQ&&SQ.date===R.date&&j.date===R.date){seatSync(j.list);csvSave(R.date,SQ);if(!$('deep').classList.contains('on'))renderSlips()}}catch(e){}
  return r}}
// 未記録の伝票に、会計前の伝票も並べる
let seatHide=false; // 送る前の「未記録の会計が○件」には、会計前の卓は数えない
{const _ck=check;check=function(){seatHide=true;try{return _ck.apply(this,arguments)}finally{seatHide=false}}}
{const _rk=renderChk;renderChk=function(){seatHide=true;try{return _rk.apply(this,arguments)}finally{seatHide=false}}}
{const _ua=unassigned;unassigned=function(){const a=_ua.apply(this,arguments);if(!SQ||seatHide)return a;seatFind();const ps=seatList();if(!ps.length)return a;
  const c=editId!=null?R.customers.find(x=>x.id===editId):null,mine=new Set((c&&c.sqIds)||[]),used=new Set();
  R.customers.forEach(x=>{if(x!==c)(x.sqIds||[]).forEach(id=>used.add(id))});
  return a.concat(ps.filter(p=>!used.has(p.id)||mine.has(p.id))).sort((x,y)=>bizT(y.time).localeCompare(bizT(x.time)))}}
// 札の見た目：「会計前」・卓・人数・入店の時刻
{const _rs=renderSlips;renderSlips=function(){_rs.apply(this,arguments);const L=$('slipList');if(!L||!SQ||editId)return;const list=unassigned();
  [...L.querySelectorAll('.slip')].forEach((b,i)=>{const o=list[i];if(!o||!o.prov)return;b.classList.add('prov');
    b.innerHTML=`<span class="t">${esc(o.in)}<small>入店</small></span><span class="m"><b>${esc(o.table)}・${o.guests?o.guests+'名':'人数？'}</b><small>${o.cur?'いま ¥'+o.cur.toLocaleString()+'（会計前）':'まだ会計していません'}</small></span><span class="y"><em class="prov-tag">会計前</em><i>記録 ›</i></span>`});
  const n=list.filter(o=>o.prov).length;if(n&&$('slipCnt'))$('slipCnt').textContent+=`・会計前 ${n}卓`}}
// 記録した組の札にも「会計前」と出す（会計が済むと自動で消える）。札は来店の新しい順に並んでいる
{const _rc=renderCustomers;renderCustomers=function(){const r=_rc.apply(this,arguments);
  try{const box=$('custList'),cards=box?[...box.children].filter(d=>d.classList.contains('cust')):[];
    if(cards.length&&cards.length===R.customers.length){const rows=R.customers.map((c,i)=>({c,i})).sort((a,b)=>bizT(b.c.time||'').localeCompare(bizT(a.c.time||''))||a.i-b.i);
      cards.forEach((d,k)=>{const c=rows[k].c;if(!(c.sqIds||[]).some(isSeat)||d.querySelector('.prov-tag'))return;
        const t=document.createElement('em');t.className='prov-tag';const p=seatList().find(x=>(c.sqIds||[]).includes(x.id));t.textContent=p&&p.cur?'会計前 ¥'+p.cur.toLocaleString():'会計前';const b=d.querySelector('.tx b')||d;b.appendChild(t)})}}catch(e){}
  return r}}
{const _od=openDeep;openDeep=function(){seatFind();return _od.apply(this,arguments)}}
// 開いたとき（前に読んだ分）にも付け替えを確かめる
setTimeout(()=>{try{seatSync(null)}catch(e){}},1200);
