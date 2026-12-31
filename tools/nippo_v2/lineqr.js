/* ===== 公式LINEのお客さま（卓のQR・試作・12/19） =====
   お客さんが卓のQRコードをLINEで読むと、お客さま配信（アームズ）に「誰が・どの卓に・何時に」が残る。
   それをここで読み、「公式LINEの追加がありました」と知らせて、同じ卓の伝票（会計前・会計後）に「LINE追加 ○○様」と出す。
   QRを読むのは基本的に最初（LINEを追加するとき）だけ、という前提。2回目以降の扱いはこれから決める。
   会計が済んだ伝票は、その方の来店の記録に入るよう、お客さま配信に知らせる（品名・卓・時刻・人数だけ。金額は送らない）。
   試作版だけ。六本木の日報アプリ（nippo-usen.html）には入れていない */
const LQ_BASE='https://unaichi-bot.vercel.app/api/';
let LQ={date:'',list:[]},lqSent=new Set(),lqBusy=false;
const lqKey=()=>ls.get('nippov2_lqkey','');
const lqPost=(path,body)=>fetch(LQ_BASE+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({k:lqKey()},body))}).then(r=>r.json());
// この伝票の卓で、席にいる間にQRを読んだ方（会計前：入店の30分前から。会計後：入店の30分前〜会計の10分後。入店が分からなければ会計の3時間前から）
function lqFor(o){if(!o||LQ.date!==R.date||!String(o.table||'').trim())return [];
  const b=o.prov?99999:tMin(o.out||o.time)+10,a=o.in?tMin(o.in)-30:(o.prov?-99999:b-190);
  const has=id=>(SQ&&SQ.orders||[]).some(x=>x.id===id),win=c=>tMin(c.time)>=a&&tMin(c.time)<=b;
  // 人の手で直したもの(pin)が先：'-' は「どの伝票でもない」、{id,table} は「この伝票」。会計で伝票の番号が変わったら、移した先の卓で探す
  return LQ.list.filter(c=>{const p=c.pin;if(p==='-')return false;
    if(p&&p.id)return has(p.id)?p.id===o.id:tblKey(p.table)===tblKey(o.table)&&win(c);
    return tblKey(c.table)===tblKey(o.table)&&win(c)})}
const lqSlip=o=>({id:o.id,time:o.time,in:o.in||'',table:o.table,guests:o.guests||0,prov:!!o.prov,items:o.prov?[]:(o.items||[]).map(i=>({name:i.name,qty:i.qty||1}))});
let lqPick=false,lqDirty=false;
// まちがいを直す：o があればその伝票へ移す、無ければ外す
async function lqMove(cid,o){const c=LQ.list.find(x=>x.id===cid);if(!c)return;
  c.pin=o?{id:o.id,table:o.table}:'-';[...lqSent].forEach(k=>{if(k.startsWith(cid+'|'))lqSent.delete(k)});lqPick=false;lqDirty=true;drawRegTx();
  try{const j=await lqPost('checkin_slip',o?{checkin:cid,manual:true,slip:lqSlip(o)}:{checkin:cid,unlink:true});if(!j||!j.ok)throw 0;
    toast(o?c.name+' 様を、この伝票に付けました':c.name+' 様を、この伝票から外しました')}catch(e){toast('通信できず、直せませんでした')}
  lqFetch()}
function lqWhere(c){if(c.pin==='-')return 'どの伝票にも付けていません';const o=(SQ&&SQ.orders||[]).find(o=>lqFor(o).includes(c));
  return o?'いまは「'+o.table+'」の卓の伝票':'まだ伝票がありません'}
// 初めてQRを読んだ方は「LINE追加」。前に追加済みの方がまた読んだときは名前だけ（2回目以降の扱いはこれから決める）
const lqText=c=>(c.first?'追加 ':' ')+c.name+' 様';
// 新しくLINEの追加があったら知らせる（同じ知らせは1回だけ）
function lqNotify(){const seen=ls.get('nippov2_lq_seen',[]),nw=LQ.list.filter(c=>c.first&&!seen.includes(c.id));if(!nw.length)return;
  ls.set('nippov2_lq_seen',seen.concat(nw.map(c=>c.id)).slice(-300));
  toast('公式LINEの追加がありました：'+nw.map(c=>'「'+c.table+'」の卓 '+c.name+' 様').join('、'))}
function lqTell(){if(!SQ||SQ.date!==R.date)return;
  (SQ.orders||[]).forEach(o=>{if(o.prov)return;lqFor(o).forEach(c=>{const k=c.id+'|'+o.id;if(lqSent.has(k)||(c.slip||'').endsWith('#'+o.id))return;lqSent.add(k);
    lqPost('checkin_slip',Object.assign({checkin:c.id,slip:lqSlip(o)},c.pin?{manual:true}:{})).catch(()=>lqSent.delete(k))})})}
async function lqFetch(){if(lqBusy||document.visibilityState!=='visible'||!ls.get('nippov2_sqkey',''))return;lqBusy=true;
  try{const d=R.date,j=await lqPost('checkins',{date:d});
    if(j&&j.ok&&d===R.date){const was=JSON.stringify(LQ);LQ={date:d,list:j.checkins||[]};lqTell();lqNotify();
      if($('deep').classList.contains('on')){if(JSON.stringify(LQ)!==was){lqDirty=true;if(!lqPick)drawRegTx()}}
      else if(JSON.stringify(LQ)!==was||lqDirty){lqDirty=false;renderSlips();renderCustomers()}}}catch(e){}finally{lqBusy=false}}
