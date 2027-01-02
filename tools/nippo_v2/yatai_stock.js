/* ===== 屋台うなぎ：今日家から持ってくるもの・発注した／発注しない（2027-01-02 依頼者。make_v2.py の yatai だけ） =====
   家から持ってくるもの（在庫の「棚卸・発注」の中、発注が必要なものの上）：家にも置いている品目で、今日より前に最後に数えたお店の数が補充点以下、家に残っているもの。
     「持ってきた」：数を入れると、お店の数に足し、家の数から引く（今までの品目ごとの「持ってきた」と同じ）。今日数えたことにはしない（R.bringc。
       閉店で数えると消える）。「持ってこなかった」：その日の印だけ（R.nobring）。持ってくるか、数えて補充点を上回るか、家が0になるまで、次の日もまた出る。
   発注した（R.ordered {品目id:{q,u,arrive}}）：発注した日より後に数えて発注点を上回るまで「発注が必要なもの」から外し、下に「発注済み」と出す。
     届く予定の日を過ぎても足りなければ「まだ届いていない？」としてまた出す。発注しない（R.noorder {品目id:1}）：その日だけ外す。
   白洲には在庫の文（stockSnap の ordered・skipped）で渡す。白洲の14時のリストも nippo:r の ordered・noorder を読んで同じ判断をする（order_list.active_order） */
function ysAll(){return Object.assign({},allReports(),R&&R.date?{[R.date]:R}:{})}
// d の日の家の数：その日（か、その前）に数えた家の数＋その後 d までに家へ届いた分（curHome・白洲の order_list._home_at と同じ）
function ysHomeAt(id,d,a){const k=Object.keys(a).filter(y=>y<=d&&a[y].invh&&a[y].invh[id]!=null).sort().pop();
  const add=homeAdj(id).filter(x=>(!k||x.date>k)&&x.date<=d).reduce((s,x)=>s+(+x.n||0),0);return (k?+a[k].invh[id]:0)+add}
// 「発注した」品目が、まだ届いていなければ {date,q,u,arrive}（白洲の order_list.active_order と同じ判断）
function ordActive(it){const a=ysAll();let o=null;
  Object.keys(a).filter(d=>d<=R.date&&a[d].ordered&&a[d].ordered[it.id]).forEach(d=>{if(!o||d>o.date)o=Object.assign({date:d},a[d].ordered[it.id])});
  if(!o||!hasPar(it))return null;
  const over=Object.keys(a).some(d=>d>o.date&&d<=R.date&&a[d].inv&&a[d].inv[it.id]!=null&&!((a[d].bringc||{})[it.id])
    &&(+a[d].inv[it.id]+(it.home?ysHomeAt(it.id,d,a):0))>+it.par);
  return over?null:o}
function ordLate(o){return !!(o&&o.arrive&&R.date>o.arrive)}
function ordHide(it){const o=ordActive(it);return !!o&&!ordLate(o)}
function noOrder(it){return !!(R.noorder||{})[it.id]}
function ysMark(k,id,v){R[k]=Object.assign({},R[k]);if(v==null)delete R[k][id];else R[k][id]=v;if(!Object.keys(R[k]).length)delete R[k];save();renderStock()}
function ysOrder(it){const v=vendorOf(it.vendor),ar=v?arrival(v):null;
  ysMark('ordered',it.id,{q:orderQty(it),u:ounitOf(it),arrive:ar&&ar.arrive||''});toast(`${it.name}：発注しました${ar&&ar.arrive?'（'+md(ar.arrive)+'届く予定）':''}`)}
// 「発注が必要なもの」の各品目に付けるボタン（renderStock から読み込みの途中でも呼ばれるので、関数の宣言にしておく）
function ysOrdBtns(it){const o=ordActive(it);
  return `${ordLate(o)?`<small class="ys-late">${md(o.date)}に発注・${md(o.arrive)}届く予定でした。まだ届いていない？</small>`:''}`
    +`<span class="ys-btns"><button class="small-btn" data-ord="${esc(String(it.id))}">発注した</button><button class="small-btn ys-no" data-noord="${esc(String(it.id))}">発注しない</button></span>`}
