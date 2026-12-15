/* ===== 見た目の仕上げ =====
   ・説明の文を短くする（慣れた人の邪魔にならないように。くわしい仕組みは書かない） */
(()=>{const SHORT=[
  ['お札・硬貨の枚数を選ぶと','枚数を選ぶと、金額と合計が出ます'],
  ['「鰻・米を確定」を押すと','確定すると、最後の人の「退勤」のときに日報と一緒にLINEグループへ送られます'],
  ['「レジ金を確定」を押すと','確定すると、最後の人の「退勤」のときに日報と一緒にLINEグループへ送られます'],
  ['「在庫を確定」を押すと','確定すると、最後の人の「退勤」のときにLINEグループへ送られます'],
  ['入力できたら下の「日報を確定」','下の「日報を確定」を押すと、最後の人の「退勤」のときにLINEグループへ送られます'],
  ['閉店時に数えて入れます。日報と','閉店時に数えて入れます']];
  document.querySelectorAll('.sub,.hint').forEach(e=>{const t=e.textContent.trim(),m=SHORT.find(([a])=>t.startsWith(a));if(m)e.textContent=m[1]});
  const rh=document.querySelector('#p-reg .pagehead small');if(rh)rh.remove()})();
