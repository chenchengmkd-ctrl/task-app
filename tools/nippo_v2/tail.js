/* ===== 動き（Muse風） ===== */
// 開いたときの「日報」をすっと消す
setTimeout(()=>{const sp=$('splash');if(sp){sp.classList.add('hide');setTimeout(()=>sp.remove(),600)}},350);
// 下のタブ：濃い丸を、今いるタブの位置へすべらせる
const tabPill=document.createElement('span');tabPill.className='pill';$('tabbar').prepend(tabPill);
function moveTabPill(){const on=document.querySelector('.tabbar button.on');if(!on){tabPill.style.opacity=0;return}
  tabPill.style.opacity=1;tabPill.style.width=on.offsetWidth+'px';tabPill.style.transform=`translateX(${on.offsetLeft}px)`}
requestAnimationFrame(()=>{moveTabPill();requestAnimationFrame(()=>$('tabbar').classList.add('ready'))});
addEventListener('resize',moveTabPill);
// 画面を切り替える動きの途中で測ると位置がずれるので、動きが終わってからもう一度合わせる
let tabPillT=0;function moveTabPillSoon(){clearTimeout(tabPillT);tabPillT=setTimeout(moveTabPill,340)}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{b.classList.remove('bounce');void b.offsetWidth;b.classList.add('bounce')}));
// 画面の切り替え：ふわっと出す（タブを横に移るときは、その向きにすべらせる）
const TAB_ORDER=['today','reg','stock','hist','set'];
const tabOf=p=>['start','form','end','prev'].includes(p)?'today':p;
let prevPage=page,slideDir='';
{const _go=go;go=function(p){const from=page;_go.apply(this,arguments);
  const el=$('p-'+p);if(el&&from!==p){el.classList.remove('enter','enter-l','enter-r');void el.offsetWidth;
    const a=TAB_ORDER.indexOf(tabOf(from)),b=TAB_ORDER.indexOf(tabOf(p));
    const st=['start','form','end'];const sa=st.indexOf(from),sb=st.indexOf(p);
    el.classList.add(a!==b?(b>a?'enter-l':'enter-r'):(sa>=0&&sb>=0)?(sb>sa?'enter-l':'enter-r'):'enter')}
  moveTabPill();moveTabPillSoon()}}
// 横にスワイプ：下のタブを左右に移る（横に流れる言葉ボタンの列や、入力欄の上では動かさない）
// 指の下に横スクロールできる所（伝票の一覧など）があれば、そちらを優先する
function hScroller(el){for(;el&&el!==document.body;el=el.parentElement){const o=getComputedStyle(el).overflowX;if((o==='auto'||o==='scroll')&&el.scrollWidth>el.clientWidth+2)return el}return null}
(()=>{let x0=null,y0=0,t0=0;
  addEventListener('touchstart',e=>{if(document.querySelector('.sheet-bg')){x0=null;return}
    const el=e.target.closest('#deep,.scroll-row,#sqBox,#slipList,input,textarea,select,.flow,.tabbar,.bar')||hScroller(e.target);x0=el?null:e.touches[0].clientX;y0=e.touches[0].clientY;t0=Date.now()},{passive:true});
  addEventListener('touchend',e=>{if(x0==null)return;const t=e.changedTouches[0],dx=t.clientX-x0,dy=t.clientY-y0;x0=null;
    if(Math.abs(dx)<70||Math.abs(dy)>Math.abs(dx)*.6||Date.now()-t0>600)return;
    if(page==='form'&&dx<0){go('end');return}if(page==='end'&&dx>0){go('form');return} // 12/19 記録⇄締めはスワイプでも移れる
    const i=TAB_ORDER.indexOf(tabOf(page)),j=i+(dx<0?1:-1);if(j<0||j>=TAB_ORDER.length)return;
    document.querySelector(`[data-tab="${TAB_ORDER[j]}"]`).click()},{passive:true});
})();
// シート：閉じるときは下へすべって消える。上のつまみ（またはシートの上の方）を下に引っぱっても閉じる
{const _rm=Element.prototype.remove;
  Element.prototype.remove=function(){
    if(this.classList&&this.classList.contains('sheet-bg')&&!this._closing&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      this._closing=true;this.classList.add('closing');setTimeout(()=>_rm.call(this),220);return}
    return _rm.call(this)}}
