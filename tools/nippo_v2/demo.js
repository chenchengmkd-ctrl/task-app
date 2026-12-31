
/* ===== テスト伝票（試作版だけ）=====
   本物のUSENレジの代わりに、作りものの伝票を返す。「USEN更新」を押すと、その日のテスト伝票を読み込んだのと同じ動きになる。
   「＋伝票を1枚増やす」で、今の時刻の会計が1枚増える（お客さんが会計した、の代わり）。やめるとテスト伝票とその記録は消える */
const DEMO_SEED=[
  {time:'18:05',table:'C1',male:1,female:1,items:[['シャンパン',1],['うな重)上',2]],total:24800},
  {time:'18:40',table:'T3',male:2,female:0,items:[['コース',2],['生ビール',2]],total:15600},
  {time:'19:20',table:'C5',male:2,female:2,countries:['韓国'],items:[['ひつまぶし)特上',2],['ハイボール',4],['白焼き',1]],total:32000},
  {time:'20:10',table:'カウンター1',male:0,female:1,items:[['うな重)並',1],['日本酒',1]],total:6800}];
const DEMO_POOL=[
  {table:'C2',male:1,female:2,items:[['シャンパン',1],['うな重)特上',1],['白焼き',2]],total:38500},
  {table:'T1',male:3,female:0,items:[['コース',3],['ハイボール',3]],total:27000},
  {table:'カウンター2',male:1,female:0,items:[['うな重)上',1],['生ビール',1]],total:5400},
  {table:'C3',male:1,female:1,countries:['台湾'],items:[['ひつまぶし)上',2],['日本酒',2]],total:14200},
  {table:'T2',male:2,female:2,items:[['コース',4],['ワイン（ボトル）',1]],total:46000}];
const demoOn=()=>!!ls.get('nippov2_demo',false);
const demoAll=()=>ls.get('nippov2_demo_orders',{});
const demoMk=(x,i)=>({id:'demo-'+i,time:x.time,table:x.table,guests:(x.male||0)+(x.female||0),male:x.male,female:x.female,countries:x.countries||[],
  total:x.total,items:x.items.map(([name,qty])=>({name,qty})),pay:{[['cash','credit','emoney'][Math.round(x.total/200)%3]]:x.total}});
function demoDay(d){const a=demoAll();if(!a[d]){a[d]=DEMO_SEED.map(demoMk);ls.set('nippov2_demo_orders',a)}return a[d]}
// 本物のレジの代わりに答える（USENレジ以外の通信は今までどおり）
{const _f=window.fetch;window.fetch=function(u,o){
  if(demoOn()&&String(u).includes('nippo_usen_sales')){const d=(JSON.parse((o&&o.body)||'{}').date)||R.date,orders=demoDay(d),total=orders.reduce((s,x)=>s+x.total,0);
    return new Promise(r=>setTimeout(()=>r(new Response(JSON.stringify({ok:true,total,count:orders.length,month_total:500000+total,orders}),{status:200,headers:{'Content-Type':'application/json'}})),400))}
  return _f.apply(this,arguments)}}
function demoAdd(){const a=demoAll(),list=demoDay(R.date);const n=list.length,x=Object.assign({},DEMO_POOL[n%DEMO_POOL.length]);
  x.time=new Date().toTimeString().slice(0,5);list.push(demoMk(x,n+'-'+Date.now()%100000));a[R.date]=list;ls.set('nippov2_demo_orders',a);fetchSquare(true)}
function demoStart(){ls.set('nippov2_demo',true);if(!ls.get('nippov2_sqkey','')){ls.set('nippov2_sqkey','demo');ls.set('nippov2_demo_key',true)}
  SQ=null;fetchSquare(true).then(()=>toast('テスト伝票を4枚入れました'));drawDemo()}
function demoStop(){if(!confirm('テストをやめますか？\nテスト伝票と、テスト伝票で記録した組は消えます'))return;
  R.customers=R.customers.filter(c=>!(c.sqIds||[]).some(id=>String(id).startsWith('demo-')));UNDO=[];REDO=[];updUndo();
  const a=allReports();Object.keys(a).forEach(k=>{a[k].customers=(a[k].customers||[]).filter(c=>!(c.sqIds||[]).some(id=>String(id).startsWith('demo-')))});ls.set('nippov2_all',a);
  const st=csvStore();Object.keys(st).forEach(k=>{if((st[k].orders||[]).some(o=>String(o.id).startsWith('demo-')))delete st[k]});ls.set('nippov2_csv',st);
  ls.set('nippov2_demo',false);ls.set('nippov2_demo_orders',{});if(ls.get('nippov2_demo_key',false)){ls.set('nippov2_sqkey','');ls.set('nippov2_demo_key',false)}
  SQ=null;R.sales='';$('sales').value='';save();renderAll();renderSlips();drawDemo();if(ls.get('nippov2_sqkey',''))fetchSquare(true);toast('テストをやめました')}
// 伝票一覧の下に、テストのボタンを出す
function drawDemo(){let b=$('demoBox');if(!b){b=document.createElement('div');b.id='demoBox';$('slipCard').appendChild(b)}
  if(demoOn()){b.className='demo on';b.innerHTML='<b>🧪 テスト中</b><span>本物のUSENレジは読みません</span><div><button id="demoAdd">＋伝票を1枚増やす</button><button id="demoStop">テストをやめる</button></div>';
    $('demoAdd').onclick=demoAdd;$('demoStop').onclick=demoStop}
  else{b.className='demo';b.innerHTML='<button id="demoStart">🧪 テスト伝票で試す</button><small>作りもののUSEN伝票で、記録の流れを試せます</small>';$('demoStart').onclick=demoStart}}
drawDemo();
