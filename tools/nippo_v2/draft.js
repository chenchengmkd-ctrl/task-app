// ===== 入力の途中で閉じても、続きから入れられる（12/18） =====
// 1組を入れる画面で何か入れてから閉じた（×・外側を押した・下にスワイプ・ほかの画面へ移った・アプリが閉じた）とき、
// 入れた中身を残す。同じ伝票（同じ組）を開き直すと戻す。記録したら消す。日付が変わったら消える。
// 12/20：途中の中身を、もう片方の端末にも届ける。日報と一緒に R.drafts={鍵:{s,b,t}} に持つ（閉じた・ほかへ移ったときに保存して同期）。
//   開いている間の2秒ごとの控えは、この端末の中だけ（アプリが落ちても続きから入れられるように。同期はしない）
const DRAFT_KEY='nippov2_draft';
let dfKey=null,dfBase='',dfSaving=false,dfArgs=null;
const dfLocal=()=>{const d=ls.get(DRAFT_KEY,null);return d&&d.date===R.date&&d.items?d.items:{}};
const dfAll=()=>{const out=Object.assign({},R.drafts||{}),lo=dfLocal();Object.keys(lo).forEach(k=>{if(!out[k]||(+lo[k].t||0)>=(+out[k].t||0))out[k]=lo[k]});return out};
// share=true（閉じたとき・消したとき）は日報にも入れて、他の端末へ送る
function dfPut(items,share=true){try{if(Object.keys(items).length)localStorage.setItem(DRAFT_KEY,JSON.stringify({date:R.date,items}));else localStorage.removeItem(DRAFT_KEY)}catch(e){}
  if(!share)return;const had=JSON.stringify(R.drafts||{}),now=JSON.stringify(items);if(had===now)return;
  if(Object.keys(items).length)R.drafts=JSON.parse(now);else delete R.drafts;save()}
const dfHas=key=>!!dfAll()[key];
function dfDrop(key){const it=dfAll();if(it[key]){delete it[key];dfPut(it)}}
// 画面で選んだもの全部（1組ぶん）
function dfSnap(){return JSON.stringify({qN,qTake,qSqs,qNone,qOrd,qOther,qWho,qReact,qSex,qAge,qSrcs,qReg,qWhoText,qReactText,qCountry,qCtys,
  dRel,dSub,dDohan,dMem,dRsv,dRsvName,dFirst,dWith,dPurpose,dPSub,dMix,dLang,dTalk,dAsk,dGot,dAskN,dGotN,dNoAsk,dShow,dRepN,dRepGap,dRepHand,dFree,dPaid,dRsvPick,dWSub,dTimeFix:dTimeFix||undefined})} // 直した時間は、あるときだけ入れる（前に残した途中の内容と見比べられるように）
function dfLoad(s){const v=JSON.parse(s),arr=(a,b)=>{a.length=0;a.push(...(b||[]))};
  qN=v.qN;qTake=v.qTake;qSqs=v.qSqs||[];qNone=v.qNone;qOrd=v.qOrd||{};qOther=v.qOther||'';arr(qWho,v.qWho);arr(qReact,v.qReact);arr(qSex,v.qSex);arr(qAge,v.qAge);
  qSrcs=v.qSrcs||{};qReg=v.qReg||null;qWhoText=v.qWhoText||'';qReactText=v.qReactText||'';qCountry=v.qCountry||'';qCtys=v.qCtys||{};
  dRel=v.dRel||'';dSub=v.dSub||'';dDohan=v.dDohan||{g:1,c:1};dMem=v.dMem||[];dRsv=v.dRsv||'';dRsvName=v.dRsvName||'';dFirst=v.dFirst||'';dWith=v.dWith||'';dPurpose=v.dPurpose||'';dPSub=v.dPSub||'';
  dMix=v.dMix||[];dLang=v.dLang||[];dTalk=!!v.dTalk;dAsk=!!v.dAsk;dGot=v.dGot||[];dAskN=+v.dAskN||0;dGotN=+v.dGotN||0;dNoAsk=!!v.dNoAsk;dShow=v.dShow||{};dRepN=+v.dRepN||0;dRepGap=v.dRepGap||'';dRepHand=!!v.dRepHand;dFree=!!v.dFree;dPaid=v.dPaid!=null?+v.dPaid:null;dRsvPick=v.dRsvPick||null;dWSub=v.dWSub||'';dTimeFix=v.dTimeFix||''}