// 伝票の札に「LINE ○○様」
{const _rs=renderSlips;renderSlips=function(){const r=_rs.apply(this,arguments);const L=$('slipList');if(!L||!SQ||editId)return r;const list=unassigned();
  [...L.querySelectorAll('.slip')].forEach((b,i)=>{const cs=lqFor(list[i]);if(!cs.length)return;const m=b.querySelector('.m');if(!m||m.querySelector('.lq'))return;
    const e=document.createElement('span');e.className='lq';e.textContent='LINE'+cs.map(lqText).join('・LINE');m.appendChild(e)});return r}}
// 記録した組の札にも
{const _rc=renderCustomers;renderCustomers=function(){const r=_rc.apply(this,arguments);if(!SQ||SQ.date!==R.date)return r;
  [...document.querySelectorAll('#custList .cust')].forEach((d,i)=>{const c=R.customers[i];if(!c)return;
    const cs=[];(c.sqIds||[]).forEach(id=>lqFor(SQ.orders.find(o=>o.id===id)).forEach(x=>{if(!cs.includes(x))cs.push(x)}));if(!cs.length)return;
    const tx=d.querySelector('.tx');if(!tx)return;let t=tx.querySelector('.ctags');if(!t){t=document.createElement('div');t.className='ctags';tx.appendChild(t)}
    cs.forEach(x=>{const s=document.createElement('span');s.className='lq';s.textContent='LINE'+lqText(x);t.appendChild(s)})});return r}}
// シートの「レジの内容」にも（よく頼むもの・メモも）
{const _dr=drawRegTx;drawRegTx=function(){const r=_dr.apply(this,arguments);const t=$('dpRegTx');if(!t)return r;
  const cs=[];selOrders().forEach(o=>lqFor(o).forEach(x=>{if(!cs.includes(x))cs.push(x)}));
  const o0=selOrders()[0],day=LQ.date===R.date?LQ.list:[];
  let h=cs.map(x=>`<div class="lq-box"><button class="lq-x" data-lqx="${esc(x.id)}">外す</button><b>LINE${esc(lqText(x))}</b><small>${esc(x.time)} に「${esc(x.table)}」の卓のQRコードから${x.first?'公式LINEを追加しました':'読みました（前に追加済みの方）'}${x.pin?'・手で直しました':''}</small></div>`).join('');
  const rest=day.filter(x=>!cs.includes(x));
  if(o0&&rest.length)h+=lqPick?`<div class="lq-pick"><div class="lq-cap">この伝票に付ける方をえらぶ<button class="link" data-lqp="0">やめる</button></div>`+rest.map(x=>`<button class="lq-row" data-lqa="${esc(x.id)}"><b>${esc(x.name)} 様</b><small>${esc(x.time)}・「${esc(x.table)}」の卓のQR・${esc(lqWhere(x))}</small></button>`).join('')+'</div>'
    :`<button class="link lq-add" data-lqp="1">${cs.length?'ほかの':''}LINEの方を、この伝票に付ける</button>`;
  if(h)t.insertAdjacentHTML('beforeend',h);
  t.querySelectorAll('[data-lqx]').forEach(e=>e.onclick=()=>lqMove(e.dataset.lqx,null));
  t.querySelectorAll('[data-lqa]').forEach(e=>e.onclick=()=>lqMove(e.dataset.lqa,o0));
  t.querySelectorAll('[data-lqp]').forEach(e=>e.onclick=()=>{lqPick=e.dataset.lqp==='1';drawRegTx()});return r}}
// シートを閉じたら、直した分を一覧の札にも出す
{const _cd=closeDeep;closeDeep=function(){const r=_cd.apply(this,arguments);lqPick=false;if(lqDirty){lqDirty=false;setTimeout(()=>{renderSlips();renderCustomers()},350)}return r}}
// 読むとき：USEN更新のあと・30秒ごと・画面に戻ったとき
{const _fs=fetchSquare;fetchSquare=async function(){const r=await _fs.apply(this,arguments);lqFetch();return r}}
setInterval(lqFetch,30000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')lqFetch()});setTimeout(lqFetch,1200);
// テスト伝票：「＋伝票を1枚増やす」は、QRを読んだのにまだ伝票が無い卓があれば、その卓の会計にする（読んだ人と伝票が結ばれる様子を試せる）
{const _da=demoAdd;demoAdd=function(){const list=demoDay(R.date),c=LQ.date===R.date&&LQ.list.find(x=>!list.some(o=>tblKey(o.table)===tblKey(x.table)&&tMin(x.time)<=tMin(o.time)+10&&tMin(x.time)>=tMin(o.time)-190));
  if(!c)return _da.apply(this,arguments);
  const a=demoAll(),n=list.length,x=Object.assign({},DEMO_POOL[n%DEMO_POOL.length],{table:c.table});x.time=new Date().toTimeString().slice(0,5);
  list.push(demoMk(x,n+'-'+Date.now()%100000));a[R.date]=list;ls.set('nippov2_demo_orders',a);fetchSquare(true)}}
{const _ds=demoStop;demoStop=function(){const was=demoOn();const r=_ds.apply(this,arguments);if(was&&!demoOn()){lqSent=new Set();lqPost('checkin_slip',{clear_test:true}).then(lqFetch).catch(()=>{})}return r}}
drawDemo();
