// 色の組み合わせ：ページを描く前に当てる（端末ごと。同期しない）
(()=>{let t='sky';try{t=JSON.parse(localStorage.getItem('nippov2_theme'))||'sky'}catch(e){}try{if(localStorage.getItem('nippov2_theme_fix')!=='sky1'){t='sky';localStorage.setItem('nippov2_theme',JSON.stringify('sky'));localStorage.setItem('nippov2_theme_fix','sky1')}}catch(e){} // 2026-12-16 基本の色をスカイ（青）に。全端末を一度だけ青に切り替え、その後は設定で選んだ色を使う
if(!['white','beige','yellow','mint','sky','sakura','lavender','orange','gray'].includes(t))t='sky'; // 黒い背景（ブラック・ネイビー）はやめた（2026-12-12）。選んであった端末はスカイに
document.documentElement.dataset.theme=t;const m=document.querySelector('meta[name=theme-color]');if(m)m.content={white:'#f4f4f6',beige:'#f6f1ea',yellow:'#ffffff',mint:'#eef7f2',sky:'#eef5fc',sakura:'#fdf1f4',lavender:'#f4f1fb',orange:'#fff5ec',gray:'#f2f2f2'}[t]})();
