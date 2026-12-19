/* ===== 確定の前に、日報の文を見て直す（12/19） =====
   締めの画面のボタンは「日報を確認する」。押すと、アームズに渡す文をそのまま出す画面（プレビュー）に進む。
   そこで文をタップして直し（AIが整えた言い回し・名前・数字など）、「この内容で確定」で送る。確定はこの画面からだけ */
let reviewAt=0; // 確認の画面に進むときに、入力のチェック（精算・未記録）を済ませた時刻
{const _ck=check;check=function(){if(page==='prev'&&Date.now()-reviewAt<60*60000&&R.regChecked)return true;return _ck.apply(this,arguments)}}
{const _rsb=renderShareBtn;renderShareBtn=function(){const r=_rsb.apply(this,arguments);const b=$('btnShare'),bp=$('btnPrev');if(typeof sending!=='undefined'&&sending)return r;
  if(page==='prev')b.textContent=R.sent?'もう一度この内容で確定':'この内容で確定';
  else b.textContent=R.sent?'✓ 確定済み（見直す）':'日報を確認する ›';
  if(bp)bp.style.display=page==='prev'?'':'none'; // 締めの画面は「日報を確認する」の1つだけ
  return r}}
{const bs=$('btnShare'),_oc=bs.onclick;bs.onclick=async function(e){
  if(page!=='prev'){if(!check())return;reviewAt=Date.now();await tidyAll();go('prev');window.scrollTo(0,0);setTimeout(()=>window.scrollTo(0,0),80);setTimeout(()=>window.scrollTo(0,0),400);return}
  return _oc.call(this,e)}}
function drawReview(){const pg=$('p-prev');if(!pg)return;let n=$('reviewNote');
  if(!n){n=document.createElement('div');n.id='reviewNote';n.className='review-note';pg.prepend(n)}
  const st=typeof editState==='function'?editState():'';
  n.innerHTML=`<b>${R.sent?'確定済みの日報です':'確定する前に、ひと通り見てください'}</b><span>AIが読みやすく整えた文です。名前・数字・言い回しが違うところは、<em>文をタップ</em>して直します。${st==='on'?'（手で直した文になっています）':''}</span><small>直し終わったら、下の「この内容で確定」を押します。入力に戻って直したいときは「入力に戻る」</small>`;
  const pre=$('prevText');if(pre&&!pre.dataset.tap){pre.dataset.tap='1';pre.classList.add('pre-tap');
    pre.onclick=()=>{if(prevEditing||$('peSheet'))return;if(editState()==='stale')R.edit=null;prevEditing=true;renderPrevEdit()}}}
{const _go=go;go=function(p){const r=_go.apply(this,arguments);if(p==='prev')drawReview();return r}}
{const _rp=renderPrevEdit;renderPrevEdit=function(){const r=_rp.apply(this,arguments);if(page==='prev')drawReview();return r}}
renderShareBtn();
// 説明の文も新しい流れに合わせる（「日報を確定」→「日報を確認する」→「この内容で確定」）
(()=>{const fix=t=>t.replace(/下の「日報を確定」を押します。/g,'下の「日報を確認する」で文を見て直し、「この内容で確定」を押します。').replace(/下の「日報を確定」を押すと/g,'下の「日報を確認する」→「この内容で確定」と押すと').replace(/入力できたら下の「日報を確定」/g,'入力できたら下の「日報を確認する」');
  document.querySelectorAll('.hint,#helpBox li,.help li,ol li,.tip').forEach(el=>{if(el.children.length===0&&/日報を確定/.test(el.textContent))el.textContent=fix(el.textContent)});
  if(typeof HELP!=='undefined'&&Array.isArray(HELP))HELP.forEach(r=>{if(Array.isArray(r))r.forEach((x,i)=>{if(typeof x==='string')r[i]=fix(x)})})})();
