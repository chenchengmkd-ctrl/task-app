
/* ===== 一言メモから、記録の項目を自動で入れる（12/18） =====
   伝票に残したメモ（例：「新規、グーグルで。ご夫婦、5丁目在住。『味もよかった』とのこと」）から、
   記録するときに「新規かリピーターか・知ったきっかけ・予約・国・年代・どんなお客さん・どなたと・どんな集まり・何回目・どのくらいぶり」を入れておく。
   ・読み取りは2通り：①メモを保存したときにAIで読む（サーバー /api/nippo_fill。結果は R.memoFill に持つ）
                     ②AIが使えないとき・まだ返っていないときは、区切られた短い言葉（「新規」「グーグルで」など）をアプリの中で照らし合わせる
   ・入れるのは、まだ空の項目だけ。確認は挟まない。入れた分はメモ（お客さんの反応）から消す。上に1行だけ「自動で入れました」と出て、「戻す」で元に戻せる
   ・AIの返事が記録の画面を開いたあとに届いたら、そのときに入れる（文字を打っている最中は待つ）
   ・記録の画面の「お客さんの反応」に🎤で話した／書いたときも、同じように項目へ振り分ける（12/19） */
var FILL_API=TIDY_API.replace('nippo_tidy','nippo_fill');
let mfGen=0,mfSet=null,mfOff=false,mfDid=[],mfLog=[],mfAsked='';
const mfOpts=()=>({src:sources().filter(x=>x!=='リピーター'&&x!=='出前'&&x!==SRC_UNKNOWN),rsv:['予約'].concat(rsvList().filter(k=>k!=='予約'&&k!=='出前')),
  country:kwList(COUNTRIES,'nippov2_countries').map(d=>d[0]).concat(CTY_ROUGH),age:AGES.slice(),who:kwList(KW_WHO,'nippov2_kw_who').map(d=>d[1]),
  with:withList().map(d=>d[0]).filter(x=>x!=='同伴'),purpose:kwList(PURPOSE.map(x=>x[0]),'nippov2_pur').map(d=>d[0]).filter(x=>x!=='同伴')});
const mfEmpty=()=>({first:'',src:'',rsv:'',rsvName:'',country:'',ages:[],who:[],whoText:'',with:'',purpose:'',repN:0,repGap:'',react:''});
// ② アプリの中で照らし合わせる：「、」「。」「・」や空白で区切った短い言葉だけを見る（長い文の中の言葉は見ない）
const MF_SRC=[['グーグル',/^(?:グーグル|google|Google|ググって|グーグルマップ|Googleマップ|マップ)/],['通りがかり',/^(?:通りがかり|通りすがり|たまたま通)/],['看板',/^看板/],['紹介',/^(?:ご)?紹介/],
  ['インスタ',/^(?:インスタ|Instagram|instagram)/],['食べログ',/^(?:食べログ|たべログ)/],['チラシ',/^(?:チラシ|ビラ)/],['声かけ',/^(?:声かけ|声掛け|呼び込み)/],['インフルエンサー',/^インフルエンサー/],['レッドノート',/^(?:レッドノート|レッドブック|小紅書|[Rr]ed ?[Bb]ook|[Rr]ed ?[Nn]ote|RED)/]];
