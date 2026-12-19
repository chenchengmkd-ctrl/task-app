/* ===== データの版 =====
   1組の記録（R.customers の1つ）に版の番号 v を付ける。項目の一覧は tools/nippo_v2/SCHEMA.md。
   版2：どなたと一緒・どんな集まり（with/purpose）、国は人数つき（countries）、口コミは人数（revAskN/revGotN）、新規かリピーターか（first）
   ・前の形（rel・country だけ・revAsk の はい/いいえ）は、開いたときに1回だけ新しい形にそろえる
   ・前の項目は消さない（本番の日報アプリや前の並びも読めるように）
   ・そろえるだけでは「最終更新」を変えない（全部の日を同期し直さないように） */
const SCHEMA_V=2;
function migrateCust(c){if(!c||(+c.v||0)>=SCHEMA_V)return false;
  // どなたと一緒・どんな集まり：前の「どんな組」（rel）から
  if(!c.with&&!c.purpose&&c.rel&&REL2[c.rel]){const [w,p]=REL2[c.rel];c.with=w;c.purpose=p;
    if(p&&c.relSub&&(PURPOSE.find(x=>x[0]===p)||[,[]])[1].includes(c.relSub))c.purposeSub=c.relSub}
  if(c.with)c.with=normW(c.with);if(c.purpose==='同伴'&&!c.with)c.with='同伴';
  // 国：1つだけの形から、人数つきの形へ
  if(!(c.countries&&Object.keys(c.countries).length)&&c.country)c.countries={[c.country]:+c.n||1};
  // 口コミ：はい/いいえから人数へ（お願いした＝その組の全員、投稿＝押したサイトの数）
  if(c.revAskN==null)c.revAskN=c.revAsk?+c.n||1:0;
  if(c.revGotN==null)c.revGotN=(c.revGot||[]).length;
  // 新規かリピーターか：知ったきっかけから
  if(!c.first){const ks=Object.keys(c.srcs||(c.src?{[c.src]:+c.n||1}:{}));
    c.first=ks.length>1&&ks.includes('リピーター')?'mix':ks[0]==='リピーター'?'rep':ks.join()==='出前'||!ks.length?'':'new'}
  c.v=SCHEMA_V;return true}
function migrateReport(r){let ch=false;if(r&&Array.isArray(r.customers))r.customers.forEach(c=>{if(migrateCust(c))ch=true});return ch}
// はじめに1回：この端末の全部の日をそろえて保存する
(()=>{const a=allReports();let n=0;Object.values(a).forEach(r=>{if(migrateReport(r))n++});
  if(n){ls.set('nippov2_all',a);console.info('データの版をそろえました：'+n+'日分')}
  if(typeof R!=='undefined')migrateReport(R)})();
// 同期でほかの端末から前の形の日が届いても、読むときにそろえる
{const f=allReports;allReports=function(){const a=f.apply(this,arguments);Object.values(a).forEach(migrateReport);return a}}
// 新しく記録した組・直した組にも版を付ける
{const f=doRecord;doRecord=function(){const eid=editId;f.apply(this,arguments);const c=eid!=null?R.customers.find(x=>x.id===eid):R.customers[0];if(c&&!c.v){c.v=SCHEMA_V;save(true)}}}
