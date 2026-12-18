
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
// この常連さんの、いま入れている組より前の来店（アプリの記録）
function repPrior(regId){return regVisits(regId).filter(v=>!(editId!=null&&v.date===R.date&&v.c.id===editId)&&v.date<=R.date)}
function repAuto(regId){const r=regId&&regById(regId);if(!r)return {n:0,gap:'',rec:0,sure:false};const p=repPrior(regId),n=repBase(r)+p.length+1,sure=r.base!=null; // sure：回数を1度でも確かめた常連さん
  const last=p.find(v=>v.date<R.date),days=last?Math.round((new Date(R.date+'T00:00:00')-new Date(last.date+'T00:00:00'))/864e5):0;
  return {n:n>=2?n:0,gap:gapLabel(days),rec:p.length,sure}}
const repText=c=>[+c.repN>=2?c.repN+'回目':'',c.repGap||''].filter(Boolean).join('・');
const hasRep=()=>dFirst==='rep'||(dFirst==='mix'&&dMix.some(x=>x.t==='rep'));
// 常連さんの回数に、アプリを使う前の分を足す
{const _rs=regStats;regStats=function(id){const s=_rs.apply(this,arguments),r=regById(id);s.rec=s.count;s.base=repBase(r);s.count+=s.base;return s}}
// 欄を足す（常連さんの情報の下）
(()=>{const a=$('nvRegInfo')||$('nvFirst');if(!a)return;const d=document.createElement('div');d.id='nvRep';d.className='rep-box';d.style.display='none';
  d.innerHTML='<div class="q-label">何回目？<small class="opt-t">任意</small><small class="rep-auto" id="repAutoN"></small></div><div class="scroll-row" id="repNRow"></div><div class="step rep-step" id="repNStep" style="display:none"></div>'+
    '<div class="q-label" style="margin-top:10px">どのくらいぶり？<small class="opt-t">任意</small><small class="rep-auto" id="repAutoG"></small></div><div class="scroll-row" id="repGRow"></div>';
  a.after(d);const m=$('nvMixRows');if(m&&m.parentNode===d.parentNode&&(m.compareDocumentPosition(d)&Node.DOCUMENT_POSITION_PRECEDING))m.after(d)})();
let repLastReg=null;
function drawRep(){const box=$('nvRep');if(!box)return;const on=LAYOUT()==='new'&&hasRep();box.style.display=on?'':'none';if(!on){repLastReg=null;return}
  const au=repAuto(qReg);
  // 常連さんを選んだ（変えた）とき：人が押していなければ自動で入れる
  if(qReg!==repLastReg){if(qReg&&!dRepHand){if(au.n&&au.sure)dRepN=au.n;if(au.gap)dRepGap=au.gap}repLastReg=qReg}
  // 回数をまだ確かめていない常連さんは、自動では入れずに「アプリの記録では○回目」と出すだけ（アプリを使う前の来店が分からないため）
  $('repAutoN').textContent=!qReg||!au.n?'':dRepN===au.n?(au.sure?'アプリの記録から（違えば押して直す）':''):!dRepN&&!au.sure?`アプリの記録では${au.n}回目（その前の来店があれば足して押す）`:'';$('repAutoG').textContent=qReg&&au.gap&&dRepGap===au.gap?'前回の記録から':'';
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
{const _od=openDeep;openDeep=function(orderId,custId){const c=custId!=null?R.customers.find(x=>x.id===custId):null;
  dRepN=c?+c.repN||0:0;dRepGap=c?c.repGap||'':'';dRepHand=!!(c&&(c.repN||c.repGap));repLastReg=c&&dRepHand?c.regId||null:null;
  const r=_od.apply(this,arguments);drawRep();return r}}
// 記録するとき
{const _dr=doRecord;doRecord=function(){const eid=editId,on=hasRep(),v={repN:on?dRepN:0,repGap:on?dRepGap:''},reg=on?qReg:null,rec=reg?repAuto(reg).rec:0;
  const r=_dr.apply(this,arguments);const c=eid!=null?R.customers.find(x=>x.id===eid):R.customers[0];
  if(c){Object.assign(c,v);
    // 回数を直したら、常連さんの「アプリを使う前の来店回数」も合わせる
    if(reg&&c.regId===reg&&v.repN>=2){const a=regs(),x=a.find(y=>y.id===reg),b=Math.max(0,v.repN-rec-1);if(x&&(x.base==null||repBase(x)!==b)){x.base=b;saveRegs(a)}}
    save();renderCustomers()}
  return r}}
// 「日報ではこう出ます」にも出す
{const _sc=sheetCust;sheetCust=function(){const c=_sc.apply(this,arguments);if(c&&hasRep()){c.repN=dRepN;c.repGap=dRepGap}else if(c){c.repN=0;c.repGap=''}return c}}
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
