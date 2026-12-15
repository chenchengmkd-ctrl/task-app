
/* ===== 伝票ごとの深掘り =====
   レジ（USEN）で入れられること（時間・テーブル・人数・男女・国・注文）はレジから自動で入る。
   日報アプリでは、レジでは入れられないこと（常連さん・関係性・同伴・内訳・誰が何を食べたか・反応）を入れる。
   レジで押し忘れ・押し間違いがあったときは「レジの内容を直す」で直せる（ふだんは閉じておく） */
const REL=[['接待',['取引先','社内','会食・打合せ','お礼']],['同伴',['キャバクラ','クラブ','ラウンジ']],['デート',['初デート','カップル','ご夫婦']],
  ['仕事仲間',['上司と部下','同僚','出張']],['友人',['飲み会','お祝い','女子会']],['家族',['お祝い','集まり','普段']],['おひとり',[]],['その他',[]]];
const ROLE={'接待':['招く側','招かれる側'],'同伴':['お客さん','キャスト'],'仕事仲間':['上司','部下','同僚'],'家族':['親','子ども','祖父母'],'デート':['男性','女性']};
let editId=null,dRel='',dSub='',dDohan={g:1,c:1},dMem=[],dRsv='',dRsvName='';
// 予約（どこから予約したか）。「来店経緯」（お店をどこで知ったか）とは別に残す。あとで予約を自動で取り込むときも、この欄に入れる
const RSV_BASE=['公式LINE','食べログ','TableCheck','一休','電話','Google'];
const rsvList=()=>RSV_BASE.concat(ls.get('nippov2_rsv_custom',[]).filter(x=>x&&!RSV_BASE.includes(x)));
const rsvText=c=>c.rsv?c.rsv+'予約'+(c.rsvName?'・'+c.rsvName:''):'';
const relText=c=>{if(!c.rel)return'';let t=c.rel+(c.relSub?'（'+c.relSub+'）':'');
  if(c.rel==='同伴'&&c.dohan)t+=`お客さん${c.dohan.g}・キャスト${c.dohan.c}`;return t};
const memText=c=>(c.members||[]).filter(m=>m.sex||m.age||m.role||(m.ate||[]).length)
  .map((m,i)=>[(m.role||(i+1)+'人目'),[m.sex,m.age].filter(Boolean).join(''),(m.ate||[]).length?'('+m.ate.join('・')+')':''].filter(Boolean).join(' ')).join('／');
// 日報の文（LINE）と一覧の見出しに、関係性と内訳も入れる
// （一覧のカードでは札で出すので、文に入れるのは日報の文を作るときだけ）
let inReport=false;
{const _ct=custTitle;custTitle=function(c){let t=_ct.apply(this,arguments);if(!inReport)return t;const r=relText(c),m=memText(c);
  const v=rsvText(c);if(v)t+='・'+v;if(r)t+='・'+r;if(m)t+='｜内訳：'+m;return t}}
{const _rt=reportText;reportText=function(){inReport=true;try{return _rt.apply(this,arguments)}finally{inReport=false}}}

