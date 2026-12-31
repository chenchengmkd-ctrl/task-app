/* ---------- 無償のご招待（インフルエンサー）：売上に入れない（2026-12-20） ----------
   きっかけが「インフルエンサー」の組に「無償のご招待（売上に入れない）」のボタン。押して記録すると c.free=true。
   その組のレジの伝票（c.sqIds）の金額を、本日売上・累計売上・時間帯ごとの売上から引く。客数・組数はそのまま数える。
   引いた金額は R.freeAmt に持ち、今月の累計（レジの月の合計）からは、今月の日報の R.freeAmt を足した分を引く。
   レジ金・現金の計算は変えない */
var dFree=false,dPaid=null; // dPaid：一部だけお支払いのとき、いただいた金額（円）。null なら全部無償
const FREE_SRC='インフルエンサー';
function freeIds(){const s=new Set();R.customers.forEach(c=>{if(c.free)(c.sqIds||[]).forEach(id=>s.add(id))});return s}
const freeSq=()=>SQ&&SQ.date===R.date?SQ:(typeof csvStore==='function'?csvStore()[R.date]:null);
// レジの伝票を、ご招待の分を引いた金額にする（全部無償は0円、一部お支払いはいただいた金額まで）
function freeOrders(os){if(!os)return os;const by={};R.customers.forEach(c=>{if(c.free)(c.sqIds||[]).forEach(id=>{by[id]=c})});if(!Object.keys(by).length)return os;
  const left=new Map();
  return os.map(o=>{const c=by[o.id];if(!c)return o;if(c.paid==null)return Object.assign({},o,{total:0});
    if(!left.has(c))left.set(c,Math.max(0,+c.paid||0));const t=Math.min(+o.total||0,left.get(c));left.set(c,left.get(c)-t);return Object.assign({},o,{total:t})})}
function freeAmt(){const os=(freeSq()||{}).orders;if(!os||!freeIds().size)return 0;const a=freeOrders(os);return os.reduce((s,o,i)=>s+(+o.total||0)-(+a[i].total||0),0)}
function freeMonth(){const m=R.date.slice(0,7),a=allReports();let s=freeAmt();
  Object.keys(a).forEach(d=>{if(d.slice(0,7)===m&&d<R.date)s+=+a[d].freeAmt||0});return s}
function applyFree(){const sq=SQ&&SQ.date===R.date?SQ:null;if(!sq)return;const f=freeAmt();if((+R.freeAmt||0)===f)return;
  // Uber Eats の分も足したまま（12/22）。12/31：この説明が行の途中にあって、後ろの処理（R.freeAmt を持つ・欄と累計を直す）が動いていなかったのを直した
  R.sales=String((+sq.total||0)-f+(typeof uberAmt==='function'?uberAmt():0));if(f)R.freeAmt=f;else delete R.freeAmt;if($('sales'))$('sales').value=R.sales;autoCum();
  if(typeof renderSales==='function')renderSales()}
{const _sv=save;save=function(){try{applyFree()}catch(e){}return _sv.apply(this,arguments)}}
// いま選んでいる伝票の金額（会計前は「現在」の金額）
function freeSlipTotal(){const os=(SQ&&SQ.orders||[]).concat(SQ&&SQ.seated||[]);let t=0,has=false;
  qSqs.forEach(id=>{const o=os.find(x=>x.id===id);if(o){const v=+o.total||+o.cur||0;if(v){t+=v;has=true}}});return has?t:null}
// インフルエンサーを押したとき、まず小さな画面で聞く（12/20）。見出しの右のボタンを押すと、もう一度開く
var freeHad=false,freeQuiet=false;
function freeAsk(){if($('freeAsk')||!(FREE_SRC in qSrcs))return;const n=qN||1,tot=freeSlipTotal();
  const w=document.createElement('div');w.id='freeAsk';w.className='free-ask';
  w.innerHTML=`<div class="fa-card" role="dialog" aria-label="ご招待か"><div class="fa-t">インフルエンサーのお客さま（${n}名）${tot?'・伝票 '+yen(tot):''}</div><div class="fa-q">ご招待ですか？</div>
    <button type="button" class="fa-opt" id="faYes"><b>無償のご招待</b><small>この組の金額は、全部売上に入れません</small></button>
    <button type="button" class="fa-opt" id="faPart"><b>一部だけお支払い</b><small>いただいた金額だけ売上に入れます</small></button>
    <div class="fa-pay" id="faPay" style="display:none"><label>いただいた金額</label><div class="fa-in"><span>¥</span><input id="faAmt" type="text" inputmode="numeric" pattern="[0-9]*" placeholder="例：5000"><button type="button" id="faOk">決定</button></div><div class="fa-hint" id="faHint"></div></div>
    <button type="button" class="fa-opt" id="faNo"><b>お支払いあり（ご招待ではない）</b><small>いつも通り、全部売上に入れます</small></button></div>`;
  document.body.appendChild(w);
  const done=(v,p)=>{dFree=v;dPaid=v&&p!=null?p:null;w.remove();drawFree()};
  const num=()=>{const v=$('faAmt').value.replace(/[^\d]/g,'');return v===''?null:+v};
  const hint=()=>{const v=num();$('faHint').textContent=v==null?(tot?'伝票は '+yen(tot)+'。いただいた分を入れてください':'いただいた分を入れてください'):(tot&&v>=tot?'伝票の金額以上です（ご招待ではない場合は下の「お支払いあり」）':'売上に入るのは '+yen(v)+(tot?'（'+yen(tot-v)+' は入れません）':''))};
  $('faYes').onclick=()=>done(true);$('faNo').onclick=()=>done(false);
  $('faPart').onclick=()=>{$('faPart').classList.add('on');$('faPay').style.display='';if(dPaid!=null)$('faAmt').value=dPaid;hint();setTimeout(()=>$('faAmt').focus(),50)};
  $('faAmt').oninput=hint;$('faAmt').onkeydown=e=>{if(e.key==='Enter')$('faOk').click()};
  $('faOk').onclick=()=>{const v=num();if(v==null){$('faAmt').focus();return}done(true,v)};
  w.onclick=e=>{if(e.target===w)w.remove()}; // 外側：何も変えずに閉じる
  if(dFree&&dPaid!=null)$('faPart').click()}