// 「発注が必要なもの」の下：発注済み（届くまで）・今日は発注しない
function ysOrdDone(){const items=stockItems().filter(it=>it.name&&!fromHome(it));
  const ord=items.filter(ordHide),no=items.filter(it=>noOrder(it)&&needOrder(it));if(!ord.length&&!no.length)return '';
  return '<div class="ys-done">'+(ord.length?'<b>発注済み（届くまで外しています）</b>'+ord.map(it=>{const o=ordActive(it);
      return `<div>${esc(it.name)}　${o.q!=null?o.q+esc(o.u||''):''}<small>　${md(o.date)}に発注${o.arrive?'・'+md(o.arrive)+'届く予定':''}</small>`
        +(o.date===R.date?`<button class="link" data-unord="${esc(String(it.id))}">取り消す</button>`:'')+'</div>'}).join(''):'')
    +(no.length?'<b>今日は発注しない</b>'+no.map(it=>`<div>${esc(it.name)}<button class="link" data-unno="${esc(String(it.id))}">取り消す</button></div>`).join(''):'')+'</div>'}
function ysItem(id){return stockItems().find(it=>String(it.id)===String(id))}
// 今日家から持ってくるもの
function bringToday(){return stockItems().filter(it=>{if(!it.name||!it.home||it.refill===''||it.refill==null)return false;
  const c=lastCount(it.id,R.date);if(!c||+c.n>+it.refill)return false;
  if((R.bringc||{})[it.id])return true; // 今日持ってきた（家の数が0になっても出しておく）
  const h=curHome(it);return !h||+h.n>0})}
function ysBring(it){const w=prompt(`${it.name}を家から何${it.unit||''}持ってきましたか？\n（家の数が減って、お店の数が増えます）`,it.bring||'');
  if(w==null||w.trim()===''||isNaN(+w)||+w<=0)return;
  const c=curCount(it),h=curHome(it),had=(R.inv||{})[it.id]!=null&&!(R.bringc||{})[it.id];
  setCount('inv',it,r2((c?+c.n:0)+(+w)));setCount('invh',it,r2(Math.max(0,(h?+h.n:0)-(+w))));
  if(!had){R.bringc=Object.assign({},R.bringc);R.bringc[it.id]=1} // 今日まだ数えていなければ「数えた」ことにしない
  R.brought=Object.assign({},R.brought);R.brought[it.id]=r2((+R.brought[it.id]||0)+(+w));
  if(R.nobring){delete R.nobring[it.id];if(!Object.keys(R.nobring).length)delete R.nobring}
  save();renderStock();toast(`${it.name}：家から${+w}${it.unit||''}持ってきました`)}
function ysUnbring(it){const n=+(R.brought||{})[it.id]||0;if(!n||!confirm(`${it.name}の「持ってきた ${n}${it.unit||''}」を取り消しますか？\n（お店の数・家の数を戻します）`))return;
  const h=curHome(it);
  if((R.bringc||{})[it.id]){delete R.inv[it.id];if(!Object.keys(R.inv).length)delete R.inv;delete R.bringc[it.id];if(!Object.keys(R.bringc).length)delete R.bringc}
  // 持ってきた後に数えた品目は、数えた数はそのまま（持ってきた分はもう入っている）。家の数だけ戻す
  setCount('invh',it,r2((h?+h.n:0)+n));delete R.brought[it.id];if(!Object.keys(R.brought).length)delete R.brought;save();renderStock()}
