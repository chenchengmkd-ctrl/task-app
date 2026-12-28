/* ===== 同じ端末で日報を2つ開いていても、古い画面が新しい記録を消さないようにする（2026-12-29） =====
   起きること：同じ端末（同じ保存場所）で日報のページを2つ開いていると、前から開いたままの画面は、もう片方で入れた組を知らない。
   その画面で1組記録すると、画面が持っている古い中身でその日を丸ごと上書きし、「ほかの組は消した」と同期されて、全部の端末から消える。
   直し方：この画面が最後に保存場所とそろえた「その日の中身」を覚えておく（tgBase。読み込んだとき・保存したときだけ取り直す）。
   ・保存の前に、保存場所のその日の中身が tgBase と違えば（＝別の画面が書いた）、tgBase と見比べて、変えた所どうしを合わせてから保存する（smMerge）。
     同じ所を両方で変えたときは、いま操作している画面の方を使う。「取り消す」用の控えにも同じ変更を入れる（取り消したときに、別の画面の組が消えないように）
   ・画面に戻ったとき・別の画面が書いたとき・組を入れるシートを開くときは、保存場所から読み直す（入力中は待つ）。
   ・保存場所にその日があるのに、古い控えで開こうとしたとき（履歴の「開く」など）は、保存場所の方を開く */
const TG_K='nippov2_all';
let tgRec=false,tgBase=null,tgDate='',tgSeen=null,tgBusy=false,tgDraw=false;
let tgEdit=null,tgTaken=null,tgJoined=false; /* 直している組の控え／いま選んでいる伝票を別の画面が記録した組／1組にまとめた印 */
const tgRaw=()=>{try{return localStorage.getItem(TG_K)}catch(e){return null}};
const tgDay=(raw,d)=>{try{const a=JSON.parse(raw||'{}');const r=(a&&a[d])||null;if(r)migrateReport(r);return r}catch(e){return null}}; /* 前の形・前の名前で保存された日も、読みかえてから比べる */
const tgSame=(a,b)=>a&&b?sameRep(a,b):!a&&!b;
const tgCopy=o=>o?JSON.parse(JSON.stringify(o)):o;
function tgMark(){tgSeen=tgRaw();tgDate=(R&&R.date)||'';tgBase=tgDay(tgSeen,tgDate)}
const tgTyping=()=>{try{const d=$('deep');return !!(d&&d.classList.contains('on'))||(typeof busyNow==='function'&&busyNow())}catch(e){return false}};
/* mine に、別の画面の変更（base → disk）を入れたものを返す。組の順番は mine のまま、増えた組は後ろ（先頭は「今記録した組」のまま） */
function tgMerge(base,mine,disk){const m=smMerge(base||{},mine,Object.assign({},disk,{_u:0})),by=new Map(m.customers.map(c=>[c.id,c])),out=[];
  (mine.customers||[]).forEach(c=>{if(by.has(c.id)){out.push(by.get(c.id));by.delete(c.id)}});by.forEach(c=>out.push(tgCopy(c)));
  m.customers=out;m._u=mine._u;return m}
/* 別の画面の変更を、この画面の R（と取り消し用の控え）に入れる。R は入れ物を変えずに中身だけ入れかえる（使っている途中の所があるため） */
function tgPull(){const raw=tgRaw();if(raw===tgSeen||!R||!R.date)return false;
  const same=tgDate===R.date,disk=tgDay(raw,R.date),base=same?tgBase:null;
  if(!disk||tgSame(base,disk)||tgSame(R,disk))return false;
  const m=tgMerge(base,R,disk);
  try{if(editId!=null){const at=R.customers.findIndex(c=>c.id===editId);if(at>=0)tgEdit={at,c:tgCopy(R.customers[at])}}
    else if(qSqs.length){const had=new Set(R.customers.map(c=>c.id)),t=m.customers.find(c=>!had.has(c.id)&&(c.sqIds||[]).some(id=>qSqs.includes(id)));if(t)tgTaken=t.id}}catch(e){}
  [UNDO,REDO].forEach(q=>q.forEach(e=>{try{const o=JSON.parse(e.r);if(o.date===R.date)e.r=JSON.stringify(tgMerge(base,o,disk))}catch(x){}}));
  Object.keys(R).forEach(k=>{if(!(k in m))delete R[k]});Object.assign(R,m);tgDraw=true;
  /* 文字の欄は、すぐ新しい文にする（出し直す前に続けて打つと、欄に残った古い文で上書きしてしまうため）。いま打っている欄はそのまま */
  TEXT.forEach(f=>{const e=$(f);if(e&&e!==document.activeElement&&e.value!==(R[f]||''))e.value=R[f]||''});
  try{subRefresh()}catch(e){}return true}
