/* ===== 新しい版のお知らせ（2026-12-17） =====
   iPadで開きっぱなしにしていると、新しい版を出しても古いまま動き続けるので、
   画面に戻ったとき・20分ごとに、このページの最新の版（V2_BUILD）を確かめる。違えば上に「新しい版があります」と出す（押すと読み直す）。
   画面に戻ったときで、入力中でなければ、そのまま読み直す（書いた内容はこの端末に保存済み） */
let newBuild=null;
async function checkBuild(){if(location.protocol==='file:'||newBuild)return;
  try{const r=await fetch(location.pathname+'?vc='+Date.now(),{cache:'no-store'});if(!r.ok)return;
    const m=(await r.text()).match(/const V2_BUILD='([^']+)'/);if(m&&m[1]!==V2_BUILD&&!/__V2_BUILD__/.test(m[1])){newBuild=m[1];showNewBuild()}}catch(e){}}
const busyNow=()=>{const a=document.activeElement;return !!(a&&/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName))||(typeof voiceRec!=='undefined'&&voiceRec)||(typeof prevEditing!=='undefined'&&prevEditing)||(typeof sending!=='undefined'&&sending)};
function reloadNew(){location.replace(location.pathname+'?v='+encodeURIComponent((newBuild||'').slice(0,7)))}
function showNewBuild(){if($('newBuildBar'))return;const b=document.createElement('button');b.id='newBuildBar';b.className='newbuild';
  b.textContent='新しい版があります。押すと更新します（書いた内容は消えません）';b.onclick=()=>{if(typeof save==='function')try{save()}catch(e){}reloadNew()};document.body.appendChild(b)}
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if(newBuild&&!busyNow()){reloadNew();return}checkBuild()});
setInterval(checkBuild,20*60*1000);setTimeout(checkBuild,15000);
