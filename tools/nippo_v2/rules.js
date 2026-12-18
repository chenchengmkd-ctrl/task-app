/* ===== 出し分け：組の内容によって、いらない欄を自動で隠す =====
   例：海外のお客さん → 口コミのお願い・投稿は隠す／通りがかり・看板・声かけ → ③ご予約は隠す
   ・すでに何か入っている欄は隠さない（入れた内容が見えなくならないように）
   ・隠した所には細い行を出し、「出す」を押せばその組だけ表示できる
   ・設定 › 使う機能 の下の「自動で隠す」で、ルールごとにオン・オフ（お店の全部の端末で同じ） */
const WALKIN=['通りがかり','看板','声かけ'];
const RULES=[
  ['jpRev','日本のお客さん（国が入っていない）','⭐ 口コミを隠す（海外のお客さんのときだけ出す）'],
  ['walkRsv','通りがかり・看板・声かけ','「ご予約」を隠す'],
  ['repWho','リピーター','「どんなお客さん？」を隠す（常連さんのページで分かるので）'],
  ['soloMem','おひとり（1名）','「どなたと一緒？」「おひとりずつの内訳」を隠す'],
  ['delAll','出前','お店の中のこと（どんなお客さん〜内訳）・海外のお客さん・口コミを隠す']];
if(typeof SHARED_KEYS!=='undefined')['nippov2_rsv_custom','nippov2_rsv_custom_list','nippov2_with','nippov2_with_list','nippov2_countries_list'].forEach(k=>{if(!SHARED_KEYS.includes(k))SHARED_KEYS.push(k)});
const ruleAll=()=>ls.get('nippov2_rules',{});
const rule=k=>ruleAll()[k]!==false;
if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes('nippov2_rules'))SHARED_KEYS.push('nippov2_rules');
let dShow={}; // この組だけ「出す」を押した欄

function ruleState(){const ks=Object.keys(qSrcs);
  return {foreign:!!qCountry||dLang.length>0,del:ks.join()==='出前',rep:dFirst==='rep',
    walk:dFirst==='new'&&ks.length===1&&WALKIN.includes(ks[0]),solo:qN===1,src:ks[0]||''}}
// 隠す欄の一覧：[名前, 要素, 何か入っているか]
function ruleTargets(){const rv=$('dpRsv')&&$('dpRsv').closest('.dp-sec'),got=$('revGot');
  return {
    rsv:['ご予約',[rv],!!dRsv],
    ctx:['どなたと一緒？',[$('nvRel'),$('dpDohan')],!!(dWith||dPurpose)],
    who:['どんなお客さん？',[$('nvWho')],!!(qWho.length||qWhoText)],
    react:['お客さんの反応',[$('nvReactSlot')&&$('nvReactSlot').previousElementSibling,$('nvReactSlot')],!!(qReact.length||qReactText)],
    mem:['おひとりずつの内訳',[$('memSec')],dMem.some(m=>m._t&&(m.role||m.age||(m.ate||[]).length))],
    inb:['🌏 海外のお客さん',[$('inbSec')],dLang.length>0],
    rev:['⭐ 口コミ',[$('revSec')],dAskN>0||dGotN>0||dGot.length>0||dNoAsk],
    revAsk:['口コミ（お願い）',[$('revAsk'),$('revNo'),$('revLater')].filter(Boolean),dAsk||dGot.length>0||dNoAsk]}}
