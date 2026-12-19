/* ===== 記録 → 締め を親指で（12/19） =====
   記録の画面だけ、下のタブのすぐ上の右に「締め ›」の丸いボタンを浮かべる（スクロールしても残る）。
   締めの画面では、左に「‹ 記録」の丸いボタン（下の「日報を確認する」のすぐ上）。
   入力中（キーボード）・1組を入れる画面・シートを開いているあいだは隠す。左スワイプで締めへ移るのは tail.js */
(()=>{const f=document.createElement('button');f.id='toEndFab';f.className='to-end-fab';f.innerHTML='締め<i>›</i>';f.setAttribute('aria-label','締め・送信へ');
  f.onclick=()=>go('end');document.body.appendChild(f);
  const g=document.createElement('button');g.id='toFormFab';g.className='to-end-fab to-form-fab';g.innerHTML='<i>‹</i>記録';g.setAttribute('aria-label','会計の記録に戻る');
  g.onclick=()=>go('form');document.body.appendChild(g);
  const upd=()=>{const a=document.activeElement,typing=a&&/^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName);
    const show=page==='form'&&R.started&&!typing&&!($('deep')&&$('deep').classList.contains('on'))&&!document.querySelector('.sheet-bg,#peSheet,#newBuildLock');
    f.classList.toggle('show',show);
    const back=page==='end'&&R.started&&!typing&&!(typeof sending!=='undefined'&&sending)&&!document.querySelector('.sheet-bg,#peSheet,#newBuildLock');
    if(back){const bar=$('bar'),on=bar&&getComputedStyle(bar).display!=='none',r=on?$('btnShare').getBoundingClientRect():null;g.style.bottom=r&&r.height?Math.round(innerHeight-r.top+10)+'px':''}
    g.classList.toggle('show',back)};
  {const _go=go;go=function(){const r=_go.apply(this,arguments);upd();return r}}
  addEventListener('focusin',upd);addEventListener('focusout',()=>setTimeout(upd,50));setInterval(upd,300);upd()})();
