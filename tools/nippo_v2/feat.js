
/* ===== インバウンド・口コミ・使う機能 =====
   インバウンド：国（レジから自動）・話せた言語・海外向けの知ったきっかけを組ごとに入れる
   口コミ：組ごとに「話せた」「口コミを頼んだ」「書いてもらえた（どこに）」。日報の「話せた方」「口コミ依頼できた人数」は、ここから自動で数える
   使う機能：お店ごとに、いらない欄を消せる（設定 › 使う機能）。消しても、入れたデータは消えない */
const FEATS=[['rsv','ご予約','記録の画面の「ご予約」'],['ctx','どなたと一緒・どんな集まり','記録の画面の「どなたと一緒？」（お店の中だけの情報）'],['dohan','同伴','「どなたと一緒？」に同伴を出す（バー・ラウンジ向け）'],
  ['mem','おひとりずつの内訳','性別・年代・食べたもの'],['inb','インバウンド','海外のお客さんの欄（国）'],['rev','口コミ','海外のお客さんに口コミをお願いしたか・投稿'] ,
  ['reji','レジ金','締め・送信のレジ金'],['eel','鰻・米の在庫','在庫タブの「鰻・米」'],['stock','棚卸・発注','在庫タブの「棚卸・発注」'],['demo','テスト伝票','記録の画面の「テスト伝票で試す」']];
const featAll=()=>ls.get('nippov2_features',{});
// お店ごとに、はじめは切っておく機能（店長用の設定でオンにできる）。作るときに make_v2.py が入れる
const FEAT_OFF=[];
const feat=k=>{const a=featAll();return k in a?a[k]!==false:!FEAT_OFF.includes(k)};
if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes('nippov2_features'))SHARED_KEYS.push('nippov2_features'); // お店の全部の端末で同じにする
const LANGS=['英語','中国語','韓国語','日本語','翻訳アプリ','身ぶり'];
const INB_SRC=['Googleマップ','TripAdvisor','ホテルの紹介','小紅書'];
const REV_SITES=['Google','食べログ','インスタ投稿','その他'];
let dLang=[],dTalk=false,dAsk=false,dGot=[],dInbOpen=false,dAskN=0,dGotN=0;
// 組の口コミの人数（前の記録は「お願いした」＝その組の全員、投稿＝押したサイトの数）
const askN=c=>c.revAskN!=null?+c.revAskN:(c.revAsk?+c.n||1:0),gotN=c=>c.revGotN!=null?+c.revGotN:(c.revGot||[]).length;

// シートに「海外のお客さん」と「口コミ・会話」の欄を足す
(()=>{const B=$('dpBody'),rv=$('dpRsv').closest('.dp-sec'),opt=$('dpOpt').closest('.dp-sec');
  const inb=document.createElement('div');inb.className='dp-sec';inb.id='inbSec';
  inb.innerHTML=`<button class="inb-toggle" id="inbTgl">🌏 海外のお客さん</button><div id="inbBody"><div class="sec">🌏 海外のお客さん<small class="opt-t">任意</small></div>
    <div id="inbCtyWrap"></div><div class="scroll-row" id="inbLang" style="display:none"></div></div>`;
  rv.after(inb);$('inbCtyWrap').appendChild($('ctyBox'));
  const rev=document.createElement('div');rev.className='dp-sec';rev.id='revSec';
  rev.innerHTML=`<div class="sec">⭐ 口コミ<small class="opt-t">任意・海外のお客さんのときだけ出ます</small></div>
    <div class="rev2" style="grid-template-columns:1fr"><button id="revTalk" style="display:none"></button><button id="revAsk"></button></div>
    <div class="hint" id="revLater">投稿してもらえたかは、営業のあと「締め・送信」の画面で確かめて入れます</div>`;
  opt.before(rev);
  $('inbTgl').onclick=()=>{dInbOpen=true;drawInb()};
  $('revTalk').onclick=()=>{dTalk=!dTalk;drawRev()};$('revAsk').onclick=()=>{dAsk=!dAsk;drawRev()};
  // 締め：口コミのまとめ（今日・今月）と、記録にない分だけ足す欄
  const st=document.querySelector('[data-num="talked"]'),card=st&&st.closest('.card');
  if(card){card.querySelector('h2').firstChild.textContent='インバウンド・口コミ';
    const sum=document.createElement('div');sum.id='revSum';sum.className='rev-sum';card.querySelector('h2').after(sum);
    st.dataset.num='talkedExtra';const sr=document.querySelector('[data-num="review"]');sr.dataset.num='reviewExtra';
    st.previousElementSibling.textContent='話せた方（記録にない分）';sr.previousElementSibling.textContent='口コミ依頼（記録にない分・組）';renderSteppers()}
})();
function drawInb(){const on=feat('inb');$('inbSec').style.display=on?'':'none';if(!on)return;
  const open=dInbOpen||!!qCountry||dLang.length>0;$('inbTgl').style.display=open?'none':'';$('inbBody').style.display=open?'':'none';
  const L=$('inbLang');L.innerHTML='';LANGS.forEach(t=>{const b=document.createElement('button');b.className='chip sm'+(dLang.includes(t)?' on':'');b.textContent=t;
    b.onclick=()=>{const i=dLang.indexOf(t);if(i>=0)dLang.splice(i,1);else dLang.push(t);drawInb()};L.appendChild(b)})}