const MF_WHO={'近所':'近所にお住まい','ご近所':'近所にお住まい','近隣勤務':'近隣の会社','近くの会社':'近隣の会社','近くで働いている':'近隣の会社','出張':'出張の方','観光':'観光の方','観光客':'観光の方','鰻好き':'鰻好きの方','うなぎ好き':'鰻好きの方','仕事で近く':'仕事でこの辺りに来られる方'};
const MF_WITH=[['夫婦',/^(?:ご夫婦|夫婦)/],['恋人',/^(?:カップル|恋人)/],['友人',/^(?:ご友人|友人|お友達|友達|友だち)/],['家族',/^(?:ご家族|家族|親子)/],['同期・同僚',/^(?:会社の)?(?:同僚|同期)/],['上司・先輩・取引先',/^(?:上司|先輩|取引先)/],['部下・後輩',/^(?:部下|後輩)/],['おひとり',/^(?:おひとり|お一人|1人|一人)/]];
const MF_PUR=[['デート',/^デート/],['接待',/^接待/],['お祝い・誕生日',/^(?:お祝い|誕生日|記念日)/],['飲み会・歓送迎会',/^(?:飲み会|歓迎会|送別会|忘年会|新年会)/]];
const MF_TAIL='(?:です|でした|だそう|とのこと|の方|のかた|さん|で|と|を見て|見て|から|経由|検索|で検索|で知った|で来店|でご来店|で来た|同士|連れ|様)*';
function memoGuess(text){const f=mfEmpty(),o=mfOpts(),parts=String(text||'').split(/([、。，,．\n／\/]+|\s+)/),keep=[];
  const ok=(re,t)=>{const m=t.match(re);return !!m&&new RegExp('^'+MF_TAIL+'$').test(t.slice(m[0].length))};
  for(let i=0;i<parts.length;i+=2){const t=(parts[i]||'').trim(),sep=parts[i+1]||'';let used=false,m;
    if(!t){continue}
    if(t.length<=14){
      if(/^(?:新規|初めて|はじめて|初来店|初めてのご来店|初めての来店)(?:です|でした|の方|さん)?$/.test(t)){if(!f.first)f.first='new';used=true}
      else if(/^(?:リピーター|リピート|常連|常連さん)(?:です|でした|の方|さん)?$/.test(t)){f.first='rep';used=true}
      else if((m=t.match(/^(\d{1,3})回目(?:です|でした|の来店|のご来店)?$/))&&+m[1]>=2){f.first='rep';f.repN=+m[1];used=true}
      else if((m=t.match(/^(.{1,8}ぶり)(?:です|でした|の来店|のご来店|に来店|にご来店)?$/))){f.first='rep';f.repGap=m[1];used=true}
      else if((m=t.match(/^(?:(食べログ|電話|公式LINE|LINE|一休|TableCheck|Google|グーグル)(?:で|の)?)?(?:ご)?予約(?:あり|の方|です|で来店|でご来店)?$/))){
        const k=m[1]==='LINE'?'公式LINE':m[1]==='グーグル'?'Google':m[1];f.rsv=k&&o.rsv.includes(k)?k:'予約';used=true}
      else if((m=t.match(/^([1-8])0代(?:くらい|ぐらい|前半|後半|半ば|の方|男性|女性|です)*$/))){const a=+m[1]>=7?'70代以上':m[1]+'0代';if(o.age.includes(a)&&!f.ages.includes(a))f.ages.push(a);used=true}
      else if((m=t.match(/^(.{1,6}丁目)(?:に|の)?(?:住んでる|住んでいる|お住まい|在住)?(?:の方)?(?:です)?$/))){f.whoText=[f.whoText,m[1]+'在住'].filter(Boolean).join('・');used=true}
      else{
        const c=o.country.find(k=>new RegExp('^'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:の方|人|から|からの方|のお客さん|のお客様|です)*$').test(t));
        if(c){if(!f.country)f.country=c;used=true}
        if(!used){const s=MF_SRC.find(([k,re])=>o.src.includes(k)&&ok(re,t))||o.src.map(k=>[k,new RegExp('^'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))]).find(([k,re])=>ok(re,t));if(s){if(!f.src)f.src=s[0];used=true}}
        if(!used){const base=t.replace(/(?:です|でした|の方|のかた|さん)+$/,''),w=o.who.find(k=>k===t||k===base||k.replace(/の方$/,'')===base)||(MF_WHO[base]&&o.who.includes(MF_WHO[base])?MF_WHO[base]:'');if(w){if(!f.who.includes(w))f.who.push(w);used=true}}
        if(!used){const w=MF_WITH.find(([k,re])=>o.with.includes(k)&&ok(re,t));if(w){if(!f.with)f.with=w[0];used=true}}
        if(!used){const w=MF_PUR.find(([k,re])=>o.purpose.includes(k)&&ok(re,t));if(w){if(!f.purpose)f.purpose=w[0];used=true}}}}
    if(!used)keep.push(t+sep)}
  f.react=keep.join('').replace(/^[、。，,．\s／\/]+/,'').trim();if(f.src&&!f.first)f.first='new';return f}
// ① AIで読む（メモを保存したとき）。結果は日報と一緒に持つ
async function mfAsk(text){const key=ls.get('nippov2_sqkey','');if(!key||!text||text.length<4)return null;
  try{const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),20000);
    const res=await fetch(FILL_API,{method:'POST',signal:ctl.signal,headers:{'Content-Type':'application/json','X-App-Token':key},
      body:JSON.stringify({store:typeof SYNC_STORE!=='undefined'?SYNC_STORE:'',memo:text,opts:mfOpts()})});clearTimeout(tm);
    const j=await res.json().catch(()=>({}));return res.ok&&j.ok&&j.fill?j.fill:null}catch(e){return null}}
