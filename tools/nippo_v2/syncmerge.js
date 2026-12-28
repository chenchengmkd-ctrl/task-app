/* ===== 2台で同時に変えたときに、片方の変更が消えないようにする（12/20） =====
   今までは、日報1日分を丸ごと「新しい方が勝ち」で入れ替えていた。
   2台のiPadで30秒以内に別々の変更（片方で組を記録、もう片方でメモや途中の入力）をすると、後から保存した方が、相手の変更ごと上書きしていた。
   これからは、この端末にまだ送っていない変更があるときに相手の変更が届いたら、
   「前に揃っていた中身（base）」と見比べて、変えた所どうしを合わせる（組は1組ずつ、メモ・途中の入力などは1件ずつ）。
   同じ所を両方で変えたときだけ、保存が新しい方を使う */
const SB_KEY='nippov2_syncbase';
const sbAll=()=>ls.get(SB_KEY,{});
function sbSet(d,rep){try{const b=sbAll();b[d]=rep;const ks=Object.keys(b).sort();while(ks.length>3)delete b[ks.shift()];localStorage.setItem(SB_KEY,JSON.stringify(b))}
  catch(e){try{localStorage.removeItem(SB_KEY)}catch(e2){}}} // 書けなかったら base を捨てる（古い base のまま送り続けないように）
const smJit=()=>1+Math.floor(Math.random()*997); // 2台が同じ時刻を付けないように、少しずらす
const smEq=(x,y)=>JSON.stringify(x===undefined?null:x)===JSON.stringify(y===undefined?null:y);
const smObj=x=>x&&typeof x==='object'&&!Array.isArray(x);
// base から見て、変えた方を使う。両方が変えていたら remNewer（相手の保存が新しい）で決める
const smPick=(b,l,r,remNewer)=>smEq(l,r)?l:smEq(l,b)?r:smEq(r,b)?l:(remNewer?r:l);
function smMerge(base,loc,rem){base=base||{};const remNewer=uOf(rem)>uOf(loc),out={};
  new Set(Object.keys(loc).concat(Object.keys(rem))).forEach(k=>{if(k==='_u'||k==='customers')return;
    const b=base[k],l=loc[k],r=rem[k];let v;
    if(k!=='edit'&&(smObj(l)||smObj(r))&&(l===undefined||smObj(l))&&(r===undefined||smObj(r))&&!smEq(l,r)){ // メモ・途中の入力・在庫など：1件ずつ合わせる
      const L=l||{},Rm=r||{},B=smObj(b)?b:{};v={};
      new Set(Object.keys(L).concat(Object.keys(Rm))).forEach(q=>{const x=smPick(B[q],L[q],Rm[q],remNewer);if(x!==undefined)v[q]=x});
      if(!Object.keys(v).length&&l===undefined)v=r===undefined?undefined:v}
    else v=smPick(b,l,r,remNewer);
    if(v!==undefined)out[k]=v});
  // 組：1組ずつ。片方にしか無い組は、base にあれば「相手が消した」、無ければ「新しく足した」
  const bm=new Map((base.customers||[]).map(c=>[c.id,c])),lm=new Map((loc.customers||[]).map(c=>[c.id,c])),rm=new Map((rem.customers||[]).map(c=>[c.id,c]));
  const cs=[];
  (rem.customers||[]).forEach(c=>{if(lm.has(c.id))return;const b=bm.get(c.id);if(!b||!smEq(c,b))cs.push(c)}); // 相手が足した（または、こちらが消したが相手が直した）組は前に
  (loc.customers||[]).forEach(c=>{const b=bm.get(c.id);
    if(rm.has(c.id))cs.push(smPick(b,c,rm.get(c.id),remNewer));
    else if(!b||!smEq(c,b))cs.push(c)}); // 相手が消した組は、こちらで直していなければ消す
  out.customers=cs;out._u=Math.max(Date.now(),uOf(rem)+smJit(),uOf(loc)+smJit());return out} // 端末の時計がずれていても、合わせた結果がいちばん新しくなるように