function renderBringToday(){let card=$('ysBringCard');const pg=$('p-stock');if(!pg)return;
  // 棚卸・発注の中（発注が必要なものの上。iPad では右の列）に置く。前からの「次に家から持ってくるもの」はこの中の1行にまとめる
  const side=pg.querySelector('.st-side');
  if(!card){card=document.createElement('div');card.className='card';card.id='ysBringCard';if(side)side.prepend(card);else{const seg=$('stSeg');(seg||pg.firstChild).before(card)}}
  const old=$('stockBringCard');if(old)old.classList.add('ys-hide');
  const L=bringToday(),ord=stockItems().filter(it=>it.name&&fromHome(it)&&needOrder(it)); // 発注先が「家から」の品目（一斗缶から詰め替える など）
  card.style.display=stockItems().some(it=>it.name&&(it.home||fromHome(it)))?'':'none';
  const ids=new Set(L.map(it=>String(it.id))),nextL=stockItems().filter(it=>it.name&&!ids.has(String(it.id))&&needBring(it));
  card.innerHTML='<h2>家から持ってくるもの<span class="sub">お店の数が少なくなった品目（家に置いているもの・家から補充するもの）</span></h2>'
    +(L.length?L.map(it=>{const c=lastCount(it.id,R.date),h=curHome(it),got=(R.brought||{})[it.id],no=(R.nobring||{})[it.id];
      return `<div class="ys-row${got?' ok':no?' no':''}"><div class="tx"><b>${esc(it.name)}</b>${it.bring?`　<span class="ys-q">${it.bring}${esc(it.unit||'')} 目安</span>`:''}`
        +`<small>${md(c.date)} お店 ${c.n}${esc(it.unit||'')}・補充点 ${it.refill}${esc(it.unit||'')}・家 ${h?(h.est?'推定 ':'')+h.n+esc(it.unit||''):'未入力'}</small></div>`
        +(got?`<span class="ys-st">✓ ${got}${esc(it.unit||'')} 持ってきた</span><button class="link" data-unbring="${esc(String(it.id))}">取り消す</button>`
          :`<span class="ys-btns"><button class="small-btn${no?'':' ys-go'}" data-bring="${esc(String(it.id))}">持ってきた</button>`
           +`<button class="small-btn ys-no${no?' on':''}" data-nobring="${esc(String(it.id))}">${no?'持ってこなかった（明日も出ます）':'持ってこなかった'}</button></span>`)+'</div>'}).join('')
    :ord.length?'':'<div class="hint">今日、家から持ってくるものはありません</div>')
    +ord.map(it=>{const c=curCount(it),v=vendorOf(it.vendor);return `<div class="ys-row"><div class="tx"><b>${esc(it.name)}</b>　<span class="ys-q">${orderQty(it)}${esc(ounitOf(it))}${esc(perText(it))} 持ってくる</span>`
      +`<small>お店 ${c?c.n:'—'}${esc(it.unit||'')}${c?'（'+md(c.date)+'）':''}${v?'・'+esc(v.memo||v.name):''}</small></div></div>`}).join('')
    +(nextL.length?`<div class="ys-next">次回：${nextL.map(it=>esc(it.name)+(it.bring?` ${it.bring}${esc(it.unit||'')}`:'')).join('・')}</div>`:'')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-ord],[data-noord],[data-unord],[data-unno],[data-bring],[data-nobring],[data-unbring]');if(!b)return;
  const d=b.dataset,it=ysItem(d.ord||d.noord||d.unord||d.unno||d.bring||d.nobring||d.unbring);if(!it)return;
  if(d.ord)ysOrder(it);else if(d.noord)ysMark('noorder',it.id,1);else if(d.unord)ysMark('ordered',it.id,null);else if(d.unno)ysMark('noorder',it.id,null);
  else if(d.bring)ysBring(it);else if(d.unbring)ysUnbring(it);else if(d.nobring)ysMark('nobring',it.id,(R.nobring||{})[it.id]?null:1)});
{const _rsY=renderStock;renderStock=function(){const r=_rsY.apply(this,arguments);try{renderBringToday();const el=$('stockOrder');if(el&&!el.querySelector('.ys-done'))el.insertAdjacentHTML('beforeend',ysOrdDone())}catch(e){console.warn(e)}return r}}
try{renderStock()}catch(e){console.warn(e)}
