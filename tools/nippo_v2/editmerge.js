/* ===== 直した文を、あとから足した記録にも引き継ぐ（12/19） =====
   今までは、文を直したあとに記録を足すと、直した文は使えなくなっていた（新しい内容で作り直した文に戻る）。
   これからは、直したところ（行ごと）を、作り直した文にも同じように当てる（prevedit.js の reportText・editState から使う。保存してある直しは書きかえない）。
   直した行の元の文が、入力が変わって無くなったとき（売上の数字が変わった など）だけは当てられないので、知らせて入れ直してもらう */
function edHunks(a,b){ // a:直す前の行, b:直した後の行 → 直したところの一覧 [{del:消した行, ins:入れた行, pre:すぐ前の変わっていない行}]
  const n=a.length,m=b.length,L=Array.from({length:n+1},()=>new Uint16Array(m+1));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)L[i][j]=a[i]===b[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
  const hs=[];let i=0,j=0,cur=null,last=null;
  while(i<n||j<m){
    if(i<n&&j<m&&a[i]===b[j]){if(cur){hs.push(cur);cur=null}last=a[i];i++;j++;continue}
    if(!cur)cur={del:[],ins:[],pre:last};
    if(j<m&&(i>=n||L[i][j+1]>=L[i+1][j])){cur.ins.push(b[j]);j++}else{cur.del.push(a[i]);i++}}
  if(cur)hs.push(cur);return hs}
function edApply(base,text,g){const hs=edHunks(base.split('\n'),text.split('\n')),out=g.split('\n'),lost=[];let cur=0;
  const find=(blk,from)=>{for(let k=from;k+blk.length<=out.length;k++){let ok=true;for(let q=0;q<blk.length;q++)if(out[k+q]!==blk[q]){ok=false;break}if(ok)return k}return -1};
  hs.forEach(h=>{let k;
    if(h.del.length){k=find(h.del,cur);if(k<0)k=find(h.del,0);if(k<0){lost.push(h);return}out.splice(k,h.del.length,...h.ins);cur=k+h.ins.length;return}
    if(h.pre==null)k=0;else{k=out.indexOf(h.pre,Math.max(0,cur-1));if(k<0)k=out.indexOf(h.pre);if(k<0){lost.push(h);return}k++}
    out.splice(k,0,...h.ins);cur=k+h.ins.length});
  return {text:out.join('\n'),lost}}
var edCache=null; // var：ページの読み込み中（このファイルより前）からも呼ばれるため
function edMerge(e,g){const k=e.base+'\u0000'+e.text+'\u0000'+g;if(edCache&&edCache.k===k)return edCache.v;let v;
  try{const hs=edHunks(e.base.split('\n'),e.text.split('\n')),r=edApply(e.base,e.text,g);v={text:r.text,lost:r.lost.map(h=>({was:h.del.join('\n'),to:h.ins.join('\n')})),ok:r.lost.length<hs.length}}
  catch(err){v={text:g,lost:[],ok:false}}
  edCache={k,v};return v}
const edLostNow=()=>{const e=R.edit;if(!e||!e.text)return [];const g=genReport();if(e.base===g)return [];const m=edMerge(e,g);if(!m.ok)return [];
  const sig=JSON.stringify(m.lost);return e.lostOk===sig?[]:m.lost};
// 当てられなかったところを、プレビューに出す（「わかった」で消す）
{const _rp=renderPrevEdit;renderPrevEdit=function(){const r=_rp.apply(this,arguments);const box=$('prevEditBar'),lost=edLostNow();
  if(box&&!prevEditing&&lost.length){const d=document.createElement('div');d.className='pe-note warn ed-lost';
    d.innerHTML='<b>前に直したところのうち、入力が変わったので入れられなかった所があります。もう一度直してください</b>'+lost.map(x=>`<div class="ed-l"><s>${esc(x.was||'（なし）')}</s><span>→ ${esc(x.to||'（消した）')}</span></div>`).join('')+'<button class="chip" id="edLostOk">分かった</button>';
    box.prepend(d);$('edLostOk').onclick=()=>{R.edit.lostOk=JSON.stringify(lost);save();renderPrevEdit()}}
  return r}}
