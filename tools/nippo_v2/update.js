/* ===== 新しい版のお知らせ（2026-12-17） =====
   iPadで開きっぱなしにしていると、新しい版を出しても古いまま動き続けるので、
   画面に戻ったとき・20分ごとに、このページの最新の版（V2_BUILD）を確かめる。違えば上に「新しい版があります」と出す（押すと読み直す）。
   画面に戻ったときで、入力中でなければ、そのまま読み直す（書いた内容はこの端末に保存済み） */
let newBuild=null;
async function checkBuild(){if(location.protocol==='file:'||newBuild)return;
  try{const r=await fetch(location.pathname+'?vc='+Date.now(),{cache:'no-store'});if(!r.ok)return;
    const m=(await r.text()).match(/const V2_BUILD='([^']+)'/);if(m&&m[1]!==V2_BUILD&&!/__V2_BUILD__/.test(m[1])){newBuild=m[1];showNewBuild()}}catch(e){}}
const busyNow=()=>{const a=document.activeElement;return !!(a&&/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName))||(typeof micOn==='function'&&micOn())||(typeof prevEditing!=='undefined'&&prevEditing)||(typeof sending!=='undefined'&&sending)};
function reloadNew(){location.replace(location.pathname+'?v='+encodeURIComponent((newBuild||'').slice(0,7)))}
// 12/19：「更新する」を押すまで、ほかのところは触れないようにする（画面全体を覆う）。
// ・入力中・🎤中・日報を直している途中・送っている途中は覆わず、上に細い帯だけ出して、終わったら覆う
// ・読み直しても同じ版がまた出るとき（配信の切り替わり途中など）は、閉じ込めないよう帯だけにする
const UPD_KEY='nippov2_updtry';
function updTried(){try{const t=JSON.parse(localStorage.getItem(UPD_KEY)||'null');return !!(t&&t.b===newBuild&&Date.now()-t.at<3*60*1000)}catch(e){return false}}
function goNewBuild(){if(typeof save==='function')try{save()}catch(e){}try{localStorage.setItem(UPD_KEY,JSON.stringify({b:newBuild,at:Date.now()}))}catch(e){}reloadNew()}
function showBar(){if($('newBuildBar'))return;const b=document.createElement('button');b.id='newBuildBar';b.className='newbuild';
  b.textContent='新しい版があります。押すと更新します（書いた内容は消えません）';b.onclick=goNewBuild;document.body.appendChild(b)}
function showLock(){if($('newBuildLock'))return;const bar=$('newBuildBar');if(bar)bar.remove();
  try{const a=document.activeElement;if(a&&a.blur)a.blur()}catch(e){}
  const d=document.createElement('div');d.id='newBuildLock';d.className='newbuild-lock';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');
  d.innerHTML='<div class="nb-box"><div class="nb-ic"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20.5V16h-4.5"/></svg></div><div class="nb-t">新しい版があります</div><div class="nb-s">更新してから続けてください。<br>書いた内容・記録は消えません。</div><button id="newBuildGo" class="nb-go">更新する</button></div>';
  d.addEventListener('touchmove',e=>e.preventDefault(),{passive:false});
  document.body.appendChild(d);document.documentElement.classList.add('nb-locked');$('newBuildGo').onclick=goNewBuild}
let nbWait=null;
function showNewBuild(){if(updTried()){showBar();return}
  if(!busyNow()){showLock();return}
  showBar();const bar=$('newBuildBar');if(bar)bar.textContent='新しい版があります。いまの入力が終わったら更新します';
  if(!nbWait)nbWait=setInterval(()=>{if(busyNow())return;clearInterval(nbWait);nbWait=null;showLock()},2000)}
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if(newBuild&&!busyNow()){reloadNew();return}checkBuild()});
setInterval(checkBuild,20*60*1000);setTimeout(checkBuild,15000);
