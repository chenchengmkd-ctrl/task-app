
/* ===== リピーター：何回目・どのくらいぶり（12/18） =====
   ・1組を入れる画面で「リピーター」を選ぶと、「何回目？」「どのくらいぶり？」の欄が出る（任意）
   ・常連さんを選んだときは、アプリの記録から自動で入る（違えば押して直す）
     何回目 ＝ アプリを使う前の来店回数（常連さんごとに持つ・r.base）＋ アプリに記録した来店 ＋ 今回
     回数を直して記録すると、その常連さんの「アプリを使う前の来店回数」も合わせて直る（次からは自動で数が進む）
   ・記録：c.repN（数・0＝未記入）、c.repGap（「1か月ぶり」など）。記録した組を開けば、あとから足せる・直せる
   ・日報の行に「3回目・1か月ぶり」と出す（新規とリピーターが混ざる組は「リピーター3回目・1か月ぶり」） */
let dRepN=0,dRepGap='',dRepHand=false; // dRepHand：人が押して決めた（自動で上書きしない）
const REP_GAPS=['数日ぶり','1週間ぶり','2週間ぶり','1か月ぶり','2〜3か月ぶり','半年ぶり','1年ぶり','1年以上ぶり'];
const repBase=r=>Math.max(0,+(r&&r.base)||0);
function gapLabel(d){if(!(d>0))return '';if(d===1)return '2日連続';if(d<=5)return d+'日ぶり';if(d<=10)return '1週間ぶり';if(d<=17)return '2週間ぶり';if(d<=24)return '3週間ぶり';
  if(d<=45)return '1か月ぶり';if(d<=150)return Math.round(d/30)+'か月ぶり';if(d<=210)return '半年ぶり';if(d<=320)return Math.round(d/30)+'か月ぶり';if(d<=540)return '1年ぶり';return Math.round(d/365)+'年ぶり'}
// 常連さんの「何回目・どのくらいぶり」を、アプリの記録から数える。c：その来店の組（新しく入れているときは null）
function repCalc(regId,c){const r=regId&&regById(regId);if(!r)return {n:0,gap:'',rec:0};
  const vs=regVisits(regId);let i=c?vs.findIndex(v=>v.c===c):-1;if(c&&i<0)i=vs.findIndex(v=>v.date===R.date&&v.c.id===c.id);
  const date=i>=0?vs[i].date:R.date,p=(i>=0?vs.slice(i+1):vs).filter(v=>v.date<=date),n=repBase(r)+p.length+1;
  const last=p[0]&&p[0].date===date?null:p.find(v=>v.date<date),days=last?Math.round((new Date(date+'T00:00:00')-new Date(last.date+'T00:00:00'))/864e5):0;
  return {n:n>=2?n:0,gap:gapLabel(days),rec:p.length}}
const repEditC=()=>editId!=null?R.customers.find(x=>x.id===editId)||null:null;
function repAuto(regId){return repCalc(regId,repEditC())}
// 日報に出す中身。自動（repA）の組は、そのつど数え直す → 常連のページで回数を直すと、日報も変わる
function repInfo(c){if(c._rep)return c._rep;
  if(c.repA&&c.regId){const a=repCalc(c.regId,c);return {n:a.n||(+c.repN>=2?+c.repN:0),gap:c.repGap||a.gap||''}}
  return {n:+c.repN>=2?+c.repN:0,gap:c.repGap||''}}
const repText=c=>{const x=repInfo(c);return [x.n>=2?x.n+'回目':'',x.gap||''].filter(Boolean).join('・')};
const hasRep=()=>dFirst==='rep'||(dFirst==='mix'&&dMix.some(x=>x.t==='rep'));
// 常連さんの回数に、アプリを使う前の分を足す
{const _rs=regStats;regStats=function(id){const s=_rs.apply(this,arguments),r=regById(id);s.rec=s.count;s.base=repBase(r);s.count+=s.base;return s}}
// 欄を足す（常連さんの情報の下）。常連さんを選んであれば自動で入り、1行で出す（「直す」で開く）
(()=>{const a=$('nvRegInfo')||$('nvFirst');if(!a)return;const d=document.createElement('div');d.id='nvRep';d.className='rep-box';d.style.display='none';
  d.innerHTML='<div class="rep-line" id="repLine" style="display:none"><span class="rep-k">🔁</span><b id="repVal"></b><small id="repHow"></small><button type="button" class="rep-fix" id="repFix">直す</button></div><small class="rep-note" id="repNote" style="display:none"></small>'+
    '<div id="repNBlk"><div class="q-label">何回目？<small class="opt-t">任意</small></div><div class="scroll-row" id="repNRow"></div><div class="step rep-step" id="repNStep" style="display:none"></div></div>'+
    '<div id="repGBlk"><div class="q-label">どのくらいぶり？<small class="opt-t">任意</small></div><div class="scroll-row" id="repGRow"></div></div>';
  a.after(d);const m=$('nvMixRows');if(m&&m.parentNode===d.parentNode&&(m.compareDocumentPosition(d)&Node.DOCUMENT_POSITION_PRECEDING))m.after(d)})();
