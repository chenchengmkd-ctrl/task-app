/* ===== 確定の前に、日報の文を見て直す（12/19） =====
   締めの画面のボタンは「日報を確認する」。押すと、アームズに渡す文をそのまま出す画面（プレビュー）に進む。
   そこで文をタップして直し（AIが整えた言い回し・名前・数字など）、「この内容で確定」で送る。確定はこの画面からだけ */
let peek=false; // 12/19：記録の途中で「日報を見る」から開いたとき（見るだけ・確定はしない）
let reviewAt=0; // 確認の画面に進むときに、入力のチェック（精算・未記録）を済ませた時刻
{const _ck=check;check=function(){if(page==='prev'&&Date.now()-reviewAt<60*60000&&R.regChecked)return true;return _ck.apply(this,arguments)}}
{const _rsb=renderShareBtn;renderShareBtn=function(){const r=_rsb.apply(this,arguments);const b=$('btnShare'),bp=$('btnPrev');if(typeof sending!=='undefined'&&sending)return r;
  b.style.display=page==='prev'&&peek?'none':''; // 途中で見ているときは確定のボタンを出さない
  if(page==='prev')b.textContent=R.sent?'もう一度この内容で確定':'この内容で確定';
  else b.textContent=R.sent?'✓ 確定済み（見直す）':'日報を確認する ›';
  if(bp)bp.style.display=page==='prev'?'':'none'; // 締めの画面は「日報を確認する」の1つだけ
  return r}}
{const bs=$('btnShare'),_oc=bs.onclick;bs.onclick=async function(e){
  if(page==='prev'&&peek)return;
  if(page!=='prev'){if(!check())return;reviewAt=Date.now();await tidyAll();go('prev');window.scrollTo(0,0);setTimeout(()=>window.scrollTo(0,0),80);setTimeout(()=>window.scrollTo(0,0),400);return}
  return _oc.call(this,e)}}
function drawReview(){const pg=$('p-prev');if(!pg)return;let n=$('reviewNote');
  if(!n){n=document.createElement('div');n.id='reviewNote';n.className='review-note';pg.prepend(n)}
  const st=typeof editState==='function'?editState():'';
  const pre=$('prevText');if(pre&&!pre.dataset.tap){pre.dataset.tap='1';pre.classList.add('pre-tap');
    pre.onclick=()=>{if(prevEditing||$('peSheet'))return;if(editState()==='stale')R.edit=null;prevEditing=true;renderPrevEdit()}}
  n.classList.toggle('peek',peek);
  if(peek){n.innerHTML=`<b>途中の日報です（まだ確定しません）</b><span>今の時点の記録で、アームズに送る形の文にしています。違うところは<em>文をタップ</em>して、今のうちに直せます。このあと記録を足しても、直したところはそのまま残ります。</span><small>下の「入力に戻る」で戻ります</small>`;return}
  n.innerHTML=`<b>${R.sent?'確定済みの日報です':'確定する前に、ひと通り見てください'}</b><span>AIが読みやすく整えた文です。名前・数字・言い回しが違うところは、<em>文をタップ</em>して直します。${st==='on'?'（手で直した文になっています）':''}</span><small>直し終わったら、下の「この内容で確定」を押します。入力に戻って直したいときは「入力に戻る」</small>`;}

{const _go=go;go=function(p){if(p!=='prev')peek=false;const r=_go.apply(this,arguments);if(p==='prev')drawReview();peekShow();return r}}
{const _rp=renderPrevEdit;renderPrevEdit=function(){const r=_rp.apply(this,arguments);if(page==='prev')drawReview();return r}}
// 途中でも日報を見られるように：上の「？」の左に「日報を見る」
(()=>{const q=$('helpQ');if(!q)return;const b=document.createElement('button');b.id='peekBtn';b.className='peek-btn';b.innerHTML='<svg viewBox="0 0 24 24"><path d="M6.5 3.5h7.5L18.5 8v12.5h-12z"/><path d="M14 3.5V8h4.5"/><path d="M9.5 12.5h5M9.5 16h5"/></svg>日報を見る';
  q.parentNode.insertBefore(b,q);
  b.onclick=async()=>{if(!R.started){toast('先に「① 開始」で記入者と天気を選んでください');return}if(b.disabled)return;b.disabled=true;
    try{await tidyAll()}catch(e){}b.disabled=false;peek=true;go('prev')}})();
function peekShow(){const b=$('peekBtn');if(b)b.style.display=(page==='form'||page==='end')&&R.started?'':'none'}
// 途中で見ているときは、上の流れの強調を元の画面のままにする（③に移ったように見せない）
{const _rf=renderFlow;renderFlow=function(){if(page==='prev'&&peek){const pg=page;page=lastMain;try{return _rf.apply(this,arguments)}finally{page=pg}}return _rf.apply(this,arguments)}}
peekShow();renderShareBtn();
// 説明の文も新しい流れに合わせる（「日報を確定」→「日報を確認する」→「この内容で確定」）
(()=>{const fix=t=>t.replace(/下の「日報を確定」を押します。/g,'下の「日報を確認する」で文を見て直し、「この内容で確定」を押します。').replace(/下の「日報を確定」を押すと/g,'下の「日報を確認する」→「この内容で確定」と押すと').replace(/入力できたら下の「日報を確定」/g,'入力できたら下の「日報を確認する」');
  document.querySelectorAll('.hint,#helpBox li,.help li,ol li,.tip').forEach(el=>{if(el.children.length===0&&/日報を確定/.test(el.textContent))el.textContent=fix(el.textContent)});
  if(typeof HELP!=='undefined'&&Array.isArray(HELP))HELP.forEach(r=>{if(Array.isArray(r))r.forEach((x,i)=>{if(typeof x==='string')r[i]=fix(x)})})})();
