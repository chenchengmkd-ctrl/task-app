// ----- 鰻の在庫・発注（六本木。まだ使い始めていない枠） -----
// その日の日報の R.una = {frozenBox(中箱20尾の数),frozenLoose(バラの尾),frozen(=中箱×20＋バラ),thawed,prepped(尾。閉店時),received(今日届いた),loss(焦がした等),note} に入れる（日報と一緒に同期）。
// 数えるのは日本うなぎ（ジャポニカ 無頭蒲焼 40尾/10kg）だけ（2027-01 オーナー）。
// 「鰻の数を確定」でアームズの /api/eel に送り、返ってきた出数との差・見通しを下に出す。LINEには送らない。
const EEL_API='https://unaichi-bot.vercel.app/api/eel';
const UNA_BOX=20;
const UNA_REQ=[['frozenBox','冷凍庫 中箱'],['frozenLoose','冷凍庫 バラ'],['thawed','冷蔵庫・解凍済み'],['prepped','仕込み済み']];
const UNA_LABEL={frozenBox:'冷凍庫 中箱（20尾）',frozenLoose:'冷凍庫 バラ（尾）',thawed:'冷蔵庫・解凍済み（尾）',prepped:'仕込み済み（尾）',received:'今日届いた（尾）',loss:'焦がした・ロス（尾）'};
const unaVal=k=>{const v=(R.una||{})[k];return v==null?'':String(v)};
const unaNum=k=>unaVal(k).trim()===''?null:+unaVal(k);
const unaLeft=()=>UNA_REQ.filter(([k])=>unaNum(k)==null);
const unaFrozen=()=>unaNum('frozenBox')==null||unaNum('frozenLoose')==null?null:unaNum('frozenBox')*UNA_BOX+unaNum('frozenLoose');
const unaTotal=()=>unaLeft().length?null:Math.round((unaFrozen()+unaNum('thawed')+unaNum('prepped'))*10)/10;
const unaSig=()=>JSON.stringify(['frozenBox','frozenLoose','thawed','prepped','received','loss','note'].map(unaVal));
function setUna(k,v){R.una=Object.assign({},R.una);if(v==null||String(v).trim()==='')delete R.una[k];else R.una[k]=v;
  const f=unaFrozen();if(f==null)delete R.una.frozen;else R.una.frozen=f;save();renderUna()}