let repLastReg=null,repOpen=false;
function drawRep(){const box=$('nvRep');if(!box)return;const on=LAYOUT()==='new'&&hasRep();box.style.display=on?'':'none';if(!on){repLastReg=null;return}
  const reg=qReg&&regById(qReg)?qReg:null,au=repAuto(reg);
  // 常連さんを選んだ（変えた）とき：自動で入れる（メモや手で先に入れてあれば、そのまま）
  if(qReg!==repLastReg){if(reg&&(!dRepHand||repLastReg)){dRepN=au.n;dRepGap=au.gap;dRepHand=false}repOpen=false;repLastReg=qReg}
  const val=[dRepN>=2?dRepN+'回目':'',dRepGap].filter(Boolean).join('・'),same=dRepN===au.n&&dRepGap===au.gap;
  const none=!!reg&&!au.n&&!au.gap; // この常連さんの記録がまだ無い（初めて選んだ）→ 1度だけ押して入れてもらう
  $('repLine').style.display=reg&&!none?'':'none';
  if(reg){$('repVal').textContent=val||'まだ分かりません';$('repHow').textContent=!val?'':same?'自動':'直した';$('repFix').textContent=repOpen?'閉じる':val?'直す':'入れる';
    $('repFix').onclick=()=>{repOpen=!repOpen;drawRep()}}
  // 回数を1度も確かめていない常連さん：アプリを使う前の来店が入っていないかもしれない
  const nt=$('repNote'),unsure=reg&&regById(reg).base==null&&same&&au.n>0;nt.style.display=unsure?'':'none';
  if(unsure)nt.textContent='回数はアプリの記録から数えています。前から来ている方は「直す」か、常連のページで合わせると、次からは自動で増えます';
  $('repNBlk').style.display=!reg||none||repOpen?'':'none';$('repGBlk').style.display=!reg||none||repOpen?'':'none';
  const N=$('repNRow');N.innerHTML='';
  [2,3,4,5].forEach(n=>{const b=document.createElement('button');b.className='chip'+(dRepN===n?' on':'');b.textContent=n+'回目';b.onclick=()=>{dRepN=dRepN===n?0:n;dRepHand=true;drawRep()};N.appendChild(b)});
  const m=document.createElement('button');m.className='chip'+(dRepN>=6?' on':'');m.textContent=dRepN>=6?dRepN+'回目':'6回目以上';m.onclick=()=>{dRepN=dRepN>=6?0:6;dRepHand=true;drawRep()};N.appendChild(m);
  const S=$('repNStep');S.style.display=dRepN>=6?'':'none';if(dRepN>=6)stepper(S,()=>dRepN,v=>{dRepN=Math.max(6,v);dRepHand=true;drawRep()},6);
  const G=$('repGRow');G.innerHTML='';const gs=REP_GAPS.slice();if(dRepGap&&!gs.includes(dRepGap))gs.unshift(dRepGap);
  gs.forEach(t=>{const b=document.createElement('button');b.className='chip'+(dRepGap===t?' on':'');b.textContent=t;b.onclick=()=>{dRepGap=dRepGap===t?'':t;dRepHand=true;drawRep()};G.appendChild(b)});
  const w=document.createElement('button');w.className='chip add';w.textContent='＋書く';w.onclick=()=>{const v=(prompt('どのくらいぶり？（例：3年ぶり・先週も来店）',dRepGap&&!REP_GAPS.includes(dRepGap)?dRepGap:'')||'').trim();if(v){dRepGap=v.slice(0,20);dRepHand=true;drawRep()}};G.appendChild(w)}
{const _dn=drawNew;drawNew=function(){_dn.apply(this,arguments);drawRep()}}
{const _dm=drawMix;drawMix=function(){_dm.apply(this,arguments);drawRep()}}
// 開くとき
{const _od=openDeep;openDeep=function(orderId,custId){const c=custId!=null?R.customers.find(x=>x.id===custId):null,x=c?repInfo(c):{n:0,gap:''};
  dRepN=x.n;dRepGap=x.gap;dRepHand=!!(c&&!c.repA&&(c.repN||c.repGap));repLastReg=c&&(c.repA||dRepHand)?c.regId||null:null;repOpen=false;
  const r=_od.apply(this,arguments);drawRep();return r}}