function applyRules(){if(!$('deep')||LAYOUT()!=='new')return clearRules();
  const s=ruleState(),T=ruleTargets(),hide={};
  const want=(keys,why)=>keys.forEach(k=>{if(!hide[k])hide[k]=why});
  if(rule('delAll')&&s.del)want(['ctx','who','react','mem','inb','rev'],'出前なので');
  if(rule('walkRsv')&&s.walk)want(['rsv'],s.src+'なので');
  if(rule('repWho')&&s.rep)want(['who'],'リピーターなので');
  if(rule('soloMem')&&(s.solo||dWith==='おひとり'))want(s.solo?['ctx','mem']:['mem'],'おひとりなので');
  document.querySelectorAll('#dpBody .rule-hide').forEach(e=>e.classList.remove('rule-hide'));
  document.querySelectorAll('#dpBody .rule-note').forEach(e=>e.remove());
  // 日本のお客さんの口コミ欄は、細い行も出さずに隠す（国を選べば出てくる）
  if(rule('jpRev')&&!s.foreign&&!T.rev[2]&&$('revSec'))$('revSec').classList.add('rule-hide');
  const groups={};Object.entries(hide).forEach(([k,why])=>{const [,els,has]=T[k];if(has||dShow[k])return;
    const list=els.filter(Boolean);if(!list.length||list.every(e=>e.style.display==='none'))return;(groups[why]=groups[why]||[]).push([k,list])});
  // 同じ理由で隠した欄は、細い行1本にまとめる（出前なら「④〜⑦ など」）
  Object.entries(groups).forEach(([why,items])=>{const all=items.flatMap(x=>x[1]);all.forEach(e=>e.classList.add('rule-hide'));
    const names=items.map(([k])=>T[k][0]),label=names.length>2?'お店の中のこと（どんなお客さん〜内訳・口コミ など）':names.join('・');
    const first=all.slice().sort((x,y)=>x.compareDocumentPosition(y)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1)[0];
    const n=document.createElement('button');n.className='rule-note';n.innerHTML=`<span>${esc(label)}は省略（${esc(why)}）</span><b>出す</b>`;
    n.onclick=()=>{items.forEach(([k])=>dShow[k]=true);applyRules()};const g=first.closest('.rev2');if(g)g.after(n);else first.before(n)})}
function clearRules(){document.querySelectorAll('.rule-hide').forEach(e=>e.classList.remove('rule-hide'));document.querySelectorAll('.rule-note').forEach(e=>e.remove())}
// 中身が変わるたびに見直す
{const f=drawNew;drawNew=function(){const r=f.apply(this,arguments);applyRules();return r}}
{const f=drawInb;drawInb=function(){const r=f.apply(this,arguments);applyRules();return r}}
{const f=drawRev;drawRev=function(){const r=f.apply(this,arguments);applyRules();return r}}
{const f=drawDeep;drawDeep=function(){const r=f.apply(this,arguments);applyRules();return r}}
{const f=drawRsv;drawRsv=function(){const r=f.apply(this,arguments);applyRules();return r}}
{const f=drawMix;drawMix=function(){const r=f.apply(this,arguments);applyRules();return r}}
{const _od2=openDeep;openDeep=function(){dShow={};_od2.apply(this,arguments);applyRules()}}
{const _af=applyFeats;applyFeats=function(){_af.apply(this,arguments);applyRules()}}
{const _ri=$('dpRsvName');if(_ri)_ri.addEventListener('input',applyRules)}
// 設定：自動で隠す（使う機能の下）
(()=>{const fs=$('featSel');if(!fs)return;const card=fs.closest('.card'),c=document.createElement('div');c.className='card';
  c.innerHTML='<h2>自動で隠す<span class="sub">組の内容によって、いらない欄を出さないようにします。隠れても「出す」を押せばその組だけ表示できます（お店の全部の端末で同じになります）</span></h2><div class="feat-sel" id="ruleSel"></div>';
  card.after(c)})();
function drawRuleSel(){const el=$('ruleSel');if(!el)return;el.innerHTML='';
  RULES.forEach(([k,t,d])=>{const b=document.createElement('label');b.className='feat';
    b.innerHTML=`<span><b>${t}のとき</b><small>${d}</small></span><input type="checkbox" ${rule(k)?'checked':''}><i></i>`;
    b.querySelector('input').onchange=e=>{const a=ruleAll();if(e.target.checked)delete a[k];else a[k]=false;ls.set('nippov2_rules',a);applyRules()};el.appendChild(b)})}
drawRuleSel();
// 国のボタンも「✏️編集」で並べ替え・削除できるように
countryChips=function(el,get,set){el.innerHTML='';
  kwList(COUNTRIES,'nippov2_countries').map(d=>d[0]).forEach(t=>{const b=document.createElement('button');b.className='chip'+(get()===t?' on':'');b.textContent=t;
    b.onclick=()=>{set(get()===t?'':t);countryChips(el,get,set)};el.appendChild(b)});
  kwTail(el,COUNTRIES,'nippov2_countries','国',()=>countryChips(el,get,set))};