/* 口コミ（12/17）：依頼は組ごと（この組にお願いしたか）。投稿は営業のあとに締めの画面で確かめて入れる。
   依頼した組は revAsk=true・revAskN=その組の人数（前の記録と同じ形）。日報の「依頼できた方」は組の数 */
function drawRev(){const on=feat('rev');$('revSec').style.display=on?'':'none';if(!on)return;
  const b=$('revAsk'),ask=dAskN>0;b.className=ask?'on':'';b.textContent=ask?'✓ この組に口コミをお願いした':'この組に口コミをお願いした';
  b.onclick=()=>{if(dAskN>0){dAskN=0;dAsk=false;dGotN=0;dGot=[]}else{dAskN=qN||1;dAsk=true}drawRev()};
  $('revLater').style.display=ask?'':'none'}
// 海外のお客さんのときは、知ったきっかけに海外向けの項目も出す（Googleマップ・TripAdvisor など）
{const _dn=drawNew;drawNew=function(){_dn.apply(this,arguments);if(!$('nvSrc'))return;
  if(!feat('dohan'))[...document.querySelectorAll('#nvWith .chip')].forEach(b=>{if(b.textContent.startsWith('同伴')){b.style.display='none';if(dWith==='同伴'){dWith='';dPurpose='';dPSub=''}}});
  applyFeats()}}
{const _dd=drawDeep;drawDeep=function(){_dd.apply(this,arguments);if(!feat('dohan'))[...document.querySelectorAll('#dpRel .chip')].forEach(b=>{if(b.textContent==='同伴')b.style.display='none'})}}
// 国を選んだら、海外の欄を開いて知ったきっかけも出し直す
drawCountry=function(){$('ctyBox').style.display='';const l=$('ctyBox').querySelector('.q-label');if(l)l.textContent='国（レジに入っていれば自動）';
  countryChips($('ctyRow'),()=>qCountry,v=>{qCountry=v;drawRegTx();drawInb();drawNew()})};
// 開くとき・保存するとき
{const _od=openDeep;openDeep=function(orderId,custId){const c=custId!=null?R.customers.find(x=>x.id===custId):null;
  dLang=c?(c.lang||[]).slice():[];dTalk=!!(c&&c.talked);dAsk=!!(c&&c.revAsk);dGot=c?(c.revGot||[]).slice():[];dInbOpen=false;dAskN=c?askN(c):0;dGotN=c?gotN(c):0;
  _od.apply(this,arguments);drawInb();drawRev();applyFeats()}}
{const _dr=doRecord;doRecord=function(){const eid=editId,v={lang:dLang.slice(),talked:dTalk,revAsk:dAskN>0,revAskN:dAskN,revGotN:dGotN,revGot:dGot.slice()};
  _dr.apply(this,arguments);const c=eid!=null?R.customers.find(x=>x.id===eid):R.customers[0];if(c){Object.assign(c,v);syncRev();save();renderCustomers()}}}