// 画面の組み替え：「1組ずつ記録」のカードは下から出るシートの中へ。ページには伝票の一覧を出す
(()=>{const q=document.querySelector('#p-form .card.quick');if(!q)return;
  const el=id=>$(id),lab=t=>{const d=document.createElement('div');d.className='q-label';d.textContent=t;return d};
  const sheet=document.createElement('div');sheet.id='deep';sheet.innerHTML=`<div class="dp-bg"></div><div class="dp">
    <div class="dp-head"><div><b id="dpTitle"></b><small id="dpSub"></small></div><button class="x" id="dpX" aria-label="閉じる">×</button></div>
    <div class="dp-body" id="dpBody"></div>
    <div class="dp-foot"><button class="dp-del" id="dpDel">消す</button></div></div>`;
  document.body.appendChild(sheet);const B=$('dpBody');
  const box=(cls,...kids)=>{const d=document.createElement('div');d.className=cls;kids.forEach(k=>k&&d.appendChild(k));return d};
  // ① レジの内容（ふだんは読むだけ。「直す」で人数・食べたもの・性別・国を直せる）
  const reg=box('dp-reg');reg.innerHTML='<div class="dp-cap">レジの内容<button class="link" id="dpFixBtn">直す・まとめる</button></div><div id="dpRegTx"></div>';
  const fix=box('dp-fix',lab('伝票（1組で別々に会計したときは、両方選べます）'),el('sqBox'),lab('人数'),el('nRow'),lab('食べたもの'),el('ordRow'),el('ordOther'),
    lab('性別・年代（人数分まで）'),el('sexRow'),el('ageRow'),el('ctyBox'));
  fix.querySelector('#ordRow').insertAdjacentElement('beforebegin',(()=>{const r=document.createElement('div');r.style.textAlign='right';r.appendChild(el('ordClear'));return r})());
  reg.appendChild(fix);B.appendChild(reg);
  // ② 来店経緯（必須。リピーターを選ぶと常連さんと結びつく）
  B.appendChild(box('dp-sec',el('srcLabel'),el('srcBtns'),el('srcNote')));
  const rv=box('dp-sec');rv.innerHTML=`<div class="sec"><span class="no">2</span>予約<small class="opt-t">任意（どこから予約したか）</small></div>
    <div class="scroll-row" id="dpRsv"></div><div id="dpRsvNameBox" style="display:none"><input type="text" id="dpRsvName" class="free" list="dpRsvList" placeholder="予約名（分かるときだけ。例：山田様）" autocomplete="off"><datalist id="dpRsvList"></datalist><div class="hint" id="dpRsvHint"></div></div>`;
  B.appendChild(rv);
  // ③ ここからが日報アプリで入れること
  const deep=box('dp-sec');deep.innerHTML=`<div class="sec"><span class="no">★</span>どんな組？<small class="opt-t">任意</small></div>
    <div class="scroll-row" id="dpRel"></div><div class="scroll-row" id="dpSubRow" style="margin-top:6px"></div><div id="dpDohan"></div>
    <details class="opt" id="dpMemBox"><summary>メンバーの内訳<small>だれが・何を食べたか（任意）</small></summary><div id="dpMem"></div></details>`;
  B.appendChild(deep);
  const opt=box('dp-sec');opt.innerHTML='<details class="opt" id="dpOpt"><summary>お客さんの様子・反応<small>任意</small></summary></details>';
  opt.firstChild.append(lab('どこから・どんな方'),el('whoRow'),el('whoText'),lab('反応'),el('reactRow'),el('reactText'));
  B.appendChild(opt);
  sheet.querySelector('.dp-foot').appendChild(el('btnCommit'));
  // 元のカードの見出しにあったレジのボタンは、伝票一覧の見出しへ
  const list=document.createElement('div');list.className='card';list.id='slipCard';
  list.innerHTML='<h2>記録まだの伝票 <span class="sub" id="slipCnt"></span><span class="r" id="slipBtns"></span></h2><div id="slipList"></div>';
  list.querySelector('#slipBtns').append(el('btnSq'),el('btnCsv'),el('csvFile'));
  q.replaceWith(list);
  $('dpFixBtn').onclick=()=>{fix.classList.toggle('on');$('dpFixBtn').textContent=fix.classList.contains('on')?'閉じる':'直す・まとめる'};
  sheet.querySelector('.dp-bg').onclick=closeDeep;$('dpX').onclick=closeDeep;
    $('dpDel').onclick=()=>{const c=R.customers.find(x=>x.id===editId);if(!c||!confirm('この組の記録を消しますか？'))return;
    pushUndo((c.time||'')+'の組を消す');R.customers=R.customers.filter(x=>x!==c);save();closeDeep();renderCustomers();renderSales();renderQuick();toast('消しました（「取り消す」で戻せます）')};
  // 番号：① 来店経緯（必須）② 予約 ③ どんな組
  const no=$('srcLabel').querySelector('.no');if(no)no.textContent='1';deep.querySelector(".no").textContent="3";
  // 「＋手で追加」も同じシートで
  $('addCust').onclick=()=>openDeep(null,null);$('addCust').textContent='＋伝票なしで追加';
  // 今日の記録の見出し
  const h=document.querySelector('#custList').previousElementSibling;if(h&&h.tagName==='H2'){const s=h.querySelectorAll('.sub')[1];if(s)s.textContent='押すと直せます・深掘りできます'}
})();

const selOrders=()=>qSqs.map(id=>SQ&&SQ.orders.find(x=>x.id===id)).filter(Boolean);
const slipLine=o=>{const m=mapItems(o.items);const it=[MENU.filter(k=>m.ord[k]).map(k=>k+'×'+m.ord[k]).join(' '),m.other].filter(Boolean).join('・');
  return {head:[o.time,o.table,(o.male||o.female)?(o.male?'男'+o.male:'')+(o.female?'女'+o.female:''):(o.guests?o.guests+'名':''),(o.countries||[]).join('・')].filter(Boolean).join(' '),items:it||'（明細なし）',yen:yen(o.total)}};
