/* ===== 店長用・開発者用の設定 =====
   ・店長用：お店の形を決める設定（使う機能・自動で隠す・営業報告）。お店の全部の端末で同じ
   ・開発者用：試作の切り替え（記録の画面の並び）、版・保存容量、エラーの記録、データの書き出し・読み込み・消す
   どちらも合言葉で開く（別々の合言葉）。設定の画面を出ると閉じる。
   スタッフがうっかり触らないようにするためのもの（本当の鍵ではない：端末に保存した合言葉と見比べるだけ） */
const V2_BUILD='__V2_BUILD__';
// エラーの記録（開発者用で見る。直近20件をこの端末に残す）
const errLog=()=>ls.get('nippov2_errlog',[]);
const pushErr=m=>{const l=errLog();l.unshift({t:new Date().toLocaleString('ja-JP'),p:typeof page!=='undefined'?page:'',m:String(m).slice(0,300)});ls.set('nippov2_errlog',l.slice(0,20))};
addEventListener('error',e=>pushErr((e.message||'エラー')+(e.lineno?' （'+e.lineno+'行目）':'')));
addEventListener('unhandledrejection',e=>pushErr('Promise: '+((e.reason&&e.reason.message)||e.reason)));
if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes('nippov2_admin_pin'))SHARED_KEYS.push('nippov2_admin_pin');
const LOCKS={
  admin:{key:'nippov2_admin_pin',title:'店長用の設定',sub:'お店の全部の端末で同じになる設定です',who:'店長',
    icon:'<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/>',cards:['featSel','ruleSel','repMode','repSortSel']},
  dev:{key:'nippov2_dev_pin',title:'開発者用の設定',sub:'試作の切り替えや、うまく動かないときに調べるための画面です',who:'開発者',
    icon:'<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',cards:['layoutSel']}};