/* 画面を出し直す（入力中は待つ） */
let tgPT=null;
function tgPaint(){if(!tgDraw)return;if(tgTyping()){clearTimeout(tgPT);tgPT=setTimeout(tgPaint,300);return}tgDraw=false;try{renderAll()}catch(e){}try{if(page==='hist')renderHist()}catch(e){}}
/* 別の画面が書いていたら読み直す。読み直したら true */
function tgCheck(){if(tgBusy||!R||!R.date||tgTyping())return false;tgPaint();
  const raw=tgRaw();if(raw===tgSeen||tgDate!==R.date)return false;
  const disk=tgDay(raw,R.date);
  if(tgSame(tgBase,disk)){tgSeen=raw;try{if(page==='hist')renderHist()}catch(e){}return false} /* この日は変わっていない（ほかの日だけ） */
  if(disk&&!tgSame(tgBase,R)){save();tgPaint();return true} /* この画面にも、まだ保存していない変更がある：合わせて保存する */
  tgBusy=true;try{if(typeof onRemote==='function')onRemote([R.date],false);toast('別の画面で入れた内容を取り込みました')}catch(e){}finally{tgBusy=false}
  tgMark();return true}
{const _ld=load;load=function(o){const raw=tgRaw(),d=o&&o.date,disk=d?tgDay(raw,d):null;
  let use=disk&&!tgSame(disk,o)?disk:o;
  /* この画面に、保存できていない変更があるとき（保存に失敗した直後に同期が届いた、など）は、捨てずに合わせて開く */
  try{if(disk&&R&&R.date===d&&tgDate===d&&tgBase&&!tgSame(tgBase,R))use=tgMerge(tgBase,tgCopy(R),disk)}catch(e){}
  tgSeen=raw;tgDate=d||'';tgBase=disk;
  const r=_ld.call(this,use);tgMark();return r}}
{const _sv=save;save=function(auto){
  if(tgBusy)return; /* 別の画面の中身を読み直している間は書かない（2つの画面が、読み直しと保存をくり返さないように） */
  try{if(auto&&R&&R.date&&tgDate===R.date&&tgBase&&!tgDay(tgRaw(),R.date)){setTimeout(tgCheck,0);return}}catch(e){} /* 別の画面でこの日を削除した：自動の保存では生き返らせない */
  if(!tgRec)try{tgPull()}catch(e){} /* 1組を記録している途中は合わせない（組の位置がずれると、別の組を置きかえてしまうため。記録の前に合わせてある） */
  const r=_sv.apply(this,arguments);try{tgMark()}catch(e){}if(tgDraw)setTimeout(tgPaint,0);return r}}
/* 1組の記録：先に別の画面の変更を合わせてから記録する */
const tgHas=(c,ids)=>(c.sqIds||[]).some(id=>ids.includes(id));
{const _dr=doRecord;doRecord=function(){if(tgRec)return _dr.apply(this,arguments);
  let dup=null,had=null;
  try{tgPull();
    if(editId!=null){
      /* 直している組を別の画面が消していた：いま直している方を、元の位置に残す */
      if(tgEdit&&tgEdit.c.id===editId&&!R.customers.some(c=>c.id===editId))R.customers.splice(Math.min(tgEdit.at,R.customers.length),0,tgEdit.c);
      /* 足そうとした伝票を、別の画面がほかの組で記録していた：2組に入らないように外す */
      const me=R.customers.find(c=>c.id===editId),cut=qSqs.filter(id=>!(me&&tgHas(me,[id]))&&R.customers.some(c=>c!==me&&tgHas(c,[id])));
      if(cut.length){qSqs=qSqs.filter(id=>!cut.includes(id));setTimeout(()=>toast('選んだ伝票は別の画面で記録されていたので、この組からは外しました'),600)}}
    else{dup=R.customers.find(c=>tgHas(c,qSqs))||(!qSqs.length&&!qNone&&tgTaken!=null&&R.customers.find(c=>c.id===tgTaken))||null}
    had=new Set(R.customers.map(c=>c.id))}catch(e){}
  tgTaken=null;tgRec=true;let r;try{r=_dr.apply(this,arguments)}finally{tgRec=false}
  try{if(dup){const n=R.customers.find(c=>!had.has(c.id)),c=R.customers.find(c=>c.id===dup.id);
    if(n&&c){tgJoin(c,n);R.customers=R.customers.filter(x=>x!==n);tgJoined=true;save();renderCustomers();renderSales();
      setTimeout(()=>toast('この伝票は別の画面でも記録されていたので、1組にまとめました。内容を確かめてください'),600)}}}catch(e){}
  return r}}
