/* ===== 来店経緯の名前をそろえる：Redbook・小紅書・レッドブック → レッドノート（2026-12-29） =====
   過去の日報・ボタンの一覧・途中の内容は、読むときに読みかえる（サーバーの中身を書きかえて最終更新を進めると、ほかの端末のまだ送っていない記録に勝ってしまうため）。
   その日を次に保存したときに、新しい名前で保存される。
   ・変えるのは、来店経緯と、手で直した日報の文。お客さんの言葉・メモ・申し送りの文はそのまま */
const RN_TO='レッドノート',RN_SRC=/^(?:red ?book|red ?note|小紅書|レッドブック|レッドノート)$/i,RN_TXT=/red ?book|Ｒｅｄｂｏｏｋ|小紅書|レッドブック/gi;
const rnName=x=>typeof x==='string'&&RN_SRC.test(x.trim())?RN_TO:x;
function rnReport(r){if(!r||typeof r!=='object')return false;let n=false;
  (Array.isArray(r.customers)?r.customers:[]).forEach(c=>{if(!c)return;
    if(rnName(c.src)!==c.src){c.src=RN_TO;n=true}
    if(c.srcs&&Object.keys(c.srcs).some(k=>rnName(k)!==k)){const o={};Object.entries(c.srcs).forEach(([k,v])=>{const q=rnName(k);o[q]=q in o?(+o[q]||0)+(+v||0):v});c.srcs=o;n=true}});
  if(r.edit&&typeof r.edit==='object')['base','text'].forEach(k=>{const s=r.edit[k];if(typeof s==='string'){const t=s.replace(RN_TXT,RN_TO);if(t!==s){r.edit[k]=t;n=true}}});
  if(r.drafts&&typeof r.drafts==='object')Object.values(r.drafts).forEach(d=>{if(rnDraft(d))n=true});
  return n}
function rnDraft(d){let n=false;if(d)['s','b'].forEach(k=>{if(typeof d[k]!=='string'||!/red ?(?:book|note)|小紅書|レッドブック/i.test(d[k]))return;
  try{const v=JSON.parse(d[k]);if(!v.qSrcs||!Object.keys(v.qSrcs).some(q=>rnName(q)!==q))return;const o={};Object.entries(v.qSrcs).forEach(([q,x])=>{const w=rnName(q);o[w]=w in o?(+o[w]||0)+(+x||0):x});v.qSrcs=o;d[k]=JSON.stringify(v);n=true}catch(e){}});return n}
/* ボタンの一覧：要素は「名前」か「[名前, 文]」。同じ名前は1つにする */
function rnList(L){if(!Array.isArray(L))return L;const seen=new Set();return L.map(d=>Array.isArray(d)?d.map(rnName):rnName(d)).filter(d=>{const k=Array.isArray(d)?d[0]:d;if(k!==RN_TO)return true;if(seen.has(k))return false;seen.add(k);return true})}
{const _mg=migrateReport;migrateReport=function(r){const a=_mg.apply(this,arguments),b=rnReport(r);return a||b}}
/* 2台の変更を合わせるとき：名前がちがうだけの組を「直した」と数えないように、そろえてから見比べる */
{const _sm=smMerge;smMerge=function(base,loc,rem){[base,loc,rem].forEach(rnReport);return _sm.apply(this,arguments)}}
{const _get=ls.get;ls.get=function(k){const v=_get.apply(this,arguments);
  if(k==='nippov2_src_custom'||k==='nippov2_src_custom_list')return rnList(v);
  if(k==='nippov2_draft'&&v&&v.items)Object.values(v.items).forEach(rnDraft);return v}}
try{rnReport(R)}catch(e){}
