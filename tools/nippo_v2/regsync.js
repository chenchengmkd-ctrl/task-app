/* ===== 常連さんの一覧：2台の端末で同時に使っても、登録が消えないようにする（2026-12-28） =====
   お店の設定（常連さん・言葉の一覧など）は、1つのかたまりで「あとから送った端末の勝ち」で同期している。
   そのため、Aの端末で常連さんを登録した直後に、Bの端末（まだその人を知らない）が別の設定を送ると、Bの古い一覧で上書きされて、登録した人が消えていた
   （日報の組には regId が残るが、一覧に本人がいないので、日報にお名前が出ない）。
   直し方：常連さんの一覧だけは、届いた一覧とこの端末の一覧を「合わせる」（どちらかにいる人は残す）。
   消した人が戻らないように、消した人の番号を nippov2_regs_del=[{id,at}] に残す（これも全部の端末で合わせる。新しい200件まで）。
   同じ番号の人が両方にいるときは、今までどおり「勝った側（時刻の新しいかたまり）」の中身を使う */
const REG_K='nippov2_regs',REG_DEL_K='nippov2_regs_del';
if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes(REG_DEL_K))SHARED_KEYS.push(REG_DEL_K);
const regDels=()=>{const a=ls.get(REG_DEL_K,[]);return Array.isArray(a)?a.filter(x=>x&&x.id):[]};
const regArr=v=>Array.isArray(v)?v.filter(r=>r&&r.id):[];
// 消した印を合わせる（同じ番号は1つ。新しい200件まで）
function regDelMerge(a,b){const m={};a.concat(b).forEach(x=>{if(x&&x.id&&(!m[x.id]||(+x.at||0)>(+m[x.id].at||0)))m[x.id]={id:x.id,at:+x.at||0}});
  return Object.values(m).sort((x,y)=>x.at-y.at).slice(-200)}
// 一覧を合わせる：first にいる人はそのまま（順番も）。second にしかいない人を後ろに足す。消した印のある人は外す
function regMerge(first,second,dels){const gone=new Set(dels.map(x=>x.id)),seen=new Set(),out=[];
  first.concat(second).forEach(r=>{if(!r||!r.id||gone.has(r.id)||seen.has(r.id))return;seen.add(r.id);out.push(r)});return out}
// この端末で消したら、消した印を残す（同期で受け取った変更・合わせた結果の書き込みは数えない）
let regMerging=false;
{const _set=ls.set;ls.set=function(k,v){
  if(k===REG_K&&!regMerging&&!(typeof syncApplying!=='undefined'&&syncApplying)){try{const now=new Set(regArr(v).map(r=>r.id)),lost=regArr(ls.get(REG_K,[])).filter(r=>!now.has(r.id));
    if(lost.length)_set.call(ls,REG_DEL_K,regDelMerge(regDels(),lost.map(r=>({id:r.id,at:Date.now()}))))}catch(e){}}
  return _set.apply(this,arguments)}}
// 同期で届いたお店の設定を取り込むとき、常連さんの一覧は合わせる
{const _ar=applyRemote;applyRemote=function(reports,shared){
  let loc=null;
  try{if(shared&&shared.data)loc={R:regArr(ls.get(REG_K,[])),D:regDels(),u:+ls.get('nippov2_shared_u',0)}}catch(e){loc=null}
  let r;try{r=_ar.apply(this,arguments)}finally{ // もとの処理が途中で失敗しても（画面の描き直しなど）、合わせる処理は必ず通す
  if(loc)try{const remR=regArr(shared.data[REG_K]),remD=regArr(shared.data[REG_DEL_K]),remU=+shared._u||0;
    const took=remU>loc.u; // もとの処理が、届いた側を取り込んだか（＝届いた側の勝ち）
    const dels=regDelMerge(loc.D,remD),merged=took?regMerge(remR,loc.R,dels):regMerge(loc.R,remR,dels);
    const ids=a=>JSON.stringify(a.map(x=>x.id).sort()),now=regArr(ls.get(REG_K,[]));
    const changed=JSON.stringify(merged)!==JSON.stringify(now),delsChanged=JSON.stringify(dels)!==JSON.stringify(regDels());
    const needPush=ids(merged)!==ids(remR)||ids(dels)!==ids(remD); // サーバーの一覧に足りない人・消した印があるか
    if(changed||delsChanged){const sa=syncApplying;regMerging=true;syncApplying=true; // 書き込みで「変えた印」は付けない（付けるのは下で1回だけ）
      try{ls.set(REG_DEL_K,dels);ls.set(REG_K,merged)}finally{syncApplying=sa;regMerging=false}}
    // サーバーに足りない分があれば送り直す。時刻は、届いたかたまりより必ず新しくする（端末の時計がずれていても、送ったものが古い扱いで戻されて繰り返さないように）
    if(needPush){const sa=syncApplying;syncApplying=true;
      try{ls.set('nippov2_shared_u',Math.max(Date.now(),remU+1,loc.u+1));ls.set('nippov2_shared_dirty',true)}finally{syncApplying=sa}
      if(typeof syncSoon==='function')syncSoon()}
    if(changed&&typeof onRemote==='function')try{onRemote([],true)}catch(e){}}catch(e){}}
  return r}}