(()=>{let sh=null,y0=0,dy=0;
  addEventListener('touchstart',e=>{const s=e.target.closest('.sheet');if(!s||s.scrollTop>0||e.target.closest('input,textarea,select')){sh=null;return}
    if(e.touches[0].clientY-s.getBoundingClientRect().top>90){sh=null;return}sh=s;y0=e.touches[0].clientY;dy=0;s.style.transition='none'},{passive:true});
  addEventListener('touchmove',e=>{if(!sh)return;dy=Math.max(0,e.touches[0].clientY-y0);sh.style.transform=`translateY(${dy}px)`},{passive:true});
  addEventListener('touchend',()=>{if(!sh)return;const s=sh;sh=null;s.style.transition='transform .3s cubic-bezier(.2,1,.3,1)';
    if(dy>110){s.style.transform='translateY(100%)';const bg=s.parentElement;setTimeout(()=>bg.dispatchEvent(new MouseEvent('click',{bubbles:true})),120)}
    else s.style.transform=''},{passive:true});
})();
// 記録した組：一番新しい組を、すっと入れる
{let lastN=(R.customers||[]).length;const _rc=renderCustomers;renderCustomers=function(){_rc.apply(this,arguments);
  const n=(R.customers||[]).length;if(n>lastN){const f=document.querySelector('#custList .cust');if(f){f.classList.add('new')}}lastN=n}}

/* ===== タイミーを参考に ===== */
// 日付は「今日」「昨日」の2つから選ぶ（深夜0時すぎに前の日の分を書くとき用）
function renderDstrip(){const box=$('dstrip');if(!box)return;box.innerHTML='';
  const t=new Date(todayStr()+'T00:00');
  for(let i=0;i<1;i++){const d=new Date(t);d.setDate(t.getDate()-i);
    const k=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,w=d.getDay();
    const b=document.createElement('button');b.className=k===R.date?'on':'';
    b.innerHTML=`${i===0?'今日':i===1?'昨日':d.getDate()}<small class="${w===0?'sun':w===6?'sat':''}">${i<2?(d.getMonth()+1)+'/'+d.getDate():'日月火水木金土'[w]}</small>`;
    b.onclick=()=>{if(k===R.date)return;$('date').value=k;$('date').dispatchEvent(new Event('change'))};box.appendChild(b)}
  // 履歴から前の日を開いたときだけ、その日も表示
  const y=new Date(t);
  if(R.date&&R.date<`${y.getFullYear()}-${String(y.getMonth()+1).padStart(2,'0')}-${String(y.getDate()).padStart(2,'0')}`){const [,m,dd]=R.date.split('-').map(Number);
    const b=document.createElement('button');b.className='on';b.innerHTML=`${dd}<small>${m}/${dd}</small>`;box.appendChild(b)}}
{const _rs=renderStart;renderStart=function(){_rs.apply(this,arguments);renderDstrip()}}
$('date').addEventListener('change',()=>setTimeout(renderDstrip,0));
renderDstrip();
// 設定：一覧（アイコン・名前・›）から選ぶと、その設定だけが右から入ってくる。左上の「‹ 設定」で戻る
const SET_ICONS=['<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor"/>',
 '<path d="M9 15l6-6M10.5 6.5l1.8-1.8a4 4 0 0 1 5.7 5.7l-1.8 1.8M13.5 17.5l-1.8 1.8a4 4 0 0 1-5.7-5.7l1.8-1.8"/>',
 '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/>', '<rect x="3" y="7" width="18" height="10" rx="5"/><circle cx="15" cy="12" r="3"/>', '<path d="M4 19V9M10 19V5M16 19v-7M21 19H3"/>','<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
 '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/>',
 '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
 '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>'];