// シートの中の「レジの内容」（読むだけ）
function drawRegTx(){const t=$('dpRegTx');if(!t)return;const s=selOrders();
  if(!s.length){t.innerHTML=`<div class="dp-regrow"><b>${qN}名${qSex.length?' '+qSex.join('・'):''}</b><span>伝票なし</span></div><div class="hint">${esc(ordText({ord:qOrd,other:qOther})||'食べたものは「直す」から入れられます')}</div>`;return}
  t.innerHTML=s.map(o=>{const l=slipLine(o);return `<div class="dp-regrow"><b>${esc(l.head)}</b><span>${l.yen}</span></div><div class="hint">${esc(l.items)}</div>`}).join('')}
// 関係性・同伴・内訳
function drawDeep(){
  const rel=$('dpRel');if(!rel)return;rel.innerHTML='';
  REL.forEach(([k])=>{const b=document.createElement('button');b.className='chip'+(dRel===k?' on':'');b.textContent=k;
    b.onclick=()=>{dRel=dRel===k?'':k;dSub='';if(dRel==='同伴')fitDohan();const rs=ROLE[dRel]||[];dMem.forEach(m=>{if(m.role&&!rs.includes(m.role))m.role=''});drawDeep()};rel.appendChild(b)});
  const sr=$('dpSubRow');sr.innerHTML='';const subs=(REL.find(x=>x[0]===dRel)||[,[]])[1];
  subs.forEach(k=>{const b=document.createElement('button');b.className='chip sm'+(dSub===k?' on':'');b.textContent=k;b.onclick=()=>{dSub=dSub===k?'':k;drawDeep()};sr.appendChild(b)});
  if(subs.length){const b=document.createElement('button');b.className='chip sm add';b.textContent=dSub&&!subs.includes(dSub)?dSub:'＋書く';
    b.onclick=()=>{const w=(prompt('くわしく（例：IT企業の役員を接待）',dSub)||'').trim();dSub=w;drawDeep()};sr.appendChild(b)}
  sr.style.display=subs.length?'':'none';
  const dh=$('dpDohan');dh.innerHTML='';
  if(dRel==='同伴'){dh.className='dp-dohan';const mk=(k,t)=>{const w=document.createElement('div');w.innerHTML=`<small>${t}</small>`;const s=document.createElement('div');s.className='step';
      stepper(s,()=>dDohan[k],v=>{dDohan[k]=v;fitMembers();drawMembers()},0);w.appendChild(s);return w};
    dh.append(mk('g','お客さん'),Object.assign(document.createElement('b'),{textContent:'：'}),mk('c','キャスト'))}else dh.className='';
  fitMembers();drawMembers()}
function fitDohan(){const s=selOrders(),m=s.reduce((a,o)=>a+(+o.male||0),0),f=s.reduce((a,o)=>a+(+o.female||0),0);
  dDohan=m||f?{g:Math.max(1,m),c:Math.max(1,f)}:{g:Math.max(1,qN-1),c:1}}
// 人数分の行をそろえる（男女はレジの人数から、同伴はお客さん・キャストから先に入れておく）
function fitMembers(){const s=selOrders();let m=s.reduce((a,o)=>a+(+o.male||0),0),f=s.reduce((a,o)=>a+(+o.female||0),0);
  while(dMem.length<qN)dMem.push({sex:'',age:'',role:'',ate:[]});if(dMem.length>qN)dMem.length=qN;
  dMem.forEach((x,i)=>{if(!x._t&&!x.sex)x.sex=i<m?'男性':i<m+f?'女性':'';
    if(!x._t&&dRel==='同伴')x.role=i<dDohan.g?'お客さん':'キャスト'})}
function ateChoices(){const out=[];selOrders().forEach(o=>(o.items||[]).forEach(i=>{const n=(i.name||'').replace(/\s+/g,'');if(n&&!out.includes(n))out.push(n)}));
  MENU.forEach(k=>{if(qOrd[k]&&!out.includes(k))out.push(k)});return out}
