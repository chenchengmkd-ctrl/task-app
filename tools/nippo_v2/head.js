// 色の組み合わせ：ページを描く前に当てる（端末ごと。同期しない）
(()=>{let t='white';try{t=JSON.parse(localStorage.getItem('nippov2_theme'))||'white'}catch(e){}if(!['white','beige','yellow','mint','sky','sakura','lavender','orange','gray'].includes(t))t='white'; // 黒い背景（ブラック・ネイビー）はやめた（2026-12-12）。選んであった端末はホワイトに
document.documentElement.dataset.theme=t;const m=document.querySelector('meta[name=theme-color]');if(m)m.content={white:'#f4f4f6',beige:'#f6f1ea',yellow:'#ffffff',mint:'#eef7f2',sky:'#eef5fc',sakura:'#fdf1f4',lavender:'#f4f1fb',orange:'#fff5ec',gray:'#f2f2f2'}[t]})();
