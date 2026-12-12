// 色の組み合わせ：ページを描く前に当てる（端末ごと。同期しない）
(()=>{let t='black';try{t=JSON.parse(localStorage.getItem('nippov2_theme'))||'black'}catch(e){}document.documentElement.dataset.theme=t;const m=document.querySelector('meta[name=theme-color]');if(m)m.content={black:'#000000',white:'#f4f4f6',beige:'#f6f1ea',navy:'#0b1220',yellow:'#ffffff'}[t]||'#000000'})();
