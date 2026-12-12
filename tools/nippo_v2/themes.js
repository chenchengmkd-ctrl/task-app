const THEMES=[['black','ブラック','#000','#f2f2f4'],['white','ホワイト','#f4f4f6','#111114'],['beige','ベージュ','#f6f1ea','#e8552d'],['yellow','イエロー','#fff','#ffe14d'],['navy','ネイビー','#0b1220','#5eb4ff']];
function renderThemes(){
  const cur=document.documentElement.dataset.theme||'black',box=$('themes');box.innerHTML='';
  THEMES.forEach(([k,name,bg,ac])=>{const b=document.createElement('button');b.className=k===cur?'on':'';
    b.innerHTML=`<span class="sw" style="background:${bg}"><span style="background:${ac}"></span></span>${name}`;
    b.onclick=()=>{ls.set('nippov2_theme',k);document.documentElement.dataset.theme=k;const m=document.querySelector('meta[name=theme-color]');if(m)m.content=bg;renderThemes()};
    box.appendChild(b)});
}
