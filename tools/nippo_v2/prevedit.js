/* ---------- プレビューで文を直す（2026-12-16） ----------
   AIで整えた日報の文を、プレビューで手で直せる。直した文は R.edit={base:直す前の文,text:直した文} に持ち、コピー・送信にも使う。
   直したあとに入力（組・売上・申し送りなど）が変わったら、直した文は使わず、新しい内容で作り直した文に戻る
   （プレビューで知らせる。「前に直した文を使う」で戻すこともできる。送るときも確認する） */
const genReport=reportText; // 入力から作った文（AIで整えたあと）
reportText=function(){const g=genReport.apply(this,arguments),e=R.edit;return e&&e.text&&e.base===g?e.text:g};
const editState=()=>{const e=R.edit;if(!e||!e.text)return '';return e.base===genReport()?'on':'stale'};
let prevEditing=false,prevEditTm=null;
function renderPrevEdit(){
  const box=$('prevEditBar'),pre=$('prevText');if(!box||!pre)return;
  let ta=$('prevEditTa');
  if(prevEditing){
    if(!ta){ta=document.createElement('textarea');ta.id='prevEditTa';ta.className='prev-ta';pre.after(ta);
      ta.value=reportText();
      const fit=()=>{ta.style.height='auto';ta.style.height=ta.scrollHeight+4+'px'};
      ta.oninput=()=>{fit();clearTimeout(prevEditTm);prevEditTm=setTimeout(saveEdit,500)};setTimeout(fit,0)
      const bt=document.createElement('button');bt.id='peDone2';bt.className='chip on pe-done2';bt.textContent='直し終わった';bt.onclick=()=>$('peDone').click();ta.after(bt)}
    pre.style.display='none';
    box.innerHTML='<div class="pe-note">文を直しています。直した文で、コピー・日報の確定（送信）をします</div><div class="pe-btns"><button class="chip on" id="peDone">直し終わった</button><button class="chip" id="peCancel">やめる（直す前に戻す）</button></div>';
    $('peDone').onclick=()=>{saveEdit();prevEditing=false;renderPrevEdit();toast(R.edit?'直した文を保存しました':'直したところはありませんでした')};
    $('peCancel').onclick=()=>{clearTimeout(prevEditTm);if(!confirm('直した文を消して、直す前の文に戻しますか？'))return;R.edit=null;save();prevEditing=false;renderPrevEdit()};
    return}
  if(ta)ta.remove();if($('peDone2'))$('peDone2').remove();pre.style.display='';pre.textContent=reportText();
  const st=editState();
  box.innerHTML=st==='on'?'<div class="pe-note on">✏️ 手で直した文です。この文でコピー・日報の確定（送信）をします</div><div class="pe-btns"><button class="chip" id="peEdit">もう一度直す</button><button class="chip" id="peReset">直す前の文に戻す</button></div>'
    :st==='stale'?'<div class="pe-note warn">直したあとに入力が変わったので、新しい内容で作り直した文を出しています（手で直したところは入っていません）</div><div class="pe-btns"><button class="chip" id="peEdit">この文を直す</button><button class="chip" id="peOld">前に直した文を使う</button></div>'
    :'<div class="pe-btns"><button class="chip" id="peEdit">✏️ 文を直す</button></div>';
  $('peEdit').onclick=()=>{if(st==='stale')R.edit=null;prevEditing=true;renderPrevEdit();const t=$('prevEditTa');if(t)t.focus()};
  if($('peReset'))$('peReset').onclick=()=>{if(!confirm('手で直したところを消して、直す前の文に戻しますか？'))return;R.edit=null;save();renderPrevEdit()};
  if($('peOld'))$('peOld').onclick=()=>{if(!confirm('前に直した文を使います。そのあとに入れた内容（組・売上など）は、この文には入っていません。よろしいですか？'))return;R.edit.base=genReport();save();renderPrevEdit()};
}
function saveEdit(){clearTimeout(prevEditTm);const ta=$('prevEditTa');if(!ta)return;
  const t=ta.value.replace(/\s+$/,''),g=genReport();R.edit=t&&t!==g?{base:g,text:t,at:Date.now()}:null;save()}
(()=>{const h=document.querySelector('#p-prev .hint');if(h){h.textContent='話した・書いた文は、AIで読みやすく整えています。気になるところは「文を直す」で直せます（入力欄の文はそのまま残ります）';
    const b=document.createElement('div');b.id='prevEditBar';b.className='pe-bar';h.after(b)}})();
{const _go=go;go=function(p){if(p!=='prev'&&prevEditing){saveEdit();prevEditing=false}const r=_go.apply(this,arguments);if(p==='prev')renderPrevEdit();return r}}
{const _ld=load;load=function(){prevEditing=false;const t=$('prevEditTa');if(t)t.remove();if($('peDone2'))$('peDone2').remove();return _ld.apply(this,arguments)}}
// 送るとき：プレビューで直したあとに入力が変わっていたら、確かめる（キャンセルでプレビューを開く）
{const bs=$('btnShare'),_oc=bs.onclick;bs.onclick=async function(e){
  if(prevEditing){saveEdit();prevEditing=false}
  if(R.edit&&!sending){await tidyAll();
    if(editState()==='stale'&&!confirm('プレビューで手で直した文がありますが、そのあと入力が変わりました。\n新しい内容で作り直した文で確定します（手で直したところは入りません）。よろしいですか？\n\n（キャンセルするとプレビューを開きます）')){go('prev');return}}
  return _oc.call(this,e)}}