const lockOpen={admin:false,dev:false};
(()=>{const P=$('p-set');if(!P)return;
  // 開発者用の中身（版・保存容量・エラー・データ）
  const dv=document.createElement('div');dv.className='card';dv.innerHTML='<h2>この端末のこと</h2><div id="devInfo"></div>';
  const de=document.createElement('div');de.className='card';de.innerHTML='<h2>エラーの記録<span class="sub">この端末で起きたエラー（直近20件）。うまく動かないときに開発者に見せます</span></h2><div id="devErr"></div>';
  const dd=document.createElement('div');dd.className='card';dd.innerHTML=`<h2>データ<span class="sub">この端末に保存している日報・常連さん・設定（試作版の分だけ）</span></h2>
    <div class="dev-btns"><button class="reg" id="devExp">書き出す（ファイルに保存）</button><button class="reg" id="devImp">読み込む</button><input type="file" id="devFile" accept=".json,application/json" style="display:none">
    <button class="reg danger" id="devClr">この端末のデータを全部消す</button></div>`;
  P.append(dv,de,dd);
  const list=document.querySelector('#p-set .slist').parentNode,g=document.createElement('div');g.className='grp';g.textContent='店長用・開発者用';
  const sl=document.createElement('div');sl.className='slist';list.append(g,sl);
  Object.entries(LOCKS).forEach(([k,L])=>{
    const card=document.createElement('div');card.className='card';card.id=k+'Card';
    card.innerHTML=`<h2>${L.title}<span class="sub">${L.sub}</span></h2><div id="${k}Lock"></div><div id="${k}Body"></div>`;P.appendChild(card);
    const cards=L.cards.map(id=>$(id)&&$(id).closest('.card')).filter(Boolean).concat(k==='dev'?[dv,de,dd]:[]);
    cards.forEach(c=>{const i=setCards.indexOf(c);
      if(i>=0){const v=document.querySelector(`[data-val="${i}"]`);if(v)v.closest('button').remove();setCards[i]=document.createElement('div')} // 一覧から外す（番号はずらさない）
      c.style.display='';$(k+'Body').appendChild(c)});
    const i=setCards.length;setCards.push(card);card.style.display='none';
    const b=document.createElement('button');b.innerHTML=`<svg viewBox="0 0 24 24">${L.icon}</svg>${L.title}<span class="val" id="${k}Val"></span><span class="chev">›</span>`;
    b.onclick=()=>{openSetSub(i);drawLock(k)};sl.appendChild(b)});
  document.querySelectorAll('#p-set .slist').forEach(l=>{if(!l.children.length){const g2=l.previousElementSibling;if(g2&&g2.classList.contains('grp'))g2.remove();l.remove()}});
  $('devExp').onclick=devExport;$('devImp').onclick=()=>$('devFile').click();$('devFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)devImport(f)};
  $('devClr').onclick=()=>{if(!confirm('この端末の試作版のデータ（日報・常連さん・設定）を全部消します。\n先に「書き出す」で保存しておくと戻せます。消しますか？'))return;
    if(!confirm('本当に消しますか？（元に戻せません）'))return;
    Object.keys(localStorage).filter(x=>x.startsWith('nippov2_')).forEach(x=>localStorage.removeItem(x));location.reload()};
})();
// 今は合言葉なしで開く（true にすると、また合言葉で開くようになる）
const USE_LOCK=false;
const lockPin=k=>ls.get(LOCKS[k].key,'');
function drawLock(k){const L=LOCKS[k],Lk=$(k+'Lock'),B=$(k+'Body');if(!Lk)return;
  if(!USE_LOCK){$(k+'Val').textContent='';B.style.display='';Lk.innerHTML='';if(k==='dev')drawDev();return}
  const pin=lockPin(k),open=lockOpen[k];
  $(k+'Val').textContent=open?'開いています':pin?'🔒':'合言葉 未設定';
  B.style.display=open?'':'none';Lk.innerHTML='';
  if(open){Lk.innerHTML=`<div class="adm-bar"><span>🔓 開いています（設定の画面を出ると閉じます）</span><button class="link" data-chg>合言葉を変える</button></div>`;
    Lk.querySelector('[data-chg]').onclick=()=>{lockOpen[k]=false;ls.set(L.key,'');drawLock(k);toast('新しい合言葉を決めてください')};
    if(k==='dev')drawDev();return}
  const set=!pin;Lk.innerHTML=`<div class="adm-lock"><div class="hint">${set?`はじめに、${L.who}用の合言葉を決めます（4文字以上）。ほかの人には伝えないでください`:`${L.who}用の合言葉を入れてください`}</div>
    <input type="password" class="free" data-p1 autocomplete="off" placeholder="${set?'新しい合言葉':'合言葉'}">
    ${set?'<input type="password" class="free" data-p2 autocomplete="off" placeholder="もう一度">':''}<button class="reg new" data-go>${set?'合言葉を決めて開く':'開く'}</button></div>`;
  const p1=Lk.querySelector('[data-p1]'),p2=Lk.querySelector('[data-p2]');
  const go2=()=>{const v=p1.value.trim();
    if(set){if(v.length<4)return toast('4文字以上にしてください');if(v!==p2.value.trim())return toast('2つの合言葉が違います');ls.set(L.key,v);lockOpen[k]=true;toast('合言葉を決めました')}
    else{if(v!==pin){p1.value='';return toast('合言葉が違います')}lockOpen[k]=true}
    drawLock(k)};
  Lk.querySelector('[data-go]').onclick=go2;p1.onkeydown=e=>{if(e.key==='Enter')go2()}}
const drawLocks=()=>Object.keys(LOCKS).forEach(drawLock);
// 開発者用：版・保存容量・エラー
function drawDev(){const keys=Object.keys(localStorage).filter(x=>x.startsWith('nippov2_'));
  let all=0,mine=0;Object.keys(localStorage).forEach(x=>{const n=(x.length+(localStorage.getItem(x)||'').length)*2;all+=n;if(x.startsWith('nippov2_'))mine+=n});
  const kb=n=>(n/1024).toFixed(0)+'KB';
  $('devInfo').innerHTML=`<div class="dev-kv"><span>版</span><b>${esc(V2_BUILD)}</b><span>保存している量</span><b>${kb(mine)}（この端末のアプリ全部で ${kb(all)}／目安の上限 5,000KB）</b>
    <span>保存している項目</span><b>${keys.length}件</b><span>画面の大きさ</span><b>${innerWidth}×${innerHeight}</b><span>ブラウザ</span><b>${esc(navigator.userAgent.replace(/^Mozilla\/5\.0 /,'').slice(0,90))}</b></div>`;
  const l=errLog();$('devErr').innerHTML=l.length?l.map(e=>`<div class="dev-err"><small>${esc(e.t)}${e.p?'・'+esc(e.p):''}</small>${esc(e.m)}</div>`).join('')+'<button class="link" id="devErrClr">記録を消す</button>':'<div class="hint">エラーは起きていません</div>';
  const c=$('devErrClr');if(c)c.onclick=()=>{ls.set('nippov2_errlog',[]);drawDev()}}
function devExport(){const o={};Object.keys(localStorage).filter(x=>x.startsWith('nippov2_')&&!/_pin$|_sqkey$/.test(x)).forEach(x=>o[x]=localStorage.getItem(x));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({app:'nippov2',build:V2_BUILD,at:new Date().toISOString(),data:o},null,1)],{type:'application/json'}));
  a.download='nippo2-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);toast('書き出しました（合言葉は入れていません）')}
function devImport(f){const r=new FileReader();r.onload=()=>{let j;try{j=JSON.parse(r.result)}catch(e){return toast('ファイルを読めませんでした')}
  if(!j||j.app!=='nippov2'||!j.data)return toast('この試作版で書き出したファイルではありません');
  const n=Object.keys(j.data).length;if(!confirm(`${j.at?j.at.slice(0,10)+'に':''}書き出したデータ（${n}件）を読み込みます。同じ項目は上書きされます。よろしいですか？`))return;
  Object.entries(j.data).forEach(([k,v])=>{if(k.startsWith('nippov2_'))localStorage.setItem(k,v)});toast('読み込みました。開き直します');setTimeout(()=>location.reload(),800)};r.readAsText(f)}
// 設定の画面を出たら閉じる
{const f=closeSetSub;closeSetSub=function(){lockOpen.admin=lockOpen.dev=false;f.apply(this,arguments);drawLocks()}}
{const f=go;go=function(p){if(page==='set'&&p!=='set')lockOpen.admin=lockOpen.dev=false;f.apply(this,arguments);if(p==='set')drawLocks()}}
$('setBack').onclick=()=>closeSetSub();
drawLocks();