// 日報の「話せた方」「口コミ依頼できた人数」＝記録から数えた人数＋記録にない分
function revStats(rep){const cs=(rep||R).customers||[];const n=c=>+c.n||1;
  return {talk:cs.filter(c=>c.talked).reduce((s,c)=>s+n(c),0),askG:cs.filter(c=>askN(c)>0).length,ask:cs.reduce((s,c)=>s+askN(c),0),
    got:cs.reduce((s,c)=>s+gotN(c),0),site:cs.reduce((o,c)=>{(c.revGot||[]).forEach(t=>o[t]=(o[t]||0)+1);return o},{})}}
function syncRev(){if(!feat('rev'))return;const s=revStats();R.talked=s.talk+(+R.talkedExtra||0);R.review=s.askG+(+R.reviewExtra||0)}
{const _ss=renderSteppers;renderSteppers=function(){_ss.apply(this,arguments);drawRevSum()}}
{const _rt=reportText;reportText=function(){syncRev();let t=_rt.apply(this,arguments);
  const g=feat('rev')?revStats().got:0;
  return t.replace(/口コミ依頼できた人数：(\d+)人/,(m,n)=>`依頼できた方：${n}組\n獲得できた方：${g}人`)}}
function drawRevSum(){const e=$('revSum');if(!e)return;e.style.display=feat('rev')?'':'none';if(!feat('rev'))return;syncRev();
  const s=revStats(),m=R.date.slice(0,7),all=allReports();all[R.date]=R;let mA=0,mG=0;
  Object.values(all).forEach(r=>{if(r&&r.date&&r.date.slice(0,7)===m){const x=revStats(r);mA+=x.askG;mG+=x.got}});
  const gs=R.customers.filter(c=>askN(c)||gotN(c)),cty=c=>Object.keys(typeof ctyOf==='function'?ctyOf(c):{}).join('・');
  e.innerHTML=`<div><small>今日</small><b>お願い ${s.askG}組</b><b>投稿 ${s.got}人</b></div>
    <div><small>今月</small><b>お願い ${mA}組</b><b>投稿 ${mG}人</b></div>
    ${gs.length?'<div class="rev-chk-t">投稿してもらえたか（口コミのサイトを見て入れる）</div>':''}
    ${gs.map(c=>`<div class="rev-g2" data-id="${c.id}"><div class="rg-h"><span>${esc(c.time||'')} ${esc(cty(c))}・${+c.n||1}名</span><button class="link" data-ed>組を直す ›</button></div>
      <div class="rev-n"><span>投稿してもらえた人数</span><div class="step" data-got></div></div><div class="scroll-row" data-sites></div></div>`).join('')}
    <div class="hint">お願いした組は、記録の画面の「⭐ 口コミ」で入れます${gs.length?'':'（今日はまだありません）'}</div>`;
  e.querySelectorAll('.rev-g2').forEach(d=>{const c=R.customers.find(x=>x.id===+d.dataset.id);if(!c)return;const n=+c.n||1;
    const done=()=>{if(gotN(c)&&!c.revAsk){c.revAsk=true;c.revAskN=n}syncRev();save();renderCustomers();drawRevSum();if(typeof renderChk==='function')renderChk()};
    d.querySelector('[data-ed]').onclick=()=>openDeep(null,c.id);
    stepper(d.querySelector('[data-got]'),()=>gotN(c),v=>{c.revGotN=Math.max(0,Math.min(v,n));if(!c.revGotN)c.revGot=[];done()},0);
    const S=d.querySelector('[data-sites]');REV_SITES.forEach(t=>{const b=document.createElement('button');const g=c.revGot||[];b.className='chip sm'+(g.includes(t)?' on':'');b.textContent=t;
      b.onclick=()=>{c.revGot=g.includes(t)?g.filter(x=>x!==t):g.concat(t);if(c.revGot.length&&!gotN(c))c.revGotN=1;done()};S.appendChild(b)})})}
