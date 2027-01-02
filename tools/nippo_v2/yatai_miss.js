/* ===== 屋台うなぎ：品目リスト・発注先で入っていない情報の一覧（2027-01-02 依頼者。make_v2.py の yatai だけ） =====
   設定の「在庫：品目リスト」の一番上に出す。押すとその品目・発注先の編集を開く（今の「直す」と同じ）。
   品目：単位・発注先（発注先リストに無い名前も）・発注点・いつもの発注数。家にも置く品目は補充点・持ってくる目安。
   発注先：発注のしかた。買い出し・家から以外は届くまでの日数。 */
function ysMissing(){const out=[],vs=vendors(),vn=new Set(vs.map(v=>v.name));
  stockItems().filter(it=>it.name).forEach(it=>{const m=[],e=x=>x===''||x==null;
    if(e(it.unit))m.push('単位');
    if(e(it.vendor))m.push('発注先');else if(!vn.has(it.vendor))m.push(`発注先「${it.vendor}」が発注先リストに無い`);
    if(e(it.par))m.push('発注点');
    if(e(it.qty))m.push('いつもの発注数');
    if(it.home){if(e(it.refill))m.push('補充点');if(e(it.bring))m.push('持ってくる目安')}
    if(m.length)out.push({kind:'item',id:it.id,name:it.name,m})});
  vs.filter(v=>v.name).forEach(v=>{const m=[];if(!v.how)m.push('発注のしかた');
    else if(!['買い出し','家から'].includes(v.how)&&(v.lead===''||v.lead==null))m.push('届くまでの日数');
    if(m.length)out.push({kind:'vendor',id:v.id,name:v.name,m})});
  return out}
function renderMissing(){const list=$('stockItems');if(!list)return;let box=$('ysMissBox');
  if(!box){box=document.createElement('div');box.id='ysMissBox';const add=$('stockAdd');(add||list).before(box)}
  const L=ysMissing();
  box.innerHTML=L.length?`<div class="ys-miss"><b>入っていない情報（${L.length}件）</b><small>白洲の発注のリスト・届く日の計算に使います。押すと直せます</small>`
    +L.map(x=>`<button class="ys-miss-row" data-miss="${x.kind}" data-mid="${esc(String(x.id==null?'':x.id))}" data-mname="${esc(x.name)}"><span>${x.kind==='vendor'?'発注先：':''}${esc(x.name)}</span><small>${x.m.map(esc).join('・')}</small></button>`).join('')+'</div>'
    :'<div class="ys-miss ok">✓ 品目・発注先に、入っていない情報はありません</div>'}
document.addEventListener('click',e=>{const b=e.target.closest('[data-miss]');if(!b)return;
  // 今の一覧の「直す」と同じく、その品目・発注先の編集を開く
  const id=b.dataset.mid,vendor=b.dataset.miss==='vendor';
  if(vendor){const v=vendors().find(x=>String(x.id)===id);if(!v)return;vendorOpen=v.id;
    const vc=$('vendorList')&&$('vendorList').closest('#p-set > .card');const i=vc?setCards.indexOf(vc):-1;if(i>=0)openSetSub(i); // 発注先は別のカード
    renderVendors()}
  else{const it=stockItems().find(x=>String(x.id)===id);if(!it)return;stockOpen=it.id;renderStockItems()}
  const row=document.querySelector(`#${vendor?'vendorList':'stockItems'} .cust.open`);if(row)row.scrollIntoView({behavior:'smooth',block:'center'})});
{const _rsi=renderStockItems;renderStockItems=function(){const r=_rsi.apply(this,arguments);try{renderMissing()}catch(e){console.warn(e)}return r}}
{const _rv=renderVendors;renderVendors=function(){const r=_rv.apply(this,arguments);try{renderMissing()}catch(e){console.warn(e)}return r}}