let setSub=null;
const setCards=[...document.querySelectorAll('#p-set > .card')];
const setGrps=[...document.querySelectorAll('#p-set > .grp')];
const setList=document.createElement('div');
(()=>{const p=$('p-set'),head=p.querySelector('.pagehead');let cur=null;
  // 見出し（見た目・つなぐ・日報・在庫）ごとに、一覧の箱を作る
  [...p.children].forEach(el=>{if(el.classList.contains('grp')){const g=document.createElement('div');g.className='grp';g.textContent=el.textContent;setList.appendChild(g);cur=document.createElement('div');cur.className='slist';setList.appendChild(cur)}
    else if(el.classList.contains('card')&&cur){const i=setCards.indexOf(el);const h=el.querySelector('h2');const title=[...h.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();
      const b=document.createElement('button');b.innerHTML=`<svg viewBox="0 0 24 24">${SET_ICONS[i]||SET_ICONS[3]}</svg>${esc(title.replace(/^在庫：/,''))}<span class="val" data-val="${i}"></span><span class="chev">›</span>`;
      b.onclick=()=>openSetSub(i);cur.appendChild(b)}});
  head.after(setList);
  const back=document.createElement('button');back.className='sback';back.id='setBack';back.innerHTML='<b>‹</b>設定';back.style.display='none';back.onclick=()=>closeSetSub();head.after(back);
  setGrps.forEach(g=>g.style.display='none');setCards.forEach(c=>c.style.display='none');
})();
function setVals(){const th=THEMES.find(t=>t[0]===(document.documentElement.dataset.theme||'sky'));const v=document.querySelector('[data-val="0"]');if(v&&th)v.textContent=th[1];
  const k=document.querySelector('[data-val="1"]');if(k)k.textContent=ls.get('nippov2_sqkey','')?'設定済み':'未設定'}
function openSetSub(i){setSub=i;const p=$('p-set');setList.style.display='none';p.querySelector('.pagehead').style.display='none';$('setBack').style.display='flex';
  setCards.forEach((c,j)=>c.style.display=j===i?'block':'none');p.classList.remove('enter','enter-l','enter-r');void p.offsetWidth;p.classList.add('enter-l');scrollTo(0,0)}
function closeSetSub(){if(setSub==null)return;setSub=null;const p=$('p-set');setList.style.display='';p.querySelector('.pagehead').style.display='';$('setBack').style.display='none';
  setCards.forEach(c=>c.style.display='none');setVals();p.classList.remove('enter','enter-l','enter-r');void p.offsetWidth;p.classList.add('enter-r');scrollTo(0,0)}
{const _go=go;go=function(p){if(p==='set'||page==='set'){setSub=null;setList.style.display='';$('p-set').querySelector('.pagehead').style.display='';$('setBack').style.display='none';setCards.forEach(c=>c.style.display='none')}_go.apply(this,arguments);if(p==='set')setVals()}}
{const _rt=renderThemes;renderThemes=function(){_rt.apply(this,arguments);setVals()}}
// 設定の中の画面では、右にスワイプすると一覧へ戻る（タブは移らない）
addEventListener('touchstart',e=>{if(page==='set'&&setSub!=null){window._sx=e.touches[0].clientX;window._sy=e.touches[0].clientY}else window._sx=null},{passive:true,capture:true});
addEventListener('touchend',e=>{if(window._sx==null)return;const t=e.changedTouches[0],dx=t.clientX-window._sx,dy=t.clientY-window._sy;window._sx=null;
  if(dx>70&&Math.abs(dy)<Math.abs(dx)*.6){e.stopImmediatePropagation();closeSetSub()}},{capture:true});
// USENレジを手で読み込むときは、真ん中にくるくるを出す
{const _fs=fetchSquare;fetchSquare=async function(manual){const busy=manual&&!sqBusy;if(busy)$('busy').classList.add('on');
  try{return await _fs.apply(this,arguments)}finally{if(busy)$('busy').classList.remove('on')}}}

/* ===== UX ===== */
// 浮かぶ「記録する」ボタン：本物のボタンが見えていないときだけ出す（文字と押せる・押せないは本物と同じ）
(()=>{const fab=$('fabCommit'),bc=$('btnCommit');let visible=true;
  const sync=()=>{fab.textContent=bc.textContent;fab.classList.toggle('off',bc.classList.contains('off'));
    fab.classList.toggle('show',page==='form'&&!visible&&(!bc.classList.contains('off')||scrollY>260)&&!document.querySelector('.sheet-bg'))};
  addEventListener('scroll',()=>sync(),{passive:true});
  new IntersectionObserver(es=>{visible=es[0].isIntersecting;sync()},{rootMargin:'0px 0px -90px 0px'}).observe(bc);
  new MutationObserver(sync).observe(bc,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['class']});
  fab.onclick=()=>bc.click();
  const _go=go;go=function(){_go.apply(this,arguments);sync()};
  new MutationObserver(sync).observe(document.body,{childList:true});
})();
// 送信前のチェック：できたら ✓、まだのものは押すとその場所へ連れていく
function renderChk(){const L=$('chkList');if(!L)return;
  const left=SQ&&SQ.date===R.date?unassigned().length:0,miss=R.customers.filter(c=>!c.src).length;
  const items=[
    [R.customers.length>0,R.customers.length?`会計を記録（${R.customers.length}組）`:'会計を記録（まだ0組）','記録へ',()=>go('form')],
    [!left,left?`レジの会計で、まだ記録していないもの ${left}件`:'レジの会計は、全部記録済み','記録へ',()=>go('form')],
    [!miss,miss?`来店経緯を選んでいない記録 ${miss}件`:'来店経緯は全部選んである','記録へ',()=>go('form')],
    [R.sales!==''&&R.sales!=null,'本日売上が入っている','入力へ',()=>{$('sales').focus();$('sales').scrollIntoView({behavior:'smooth',block:'center'})}],
    [/確定済み/.test($('rejiSend').textContent),'レジ金を確定した','確定へ',()=>{const g=$('rejiCard');g.scrollIntoView({behavior:'smooth',block:'start'})}],
    [!!R.regChecked,'精算画面と見比べた（必須）','確認へ',()=>{const g=$('regChkBox');g.scrollIntoView({behavior:'smooth',block:'center'});g.classList.remove('flash');void g.offsetWidth;g.classList.add('flash')}]];
  const done=items.filter(x=>x[0]).length;
  $('chkCnt').textContent=done===items.length?'送信できます 🎉':`あと${items.length-done}つ`;$('chkBar').style.width=(done/items.length*100)+'%';
  L.innerHTML='';items.forEach(([ok,t,go2,fn])=>{const b=document.createElement('button');b.className=ok?'ok':'';
    b.innerHTML=`<span class="mk">${ok?'✓':''}</span><span class="t">${esc(t)}</span><small>${go2} ›</small>`;if(!ok)b.onclick=fn;L.appendChild(b)})}
{const _go=go;go=function(p){_go.apply(this,arguments);if(p==='end')renderChk()}}
$('p-end').addEventListener('input',()=>setTimeout(renderChk,0));$('p-end').addEventListener('change',()=>setTimeout(renderChk,0));
{const _rs=renderSales;renderSales=function(){_rs.apply(this,arguments);renderChk()}}
// はじめてのガイド：一度×で閉じたら出さない（この端末だけ）
(()=>{const g=$('guide');$('guideX').onclick=()=>{g.style.display='none'};
  const q=$('helpQ');if(q)q.onclick=()=>{if(g.style.display==='block'){g.style.display='none';return}
    if(typeof go==='function'&&page!=='start')go('start');g.style.display='block';window.scrollTo({top:0,behavior:'smooth'})}})();
