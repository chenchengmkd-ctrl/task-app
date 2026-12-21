/* ===== 12/22 の直し =====
   来店経緯のそろえ：半角の英字（CHATGPT・Redbook など）は文字ごとに幅が違うので、画面の文字（iPad・iPhoneと同じヒラギノ）で実際の幅を測り、
   全角の空白・半角幅の空白（U+2002）・細い空白（U+2009）を組み合わせて「：」の位置をそろえる */
var _emC=null,_emK={};
// 全角の文字はちょうど1文字分として数え、半角の部分だけ測る（全角だけの行に細い空白が入らないように）
function emW(s){s=String(s||'');let w=0;for(const r of s.match(/[ -~｡-ﾟ]+|[^ -~｡-ﾟ]+/g)||[])w+=/^[ -~｡-ﾟ]/.test(r)?emA(r):[...r].length;return w}
function emA(s){s=String(s||'');if(s in _emK)return _emK[s];let w;
  try{if(!_emC){_emC=document.createElement('canvas').getContext('2d');_emC.font='100px -apple-system,BlinkMacSystemFont,"Hiragino Sans","Hiragino Kaku Gothic ProN",sans-serif'}w=_emC.measureText(s).width/100}catch(e){w=0}
  if(!(w>0)&&s){w=0;for(const ch of s)w+=/[ -~｡-ﾟ]/.test(ch)?0.55:1}
  return _emK[s]=w}
function padEm(g){if(!(g>0.04))return '';const full=1,en=emA('\u2002'),thin=emA('\u2009');
  let n=Math.floor((g+0.04)/full),rem=g-n*full,out='　'.repeat(Math.max(0,n));
  if(en>0.3&&rem>=en-0.04){out+='\u2002';rem-=en}
  if(thin>0.05&&rem>thin/2)out+='\u2009'.repeat(Math.round(rem/thin));
  return out}
