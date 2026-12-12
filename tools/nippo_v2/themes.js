const THEMES=[['white','ホワイト','#f4f4f6','#111114'],['beige','ベージュ','#f6f1ea','#e8552d'],['yellow','イエロー','#fff','#ffe14d'],['mint','ミント','#eef7f2','#1f8a5b'],['sky','スカイ','#eef5fc','#2563eb'],['sakura','さくら','#fdf1f4','#e0567a'],['lavender','ラベンダー','#f4f1fb','#6d5bd0'],['orange','オレンジ','#fff5ec','#f07a2a'],['gray','グレー','#f2f2f2','#4a4a4a']];
function renderThemes(){
  const cur=document.documentElement.dataset.theme||'white',box=$('themes');box.innerHTML='';
  THEMES.forEach(([k,name,bg,ac])=>{const b=document.createElement('button');b.className=k===cur?'on':'';
    b.innerHTML=`<span class="sw" style="background:${bg}"><span style="background:${ac}"></span></span>${name}`;
    b.onclick=()=>{ls.set('nippov2_theme',k);document.documentElement.dataset.theme=k;const m=document.querySelector('meta[name=theme-color]');if(m)m.content=bg;renderThemes()};
    box.appendChild(b)});
}
