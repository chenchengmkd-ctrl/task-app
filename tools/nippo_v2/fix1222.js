/* ===== 12/22 の直し =====
   来店経緯のそろえ：半角の英字（CHATGPT・Redbook など）は文字ごとに幅が違うので、実際の幅を測って「：」の位置をそろえる。
   ・測るのは日報と同じ書式（pre.prev）の見えない行。canvas で測ると、iPadの画面に出る幅と合わないことがあった
   ・埋めるのは全角の空白とふつうの半角の空白だけ。U+2002・U+2009 は端末によって別の書体の幅で出て、ずれるので使わない */
var _emP=null,_emK={};
// 文字の幅（全角の空白1つを1とする）
function emPx(s){if(!_emP||!_emP.isConnected){const p=document.createElement('pre');p.className='prev';p.setAttribute('aria-hidden','true');
    p.style.cssText='position:absolute;left:0;top:0;margin:0;padding:0;border:0;visibility:hidden;pointer-events:none;white-space:pre;height:0;overflow:hidden';
    _emP=document.createElement('span');p.appendChild(_emP);document.body.appendChild(p)}
  _emP.textContent=s;const w=_emP.getBoundingClientRect().width;_emP.textContent='';return w}
function emW(s){s=String(s||'');if(!s)return 0;if(s in _emK)return _emK[s];
  const z=emPx('　'.repeat(10))/10,w=z>0?emPx(s)/z:0;
  if(w>0)return _emK[s]=w;
  let n=0;for(const ch of s)n+=/[ -~｡-ﾟ]/.test(ch)?0.55:1;return n}
// すき間 g を、全角の空白と半角の空白（0〜6個）の組み合わせのうち、いちばん近いもので埋める（同じくらいなら半角が少ない方）
function padEm(g){if(!(g>0.04))return '';const sp=emW(' '.repeat(10))/10;let best=null;
  for(let k=0;k<=6;k++){const n=Math.max(0,Math.round(g-k*sp)),e=Math.abs(g-k*sp-n);if(!best||e<best.e-0.03)best={k,n,e}}
  return '　'.repeat(best.n)+' '.repeat(best.k)}
