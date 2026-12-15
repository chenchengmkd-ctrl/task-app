/* ===== 営業中と締めで、入れることを分ける =====
   ・営業中（伝票から記録）：① 新規？リピーター？ ② きっかけ ③ ご予約・国・常連さんの名前だけ。
     下の「くわしく入れる ›」を押せば、その場で④〜⑦・口コミも入れられる
   ・締め：「くわしく入っていない組」の一覧から、④〜⑦・口コミを1組ずつ入れる（保存すると次の組へ）
   ・記録した組を直すときは、全部を出す */
let dMode='quick',laterSeen=new Set();
(()=>{const B=$('dpBody'),start=$('nvLock').closest('.dp-sec'),end=$('memSec');if(!start||!end)return;
  const more=document.createElement('div');more.id='dpMore';start.before(more);
  let n=start;while(n){const nx=n.nextElementSibling;more.appendChild(n);if(n===end)break;n=nx}
  const btn=document.createElement('button');btn.id='dpMoreBtn';btn.className='more-btn';
  btn.innerHTML='<span><b>くわしく入れる</b><small>どんなお客さん・どなたと一緒・反応・内訳・口コミ。<br>締めのときにまとめて入れても大丈夫です</small></span><i>›</i>';
  more.before(btn);btn.onclick=()=>{setMode('full');setTimeout(()=>more.scrollIntoView({behavior:'smooth',block:'start'}),30)};
  const rv=$('dpRsv').closest('.dp-sec');rv.classList.add('rsv-sec');
  const sum=document.createElement('div');sum.id='dpLaterSum';sum.className='later-sum';$('nvA').before(sum);
})();
function setMode(m){dMode=m;const d=$('deep');d.classList.toggle('m-quick',m==='quick');d.classList.toggle('m-later',m==='later');
  if(m==='later'){const c=R.customers.find(x=>x.id===editId);
    $('dpLaterSum').innerHTML=c?`<span><small>記録した内容</small><b>${esc(custTitle(c).replace(/^(新規＋リピーター|新規|リピーター)｜/,'$1・'))}</b></span><button class="link" id="dpLaterFix">直す</button>`:'';
    const f=$('dpLaterFix');if(f)f.onclick=()=>setMode('full')}
  applyRules();updCommitText()}
// 締めで入れる組：④〜⑦に何も入っていない組（出前は除く）。時間の早い順
const isDelivery=c=>Object.keys(c.srcs||(c.src?{[c.src]:1}:{})).join()==='出前'||c.rsv==='出前';
function hasDetail(c){const q=c.q||{};return !!(c.with||c.purpose||c.rel||c.label||c.comment||(q.qWho||[]).length||(q.qWhoText||'').trim()||(q.qReact||[]).length||(q.qReactText||'').trim()||(c.members||[]).length)}
const laterList=()=>R.customers.filter(c=>!isDelivery(c)&&!hasDetail(c)).sort((a,b)=>bizT(a.time||'').localeCompare(bizT(b.time||'')));
const laterNext=()=>{const l=laterList().filter(c=>c.id!==editId&&!laterSeen.has(c.id));return l.length?l[0].id:null};
{const f=openDeep;openDeep=function(orderId,custId,mode){dMode=mode||(custId!=null?'full':'quick');f.apply(this,arguments);setMode(dMode);
  if(dMode==='later'){laterSeen.add(custId);const all=laterSeen.size+laterList().filter(c=>!laterSeen.has(c.id)).length;
    $('dpTitle').textContent=$('dpTitle').textContent.replace(' の組を直す',' の組')+`（${laterSeen.size}/${all}）`;
    $('dpSub').textContent='分かるところだけで大丈夫です。思い出せない組は「次の組」で飛ばせます';$('dpDel').style.display='none'}}}
// 記録ボタンの文：締めで入れているときは「保存して次の組へ」
updCommitText=function(){const b=$('btnCommit');if(editId==null||b.classList.contains('off'))return;
  const w=dMode==='later'?(laterNext()!=null?'保存して次の組へ ›':'保存して終わる'):'直す';if(b.textContent!==w)b.textContent=w};
// 締めで入れているとき、保存したら次の組を開く
{const f=doRecord;doRecord=function(){const later=dMode==='later',nx=later?laterNext():null;f.apply(this,arguments);
  if(!later)return;if(nx!=null)setTimeout(()=>openDeep(null,nx,'later'),280);else{laterSeen=new Set();toast('くわしく入れ終わりました')}}}
// 「次の組」：保存せずに飛ばす
(()=>{const s=document.createElement('button');s.id='dpSkip';s.className='dp-skip';s.textContent='次の組 ›';$('btnCommit').before(s);
  s.onclick=()=>{const nx=laterNext();closeDeep();if(nx!=null)setTimeout(()=>openDeep(null,nx,'later'),280);else laterSeen=new Set()}})();
// 自動で隠したときの細い行：締めで入れているときは、上の①〜③の分は出さない
{const f=applyRules;applyRules=function(){const r=f.apply(this,arguments);
  if(dMode==='later')document.querySelectorAll('#dpBody .rule-note').forEach(n=>{if(!n.closest('#dpMore'))n.remove()});return r}}
// 締めの画面：くわしく入っていない組（いちばん上。全部入ったら消える）
(()=>{const P=$('p-end'),ck=$('handover')&&$('handover').closest('.card');if(!P||!ck)return;const c=document.createElement('div');c.className='card';c.id='laterCard';
  c.innerHTML='<h2>くわしく入っていない組<span class="sub">どんなお客さん・どなたと一緒・反応・内訳・口コミ。思い出せる組だけで大丈夫です</span></h2><div id="laterList"></div>';
  P.insertBefore(c,ck)})();
function drawLater(){const box=$('laterList');if(!box)return;const card=$('laterCard'),l=laterList();
  card.style.display=l.length?'':'none';box.innerHTML='';if(!l.length)return;
  const all=document.createElement('button');all.className='btn later-all';all.textContent=`${l.length}組を順番に入れる ›`;
  all.onclick=()=>{laterSeen=new Set();openDeep(null,l[0].id,'later')};box.appendChild(all);
  l.forEach(c=>{const b=document.createElement('button');b.className='later-row';
    b.innerHTML=`<span class="t">${esc(c.time||'')}</span><span class="m">${esc(custTitle(c).replace(/^(新規＋リピーター|新規|リピーター)｜/,'$1・'))}</span><i>›</i>`;
    b.onclick=()=>{laterSeen=new Set();openDeep(null,c.id,'later')};box.appendChild(b)})}
{const f=go;go=function(p){f.apply(this,arguments);if(p==='end')drawLater()}}
{const f=closeDeep;closeDeep=function(){f.apply(this,arguments);setTimeout(drawLater,260)}}
{const f=renderCustomers;renderCustomers=function(){f.apply(this,arguments);drawLater()}}
$('dpX').onclick=()=>closeDeep();document.querySelector('#deep .dp-bg').onclick=()=>closeDeep();
drawLater();
