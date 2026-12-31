/* ===== 新しい版のお知らせ（2026-12-17） =====
   iPadで開きっぱなしにしていると、新しい版を出しても古いまま動き続けるので、
   画面に戻ったとき・20分ごとに、このページの最新の版（V2_BUILD）を確かめる。違えば上に「新しい版があります」と出す（押すと読み直す）。
   画面に戻ったときで、入力中でなければ、そのまま読み直す（書いた内容はこの端末に保存済み） */
let newBuild=null;
async function checkBuild(){if(location.protocol==='file:'||newBuild)return;
  try{const r=await fetch(location.pathname+'?vc='+Date.now(),{cache:'no-store'});if(!r.ok)return;
    const t=await r.text();const m=t.match(/const V2_BUILD='([^']+)'/);if(m&&m[1]!==V2_BUILD&&!/__V2_BUILD__/.test(m[1])){newBuild=m[1];newNews=readNews(t);showNewBuild()}}catch(e){}}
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
  d.innerHTML='<div class="nb-box"><div class="nb-ic"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 20.5V16h-4.5"/></svg></div><div class="nb-t">新しい版があります</div><div class="nb-s">更新してから続けてください。<br>書いた内容・記録は消えません。</div>'+newsHtml(newsDiff(newNews),'今回の変更')+'<button id="newBuildGo" class="nb-go">更新する</button></div>';
  d.addEventListener('touchmove',e=>e.preventDefault(),{passive:false});
  document.body.appendChild(d);document.documentElement.classList.add('nb-locked');$('newBuildGo').onclick=goNewBuild;if(newNews&&newNews[0])newsMark(newNews[0])}
let nbWait=null;
function showNewBuild(){if(updTried()){showBar();return}
  if(!busyNow()){showLock();return}
  showBar();const bar=$('newBuildBar');if(bar)bar.textContent='新しい版があります。今の入力が終わったら更新します';
  if(!nbWait)nbWait=setInterval(()=>{if(busyNow())return;clearInterval(nbWait);nbWait=null;showLock()},2000)}
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if(newBuild&&!busyNow()){reloadNew();return}checkBuild()});
setInterval(checkBuild,20*60*1000);setTimeout(checkBuild,15000);

/* 12/21：何が変わったかを短く出す（V2_NEWS は news.js）。
   ・「新しい版があります」の画面：新しい版の変更のうち、今の版にないものを出す（読めなければ出さない）
   ・更新したあと：この端末でまだ見ていない変更があれば「更新しました」の小さな画面で出す（自動で読み直したときなど） */
var newNews=null;
const NEWS_KEY='nippov2_newsSeen';
function readNews(t){try{const m=t.match(/var V2_NEWS=(\[[\s\S]*?\]);\/\/NEWS_END/);return m?JSON.parse(m[1]):null}catch(e){return null}}
const newsSig=e=>e?e[0]+'|'+e[1].join('/'):'';
function newsDiff(nn){if(!nn||!nn.length)return [];const have=new Set([].concat(...(typeof V2_NEWS!=='undefined'?V2_NEWS:[]).map(e=>e[1])));
  const a=[].concat(...nn.map(e=>e[1])).filter(x=>!have.has(x));return (a.length?a:nn[0][1]).slice(0,12)}
function newsHtml(items,title){if(!items||!items.length)return '';return '<div class="nb-news"><b>'+title+'</b><ul>'+items.map(x=>'<li>'+String(x).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))+'</li>').join('')+'</ul></div>'}
function newsMark(e){try{localStorage.setItem(NEWS_KEY,newsSig(e))}catch(x){}}
function newsAfter(){if(window.__noNews||(navigator.webdriver&&!window.__news)||typeof V2_NEWS==='undefined'||!V2_NEWS.length)return;let seen=null;try{seen=localStorage.getItem(NEWS_KEY)}catch(e){return}
  const top=V2_NEWS[0];if(seen===newsSig(top))return;
  // まだ見ていない分（前に見たところまで・多くても3回分。初めての端末は最新の1回分だけ）
  let items=[];for(const e of V2_NEWS.slice(0,seen?3:1)){if(newsSig(e)===seen)break;items=items.concat(e[1])}
  newsMark(top);if(!items.length)return;
  const d=document.createElement('div');d.id='newsDone';d.className='newbuild-lock news-done';d.setAttribute('role','dialog');
  d.innerHTML='<div class="nb-box"><div class="nb-t">更新しました</div>'+newsHtml(items.slice(0,12),'今回の変更')+'<button id="newsOk" class="nb-go">OK</button></div>';
  d.onclick=e=>{if(e.target===d||e.target.id==='newsOk')d.remove()};document.body.appendChild(d)}
setTimeout(newsAfter,1200);
