// 色の組み合わせ：ページを描く前に当てる（端末ごと。同期しない）
(()=>{let t='white';try{t=JSON.parse(localStorage.getItem('nippov2_theme'))||'white'}catch(e){}if(!['white','beige','yellow'].includes(t))t='white'; // 黒い背景（ブラック・ネイビー）はやめた（2026-12-12）。選んであった端末はホワイトに
document.documentElement.dataset.theme=t;const m=document.querySelector('meta[name=theme-color]');if(m)m.content={white:'#f4f4f6',beige:'#f6f1ea',yellow:'#ffffff'}[t]})();
