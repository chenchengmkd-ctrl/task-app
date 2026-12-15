/* ===== 店長用の設定 =====
   お店の形を決める設定（記録の画面の並び・使う機能・自動で隠す・営業報告）を1か所にまとめ、合言葉で開く。
   スタッフがうっかり触って、お店の形が崩れないようにするためのもの（本当の鍵ではない：端末に保存した合言葉と見比べるだけ） */
if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes('nippov2_admin_pin'))SHARED_KEYS.push('nippov2_admin_pin');
let adminOpen=false;
(()=>{const P=$('p-set');if(!P)return;
  const ids=['layoutSel','featSel','ruleSel','repMode','repSortSel'];
  const cards=ids.map(id=>$(id)&&$(id).closest('.card')).filter(Boolean);
  const card=document.createElement('div');card.className='card';card.id='adminCard';
  card.innerHTML='<h2>店長用の設定<span class="sub">お店の全部の端末で同じになる設定です。合言葉を知っている人だけが変えられます</span></h2><div id="adminLock"></div><div id="adminBody"></div>';
  P.appendChild(card);
  cards.forEach(c=>{const i=setCards.indexOf(c);
    if(i>=0){const v=document.querySelector(`[data-val="${i}"]`);if(v)v.closest('button').remove();setCards[i]=document.createElement('div')} // 一覧から外す（番号はずらさない）
    c.style.display='';$('adminBody').appendChild(c)});
  document.querySelectorAll('#p-set .slist').forEach(l=>{if(!l.children.length){const g=l.previousElementSibling;if(g&&g.classList.contains('grp'))g.remove();l.remove()}});
  // 一覧のいちばん下に「店長用」
  const i=setCards.length;setCards.push(card);card.style.display='none';
  const list=document.querySelector('#p-set .slist').parentNode,g=document.createElement('div');g.className='grp';g.textContent='店長用';
  const sl=document.createElement('div');sl.className='slist';const b=document.createElement('button');
  b.innerHTML=`<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3"/></svg>店長用の設定<span class="val" id="adminVal"></span><span class="chev">›</span>`;
  b.onclick=()=>{openSetSub(i);drawAdmin()};sl.appendChild(b);list.append(g,sl)})();
const adminPin=()=>ls.get('nippov2_admin_pin','');
function drawAdmin(){const L=$('adminLock'),B=$('adminBody');if(!L)return;const pin=adminPin();
  $('adminVal').textContent=adminOpen?'開いています':pin?'🔒':'合言葉 未設定';
  B.style.display=adminOpen?'':'none';L.innerHTML='';
  if(adminOpen){L.innerHTML='<div class="adm-bar"><span>🔓 開いています（設定の画面を出ると閉じます）</span><button class="link" id="admChg">合言葉を変える</button></div>';
    $('admChg').onclick=()=>{adminOpen=false;ls.set('nippov2_admin_pin','');drawAdmin();toast('新しい合言葉を決めてください')};return}
  const set=!pin;L.innerHTML=`<div class="adm-lock"><div class="hint">${set?'はじめに、店長用の合言葉を決めます（4文字以上）。スタッフには伝えないでください':'店長用の合言葉を入れてください'}</div>
    <input type="password" id="admPin" class="free" autocomplete="off" placeholder="${set?'新しい合言葉':'合言葉'}">
    ${set?'<input type="password" id="admPin2" class="free" autocomplete="off" placeholder="もう一度">':''}<button class="reg new" id="admGo">${set?'合言葉を決めて開く':'開く'}</button></div>`;
  const go2=()=>{const v=$('admPin').value.trim();
    if(set){if(v.length<4)return toast('4文字以上にしてください');if(v!==$('admPin2').value.trim())return toast('2つの合言葉が違います');ls.set('nippov2_admin_pin',v);adminOpen=true;toast('合言葉を決めました')}
    else{if(v!==pin){$('admPin').value='';return toast('合言葉が違います')}adminOpen=true}
    drawAdmin()};
  $('admGo').onclick=go2;$('admPin').onkeydown=e=>{if(e.key==='Enter')go2()}}
// 設定の画面を出たら閉じる
{const f=closeSetSub;closeSetSub=function(){adminOpen=false;f.apply(this,arguments);drawAdmin()}}
{const f=go;go=function(p){if(page==='set'&&p!=='set')adminOpen=false;f.apply(this,arguments);if(p==='set')drawAdmin()}}
$('setBack').onclick=()=>closeSetSub();
drawAdmin();