// 記録したら、上の ② の「○組 記録済み」を弾ませる
{let n0=(R.customers||[]).length;const _rf=renderFlow;renderFlow=function(){_rf.apply(this,arguments);const n=(R.customers||[]).length;
  if(n>n0){const b=document.querySelector('#flow [data-step=form]');if(b){b.classList.remove('bump');void b.offsetWidth;b.classList.add('bump')}}n0=n}}
// 在庫：上の切り替え（鰻・米／棚卸・発注）。レジ金は「③ 締め・送信」へ移したで1つずつ出す。まだ確定していないものには赤い点
(()=>{const seg=$('stSeg');if(!seg)return;const knob=document.createElement('span');knob.className='knob';seg.prepend(knob);
  const parts={eel:['eelCard'],stock:['stockCard','stockBringCard',null]};
  const side=document.querySelector('#p-stock .st-side');
  let cur=ls.get('nippov2_stseg','eel');if(!parts[cur])cur='eel';
  function show(k){cur=k;ls.set('nippov2_stseg',k);
    ['eelCard','stockCard'].forEach(id=>{const e=$(id);if(e)e.style.display=parts[k].includes(id)?'':'none'});
    if(side)side.style.display=k==='stock'?'':'none';
    seg.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.st===k));
    const on=seg.querySelector('button.on');if(on){knob.style.width=on.offsetWidth+'px';knob.style.transform=`translateX(${on.offsetLeft-4}px)`}
    const pg=$('p-stock');pg.classList.remove('enter');void pg.offsetWidth;pg.classList.add('enter')}
  function marks(){const sent={eel:'eelSend',stock:'stockSend'};
    seg.querySelectorAll('button').forEach(b=>{const btn=$(sent[b.dataset.st]);const done=btn&&/確定済み/.test(btn.textContent);
      b.querySelectorAll('.dot,.ok').forEach(x=>x.remove());const m=document.createElement('span');m.className=done?'ok':'dot';m.textContent=done?'✓':'';b.appendChild(m)})}
  seg.querySelectorAll('button').forEach(b=>b.onclick=()=>show(b.dataset.st));
  {const _go=go;go=function(p){_go.apply(this,arguments);if(p==='stock'){show(cur);marks()}}}
  const mo=new MutationObserver(marks);['eelSend','stockSend'].forEach(id=>{const e=$(id);if(e)mo.observe(e,{subtree:true,childList:true,characterData:true})});
  addEventListener('resize',()=>{if(page==='stock')show(cur)});
})();

// レジ金は「③ 締め・送信」の売上の確認の下へ（閉店の作業の流れでまとめて入れられるように）
(()=>{const rc=$('rejiCard'),sc=$('regChkBox')&&$('regChkBox').closest('.card');if(!rc||!sc)return;rc.style.display='';sc.after(rc);
  new MutationObserver(()=>renderChk()).observe($('rejiSend'),{subtree:true,childList:true,characterData:true})})();
// 言葉ボタンの最後は「✏️ 追加・編集」1つだけ（12/17：編集の中で追加もできるので「＋追加」はなくした）
kwTail=function(box,defs,key,title,redraw){const e=document.createElement('button');e.className='chip add';e.textContent='✏️ 追加・編集';
  e.onclick=()=>openKwEditor(title,defs,key,redraw);box.appendChild(e)};
document.querySelectorAll('.chip.add').forEach(b=>{if(b.textContent==='＋追加')b.remove();else if(b.textContent==='✏️編集')b.textContent='✏️ 追加・編集'});
