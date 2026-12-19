/* ===== 記録 → 締め を親指で（12/19） =====
   記録の画面だけ、下のタブのすぐ上の右に「締め ›」の丸いボタンを浮かべる（スクロールしても残る）。
   入力中（キーボード）・1組を入れる画面・シートを開いているあいだは隠す。左スワイプで締めへ移るのは tail.js */
(()=>{const f=document.createElement('button');f.id='toEndFab';f.className='to-end-fab';f.innerHTML='締め<i>›</i>';f.setAttribute('aria-label','締め・送信へ');
  f.onclick=()=>go('end');document.body.appendChild(f);
  const upd=()=>{const a=document.activeElement,typing=a&&/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName);
    const show=page==='form'&&R.started&&!typing&&!($('deep')&&$('deep').classList.contains('on'))&&!document.querySelector('.sheet-bg,#peSheet,#newBuildLock');
    f.classList.toggle('show',show)};
  {const _go=go;go=function(){const r=_go.apply(this,arguments);upd();return r}}
  addEventListener('focusin',upd);addEventListener('focusout',()=>setTimeout(upd,50));setInterval(upd,500);upd()})();