// 記録の画面：見出しの右のボタンはやめた（12/20：閉じたあとも残って気になる）。選んだ内容は「インフルエンサー」のボタンの中に小さく出す。
// 変えたいときは、インフルエンサーをもう一度押して外し、押し直すと、また聞く
function drawFree(){const S=$('nvSrc');if(!S)return;const old=$('freeRow');if(old)old.remove();
  const show=FREE_SRC in qSrcs;if(!show){dFree=false;dPaid=null}if(show&&!freeHad&&!freeQuiet)setTimeout(freeAsk,0);freeHad=show;
  const b=[...S.querySelectorAll('button')].find(x=>x.firstChild&&x.firstChild.nodeType===3&&x.firstChild.nodeValue===FREE_SRC);if(!b)return;
  const sm=b.querySelector('.free-sub');if(sm)sm.remove();
  if(show&&dFree){const t=document.createElement('small');t.className='free-sub';t.textContent=dPaid!=null?'一部お支払い '+yen(dPaid):'無償のご招待';b.appendChild(t)}}
{const _dn=drawNew;drawNew=function(){_dn.apply(this,arguments);drawFree()}}
{const _rs=renderSrc;renderSrc=function(){_rs.apply(this,arguments);drawFree()}}
{const _rp=resetPanel;resetPanel=function(){_rp.apply(this,arguments);dFree=false;dPaid=null;freeHad=false;if($('freeAsk'))$('freeAsk').remove()}}
// 下書きから戻したときは聞かない
{const _dl=dfLoad;dfLoad=function(){freeQuiet=true;try{return _dl.apply(this,arguments)}finally{freeQuiet=false;freeHad=FREE_SRC in qSrcs}}}
{const _od=openDeep;openDeep=function(orderId,custId){freeQuiet=true;try{_od.apply(this,arguments)}finally{freeQuiet=false}freeHad=FREE_SRC in qSrcs;const c=custId!=null?R.customers.find(x=>x.id===custId):null;
  if(c){dFree=!!c.free;dPaid=c.free&&c.paid!=null?+c.paid:null}drawFree()}}
{const _dr=doRecord;doRecord=function(){const fr=dFree&&(FREE_SRC in qSrcs),pd=dPaid,ids=qSqs.slice(),eid=editId;_dr.apply(this,arguments);
  const c=(eid!=null&&R.customers.find(x=>x.id===eid))||R.customers.find(x=>ids.length&&(x.sqIds||[]).length===ids.length&&ids.every(i=>(x.sqIds||[]).includes(i)))||R.customers[0];if(!c)return;
  if(!fr&&!c.free)return;if(fr){c.free=true;if(pd!=null)c.paid=pd;else delete c.paid}else{delete c.free;delete c.paid}save();if(typeof renderCustomers==='function')renderCustomers();
  if(fr){const f=freeAmt();toast(f?`ご招待：${yen(f)}を売上から外しました`:pd!=null?`一部お支払い（${yen(pd)}）として記録しました`:'無償のご招待として記録しました')}}}
// 日報の文：実績の下に、外した金額を1行で書く（外した金額があるときだけ）
{const _rtF=reportText;reportText=function(){const t=_rtF.apply(this,arguments),f=freeAmt();if(!f)return t;
  const cs=R.customers.filter(c=>c.free&&(c.sqIds||[]).length),n=cs.reduce((a,c)=>a+(+c.n||1),0);
  const i=t.indexOf('▼実績'),j=i<0?-1:t.indexOf('\n＝',i);if(j<0)return t;
  const pa=cs.filter(c=>c.paid!=null);
  const line=pa.length?`※ご招待 ${cs.length}組${n}名（${[cs.length-pa.length?'無償'+(cs.length-pa.length)+'組':'','一部お支払い'+pa.length+'組'].filter(Boolean).join('・')}）の ${yen(f)} は売上に入れていません`
    :`※無償のご招待 ${cs.length}組${n}名（${yen(f)}）は売上に入れていません`;
  return t.slice(0,j)+'\n'+line+t.slice(j)}}