async function memoFillFetch(id,text){const fill=await mfAsk(text);if(!fill)return;
  if(memoOf(id)!==text)return; // その間にメモが変わった
  R.memoFill=Object.assign({},R.memoFill,{[id]:{t:text,f:fill}});save();mfLate(id)}
{const _ms=memoSet;memoSet=function(id,t){const r=_ms.apply(this,arguments);t=(t||'').trim();
  if(R.memoFill&&R.memoFill[id]&&R.memoFill[id].t!==t){const m=Object.assign({},R.memoFill);delete m[id];R.memoFill=m;save()}
  if(t)memoFillFetch(id,t);return r}}
function mfMerge(loc,a){if(!a)return Object.assign(loc,{ai:false});const o=mfOpts(),f=mfEmpty(),one=(k,list)=>{const v=a[k]&&(!list||list.includes(a[k]))?a[k]:loc[k];return v||''};
  f.first=a.first==='new'||a.first==='rep'?a.first:loc.first;f.src=one('src',o.src);f.rsv=one('rsv',o.rsv);f.rsvName=String(a.rsvName||'');f.country=String(a.country||loc.country||'');
  f.ages=o.age.filter(x=>(a.ages||[]).includes(x)||loc.ages.includes(x));f.who=o.who.filter(x=>(a.who||[]).includes(x)||loc.who.includes(x));f.whoText=String(a.whoText||loc.whoText||'');
  f.with=one('with',o.with);f.purpose=one('purpose',o.purpose);f.repN=+a.repN>=2?+a.repN:loc.repN;f.repGap=String(a.repGap||loc.repGap||'');f.react=typeof a.react==='string'?a.react:loc.react;f.ai=true;
  if(f.src&&!f.first)f.first='new';return f}
function memoFillOf(id){const text=memoOf(id);if(!text)return null;const ai=(R.memoFill||{})[id];return mfMerge(memoGuess(text),ai&&ai.t===text&&ai.f?ai.f:null)}
// 残す文が、もとの文の言葉だけでできているか（AIが言い換えたり足したりしていたら、文は消さずにそのまま残す）
function mfSub(react,memo){const nz=t=>String(t||'').replace(/[\s、。，,．・／\/！!？?「」『』（）()]+/g,''),m=nz(memo);
  return String(react||'').split(/[、。，,．\n！!？?]+/).map(nz).filter(Boolean).every(x=>m.includes(x))}
// 空の項目にだけ入れる。入れたものの名前を返す
function memoFillApply(f,memo){const did=[],n=qN||1;
  if(!dFirst&&!Object.keys(qSrcs).length&&dRsv!=='出前'){
    if(f.first==='rep'){dFirst='rep';qSrcs={'リピーター':n};qReg=null;did.push('リピーター')}
    else if(f.src){dFirst='new';qSrcs={[f.src]:n};did.push('新規',f.src)}
    else if(f.first==='new'){dFirst='new';did.push('新規')}}
  if(f.rsv&&!dRsv&&feat('rsv')){dRsv=f.rsv;if(f.rsvName&&!dRsvName)dRsvName=f.rsvName;did.push((f.rsv==='予約'?'':f.rsv)+'予約'+(dRsvName?'（'+dRsvName+'様）':''))}
  if(f.country&&!Object.keys(qCtys).length&&feat('inb')){qCtys={[f.country]:n};ctyFix();did.push(f.country)}
  if(f.ages.length&&!qAge.length){f.ages.slice(0,Math.max(1,n)).forEach(a=>qAge.push(a));did.push(qAge.join('・'))}
  f.who.forEach(t=>{if(!qWho.includes(t)){qWho.push(t);did.push(t)}});
  if(f.whoText&&!qWhoText.trim()){qWhoText=f.whoText;did.push(f.whoText)}
  if(f.with&&!dWith&&(n>1||f.with==='おひとり')){dWith=f.with;did.push(f.with==='おひとり'?f.with:f.with==='夫婦'?'ご夫婦':f.with+'と')}
  if(f.purpose&&!dPurpose&&n>1){dPurpose=f.purpose;dPSub='';did.push(f.purpose)}
  if(dFirst==='rep'){if(f.repN>=2&&!dRepN){dRepN=f.repN;dRepHand=true;did.push(f.repN+'回目')}if(f.repGap&&!dRepGap){dRepGap=f.repGap;dRepHand=true;did.push(f.repGap)}}
  // メモの残り（お客さんの言葉・様子）だけを「お客さんの反応」に残す
  const cur=qReactText.trim();if(did.length&&mfSub(f.react||'',memo)&&(cur===memo.trim()||(mfSet!=null&&cur===mfSet.trim()))){qReactText=f.react||'';mfSet=qReactText;(qSqs||[]).forEach(id=>memoUsed.add(id))}
  return did}