function prevUna(){const a=allReports();const k=Object.keys(a).filter(x=>x<R.date&&a[x].una&&a[x].una.frozen!=null).sort().pop();return k?Object.assign({date:k},a[k].una):null}
function renderUna(){
  const card=$('unaCard');if(!card)return;
  ['unaResult','unaOrders'].forEach(id=>{const r=$(id);if(r&&r.dataset.date&&r.dataset.date!==R.date){r.innerHTML='';delete r.dataset.date}});  // 別の日の結果を残さない
  card.querySelectorAll('[data-una]').forEach(el=>{const k=el.dataset.una;
    if(el.tagName==='SELECT'){fillEelSelect(el,unaVal(k));el.onchange=()=>{const v=pickEel(el,UNA_LABEL[k]||k);if(v===undefined){fillEelSelect(el,unaVal(k));return}setUna(k,v)}}
    else{if(document.activeElement!==el)el.value=unaVal(k);el.oninput=()=>{R.una=Object.assign({},R.una);if(el.value.trim())R.una.note=el.value;else delete R.una.note;save()}}});
  const p=prevUna(),pl=p?md(p.date)+'：':'';
  ['frozen','thawed','prepped'].forEach(k=>{const e=$('unaPrev_'+k);if(e)e.textContent=p&&p[k]!=null?pl+p[k]+'尾':''});
  {const f=unaFrozen();if(f!=null)$('unaTotal').dataset.f=f}
  const t=unaTotal(),f=unaFrozen();$('unaTotal').textContent=(f==null?'':`冷凍庫 ${f}尾`)+(t==null?'':`・合計 ${t}尾`);
  const left=unaLeft();
  $('unaSend').textContent=left.length?`鰻の数を確定（あと${left.length}つ）`:'鰻の数を確定';$('unaSend').style.opacity=left.length?'.55':'';
  if(!left.length)doneBtn('unaSend','unaCard',R.unaSent,unaSig(),'鰻の数');else doneBtn('unaSend','unaCard',null);
}
// アームズの返事を読みやすく。数字が無いもの（メニューの尾数が未設定・前の日の数が無い・レジがまだ）は理由を書く
function unaResultHtml(j){
  const N=x=>{const v=Number(x);return Number.isFinite(v)?v:0};  // 数字だけを画面に入れる
  const c0=j.check||{},p0=j.plan||{},L=[];
  const c={},p={};['diff','prev_total','register_used','expected','count_used'].forEach(k=>c[k]=c0[k]==null?null:N(c0[k]));
  ['forecast_next','thaw','days_left','order'].forEach(k=>p[k]=p0[k]==null?null:N(p0[k]));p.frozen_short=!!p0.frozen_short;p.supplier=String(p0.supplier||'');p.next_day=/^\d{4}-\d{2}-\d{2}$/.test(p0.next_day||'')?p0.next_day:R.date;
  if(c.diff!=null)L.push(`<b>レジとの差：${c.diff>0?'+':''}${c.diff}尾</b>（前の日 ${c.prev_total}尾 − レジの出数 ${c.register_used}尾 → ${c.expected}尾のはず）`);
  else if(c.count_used!=null)L.push(`今日使った鰻：${c.count_used}尾（数えた数から）。レジとの差は、${(j.settings||{}).perMenu&&Object.keys(j.settings.perMenu).length?'レジの記録がそろうと（翌朝）':'メニューごとの尾数を設定すると'}出ます`);
  else L.push('前の営業日の数が無いため、使った量と差はまだ出ません');
  if(p.forecast_next!=null){
    L.push(`${md(p.next_day)} の見込み：${p.forecast_next}尾`);
    L.push(`明日解凍する量：<b>${p.thaw}尾</b>${p.frozen_short?'（冷凍庫の分では足りません）':''}`);
    if(p.days_left!=null)L.push(`今ある鰻で：あと約${p.days_left}営業日`);
    const st=p0.order_sets&&Number.isFinite(Number(p0.order_sets.sets))?`＝約${N(p0.order_sets.kg)}kg → 20kgで${N(p0.order_sets.sets)}組`:'';
    const dd=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||'')?md(x):'';const ar=Array.isArray(p0.arrive)?p0.arrive:[];
    L.push(p.order>0?`<b style="color:#b91c1c">発注の目安：${p.order}尾${st}</b>${p.supplier?'（'+esc(p.supplier)+'）':''}${p0.capped?'（冷凍庫に入る分まで）':''}（「頼んだ」を押した、まだ届いていない分は引いています）`:(p0.capped?'発注の目安：冷凍庫がいっぱいのため今は不要':'発注の目安：今は不要'));
    if(p.order>0&&dd(p0.ship))L.push(`今夜〜明朝9:00までに頼むと ${dd(p0.ship)} に発送、${dd(ar[0])}〜${dd(ar[1])} に届く見込み（土日祝は発送なし・届く日は希望のみ）`);
  }else L.push('過去の記録がまだ少ないため、見通しはまだ出ません');
  return '<div class="hint" style="line-height:1.8">'+L.map(x=>'・'+x).join('<br>')+'</div>';
}
let unaSending=false;
$('unaSend').onclick=async()=>{
  if(unaSending)return;
  const left=unaLeft();
  if(left.length){alert(`まだ入っていない欄があるため、送れません\n\n${left.map(([,l])=>'・'+l).join('\n')}\n\n0の時は 0 を入れてください。`);return}
  const key=ls.get('nippov2_sqkey','');
  if(!key){toast('設定で合言葉を入れると、アームズに送れます');return}
  unaSending=true;const b=$('unaSend');b.disabled=true;b.textContent='送っています…';
  try{
    const rec={frozen:unaFrozen()};['thawed','prepped','received','loss'].forEach(k=>{if(unaNum(k)!=null)rec[k]=unaNum(k)});if(unaVal('note').trim())rec.note=unaVal('note').trim();
    const res=await fetch(EEL_API,{method:'POST',headers:{'Content-Type':'application/json','X-App-Token':key},body:JSON.stringify({date:R.date,record:rec})});
    const j=await res.json().catch(()=>({}));
    if(!res.ok||!j.ok)throw new Error(j.error||res.status);
    R.unaSent=sentNow(unaSig());save();
    $('unaResult').innerHTML=unaResultHtml(j);$('unaResult').dataset.date=R.date;unaShowOrders(j);toast('アームズが鰻の数を受け取りました');
  }catch(e){toast('送れませんでした：'+(e.message||'通信エラー'))}
  unaSending=false;b.disabled=false;renderUna();
};
// 「頼んだ」：発注の目安のとおり頼んだら押す（届くまでの分として、次からの目安と冷凍庫の空きから引く）。届いたら閉店時の「今日届いた」に入れる
let unaLast=null;
function unaShowOrders(j){
  unaLast=j;const box=$('unaOrders');if(!box)return;
  const N=x=>{const v=Number(x);return Number.isFinite(v)?v:0};
  const dd=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||'')?md(x):'';
  const p=j.plan||{},os=Array.isArray(j.orders)?j.orders:[];
  let h='';
  if(N(p.order)>0){const sets=p.order_sets&&N(p.order_sets.sets)>0?N(p.order_sets.sets):0;const kpt=N((j.settings||{}).kgPerTail)||0.25,tails=sets?Math.round(sets*20/kpt):N(p.order);
    h+=`<button class="reg" id="unaOrderBtn" data-t="${tails}" data-s="${sets}" style="margin-top:6px">頼んだ（${sets?sets+'組＝'+tails+'尾':tails+'尾'}）</button>`}
  if(os.length)h+='<div class="hint" style="margin-top:8px">届くまでの分：'+os.map(o=>`${dd(o.date)} に頼んだ ${N(o.tails)}尾（${dd((o.arrive||[])[0])}〜${dd((o.arrive||[])[1])} 着の見込み）<a href="#" data-cancel="${esc(String(o.id||''))}">取り消す</a>`).join('<br>')+'</div>';
  box.innerHTML=h;box.dataset.date=R.date;
  const b=$('unaOrderBtn');if(b)b.onclick=()=>unaOrder({tails:+b.dataset.t,sets:+b.dataset.s||undefined},`${b.textContent.replace(/^頼んだ/,'')}を頼んだと記録します。よろしいですか？`);
  box.querySelectorAll('[data-cancel]').forEach(a=>a.onclick=e=>{e.preventDefault();unaOrder({cancel:a.dataset.cancel},'この「頼んだ」を取り消します。よろしいですか？')});
}
async function unaOrder(body,msg){
  const key=ls.get('nippov2_sqkey','');if(!key){toast('設定で合言葉を入れると、アームズに送れます');return}
  if(!confirm(msg))return;
  try{const res=await fetch(EEL_API.replace(/\/api\/eel$/,'/api/eel_order'),{method:'POST',headers:{'Content-Type':'application/json','X-App-Token':key},body:JSON.stringify(Object.assign({date:R.date},body))});
    const j=await res.json().catch(()=>({}));if(!res.ok||!j.ok)throw new Error(j.error||res.status);
    $('unaResult').innerHTML=unaResultHtml(j);$('unaResult').dataset.date=R.date;unaShowOrders(j);toast(body.cancel?'取り消しました':'頼んだと記録しました')}
  catch(e){toast('送れませんでした：'+(e.message||'通信エラー'))}
}
