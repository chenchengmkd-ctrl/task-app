/* ===== 国を複数えらべるように（人数つき）=====
   例：4名で 中国2・香港1・アメリカ1。1つだけ選んだときは、その組の全員（人数を減らせば、残りは日本の方）
   保存：c.countries = {国:人数}。前からある c.country には一番多い国を入れておく（今までの表示・集計がそのまま動くように）
   レジの伝票に国が複数入っていれば、全部選んだ状態にする（人数は分からないので、1人ずつ割り振って残りを最初の国へ） */
let qCtys={};
// 12/20 国がはっきり分からないときの、ざっくりした選び方（日報には国と同じように「ヨーロッパ系 2組4名」と出る）
const CTY_ROUGH=['ヨーロッパ系','アメリカ系','中国系','韓国系','東南アジア系'];
// 1行目＝はっきりした国、2行目＝ざっくりしたもの。お店で足した「欧米」「欧米系」「その他アジア」のような言葉も2行目に出す
const ctyRough=k=>CTY_ROUGH.includes(k)||/系$|^欧米|^その他/.test(k);
function ctyOf(c){return c.countries&&Object.keys(c.countries).length?c.countries:(c.country?{[c.country]:+c.n||1}:{})}
const ctyText=m=>Object.entries(m).map(([k,n])=>k+n).join('・');
function ctyFix(){const ks=Object.keys(qCtys);ks.forEach(k=>{qCtys[k]=Math.max(1,+qCtys[k]||1)});
  let sum=ks.reduce((a,k)=>a+qCtys[k],0);for(let i=ks.length-1;sum>qN&&i>=0;i--){const cut=Math.min(qCtys[ks[i]]-1,sum-qN);qCtys[ks[i]]-=cut;sum-=cut}
  qCountry=ks.slice().sort((a,b)=>qCtys[b]-qCtys[a])[0]||''}
function ctyFromOrders(){const os=selOrders(),list=[...new Set(os.flatMap(o=>o.countries||[]))];if(!list.length)return;
  qCtys={};list.forEach(k=>qCtys[k]=1);qCtys[list[0]]+=Math.max(0,qN-list.length);ctyFix()}
// 12/20 国のボタンの中に人数：押すと1人ずつ増える、ボタンの左の「−」で減る（1人から減らすと外れる）。下の別の人数欄はやめた
function ctyTap(t){const ks=Object.keys(qCtys);
  if(!(t in qCtys)){qCtys[t]=ks.length?1:qN;ctyFix();ctyChanged();return}
  const sum=ks.reduce((a,k)=>a+qCtys[k],0);
  if(sum<qN){qCtys[t]++}
  else{const o=ks.filter(k=>k!==t).sort((a,b)=>qCtys[b]-qCtys[a])[0]; // 全員分そろっているときは、ほかの国から1人もらう
    if(!o){toast(`${qN}名全員が${t}の方です（減らすときは「−」）`);return}
    qCtys[t]++;if(qCtys[o]>1)qCtys[o]--;else delete qCtys[o]}
  ctyFix();ctyChanged()}
function ctyMinus(t){if(!(t in qCtys))return;if(qCtys[t]>1)qCtys[t]--;else delete qCtys[t];ctyFix();ctyChanged()}
function ctyChip(t,rough){const b=document.createElement('button');const on=t in qCtys;b.type='button';b.className='chip cty-chip'+(rough?' rough':'')+(on?' on':'');
  if(on){const m=document.createElement('span');m.className='cty-minus';m.setAttribute('role','button');m.setAttribute('aria-label',t+'を1人減らす');m.textContent='−';
    m.onclick=e=>{e.stopPropagation();ctyMinus(t)};b.appendChild(m)}
  b.appendChild(document.createTextNode(t));
  if(on){const c=document.createElement('b');c.className='cty-c';c.textContent=qCtys[t];b.appendChild(c)}
  b.onclick=()=>ctyTap(t);return b}