function drawMembers(){const box=$('dpMem');if(!box)return;box.innerHTML='';const roles=ROLE[dRel]||[],ate=ateChoices();
  dMem.forEach((x,i)=>{const r=document.createElement('div');r.className='mem';
    const chips=(list,cur,set,cls)=>{const w=document.createElement('div');w.className='scroll-row';list.forEach(t=>{const b=document.createElement('button');b.className='chip sm'+(cls?' '+cls:'')+((Array.isArray(cur)?cur.includes(t):cur===t)?' on':'');b.textContent=t;
      b.onclick=()=>{x._t=1;set(t);drawMembers()};w.appendChild(b)});return w};
    r.innerHTML=`<div class="mem-h"><b>${i+1}人目</b><span>${esc([x.role,x.sex,x.age].filter(Boolean).join('・'))}</span></div>`;
    r.appendChild(chips(SEXES.concat(AGES),[x.sex,x.age],t=>{if(SEXES.includes(t))x.sex=x.sex===t?'':t;else x.age=x.age===t?'':t}));
    if(roles.length)r.appendChild(chips(roles,x.role,t=>{x.role=x.role===t?'':t}));
    if(ate.length){const l=document.createElement('div');l.className='mem-l';l.textContent='食べたもの';r.appendChild(l);
      r.appendChild(chips(ate,x.ate,t=>{const k=x.ate.indexOf(t);if(k>=0)x.ate.splice(k,1);else x.ate.push(t)},'ate'))}
    box.appendChild(r)});
  if(!ate.length&&dMem.length){const h=document.createElement('div');h.className='hint';h.textContent='レジの注文があると、ここで「誰が何を食べたか」を選べます';box.appendChild(h)}}

// 予約の欄：「なし」か予約元を1つ選ぶ。予約元を選んだら予約名も入れられる（常連さんの名前が候補に出る）
function drawRsv(){const el=$('dpRsv');if(!el)return;el.innerHTML='';
  ['なし'].concat(rsvList()).forEach(k=>{const v=k==='なし'?'':k,b=document.createElement('button');b.className='chip'+(dRsv===v?' on':'');b.textContent=k;
    b.onclick=()=>{dRsv=v;drawRsv();if(v&&!dRsvName)setTimeout(()=>$('dpRsvName').focus({preventScroll:true}),50)};el.appendChild(b)});
  const ad=document.createElement('button');ad.className='chip add';ad.textContent='＋追加';
  ad.onclick=()=>{const w=(prompt('予約元を追加（例：ホットペッパー、ホテルのコンシェルジュ）')||'').trim();if(!w)return;
    if(!rsvList().includes(w))ls.set('nippov2_rsv_custom',ls.get('nippov2_rsv_custom',[]).concat(w));dRsv=w;drawRsv()};el.appendChild(ad);
  $('dpRsvNameBox').style.display=dRsv?'':'none';$('dpRsvName').value=dRsvName;
  $('dpRsvList').innerHTML=regs().map(r=>`<option value="${esc(san(r.name))}">`).join('');rsvHint()}
// 予約名が常連さんと同じなら、来店経緯を「リピーター」にすると結びつくことを知らせる
function rsvHint(){const h=$('dpRsvHint');if(!h)return;const n=dRsvName.trim(),r=n&&regs().find(x=>san(x.name)===n);
  h.textContent=r&&!(qReg===r.id)?`常連の「${n}」さんです。来店経緯で「リピーター」→「${n}」を選ぶと、来店回数がたまります`:''}
$('dpRsvName').oninput=e=>{dRsvName=e.target.value;rsvHint()};