// 締めから組を直したら、まとめを出し直す
{const _cd=closeDeep;closeDeep=function(){_cd.apply(this,arguments);if(page==='end')setTimeout(()=>{drawRevSum();renderChk()},260)}}
$('dpX').onclick=()=>closeDeep();document.querySelector('#deep .dp-bg').onclick=()=>closeDeep();
// 記録した組の札：🌏国・言語、⭐口コミ
{const _rc=renderCustomers;renderCustomers=function(){_rc.apply(this,arguments);
  [...document.querySelectorAll('#custList .cust')].forEach((d,i)=>{const c=R.customers[i];if(!c)return;const tags=[];
    if(feat('inb')&&(c.country||(c.lang||[]).length))tags.push(['inb','🌏 '+[c.country,(c.lang||[]).join('・')].filter(Boolean).join('・')]);
    if(feat('rev')&&gotN(c))tags.push(['got','⭐ 口コミ 投稿'+gotN(c)+'人'+((c.revGot||[]).length?'（'+c.revGot.join('・')+'）':'')]);else if(feat('rev')&&askN(c))tags.push(['ask','⭐ 口コミお願い済み']);
    if(!tags.length)return;let t=d.querySelector('.ctags');if(!t){t=document.createElement('div');t.className='ctags';d.querySelector('.tx').appendChild(t)}
    t.insertAdjacentHTML('beforeend',tags.map(([k,v])=>`<span class="${k}">${esc(v)}</span>`).join(''));const td=t.querySelector('.todo');if(td)td.remove()})}}

// 使う機能のオン・オフを画面に反映
function applyFeats(){const sh=(el,on)=>{if(el)el.style.display=on?'':'none'};
  const rv=$('dpRsv')&&$('dpRsv').closest('.dp-sec');sh(rv,feat('rsv'));
  if(!feat('ctx')){sh($('nvRel'),false);sh($('nvPurBox'),false);sh($('oldRel'),false);sh($('dpDohan'),false)}else{sh($('dpDohan'),true)}
  sh($('memSec'),feat('mem'));sh($('inbSec'),feat('inb'));sh($('revSec'),feat('rev'));
  const rc=$('rejiCard');sh(rc,feat('reji'));sh($('demoBox'),feat('demo')||demoOn());
  const seg=$('stSeg');if(seg){const eb=seg.querySelector('[data-st=eel]'),sb=seg.querySelector('[data-st=stock]');sh(eb,feat('eel'));sh(sb,feat('stock'));
    sh(seg,feat('eel')&&feat('stock'));if(page==='stock'){const k=feat('eel')?(feat('stock')?null:'eel'):'stock';if(k)(k==='eel'?eb:sb).click()}}
  sh(document.querySelector('[data-tab=stock]'),feat('eel')||feat('stock'));const rs=$('revSum');if(rs)sh(rs,feat('rev'))}
// 送信前のチェック：レジ金を使わないお店では出さない
{const _rk=renderChk;renderChk=function(){_rk.apply(this,arguments);if(feat('reji'))return;
  [...document.querySelectorAll('#chkList button')].forEach(b=>{if(b.textContent.includes('レジ金'))b.remove()});
  const L=$('chkList'),n=L.children.length,ok=L.querySelectorAll('.ok').length;$('chkCnt').textContent=ok===n?'送信できます 🎉':`あと${n-ok}つ`;$('chkBar').style.width=(ok/n*100)+'%'}}
// 設定：使う機能（スイッチ）
function drawFeatSel(){const el=$('featSel');if(!el)return;el.innerHTML='';
  FEATS.forEach(([k,t,d])=>{const b=document.createElement('label');b.className='feat';
    b.innerHTML=`<span><b>${t}</b><small>${d}</small></span><input type="checkbox" ${feat(k)?'checked':''}><i></i>`;
    b.querySelector('input').onchange=e=>{const a=featAll();if(e.target.checked){if(FEAT_OFF.includes(k))a[k]=true;else delete a[k]}else a[k]=false;ls.set('nippov2_features',a);applyFeats();setVals();renderChk();drawRevSum();renderCustomers()};el.appendChild(b)})}
{const _sv=setVals;setVals=function(){_sv.apply(this,arguments);const v=document.querySelector('[data-val="3"]');if(v)v.textContent=FEATS.filter(([k])=>feat(k)).length+'/'+FEATS.length+' オン'}}
{const _go=go;go=function(p){_go.apply(this,arguments);applyFeats();if(p==='end'){drawRevSum();renderSteppers()}}}
drawFeatSel();setVals();applyFeats();renderCustomers();drawRevSum();