function sheetRedraw(){applyLayout();renderQuick();drawDeep();drawRegTx();drawRsv();ctyFix();drawCountry();drawInb();drawNew();drawRev();applyFeats();applyRules();
  $('dpOpt').open=!!(qWho.length||qReact.length||qWhoText||qReactText);updCommitText()}
const mfSheetOn=()=>{const d=$('deep');return !!d&&d.classList.contains('on')&&!d.classList.contains('closing')&&LAYOUT()==='new'};
const mfRedraw=()=>{if(typeof dfRedraw==='function')dfRedraw();else sheetRedraw()};
// 入れる → 画面を描き直す → 上に1行出す。入れる前と後を覚えておいて、「戻す」では自動で入れた項目だけを戻す
function mfRun(f,memo){if(mfOff||!f)return false;const before=dfSnap(),did=memoFillApply(f,memo);if(!did.length)return false;
  mfLog.push([JSON.parse(before),JSON.parse(dfSnap())]);did.forEach(x=>{if(x&&!mfDid.includes(x))mfDid.push(x)});sheetRedraw();memoFillNote();return true}
function mfUndo(){const cur=JSON.parse(dfSnap()),J=JSON.stringify;
  mfLog.slice().reverse().forEach(([b,a])=>Object.keys(a).forEach(k=>{if(J(a[k])!==J(b[k])&&J(cur[k])===J(a[k]))cur[k]=b[k]}));
  mfOff=true;mfLog=[];mfDid=[];mfSet=null;dfLoad(J(cur));mfRedraw();const n=$('mfNote');if(n)n.remove();toast('自動で入れた分を戻しました')}
function memoFillNote(){let n=$('mfNote');if(n)n.remove();if(!mfDid.length)return;n=document.createElement('div');n.id='mfNote';n.className='mf-note';
  n.innerHTML=`<div><b>📝 自動で入れました</b><span>${esc(mfDid.join('・'))}</span></div><button type="button" id="mfUndo">戻す</button>`;
  $('dpBody').prepend(n);$('mfUndo').onclick=mfUndo}
// 文字を打っている・録音しているあいだは待つ
function mfWhenIdle(fn,n){const a=document.activeElement,busy=(a&&/^(TEXTAREA|INPUT)$/.test(a.tagName)&&$('deep').contains(a))||(typeof micOn==='function'&&micOn());
  if(!busy)return fn();if((n||0)<90)setTimeout(()=>mfWhenIdle(fn,(n||0)+1),700)}
// 記録の画面を開いたあとにAIの返事が届いたとき
function mfLate(id){if(mfOff||editId!=null||!mfSheetOn()||!(qSqs||[]).includes(id))return;const g=mfGen;
  mfWhenIdle(()=>{if(g!==mfGen||mfOff||!mfSheetOn())return;const f=memoFillOf(id);if(f&&f.ai)mfRun(f,memoOf(id))})}
// 記録の画面の「お客さんの反応」に話した・書いたとき
async function sheetFillAsk(){if(mfOff||!mfSheetOn())return;const text=qReactText.trim();
  if(text.length<4||text===mfAsked||(mfSet!=null&&text===mfSet.trim()))return;mfAsked=text;const g=mfGen;
  const f=mfMerge(memoGuess(text),await mfAsk(text)),still=()=>g===mfGen&&!mfOff&&mfSheetOn()&&qReactText.trim()===text;
  if(still())mfWhenIdle(()=>{if(still())mfRun(f,text)})}
(()=>{const el=$('reactText');if(el)el.addEventListener('change',()=>{sheetFillAsk()})})();
{const _vp=voicePut;voicePut=function(el,t){const r=_vp.apply(this,arguments);if(r&&el&&el.id==='reactText')setTimeout(sheetFillAsk,0);return r}}
{const _od=openDeep;openDeep=function(orderId,custId){mfGen++;mfSet=null;mfOff=false;mfDid=[];mfLog=[];mfAsked='';
  const r=_od.apply(this,arguments);const old=$('mfNote');if(old)old.remove();
  if(orderId&&custId==null&&LAYOUT()==='new'&&memoOf(orderId)){try{mfRun(memoFillOf(orderId),memoOf(orderId))}catch(e){}}
  mfAsked=qReactText.trim();return r}}
// 記録したら、読み取った結果も消す
{const _dr=doRecord;doRecord=function(){const ids=qSqs.slice(),r=_dr.apply(this,arguments);
  if(R.memoFill&&ids.some(id=>R.memoFill[id])){const m=Object.assign({},R.memoFill);ids.forEach(id=>delete m[id]);R.memoFill=m;save()}return r}}
