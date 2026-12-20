/* ---------- プレビューで文を直す（2026-12-16） ----------
   AIで整えた日報の文を、プレビューで手で直せる。直した文は R.edit={base:直す前の文,text:直した文} に持ち、コピー・送信にも使う。
   直したあとに入力（組・売上・申し送りなど）が変わったら、直した文は使わず、新しい内容で作り直した文に戻る
   （プレビューで知らせる。「前に直した文を使う」で戻すこともできる。送るときも確認する） */
/* ---------- 日報の並び：お客さんの情報（▼営業報告）をいちばん下に（2026-12-20） ----------
   実績 → 来店経緯 → 申し送り事項 → インバウンド → 口コミ → 営業報告（お客様の反応）の順。
   ほかの部品は前の並びを前提に文を作るので、全部できあがったあとの文で場所だけ入れかえる */
{const _rtB=reportText;reportText=function(){const t=_rtB.apply(this,arguments),m=/\n(＝+)\n▼営業報告/.exec(t);if(!m)return t;
  const i=m.index+1,j=t.indexOf('\n\n▼申し送り事項',i);if(j<0)return t;
  const rest=t.slice(j+2).replace(/\s+$/,'');if(/▼営業報告/.test(rest))return t;
  return t.slice(0,i)+m[1]+'\n'+rest+'\n'+t.slice(i,j).replace(/\s+$/,'')}}
const genReport=reportText; // 入力から作った文（AIで整えたあと）
// 12/19：直したあとに入力が変わっても、直したところ（行ごと）を新しい文に当てて使う（edMerge・保存してある直しは書きかえない）。
// 1か所も当てられないときだけ、今までどおり「作り直した文」（stale）にする
reportText=function(){const g=genReport.apply(this,arguments),e=R.edit;if(!e||!e.text)return g;if(e.base===g)return e.text;const m=edMerge(e,g);return m.ok?m.text:g};
const editState=()=>{const e=R.edit;if(!e||!e.text)return '';const g=genReport();if(e.base===g)return 'on';return edMerge(e,g).ok?'on':'stale'};
let prevEditing=false,prevEditTm=null,peBefore=null;
/* 直すときは、画面いっぱいの編集画面にする（下のボタン・タブやキーボードで狭くならないように。2026-12-17）。
   キーボードが出ている間は、見えている高さ（visualViewport）に合わせる */
function peFit(){const sh=$('peSheet'),v=window.visualViewport;if(!sh)return;if(v){sh.style.top=v.offsetTop+'px';sh.style.height=v.height+'px'}else{sh.style.top='0';sh.style.height=innerHeight+'px'}}
function peClose(){const sh=$('peSheet');if(sh)sh.remove();document.body.classList.remove('pe-open');
  if(window.visualViewport){visualViewport.removeEventListener('resize',peFit);visualViewport.removeEventListener('scroll',peFit)}prevEditing=false}
function peOpen(){if($('peSheet'))return;peBefore=R.edit?Object.assign({},R.edit):null;
  const sh=document.createElement('div');sh.id='peSheet';sh.className='pe-sheet';
  sh.innerHTML='<div class="pe-head"><button class="chip" id="peCancel">やめる</button><b>日報の文を直す</b><button class="chip on" id="peDone">直し終わった</button></div><textarea id="prevEditTa" class="pe-ta" spellcheck="false"></textarea>';
  document.body.appendChild(sh);document.body.classList.add('pe-open');
  const ta=$('prevEditTa');ta.value=reportText();ta.oninput=()=>{clearTimeout(prevEditTm);prevEditTm=setTimeout(saveEdit,500)};
  $('peDone').onclick=()=>{saveEdit();peClose();renderPrevEdit();toast(R.edit?'直した文を保存しました':'直したところはありませんでした')};
  $('peCancel').onclick=()=>{clearTimeout(prevEditTm);saveEdit();const changed=JSON.stringify(R.edit)!==JSON.stringify(peBefore);
    if(changed&&!confirm('今回直したところを消して閉じますか？'))return;R.edit=peBefore;save();peClose();renderPrevEdit()};
  if(window.visualViewport){visualViewport.addEventListener('resize',peFit);visualViewport.addEventListener('scroll',peFit)}
  peFit();setTimeout(()=>{ta.focus();ta.setSelectionRange(0,0);ta.scrollTop=0;peFit()},50)}
function renderPrevEdit(){
  const box=$('prevEditBar'),pre=$('prevText');if(!box||!pre)return;
  if(prevEditing){peOpen();return}
  if($('peSheet'))peClose();pre.textContent=reportText();
  const st=editState();
  box.innerHTML=st==='on'?'<div class="pe-note on">✏️ 手で直した文です。この文でコピー・日報の確定（送信）をします</div><div class="pe-btns"><button class="chip" id="peEdit">もう一度直す</button><button class="chip" id="peReset">直す前の文に戻す</button></div>'
    :st==='stale'?'<div class="pe-note warn">直したあとに入力が変わったので、新しい内容で作り直した文を出しています（手で直したところは入っていません）</div><div class="pe-btns"><button class="chip" id="peEdit">この文を直す</button><button class="chip" id="peOld">前に直した文を使う</button></div>'
    :'<div class="pe-btns"><button class="chip" id="peEdit">✏️ 文を直す</button></div>';
  $('peEdit').onclick=()=>{if(st==='stale')R.edit=null;prevEditing=true;renderPrevEdit()};
  if($('peReset'))$('peReset').onclick=()=>{if(!confirm('手で直したところを消して、直す前の文に戻しますか？'))return;R.edit=null;save();renderPrevEdit()};
  if($('peOld'))$('peOld').onclick=()=>{if(!confirm('前に直した文を使います。そのあとに入れた内容（組・売上など）は、この文には入っていません。よろしいですか？'))return;R.edit.base=genReport();save();renderPrevEdit()};
}
function saveEdit(){clearTimeout(prevEditTm);const ta=$('prevEditTa');if(!ta)return;
  const t=ta.value.replace(/\s+$/,''),g=genReport();R.edit=t&&t!==g?{base:g,text:t,at:Date.now()}:null;save()}
(()=>{const h=document.querySelector('#p-prev .hint');if(h){h.textContent='話した・書いた文は、AIで読みやすく整えています。気になるところは「文を直す」で直せます（入力欄の文はそのまま残ります）';
    const b=document.createElement('div');b.id='prevEditBar';b.className='pe-bar';h.after(b)}})();
{const _go=go;go=function(p){if(p!=='prev'&&prevEditing){saveEdit();peClose()}const r=_go.apply(this,arguments);if(p==='prev')renderPrevEdit();return r}}
{const _ld=load;load=function(){if(prevEditing||$('peSheet'))peClose();return _ld.apply(this,arguments)}}
// 送るとき：プレビューで直したあとに入力が変わっていたら、確かめる（キャンセルでプレビューを開く）
{const bs=$('btnShare'),_oc=bs.onclick;bs.onclick=async function(e){
  if(prevEditing){saveEdit();peClose()}
  if(R.edit&&!sending){await tidyAll();
    if(editState()==='stale'&&!confirm('プレビューで手で直した文がありますが、そのあと入力が変わりました。\n新しい内容で作り直した文で確定します（手で直したところは入りません）。よろしいですか？\n\n（キャンセルするとプレビューを開きます）')){go('prev');return}}
  return _oc.call(this,e)}}
