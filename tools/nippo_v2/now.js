function renderNow(){const e=$('nowStats');if(!e)return;
  const u=SQ&&SQ.date===R.date,today=R.date===todayStr();
  const regN=u&&SQ.orders.some(o=>o.guests!=null);
  const rows=u?SQ.orders.map(o=>({t:o.time||'',n:+o.guests||0,y:+o.total||0})):R.customers.map(c=>({t:c.time||'',n:+c.n||0,y:null}));
  const agg=f=>{const r=rows.filter(f);return{g:r.length,n:r.reduce((s,x)=>s+x.n,0),y:u?r.reduce((s,x)=>s+x.y,0):null}};
  const all=agg(()=>true);
  if(!u)all.y=+R.sales||0; // 記録した分のときは、売上は入力した本日売上
  if(u&&!regN)all.n=guestTotal(); // レジに人数が無いときは、記録した組の人数
  const h=u?(today?`${esc(SQ.at)}時点`:'1日分'):'記録した分';
  const cash=SHOW_CASH?(u&&SQ.cash!=null?+SQ.cash:(R.cash!==''&&R.cash!=null?+R.cash:null)):null;
  const tile=(k,v)=>`<span><small>${k}</small><b>${v}</b></span>`;
  let slots='';
  if(SLOTS&&(!u||regN)){const slotOf=t=>{const b=bizT(t);let k=SLOTS.length-1;if(b)for(let i=SLOTS.length-1;i>=0;i--)if(b>=SLOTS[i][1]){k=i;break}return k};
    slots='<div class="kpi-slots">'+SLOTS.map(([nm],i)=>{const a=agg(x=>slotOf(x.t)===i);return `<span>${nm} <b>${a.g}組${a.n}人${a.y==null?'':' '+yen(a.y)}</b></span>`}).join('')+'</div>'}
  // 小さく1行で（売上・組数・人数・客単価）。時間帯ごとは、その下に小さく
  const it=(k,v)=>`<span><small>${k}</small><b>${v}</b></span>`;
  e.innerHTML=`<div class="kpi-line"><em>${h}</em>${it('売上',all.y==null?'―':yen(all.y))}${it('組',all.g)}${it('人',all.n)}${it('客単価',all.y!=null&&all.n?yen(Math.round(all.y/all.n)):'―')}${cash!=null?it('現金',yen(cash)):''}${u&&today?'<button class="link" id="nowUpd">↻</button>':''}</div>${slots}`;
  const b=$('nowUpd');if(b)b.onclick=()=>fetchSquare(true)}