// 記録するとき
{const _dr=doRecord;doRecord=function(){const eid=editId,on=hasRep(),n=on?dRepN:0,gap=on?dRepGap:'',reg=on?qReg:null,hand=dRepHand;
  const r=_dr.apply(this,arguments);const c=eid!=null?R.customers.find(x=>x.id===eid):R.customers[0];
  if(c){delete c._rep;c.repA=0;c.repN=n;c.repGap=gap;
    if(reg&&c.regId===reg&&regById(reg)){
      // 回数を直したら、常連さんの「アプリを使う前の来店回数」も合わせる（次からはそこから自動で増える）
      if(n>=2){const a=regs(),x=a.find(y=>y.id===reg),b=Math.max(0,n-repCalc(reg,c).rec-1);if(x&&(repBase(x)!==b||(x.base==null&&hand))){x.base=b;saveRegs(a)}}
      // 自動と同じなら、数字は持たずにそのつど数える（常連のページで直すと日報も変わる）
      const a=repCalc(reg,c);if(a.n===n&&!(a.gap&&!gap)){c.repA=1;c.repN=0;c.repGap=gap!==a.gap?gap:''}}
    save();renderCustomers()}
  return r}}
// 「日報ではこう出ます」にも出す
{const _sc=sheetCust;sheetCust=function(){const c=_sc.apply(this,arguments);if(c){c.repA=0;c.repN=0;c.repGap='';c._rep=hasRep()?{n:dRepN,gap:dRepGap}:{n:0,gap:''}}return c}}
// 日報の行
{const _rl=repLine;repLine=function(c,src){const out=_rl.apply(this,arguments),t=repText(c);if(!t||!out||!out.length)return out;
  const ks=Object.keys(c.srcs||(c.src?{[c.src]:1}:{}));if(!ks.includes('リピーター'))return out;
  const w=(ks.length>1?'リピーター':'')+t,l=out[0],i=l.indexOf('｜内訳：');
  if(repStyle()==='short'){ // 名前・人数のすぐ後ろに入れる
    const body=i>=0?l.slice(0,i):l,tail=i>=0?l.slice(i):'',ps=body.split('／'),rg=c.regId&&regById(c.regId);
    let at=ps.findIndex(p=>/\d+名/.test(p));if(at<0)at=ps.length-1;
    const j=ks.length>1?ps.findIndex(p=>/リピーター\d/.test(p)):-1;
    if(j>=0)ps[j]+='（'+t+'）';else ps.splice(at+1,0,w); // 混ざる組は「紹介1＋リピーター1（4回目・半年ぶり）」
    out[0]=ps.join('／')+tail}
  else out[0]=i>=0?l.slice(0,i)+'／'+w+l.slice(i):l+'／'+w;
  return out}}
// 常連のページ：アプリを使う前の来店回数を入れられる
{const _rr=renderRegs;renderRegs=function(){_rr.apply(this,arguments);
  const ed=document.querySelector('#regList .cust.open .ed');if(!ed||typeof regOpen==='undefined'||!regOpen)return;const r=regById(regOpen);if(!r)return;
  const s=regStats(r.id),d=document.createElement('div');d.className='reg-base';
  d.innerHTML=`<label class="t">アプリを使う前の来店回数<small class="opt-t">分かる範囲で。合計の「○回目」に足されます</small></label><div class="row"><div class="step" id="regBaseN"></div><span class="hint" id="regBaseT"></span></div>`;
  const h=[...ed.querySelectorAll('.hint')].find(x=>/^来店\d+回/.test(x.textContent));if(h)h.before(d);else ed.appendChild(d);
  const txt=()=>{const z=regStats(r.id);$('regBaseT').textContent=`合計 ${z.count}回（アプリの記録 ${z.rec}回＋その前 ${z.base}回）`;if(h)h.textContent=`来店${z.count}回${z.last?'・前回 '+md(z.last):''}`};
  stepper($('regBaseN'),()=>repBase(regById(r.id)),v=>{const a=regs(),x=a.find(y=>y.id===r.id);if(x){x.base=Math.max(0,v);saveRegs(a)}txt();
    const tag=document.querySelector('#regList .cust.open .reg-tag');if(tag)tag.textContent=regStats(r.id).count+'回'},0);txt()}}