/* 組も記入者もまだ無い日でも、予約・メモなどは先に入っていることがある。ほかの端末の日報が届いて入れかわるときに、まだ送っていない分を足す（サーバーの _keep_parts と同じ項目） */
const SM_PARTS=['rsvs','memos','uber','drafts','subs'];
function smKeepParts(base,loc,rem){let m=null;SM_PARTS.forEach(k=>{const L=loc[k],Rm=rem[k],B=smObj((base||{})[k])?base[k]:{};if(!smObj(L)||(Rm!=null&&!smObj(Rm)))return;
    Object.keys(L).forEach(q=>{if((Rm||{})[q]!==undefined||smEq(L[q],B[q]))return;m=m||Object.assign({},rem);if(m[k]===rem[k])m[k]=Object.assign({},rem[k]);m[k][q]=L[q]})});
  if(m)m._u=Math.max(Date.now(),uOf(rem)+smJit(),uOf(loc)+smJit());return m}
{const _ar=applyRemote;applyRemote=function(reports,shared){let merged=[],bumped=false;
  if(reports){const a=ls.get('nippov2_all',{}),dirty=ls.get('nippov2_dirty',[]),base=sbAll(),dels=ls.get('nippov2_dels',{});const pass={};
    Object.entries(reports).forEach(([d,rem])=>{const loc=a[d];
      const rej=smRejected.has(d);smRejected.delete(d);
      const can=rem&&!rem._del&&loc&&(rej||dirty.includes(d))&&hasContent(loc)&&hasContent(rem)&&!(dels[d]&&uOf(dels[d])>=uOf(rem))&&(rej||uOf(rem)!==uOf(base[d]))&&!sameRep(rem,loc);
      // 相手の中身が前に揃えたときのまま（＝相手は何も変えていない）なのに、時計のずれで相手の方が「新しい」と見えるとき：こちらの未送信の変更を守る
      if(rem&&!rem._del&&loc&&dirty.includes(d)&&uOf(rem)===uOf(base[d])&&uOf(rem)>=uOf(loc)&&!sameRep(rem,loc)){loc._u=uOf(rem)+smJit();if(d===R.date)R._u=loc._u;bumped=true;return}
      if(!can){const e=rem&&!rem._del&&loc&&(rej||dirty.includes(d))&&!hasContent(loc)&&!(dels[d]&&uOf(dels[d])>=uOf(rem));
        const k=!e?null:hasContent(rem)?smKeepParts(base[d],loc,rem):(rej||uOf(rem)!==uOf(base[d]))&&!sameRep(rem,loc)?smMerge(base[d],loc,rem):null; /* 両方ともまだ空の日：別々に入れた予約などを1件ずつ合わせる */
        if(k){a[d]=k;merged.push(d);sbSet(d,rem)}else pass[d]=rem;return}
      try{const m=smMerge(base[d],loc,rem);a[d]=m;merged.push(d);sbSet(d,rem)}catch(e){pass[d]=rem}});
    if(merged.length||bumped){syncApplying=true;ls.set('nippov2_all',a);syncApplying=false;merged.forEach(d=>markDirty(d))}
    reports=pass}
  const before=ls.get('nippov2_all',{});
  const r=_ar.call(this,reports,shared);
  // 相手の中身をそのまま取り込んだ日は、それを base にする
  if(reports){const a=ls.get('nippov2_all',{});Object.entries(reports).forEach(([d,rem])=>{if(rem&&!rem._del&&a[d]&&uOf(a[d])===uOf(rem))sbSet(d,rem)})}
  if(merged.length&&onRemote)onRemote(merged,false);
  return r}}
// 送るとき：「前に揃えたときの時刻」（_b）を付ける。サーバーは、そのときから中身が変わっていれば受け取らずに返してくる（別の端末が先に変えた）。
// 返ってきた日は、こちらの変更を捨てずに合わせ直す（smRejected）。受け取ってもらえた日は、送った中身を base にする
const smRejected=new Set();
{const _sp=syncPost;syncPost=async function(body){
  if(!(body&&body.op==='push'&&body.reports))return _sp.apply(this,arguments);
  const base=sbAll(),sent={};Object.entries(body.reports).forEach(([d,rep])=>{sent[d]=rep&&!rep._del&&base[d]?Object.assign({},rep,{_b:uOf(base[d])}):rep});
  const j=await _sp.call(this,Object.assign({},body,{reports:sent}));
  try{Object.entries(body.reports).forEach(([d,rep])=>{if(j.reports&&j.reports[d])smRejected.add(d);else if(rep&&!rep._del)sbSet(d,rep)})}catch(e){}
  return j}}
// 保存の時刻は、前の保存より必ず後にする（端末の時計が相手より遅れていても、新しい変更が「古い」と見なされて消えないように）
{const _sv=save;save=function(auto){const d=R.date,old=d?uOf(allReports()[d]):0;const r=_sv.apply(this,arguments);
  if(d&&R._u&&R._u!==old&&R._u<old){R._u=old+smJit();const a=allReports();a[d]=R;syncApplying=true;ls.set('nippov2_all',a);syncApplying=false}
  return r}}
