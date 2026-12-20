/* ---------- 無償のご招待（インフルエンサー）：売上に入れない（2026-12-20） ----------
   きっかけが「インフルエンサー」の組に「無償のご招待（売上に入れない）」のボタン。押して記録すると c.free=true。
   その組のレジの伝票（c.sqIds）の金額を、本日売上・累計売上・時間帯ごとの売上から引く。客数・組数はそのまま数える。
   引いた金額は R.freeAmt に持ち、今月の累計（レジの月の合計）からは、今月の日報の R.freeAmt を足した分を引く。
   レジ金・現金の計算は変えない */
var dFree=false;
const FREE_SRC='インフルエンサー';
function freeIds(){const s=new Set();R.customers.forEach(c=>{if(c.free)(c.sqIds||[]).forEach(id=>s.add(id))});return s}
function freeAmt(){const f=freeIds();if(!f.size)return 0;const sq=SQ&&SQ.date===R.date?SQ:(typeof csvStore==='function'?csvStore()[R.date]:null);
  return ((sq&&sq.orders)||[]).reduce((a,o)=>a+(f.has(o.id)?(+o.total||0):0),0)}
function freeMonth(){const m=R.date.slice(0,7),a=allReports();let s=freeAmt();
  Object.keys(a).forEach(d=>{if(d.slice(0,7)===m&&d<R.date)s+=+a[d].freeAmt||0});return s}
function applyFree(){const sq=SQ&&SQ.date===R.date?SQ:null;if(!sq)return;const f=freeAmt();if((+R.freeAmt||0)===f)return;
  R.sales=String((+sq.total||0)-f);if(f)R.freeAmt=f;else delete R.freeAmt;if($('sales'))$('sales').value=R.sales;autoCum();
  if(typeof renderSales==='function')renderSales()}
{const _sv=save;save=function(){try{applyFree()}catch(e){}return _sv.apply(this,arguments)}}
// 記録の画面：「お店を知ったきっかけ」の見出しの右に、目立つ色のボタン（12/20：一覧の下は気づきにくかった）
function drawFree(){const S=$('nvSrc');if(!S)return;const H=S.previousElementSibling;let r=$('freeRow');
  if(!r){r=document.createElement('div');r.id='freeRow';r.className='free-row';(H&&H.classList.contains('sec')?H:S).appendChild(r);if(r.parentNode===S)S.before(r)}
  const show=FREE_SRC in qSrcs;if(!show)dFree=false;r.style.display=show?'':'none';r.innerHTML='';if(!show)return;
  const b=document.createElement('button');b.type='button';b.className='free-btn'+(dFree?' on':'');b.id='freeBtn';
  b.innerHTML=dFree?'<b>無償のご招待</b><small>売上に入れません（押すと戻す）</small>':'<b>無償のご招待？</b><small>押すと売上に入れない</small>';
  b.onclick=()=>{dFree=!dFree;drawFree()};r.appendChild(b)}
{const _dn=drawNew;drawNew=function(){_dn.apply(this,arguments);drawFree()}}
{const _rs=renderSrc;renderSrc=function(){_rs.apply(this,arguments);drawFree()}}
{const _rp=resetPanel;resetPanel=function(){_rp.apply(this,arguments);dFree=false}}
{const _od=openDeep;openDeep=function(orderId,custId){_od.apply(this,arguments);const c=custId!=null?R.customers.find(x=>x.id===custId):null;
  if(c)dFree=!!c.free;drawFree()}}
{const _dr=doRecord;doRecord=function(){const fr=dFree&&(FREE_SRC in qSrcs),ids=qSqs.slice(),eid=editId;_dr.apply(this,arguments);
  const c=(eid!=null&&R.customers.find(x=>x.id===eid))||R.customers.find(x=>ids.length&&(x.sqIds||[]).length===ids.length&&ids.every(i=>(x.sqIds||[]).includes(i)))||R.customers[0];if(!c)return;
  if(!fr&&!c.free)return;if(fr)c.free=true;else delete c.free;save();if(typeof renderCustomers==='function')renderCustomers();
  if(fr){const f=freeAmt();toast(f?`無償のご招待：${yen(f)}を売上から外しました`:'無償のご招待として記録しました')}}}
// 日報の文：実績の下に、外した金額を1行で書く（外した金額があるときだけ）
{const _rtF=reportText;reportText=function(){const t=_rtF.apply(this,arguments),f=freeAmt();if(!f)return t;
  const cs=R.customers.filter(c=>c.free&&(c.sqIds||[]).length),n=cs.reduce((a,c)=>a+(+c.n||1),0);
  const i=t.indexOf('▼実績'),j=i<0?-1:t.indexOf('\n＝',i);if(j<0)return t;
  return t.slice(0,j)+`\n※無償のご招待 ${cs.length}組${n}名（${yen(f)}）は売上に入れていません`+t.slice(j)}}