// 開く：新しく記録（orderId＝伝票。null＝伝票なし）／記録した組を直す（custId）
function openDeep(orderId,custId){
  const c=custId!=null?R.customers.find(x=>x.id===custId):null;
  resetPanel();qAuto=false;editId=c?c.id:null;dRel='';dSub='';dMem=[];dRsv=c?c.rsv||'':'';dRsvName=c?c.rsvName||'':'';
  if(c){qN=+c.n||1;qTake=!!c.takeout;qSqs=(c.sqIds||[]).slice();qNone=!qSqs.length;qOrd=Object.assign({},c.ord);qOther=c.other||'';
    qSex.push(...(c.sex||[]));qAge.push(...(c.age||[]));qSrcs=c.srcs?Object.assign({},c.srcs):(c.src?{[c.src]:qN}:{});qReg=c.regId||null;qCountry=c.country||'';
    if(c.q){qWho.push(...(c.q.qWho||[]));qReact.push(...(c.q.qReact||[]));qWhoText=c.q.qWhoText||'';qReactText=c.q.qReactText||''}
    else{qWhoText=c.label||'';qReactText=c.comment||''}
    dRel=c.rel||'';dSub=c.relSub||'';dDohan=Object.assign({g:1,c:1},c.dohan);dMem=JSON.parse(JSON.stringify(c.members||[])).map(m=>Object.assign({_t:1},m))}
  else if(orderId){qSqs=[orderId];applySq()}
  else{qNone=true}
  if(dRel==='同伴'&&!c)fitDohan();
  stripInbound();renderQuick();drawDeep();drawRegTx();drawRsv();
  const s=selOrders();
  $('dpTitle').textContent=c?(c.time||'')+' の組を直す':s.length?s[0].time+(s[0].table?' '+s[0].table:'')+' の組':'伝票なしで記録';
  $('dpSub').textContent=c?'変えたら下の「直す」を押します':'来店経緯だけ選べば記録できます。ほかは分かるときだけ';
  $('dpDel').style.display=c?'':'none';
  const fx=document.querySelector('.dp-fix');fx.classList.toggle('on',!s.length);$('dpFixBtn').textContent=fx.classList.contains('on')?'閉じる':'直す・まとめる';
  $('dpOpt').open=!!(qWho.length||qReact.length||qWhoText||qReactText);$('dpMemBox').open=dMem.some(m=>m._t&&(m.role||(m.ate||[]).length));
  $('deep').classList.remove('closing');$('deep').classList.add('on');$('dpBody').scrollTop=0;document.body.classList.add('dp-open');updCommitText()}
function closeDeep(){const d=$('deep');if(!d.classList.contains('on'))return;d.classList.add('closing');document.body.classList.remove('dp-open');
  setTimeout(()=>{d.classList.remove('on','closing');editId=null;resetPanel();qAuto=false;renderQuick();renderSlips()},220)}
function updCommitText(){const b=$('btnCommit');if(editId&&!b.classList.contains('off'))b.textContent='直す'}
new MutationObserver(()=>{if(editId&&!$('btnCommit').classList.contains('off')&&$('btnCommit').textContent!=='直す')updCommitText()}).observe($('btnCommit'),{childList:true,attributes:true,attributeFilter:['class']});

// 直しているときは、その組の伝票も「まだの伝票」として選べるようにする
{const _ua=unassigned;unassigned=function(){if(!editId||!SQ)return _ua.apply(this,arguments);
  const c=R.customers.find(x=>x.id===editId),mine=new Set((c&&c.sqIds)||[]);const used=new Set();
  R.customers.forEach(x=>{if(x!==c)(x.sqIds||[]).concat(x.sqId?[x.sqId]:[]).forEach(id=>used.add(id))});
  return SQ.orders.filter(o=>!used.has(o.id)||mine.has(o.id)).slice().sort((a,b)=>bizT(b.time).localeCompare(bizT(a.time)))}}
// 記録：深掘りの中身も一緒に保存。直すときは、元の組を置きかえる（順番・番号はそのまま）
{const _dr=doRecord;doRecord=function(map,regId){
  const old=editId!=null?R.customers.find(x=>x.id===editId):null,idx=old?R.customers.indexOf(old):-1;
  const raw={qWho:qWho.slice(),qReact:qReact.slice(),qWhoText,qReactText},mem=dMem.map(m=>({sex:m.sex||'',age:m.age||'',role:m.role||'',ate:(m.ate||[]).slice()}));
  const rsv=dRsv,rsvName=dRsv?dRsvName.trim():'',rel=dRel,sub=dSub,doh=dRel==='同伴'?Object.assign({},dDohan):null;
  _dr.apply(this,arguments);
  const c=R.customers[0];Object.assign(c,{q:raw,rsv,rsvName,rel,relSub:sub,dohan:doh,members:mem.some(m=>m.role||m.age||m.ate.length)?mem:[]});
  if(old){R.customers.shift();c.id=old.id;if(!(c.sqIds||[]).length)c.time=old.time;R.customers.splice(idx,1,c);toast('直しました')}
  save();editId=null;renderCustomers();renderSales();closeDeep()}}