drawCountry=function(){const box=$('ctyBox');box.style.display='';const l=box.querySelector('.q-label');if(l)l.textContent='国（レジに入っていれば自動・いくつでも選べます）';
  const row=$('ctyRow');row.innerHTML='';
  kwList(COUNTRIES,'nippov2_countries').map(d=>d[0]).filter(k=>!ctyRough(k)).concat(Object.keys(qCtys).filter(k=>!ctyRough(k)&&!kwList(COUNTRIES,'nippov2_countries').some(d=>d[0]===k))).forEach(t=>{
    row.appendChild(ctyChip(t,false))});
  const before=kwList(COUNTRIES,'nippov2_countries').map(d=>d[0]);
  kwTail(row,COUNTRIES,'nippov2_countries','国',()=>{const add=kwList(COUNTRIES,'nippov2_countries').map(d=>d[0]).filter(k=>!before.includes(k));
    if(add.length===1&&!(add[0] in qCtys)){qCtys[add[0]]=Object.keys(qCtys).length?1:qN;ctyFix();ctyChanged()}else drawCountry()});
  // 国が分からないとき：だいたいの地域
  let rg=$('ctyRough');if(!rg){rg=document.createElement('div');rg.id='ctyRough';rg.className='cty-rough';row.after(rg)}
  rg.innerHTML='<div class="cty-rough-l">国が分からないとき（大まかに）</div>';
  {const rr=document.createElement('div');rr.className='cty-rough-row';
    const extra=kwList(COUNTRIES,'nippov2_countries').map(d=>d[0]).concat(Object.keys(qCtys)).filter(k=>ctyRough(k)&&!CTY_ROUGH.includes(k));
    [...new Set(CTY_ROUGH.concat(extra))].forEach(t=>rr.appendChild(ctyChip(t,true)));
    rg.appendChild(rr)}
  // 人数の見方を1行で（別の人数欄はなし）
  let st=$('ctyNums');if(!st){st=document.createElement('div');st.id='ctyNums';st.className='cty-nums';rg.after(st)}
  const ks=Object.keys(qCtys),sum=ks.reduce((a,k)=>a+qCtys[k],0);st.innerHTML='';st.style.display=ks.length?'':'none';
  if(ks.length){const h=document.createElement('div');h.className='hint cty-hint';
    h.innerHTML=`<b>${sum<qN?`${qN}名のうち海外の方${sum}名（残り${qN-sum}名は日本の方）`:`${qN}名全員が海外の方`}</b><span>国を押すと1人増える・「−」で減る</span>`;st.appendChild(h)}};
function ctyChanged(){drawCountry();drawRegTx();drawInb();drawNew()}
{const _rp=resetPanel;resetPanel=function(){_rp.apply(this,arguments);qCtys={}}}
{const _as=applySq;applySq=function(){_as.apply(this,arguments);if(qSqs.length)ctyFromOrders()}}
{const _od4=openDeep;openDeep=function(orderId,custId){_od4.apply(this,arguments);const c=custId!=null?R.customers.find(x=>x.id===custId):null;
  if(c)qCtys=Object.assign({},ctyOf(c));ctyFix();drawCountry();drawInb();drawNew()}}
{const _dr6=doRecord;doRecord=function(){const m=Object.assign({},qCtys),ids=qSqs.slice(),eid=editId;_dr6.apply(this,arguments);
  const c=(eid!=null&&R.customers.find(x=>x.id===eid))||R.customers.find(x=>ids.length&&(x.sqIds||[]).length===ids.length&&ids.every(i=>(x.sqIds||[]).includes(i)))||R.customers[0];if(!c)return;
  const ks=Object.keys(m);c.countries=ks.length?m:null;c.country=ks.sort((a,b)=>m[b]-m[a])[0]||'';save();renderCustomers()}}
// 日報の文の「ご来店：」を、国ごとの人数で数え直す
{const _rt3=reportText;reportText=function(){const t=_rt3.apply(this,arguments),ib={},ig={}; // ib：国ごとの人数／ig：国ごとの組数（1組に2つの国があれば、それぞれで1組）
  R.customers.forEach(c=>{const m=ctyOf(c);if(Object.keys(m).length)Object.entries(m).forEach(([k,n])=>{ib[k]=(ib[k]||0)+n;ig[k]=(ig[k]||0)+1});else if(isInbound([c.label])){ib['国不明']=(ib['国不明']||0)+(+c.n||1);ig['国不明']=(ig['国不明']||0)+1}});
  const rk=k=>k==='国不明'?2:ctyRough(k)?1:0;const ks=Object.keys(ib).sort((a,b)=>rk(a)-rk(b)||ib[b]-ib[a]); // はっきりした国 → だいたいの地域 → 国不明
  // 12/17：インバウンドの合計（何組・何名）を一番上に
  const gs=R.customers.filter(c=>Object.keys(ctyOf(c)).length||isInbound([c.label])).length,pn=Object.values(ib).reduce((a,b)=>a+b,0);
  return t.replace(/^ご来店：.*$/m,ks.length?'ご来店：'+ks.map(k=>k+' '+ig[k]+'組'+ib[k]+'名').join('・'):'').replace(/^(▼インバウンド[^\n]*)$/m,`$1\nインバウンド合計：${gs}組${pn}名`)}} // 国ごとも「何組何名」、間の「・」はなし（12/19）
// 記録の札：🌏 中国2・香港1
{const _rc2=renderCustomers;renderCustomers=function(){_rc2.apply(this,arguments);
  [...document.querySelectorAll('#custList .cust')].forEach((d,i)=>{const c=R.customers[i];if(!c||!c.countries||Object.keys(c.countries).length<2)return;
    const t=d.querySelector('.ctags .inb');if(t)t.textContent='🌏 '+ctyText(c.countries)})}}