// 残すか決める：開いたときから何か変わっていれば残す。元に戻っていれば消す
function dfStash(share=true){if(!dfKey)return false;const it=dfAll(),now=dfSnap();
  if(dfKey[0]==='c'&&!R.customers.some(c=>'c'+c.id===dfKey)){delete it[dfKey];dfPut(it);return false} // 消した組
  if(now!==dfBase){if(!it[dfKey]||it[dfKey].s!==now)it[dfKey]={s:now,b:dfBase,t:Date.now()};dfPut(it,share);return true}
  if(it[dfKey]){delete it[dfKey];dfPut(it)}return false}
// 戻してよいか：記録した組は、開いたときの中身が同じとき（他の端末で直されていないとき）だけ。伝票は、まだ記録されていないとき
function dfOk(key,d){try{if(key[0]==='c')return d.b===dfBase;
  const ids=JSON.parse(d.s).qSqs||[];if(!ids.length)return true;if(!SQ)return false;
  const free=new Set(unassigned().map(o=>o.id));return ids.every(id=>free.has(id))}catch(e){return false}}
function dfRedraw(){applyLayout();renderQuick();drawDeep();drawRegTx();drawRsv();ctyFix();drawCountry();drawInb();drawNew();drawRev();applyFeats();applyRules();
  $('dpOpt').open=!!(qWho.length||qReact.length||qWhoText||qReactText);$('dpMemBox').open=dMem.some(m=>m._t&&(m.role||(m.ate||[]).length));updCommitText()}
function dfNote(){const mn=$('mfNote');if(mn)mn.remove();const s=$('dpSub');if(!s)return;s.textContent='途中まで入れた内容を戻しました';
  const b=document.createElement('button');b.type='button';b.className='df-reset';b.textContent='最初から入れ直す';
  b.onclick=e=>{e.stopPropagation();const a=dfArgs,k=dfKey;dfKey=null;dfDrop(k);openDeep.apply(null,a);toast('最初の状態に戻しました')};s.appendChild(b)}
{const _od=openDeep;openDeep=function(orderId,custId){
  if(dfKey&&$('deep').classList.contains('on')&&!$('deep').classList.contains('closing'))dfStash(); // 開いたまま別の組へ移るとき
  dfKey=null;const r=_od.apply(this,arguments);tfInit(custId);
  const key=custId!=null?'c'+custId:orderId?'o'+orderId:'none';dfArgs=[...arguments];dfBase=dfSnap();
  const d=dfAll()[key];
  if(d){if(dfOk(key,d)){try{dfLoad(d.s);dfRedraw();dfNote()}catch(e){dfDrop(key);dfKey=null;_od.apply(this,arguments);tfInit(custId)}}else dfDrop(key)}
  dfKey=key;return r}}
{const _cd=closeDeep;closeDeep=function(){const d=$('deep');
  if(dfKey&&d.classList.contains('on')&&!d.classList.contains('closing')){
    if(dfSaving)dfDrop(dfKey);else if(dfStash())toast('途中の内容は残してあります。開き直すと続きから入れられます');
    dfKey=null}
  return _cd.apply(this,arguments)}}
{const _dr=doRecord;doRecord=function(){dfSaving=true;try{return _dr.apply(this,arguments)}finally{dfSaving=false}}}
{const _go=go;go=function(){if(dfKey&&$('deep').classList.contains('on')){dfStash();dfKey=null}return _go.apply(this,arguments)}}
// 開いている間も、ときどき残す（アプリが閉じられても続きから入れられるように）
setInterval(()=>{const d=$('deep');if(dfKey&&d&&d.classList.contains('on')&&!d.classList.contains('closing'))dfStash(false)},2000);
// 「記録まだの伝票」に、途中まで入れた伝票の印を出す
{const _rs=renderSlips;renderSlips=function(){const r=_rs.apply(this,arguments);
  const it=dfAll();if(!Object.keys(it).length||!SQ||editId)return r;
  const list=unassigned();[...document.querySelectorAll('#slipList .slip')].forEach((b,i)=>{const o=list[i];if(!o||!it['o'+o.id])return;
    b.classList.add('df');const t=b.querySelector('.y i');if(t)t.textContent='続きから ›'});return r}}
