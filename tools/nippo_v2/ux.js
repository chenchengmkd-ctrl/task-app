/* ===== 使ってみて分かった不便を直す（2026-12-18） =====
   ・上の流れ（① 開始・② 会計を記録・③ 締め・送信）は、下へスクロールしても画面の上に残す。
     組が多い日（15組など）でも、一番下まで行かずに ③ へ移れる。スクロール中は小さい形にして、場所を取らない */
(()=>{const w=$('flowWrap'),h=document.querySelector('header');if(!w||!h)return;
  const fit=()=>document.documentElement.style.setProperty('--hd-h',h.offsetHeight+'px');
  const on=()=>{const m=w.classList.contains('min');if(!m&&scrollY>90)w.classList.add('min');else if(m&&scrollY<20)w.classList.remove('min')};
  fit();on();addEventListener('resize',fit);addEventListener('scroll',on,{passive:true})})();
