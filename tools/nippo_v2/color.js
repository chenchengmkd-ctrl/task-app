/* ===== 配色の見直し（2026-12-17） =====
   ① 絵文字（🎤✏️🌏🔒⭐💬📝⚠️🗑📍🏠）は、色がばらばらで黄色が多いので、タブと同じ線のアイコンで出す。
      文字そのものは消さない（<span class="ic">🎤</span> で包み、絵文字は枠の外へ出して、形だけ CSS で描く）。
      だから textContent は前と同じで、ほかの処理・日報の文には影響しない。入力欄・日報のプレビューの中は触らない。
   ② 1組を入れる画面：入れた項目の番号を緑の✓にする（どこまで入れたかが色で分かる） */
const IC_MAP={'🎤':'mic','✏':'pen','🌏':'globe','🔒':'lock','🔓':'unlock','⭐':'star','💬':'talk','📝':'note','⚠':'warn','🗑':'trash','📍':'pin','🏠':'home'};
const IC_RE=/(🎤|✏|🌏|🔒|🔓|⭐|💬|📝|⚠|🗑|📍|🏠)\uFE0F?/u;
function icSkip(n){const p=n.parentElement;return !p||!!p.closest('.ic,textarea,script,style,pre,[contenteditable],.no-ic')}
function icText(n){for(let m;n&&(m=IC_RE.exec(n.nodeValue));){const rest=n.splitText(m.index);rest.nodeValue=rest.nodeValue.slice(m[0].length);
  const s=document.createElement('span');s.className='ic ic-'+IC_MAP[m[1]];s.setAttribute('aria-hidden','true');s.textContent=m[0];rest.parentNode.insertBefore(s,rest);n=rest}}
function icScan(root){if(!root)return;if(root.nodeType===3){if(!icSkip(root))icText(root);return}if(root.nodeType!==1||root.closest('.ic'))return;
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),a=[];while(w.nextNode())a.push(w.currentNode);a.forEach(n=>{if(n.parentNode&&!icSkip(n))icText(n)})}
try{new MutationObserver(ms=>ms.forEach(m=>{try{if(m.type==='characterData')icScan(m.target);else m.addedNodes.forEach(icScan)}catch(e){}})).observe(document.body,{childList:true,subtree:true,characterData:true});icScan(document.body)}catch(e){}
// 入れた項目の番号を ✓ に（その項目の中で、何か選んである・書いてあるとき）
function secScope(sec){const out=[];for(let n=sec.nextElementSibling;n;n=n.nextElementSibling){if(n.classList.contains('sec')||n.querySelector('.sec'))break;out.push(n)}return out}
function secDone(){const vis=e=>e.getClientRects().length>0;
  document.querySelectorAll('#dpBody .sec').forEach(sec=>{if(!sec.querySelector('.no'))return;
    let done=secScope(sec).some(n=>vis(n)&&([n,...n.querySelectorAll('button.on,button.sel,.chip.on')].some(b=>b.matches('button.on,button.sel,.chip.on')&&vis(b))||[...n.querySelectorAll('textarea,input:not([type=checkbox]):not([type=radio])')].some(e=>vis(e)&&e.value.trim())));
    if(done&&sec.parentElement&&sec.parentElement.id==='nvA'&&typeof dFirst!=='undefined'&&dFirst==='mix')done=dMix.length>0&&dMix.every(x=>x.t==='rep'||(x.t==='new'&&x.src));
    sec.classList.toggle('done',!!done)})}
setInterval(()=>{try{if($('deep').classList.contains('on'))secDone()}catch(e){}},300);