// ページの「記録まだの伝票」
function renderSlips(){const L=$('slipList');if(!L)return;L.innerHTML='';
  const has=ls.get('nippov2_sqkey',''),list=SQ&&!editId?unassigned():[];
  $('slipCnt').textContent=SQ?`${list.length}件（USENレジ ${SQ.orders.length}件・${SQ.at}更新）`:'';
  if(!has){L.innerHTML='<div class="hint">設定で合言葉を入れると、USENレジの伝票がここに並びます</div>';return}
  if(!SQ){L.innerHTML=`<div class="hint">${sqErr?'⚠️ USENレジを読めませんでした（'+esc(sqErr)+'）。右上の「読込」で伝票明細を読み込むこともできます':'右上の「USEN更新」を押すと、USENレジの伝票がここに並びます'}</div>`;return}
  if(!list.length){L.innerHTML='<div class="empty sm"><b>全部記録しました 🎉</b>新しい会計があると、ここに出ます</div>';return}
  list.forEach(o=>{const l=slipLine(o),b=document.createElement('button');b.className='slip';
    b.innerHTML=`<span class="t">${esc(o.time||'')}</span><span class="m"><b>${esc(l.head.replace(o.time||'','').trim()||'―')}</b><small>${esc(l.items)}</small></span><span class="y">${l.yen}<i>記録 ›</i></span>`;
    b.onclick=()=>openDeep(o.id,null);L.appendChild(b)})}
{const _rq=renderSqBox;renderSqBox=function(){_rq.apply(this,arguments);if(!$('deep').classList.contains('on'))renderSlips();drawRegTx()}}
// 記録した組：カードを押すとシートで直せる。関係性などは小さな札で出す
{const _rc=renderCustomers;renderCustomers=function(){openId=null;_rc.apply(this,arguments);
  const cards=[...document.querySelectorAll('#custList .cust')];
  cards.forEach((d,i)=>{const c=R.customers[i];if(!c)return;d.querySelectorAll('.small-btn').forEach(b=>b.remove());
    const tags=[];if(c.rsv)tags.push(['rsv',rsvText(c)]);if(c.rel)tags.push(['rel',relText(c)]);if((c.members||[]).length)tags.push(['','内訳あり']);if(!c.rel&&!c.rsv&&!(c.members||[]).length&&!c.comment)tags.push(['todo','深掘りまだ']);
    if(tags.length){const t=document.createElement('div');t.className='ctags';t.innerHTML=tags.map(([k,v])=>`<span class="${k}">${esc(v)}</span>`).join('');d.querySelector('.tx').appendChild(t)}
    const go2=document.createElement('span');go2.className='chev';go2.textContent='›';d.querySelector('.sum').appendChild(go2);
    d.onclick=()=>openDeep(null,c.id)})}}
// シートの中で人数・伝票を変えたら、内訳と表示も合わせる
{const _rq=renderQuick;renderQuick=function(){_rq.apply(this,arguments);if($('deep').classList.contains('on')){drawRegTx();fitMembers();drawMembers()}}}
{const _as=applySq;applySq=function(){_as.apply(this,arguments);stripInbound();if($('deep')&&$('deep').classList.contains('on')){dMem.forEach(m=>{if(!m._t)m.sex=''});drawDeep()}}}
// 「記録する」の後や、ほかの画面へ移るときは閉じる
{const _go=go;go=function(){if($('deep').classList.contains('on')){$('deep').classList.remove('on');document.body.classList.remove('dp-open');editId=null}_go.apply(this,arguments)}}
// 下にスワイプで閉じる（見出しのところをつまんで）
(()=>{const h=document.querySelector('#deep .dp-head'),p=document.querySelector('#deep .dp');let y0=null,dy=0;
  h.addEventListener('touchstart',e=>{y0=e.touches[0].clientY;dy=0;p.style.transition='none'},{passive:true});
  h.addEventListener('touchmove',e=>{if(y0==null)return;dy=Math.max(0,e.touches[0].clientY-y0);p.style.transform=`translateY(${dy}px)`},{passive:true});
  h.addEventListener('touchend',()=>{p.style.transition='';p.style.transform='';if(dy>90)closeDeep();y0=null})})();
renderQuick();renderCustomers();renderSlips();

// 国は「どんなお客さん」で「インバウンド」を選ばなくても、いつでも選べる（レジに国があれば自動で入る）
const stripInbound=()=>{for(let i=qWho.length-1;i>=0;i--)if(INBOUND_WORDS.includes(qWho[i]))qWho.splice(i,1)};
drawCountry=function(){$('ctyBox').style.display='';const l=$('ctyBox').querySelector('.q-label');if(l)l.textContent='国（海外の方のとき）';
  countryChips($('ctyRow'),()=>qCountry,v=>{qCountry=v;drawRegTx()})};
{const _dr=doRecord;doRecord=function(){const cty=qCountry,eid=editId;stripInbound();_dr.apply(this,arguments);
  const c=eid!=null?R.customers.find(x=>x.id===eid):R.customers[0];if(c&&(c.country||'')!==(cty||'')){c.country=cty||'';save();renderCustomers()}}}