/* 同じ伝票の組が2つできたとき：先に記録された組（c）の内容は変えずに、空いている所だけ、後の記録（n）で足す。言葉は両方残す */
function tgEmpty(v){return v==null||v===''||v===0||v===false||(typeof v==='object'&&Object.values(v).every(tgEmpty))}
function tgJoin(c,n){
  const words=(a,b)=>{a=(a||'').trim();b=(b||'').trim();return !b||a.includes(b)?a:!a||b.includes(a)?b:a+(/[。！？」]$/.test(a)?'':'。')+b};
  /* 伝票が一部だけ重なっていたとき：両方の伝票を持たせて、金額と品目を数え直す（別の組が持っている伝票は足さない。片方だけが無償のご招待のときも足さない：売上から外す金額が変わるため。足さなかった伝票は「まだの伝票」に残る） */
  const all=[...new Set((c.sqIds||[]).concat(n.sqIds||[]))],ids=all.filter(id=>(c.sqIds||[]).includes(id)||!!c.free===!!n.free&&!R.customers.some(x=>x!==c&&x!==n&&tgHas(x,[id])));
  if(ids.length>(c.sqIds||[]).length){const os=ids.map(id=>SQ&&SQ.orders.find(o=>o.id===id)).filter(Boolean);
    if(ids.length===all.length&&all.length===(n.sqIds||[]).length&&!c.srcs)c.n=n.n; /* 後の記録が、増えた伝票の分まで数えている */
    c.sqIds=ids;
    if(os.length===ids.length){const m={};os.forEach(o=>(o.items||[]).forEach(i=>{const k=itemNm(i.name);if(k)m[k]=(m[k]||0)+(+i.qty||1)}));
      c.items=Object.entries(m);c.total=os.reduce((a,o)=>a+(+o.total||0),0)}}
  const skip=['id','v','src','srcs','first','n','time','tFix','sqIds','items','total','q','comment','label','free','paid','ord'];
  /* 人数や、新規・リピーターが違うときは、人数にかかわる所を混ぜない（1名の組に5名分の内訳が付かないように） */
  if(+c.n!==+n.n)skip.push('sex','age','kids','members','country','countries','revAsk','revAskN','revGot','revGotN','revNo');
  if(+c.n!==+n.n||c.first!==n.first)Object.keys(n).forEach(k=>{if(/^rep/.test(k))skip.push(k)});
  const noC=tgEmpty(c.countries)&&!c.country,noW=!c.with&&!c.purpose,noA=!c.revAsk&&!c.revNo;
  if(!noC)skip.push('countries','country');if(!noW)skip.push('with','withSub','wSub','purpose','purposeSub','rel','relSub','dohan');if(!noA)skip.push('revAsk','revAskN','revNo');
  if(c.first!==n.first)skip.push('regId');
  Object.keys(n).forEach(k=>{if(!skip.includes(k)&&tgEmpty(c[k])&&!tgEmpty(n[k]))c[k]=n[k]});
  if(n.tFix&&!c.tFix){c.time=n.time;c.tFix=true}
  c.comment=words(c.comment,n.comment);if(!c.label)c.label=n.label||'';
  if(c.q||n.q){const a=c.q||{},b=n.q||{},who=!tgEmpty([a.qWho,a.qWhoText]);
    c.q=Object.assign({},a,{qWho:who?a.qWho:b.qWho||[],qWhoText:who?a.qWhoText:b.qWhoText||'',qReact:[],qReactText:c.comment})}
  /* 後の記録に結んだ予約は、先の組に付けかえる（先の組にもう予約があれば、外すだけ） */
  const rv=Object.values(R.rsvs||{}),own=rv.some(v=>v&&v.cid===c.id);rv.forEach(v=>{if(v&&v.cid===n.id){if(own)delete v.cid;else v.cid=c.id}})}
{const _od=openDeep;openDeep=function(orderId,custId){
  try{tgCheck()}catch(e){}tgTaken=null;tgJoined=false;tgEdit=null;
  if(custId!=null&&!R.customers.some(c=>c.id===custId)){toast('この組は、別の画面で消されています');try{renderCustomers()}catch(e){}return}
  /* 古い画面のカードから、もう記録された伝票を開いた：その組を開く（2回押すだけの記録のときは、記録のときに1組にまとめる） */
  let a=arguments;
  if(custId==null&&orderId){const c=R.customers.find(c=>tgHas(c,[orderId]));
    if(c){if(window.__quick)tgTaken=c.id;else{custId=c.id;a=[null,c.id];setTimeout(()=>toast('この伝票は、別の画面でもう記録されています。その組を開きました'),300)}}}
  if(custId!=null){const at=R.customers.findIndex(c=>c.id===custId);tgEdit={at,c:tgCopy(R.customers[at])}}
  return _od.apply(this,a)}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)try{tgCheck()}catch(e){}});
['pageshow','focus'].forEach(t=>window.addEventListener(t,()=>{try{tgCheck()}catch(e){}}));
/* 別の画面は、1組の記録で続けて何度も書く。書いている途中に割りこんで同時に書くと片方が消えるので、書き終わって落ち着いてから見る */
let tgST=null;window.addEventListener('storage',e=>{if(!e||e.key!==TG_K)return;clearTimeout(tgST);tgST=setTimeout(()=>{tgST=null;try{tgCheck()}catch(x){}},900)});
setInterval(()=>{if(!document.hidden&&!tgST)try{tgCheck()}catch(e){}},5000);
try{tgMark()}catch(e){}
