/* ===== 見出しの番号と、ボタン列の見せ方 =====
   ・番号は、いま見えている欄だけで 1, 2, 3… と振り直す（リピーター・出前・おひとりなどで欄が隠れても飛ばない）
   ・ボタンが少ない列（10個まで）は折り返して全部見せる。国のように多い列だけ横スクロール */
function renumber(){const d=$('deep');if(!d||!d.classList.contains('on'))return;let i=0;
  document.querySelectorAll('#dpBody .sec .no, #dpBody #memNo .no').forEach(n=>{
    if(n.getClientRects().length&&!n.closest('.rule-hide'))n.textContent=++i})}
function wrapRows(){document.querySelectorAll('#dpBody .scroll-row').forEach(r=>{
  const k=[...r.children].filter(x=>x.style.display!=='none').length;r.classList.toggle('wrap',k<=10)})}
{const f=applyRules;applyRules=function(){const r=f.apply(this,arguments);wrapRows();renumber();return r}}
{const f=setMode;setMode=function(){f.apply(this,arguments);wrapRows();renumber()}}
