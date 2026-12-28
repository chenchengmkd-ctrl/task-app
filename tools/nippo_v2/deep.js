
/* ===== 伝票ごとの深掘り =====
   レジ（USEN）で入れられること（時間・テーブル・人数・男女・国・注文）はレジから自動で入る。
   日報アプリでは、レジでは入れられないこと（常連さん・関係性・同伴・内訳・誰が何を食べたか・反応）を入れる。
   レジで押し忘れ・押し間違いがあったときは「レジの内容を直す」で直せる（ふだんは閉じておく） */
const REL=[['接待',['取引先','社内','会食・打合せ','お礼']],['同伴',['キャバクラ','クラブ','ラウンジ']],['デート',['初デート','カップル','ご夫婦']],
  ['仕事仲間',['上司と部下','同僚','出張']],['友人',['飲み会','お祝い','女子会']],['家族',['お祝い','集まり','普段']],['おひとり',[]],['その他',[]]];
const ROLE={'接待':['招く側','招かれる側'],'同伴':['お客さん','キャスト'],'仕事仲間':['上司','部下','同僚'],'家族':['親','子ども','祖父母'],'デート':['男性','女性']};
let editId=null,dRel='',dSub='',dDohan={g:1,c:1},dMem=[],dRsv='',dRsvName='';
/* 記録の画面の並び。'new'＝① はじめて？ ② 知ったきっかけ ③ 予約・来かた ④ 誰と？ ⑤ 何のために？
   'old'＝前の並び（来店経緯・予約・どんな組）。設定の「記録の画面の並び」でいつでも戻せる。
   保存する来店経緯（src/srcs）は、どちらの並びでも同じ形（日報の「▼来店経緯」はそのまま） */
const LAYOUT=()=>ls.get('nippov2_layout','new')==='old'?'old':'new';
let dFirst='',dWith='',dPurpose='',dPSub=''; // dFirst: ''／'new'（はじめて）／'rep'（また来た）／'mix'（人によって違う）
const WITH=[['上司・先輩・取引先',''],['同期・同僚',''],['部下・後輩',''],['友人',''],['恋人',''],['夫婦',''],['家族',''],['おひとり',''],['同伴','（キャストと）']];
// 前の言い方で入れた記録も、今の言い方で読む
const WN={'目上と':'上司・先輩・取引先','同期・同僚と':'同期・同僚','目下と':'部下・後輩','友人と':'友人','パートナーと':'恋人・夫婦','家族と':'家族','同伴で':'同伴'};
const normW=w=>WN[w]||w||'';
// 12/17「恋人・夫婦」を「恋人」「夫婦」に分けた。ボタンの並びを編集していた端末も分ける（前の記録の「恋人・夫婦」はそのまま読む）
{const L=ls.get('nippov2_with_list',null);if(Array.isArray(L)&&L.some(d=>(Array.isArray(d)?d[0]:d)==='恋人・夫婦'))
  ls.set('nippov2_with_list',L.flatMap(d=>(Array.isArray(d)?d[0]:d)==='恋人・夫婦'?['恋人','夫婦']:[d]))}
// 「誰と」を選ぶと、その相手に合う「どんな集まり？」だけ出す（おひとり・同伴は出さない）
const PUR_BY={'上司・先輩・取引先':['接待','飲み会・歓送迎会','普段使い'],'同期・同僚':['飲み会・歓送迎会','接待','普段使い'],'部下・後輩':['飲み会・歓送迎会','普段使い'],
  '友人':['飲み会・歓送迎会','お祝い・誕生日','普段使い'],'恋人':['デート','お祝い・誕生日','普段使い'],'夫婦':['デート','お祝い・誕生日','普段使い'],'恋人・夫婦':['デート','お祝い・誕生日','普段使い'],'家族':['お祝い・誕生日','普段使い']};
// 「＋追加」で足した相手には、よく使う集まりを出す
const PUR_DEF=['普段使い','お祝い・誕生日','飲み会・歓送迎会','接待'];
const withList=()=>kwList(WITH.map(x=>x[0]),'nippov2_with').map(d=>[d[0],d[0]==='同伴'?'（キャストと）':'']);
// 「どんな集まり？」は④どんなお客さんの下にいつも出す（誰と来たかに関係なく選べる）。観光・出張は④のボタンにあるので出さない
// 12/17：「＋追加」「✏️編集」で増やせる（nippov2_pur）
const purList=()=>kwList(PURPOSE.map(x=>x[0]),'nippov2_pur').map(d=>d[0]);
const purChoices=()=>dWith==='同伴'?[]:purList().filter(k=>k!=='同伴'&&(k!=='観光・出張'||dPurpose===k));
const PURPOSE=[['普段使い',[]],['接待',['取引先','社内','会食・打合せ','お礼']],['飲み会・歓送迎会',['歓迎会','送別会','忘年会・新年会']],
  ['お祝い・誕生日',['誕生日','記念日','昇進・合格']],['デート',[]],['同伴',['キャバクラ','クラブ','ラウンジ']],['観光・出張',['観光','出張']]];
// お店の中だけの情報（DMの提案には使わない）。あとでAIに渡すときは、これ以外だけを渡す
const PRIVATE_KEYS=['with','purpose','purposeSub','dohan','members','rel','relSub','comment','label'];
const ctxText=c=>{const a=[];const w=normW(c.with),WS={'上司・先輩・取引先':'目上の方','恋人・夫婦':'パートナー','同期・同僚':'同僚','部下・後輩':'部下・後輩'};if(w&&w!=='同伴')a.push(w==='おひとり'?w:w==='夫婦'?'ご夫婦':(WS[w]||w)+(w==='家族'&&c.withSub?'（'+c.withSub+'）':'')+'と');if(c.purpose)a.push(c.purpose+(c.purposeSub?'（'+c.purposeSub+'）':''));
  return a.length?a.join('、'):relText(c)}; // 同伴の「お客さん○・キャスト○」は出さない（男女の人数を見れば分かるので、入力もやめた。12/18）
const isDohan=()=>LAYOUT()==='new'?dPurpose==='同伴':dRel==='同伴';
function roleList(){if(LAYOUT()==='old')return ROLE[dRel]||[];
  if(dPurpose==='同伴')return['お客さん','キャスト'];if(dPurpose==='接待')return['招く側','招かれる側'];
  if(dWith==='上司・先輩・取引先')return['本人','上司・先輩・取引先'];if(dWith==='部下・後輩')return['本人','部下・後輩'];if(dWith==='家族')return['親','子ども','祖父母'];return[]}
// 前の並びで入れた「どんな組」を、新しい並びの「誰と・何のために」に読みかえる（直すときだけ）
const REL2={'接待':['','接待'],'同伴':['','同伴'],'デート':['恋人','デート'],'仕事仲間':['同期・同僚',''],'友人':['友人',''],'家族':['家族',''],'おひとり':['おひとり','']};
// 予約（どこから予約したか）。「来店経緯」（お店をどこで知ったか）とは別に残す。あとで予約を自動で取り込むときも、この欄に入れる
const RSV_BASE=['公式LINE','食べログ','TableCheck','一休','電話','Google'];
const rsvList=()=>kwList(RSV_BASE,'nippov2_rsv_custom').map(d=>d[0]); // 「✏️編集」で並べ替え・削除できる
// 予約元の名前がもともと「〜予約」なら、もう「予約」を付けない（「予約」というボタンを足したとき「予約予約」になっていた）
// 予約名には「様」を付ける（もう「様・さん・さま・殿」が付いていれば付けない）
// 12/21 予約名は苗字だけにする（フルネームで書かれていることがある）。「山田 太郎」「山田太郎」「山田たろう」→「山田」。英字の名前はそのまま
const rsvShort=n=>{n=String(n||'').trim().replace(/\s*(様|さん|さま|殿)$/,'');if(!n)return '';const cj=/[\u3040-\u30ff\u3400-\u9fff々]/;
  if(/[\s\u3000]/.test(n)&&cj.test(n))return n.split(/[\s\u3000]+/)[0];
  let m=n.match(/^([\u3400-\u9fff々]{1,3})[\u3040-\u30ff]+$/);if(m)return m[1];
  if(/^[\u3400-\u9fff々]{4,}$/.test(n))return n.slice(0,2);return n};
const rsvNm=n=>{const s=rsvShort(n);return s?s+'様':''};
// 直前電話（12/21）：来店の直前（1時間以内）に「今から行けますか」と電話があった組。予約とは別に数える
const RSV_NOW='直前電話';
const rsvText=c=>c.rsv===RSV_NOW?RSV_NOW:c.rsv&&c.rsv!=='出前'?c.rsv+(/予約$/.test(c.rsv)?'':'予約')+(c.rsvName?'・'+rsvNm(c.rsvName):''):'';
const relText=c=>{if(!c.rel)return'';let t=c.rel+(c.relSub?'（'+c.relSub+'）':'');
  return t};
const memText=c=>(c.members||[]).filter(m=>m.sex||m.age||m.role||(m.ate||[]).length)
  .map((m,i)=>[(m.role||(i+1)+'人目'),[m.sex,m.age].filter(Boolean).join(''),(m.ate||[]).length?'('+m.ate.join('・')+')':''].filter(Boolean).join(' ')).join('／');
// 日報の文（LINE）と一覧の見出しに、関係性と内訳も入れる
// （一覧のカードでは札で出すので、文に入れるのは日報の文を作るときだけ）
let inReport=false;
{const _ct=custTitle;custTitle=function(c){let t=_ct.apply(this,arguments);if(!inReport)return t;const r=ctxText(c),m=c.purpose==='同伴'||c.rel==='同伴'?'':memText(c); // 同伴の組は内訳（お客さん男性／キャスト女性）も出さない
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
  const reg=box('dp-reg');reg.innerHTML='<div class="dp-cap">レジの内容<button class="link" id="dpFixBtn">人数・時間を直す</button></div><div id="dpRegTx"></div>';
  const fix=box('dp-fix',lab('伝票（1組で別々に会計したときは、両方選べます）'),el('sqBox'),lab('人数'),el('nRow'),lab('食べたもの'),el('ordRow'),el('ordOther'),
    lab('性別（人数分まで）'),el('sexRow'),el('ctyBox'));
  fix.querySelector('#ordRow').insertAdjacentElement('beforebegin',(()=>{const r=document.createElement('div');r.style.textAlign='right';r.appendChild(el('ordClear'));return r})());
  reg.appendChild(fix);B.appendChild(reg);
  // ② 来店経緯（必須。リピーターを選ぶと常連さんと結びつく）
  const nvA=box('dp-sec nv');nvA.id='nvA';nvA.innerHTML=`<div class="sec"><span class="no">1</span>新規？リピーター？<span class="req">必須</span></div>
    <div class="first2" id="nvFirst"></div><div id="nvMixRows"></div><div class="nv-mix"><button class="link" id="nvMix"></button></div>
    <div id="nvB"><div class="sec"><span class="no">2</span>お店を知ったきっかけ<span class="req">必須</span></div><div class="src-btns" id="nvSrc"></div></div>
    <div class="hint" id="nvDel" style="display:none">出前はご来店ではないので、新規・リピーターやきっかけは入れなくて大丈夫です</div>`;
  B.appendChild(nvA);
  const oldSrc=box('dp-sec',el('srcLabel'),el('srcBtns'),el('srcNote'));oldSrc.id='oldSrc';B.appendChild(oldSrc);
  const rv=box('dp-sec');rv.innerHTML=`<div class="sec"><span class="no">2</span>予約<small class="opt-t">任意（どこから予約したか）</small></div>
    <div class="scroll-row" id="dpRsv"></div><div id="dpRsvSrcBox" style="display:none;margin-top:10px"><div class="q-label">どこから？（分かれば）</div><div class="scroll-row" id="dpRsvSrc"></div></div><div id="dpRsvNameBox" style="display:none"><input type="text" id="dpRsvName" class="free" list="dpRsvList" placeholder="予約名（分かるときだけ。例：山田様）" autocomplete="off"><datalist id="dpRsvList"></datalist><div class="hint" id="dpRsvHint"></div></div>`;
  B.appendChild(rv);
  // 年代はレジに入らないので、表に出す（12/17。前は「直す・まとめる」の中だった）
  const ag=box('dp-sec');ag.id='ageSec';ag.innerHTML='<div class="sec"><span class="no">3</span>年代<small class="opt-t">任意・人数分まで選べます</small></div>';ag.appendChild(el('ageRow'));B.appendChild(ag);
  // ③ ここからが日報アプリで入れること
  const deep=box('dp-sec');deep.innerHTML=`<div id="oldRel"><div class="sec"><span class="no">★</span>どんな組？<small class="opt-t">任意</small></div>
    <div class="scroll-row" id="dpRel"></div><div class="scroll-row" id="dpSubRow" style="margin-top:6px"></div></div>
    <div class="lockline" id="nvLock">🔒 ここから下は、お店の中だけの情報です</div>
    <div id="nvWho"><div class="sec"><span class="no">4</span>どんなお客さん？<small class="opt-t">任意・お住まいやお仕事など</small></div><div id="nvWhoSlot"></div></div>
    <div id="nvRel"><div class="sec" style="margin-top:16px"><span class="no">5</span>どなたと一緒？<small class="opt-t">任意・代表の方から見て</small></div><div class="scroll-row" id="nvWith"></div>
      <div id="nvPurBox" style="margin-top:12px"><div class="q-label" id="nvPurL">どんな集まり？（分かれば）</div><div class="scroll-row" id="nvPur"></div><div class="scroll-row" id="nvPSub" style="margin-top:6px"></div></div></div>
    <div id="dpDohan"></div>`;
  B.appendChild(deep);
  const wr=box('dp-sec');wr.id='nvWR';wr.innerHTML=`<div class="sec"><span class="no">6</span>お客さんの反応<small class="opt-t">任意・料理やお店の感想</small></div><div id="nvReactSlot"></div>`;
  B.appendChild(wr);
  const opt=box('dp-sec');opt.innerHTML='<details class="opt" id="dpOpt"><summary>お客さんの様子・反応<small>任意</small></summary></details>';
  const lw=lab('どこから・どんな方'),lr=lab('反応');lw.id='optWhoL';lr.id='optReactL';
  opt.firstChild.append(lw,el('whoRow'),el('whoText'),lr,el('reactRow'),el('reactText'));
  B.appendChild(opt);
  const mem=box('dp-sec');mem.id='memSec';mem.innerHTML='<details class="opt" id="dpMemBox"><summary><span id="memNo"></span>おひとりずつの内訳<small>性別・年代・食べたもの（任意）</small></summary><div id="dpMem"></div></details>';
  B.appendChild(mem);
  sheet.querySelector('.dp-foot').appendChild(el('btnCommit'));
  // 元のカードの見出しにあったレジのボタンは、伝票一覧の見出しへ
  const list=document.createElement('div');list.className='card';list.id='slipCard';
  list.innerHTML='<h2>まだ記録していない伝票 <span class="sub" id="slipCnt"></span><span class="r" id="slipBtns"></span></h2><div id="slipList"></div>';
  list.querySelector('#slipBtns').append(el('btnSq'),el('btnCsv'),el('csvFile'));
  q.replaceWith(list);
  $('dpFixBtn').onclick=()=>{fix.classList.toggle('on');$('dpFixBtn').textContent=fix.classList.contains('on')?'閉じる':'人数・時間を直す'};
  sheet.querySelector('.dp-bg').onclick=closeDeep;$('dpX').onclick=closeDeep;
    $('dpDel').onclick=()=>{const c=R.customers.find(x=>x.id===editId);if(!c||!confirm('この組の記録を消しますか？'))return;
    pushUndo((c.time||'')+'の組を消す');R.customers=R.customers.filter(x=>x!==c);save();closeDeep();renderCustomers();renderSales();renderQuick();toast('消しました（「取り消す」で戻せます）')};
  // 番号：① 来店経緯（必須）② 予約 ③ どんな組
  const no=$('srcLabel').querySelector('.no');if(no)no.textContent='1';$('oldRel').querySelector(".no").textContent="3";
  $('nvMix').onclick=()=>{if(dFirst==='mix'){dFirst='';qSrcs={};qReg=null;dMix=[]}else{dFirst='mix';mixFromSrcs()}renderSrc();drawNew()};
  // 「＋手で追加」も同じシートで
  $('addCust').onclick=()=>openDeep(null,null);$('addCust').textContent='＋伝票なしで追加';
  // 今日の記録の見出し
  const h=document.querySelector('#custList').previousElementSibling;if(h&&h.tagName==='H2'){const s=h.querySelectorAll('.sub')[1];if(s)s.textContent='押すと直せます'}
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
  const rel=$('dpRel');if(!rel)return;rel.innerHTML='';drawNew();
  REL.forEach(([k])=>{const b=document.createElement('button');b.className='chip'+(dRel===k?' on':'');b.textContent=k;
    b.onclick=()=>{dRel=dRel===k?'':k;dSub='';if(dRel==='同伴')fitDohan();const rs=roleList();dMem.forEach(m=>{if(m.role&&!rs.includes(m.role))m.role=''});drawDeep()};rel.appendChild(b)});
  const sr=$('dpSubRow');sr.innerHTML='';const subs=(REL.find(x=>x[0]===dRel)||[,[]])[1];
  subs.forEach(k=>{const b=document.createElement('button');b.className='chip sm'+(dSub===k?' on':'');b.textContent=k;b.onclick=()=>{dSub=dSub===k?'':k;drawDeep()};sr.appendChild(b)});
  if(subs.length){const b=document.createElement('button');b.className='chip sm add';b.textContent=dSub&&!subs.includes(dSub)?dSub:'＋書く';
    b.onclick=()=>{const w=(prompt('詳しく（例：IT企業の役員を接待）',dSub)||'').trim();dSub=w;drawDeep()};sr.appendChild(b)}
  sr.style.display=subs.length?'':'none';
  const dh=$('dpDohan');dh.innerHTML='';
  dh.className=''; // 同伴の「お客さん○・キャスト○」の入力はやめた（男女の人数で分かる。12/18）
  fitMembers();drawMembers()}
function fitDohan(){const s=selOrders(),m=s.reduce((a,o)=>a+(+o.male||0),0),f=s.reduce((a,o)=>a+(+o.female||0),0);
  dDohan=m||f?{g:Math.max(1,m),c:Math.max(1,f)}:{g:Math.max(1,qN-1),c:1}}
// 人数分の行をそろえる（男女はレジの人数から、同伴はお客さん・キャストから先に入れておく）
function fitMembers(){const s=selOrders();let m=s.reduce((a,o)=>a+(+o.male||0),0),f=s.reduce((a,o)=>a+(+o.female||0),0);
  while(dMem.length<qN)dMem.push({sex:'',age:'',role:'',ate:[]});if(dMem.length>qN)dMem.length=qN;
  dMem.forEach((x,i)=>{if(!x._t&&!x.sex)x.sex=i<m?'男性':i<m+f?'女性':'';
    if(!x._t&&isDohan())x.role=x.sex==='男性'?'お客さん':x.sex==='女性'?'キャスト':''})} // 同伴の内訳は、男性＝お客さん・女性＝キャストを先に入れておく（直せる）
function ateChoices(){const out=[];selOrders().forEach(o=>(o.items||[]).forEach(i=>{const n=(i.name||'').replace(/\s+/g,'');if(n&&!out.includes(n))out.push(n)}));
  MENU.forEach(k=>{if(qOrd[k]&&!out.includes(k))out.push(k)});return out}
function drawMembers(){const box=$('dpMem');if(!box)return;box.innerHTML='';const roles=roleList(),ate=ateChoices();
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
  const nv=LAYOUT()==='new';
  const after=v=>{if(nv){renderSrc();drawNew()}drawRsv();if(v&&v!=='出前'&&!dRsvName)setTimeout(()=>$('dpRsvName').focus({preventScroll:true}),50)};
  if(nv){ // 12/17：何も押さなければ予約なし。「予約あり」を押したら、どこから（分かれば）と予約名。どこからか分からなければ「予約」のまま
    const on=!!dRsv&&dRsv!=='出前'&&dRsv!==RSV_NOW,mk=(t,cls,fn)=>{const b=document.createElement('button');b.className='chip'+(cls?' on':'');b.textContent=t;b.onclick=fn;el.appendChild(b)};
    mk('予約あり',on,()=>{const was=dRsv;dRsv=on?'':'予約';if(was==='出前'&&Object.keys(qSrcs).join()==='出前')qSrcs={};after(dRsv)});
    mk(RSV_NOW,dRsv===RSV_NOW,()=>{const was=dRsv;dRsv=dRsv===RSV_NOW?'':RSV_NOW;dRsvName='';if(typeof dRsvPick!=='undefined')dRsvPick=null;if(was==='出前'&&Object.keys(qSrcs).join()==='出前')qSrcs={};after('')});
    mk('出前',dRsv==='出前',()=>{if(dRsv==='出前'){dRsv='';if(Object.keys(qSrcs).join()==='出前')qSrcs={}}else{dRsv='出前';qSrcs={'出前':qN};qReg=null;dFirst=''}after(dRsv)});
    const sb=$('dpRsvSrcBox'),S=$('dpRsvSrc');sb.style.display=on?'':'none';S.innerHTML='';
    if(on){rsvList().filter(k=>k!=='予約'&&k!=='出前').forEach(k=>{const b=document.createElement('button');b.className='chip'+(dRsv===k?' on':'');b.textContent=k;
        b.onclick=()=>{dRsv=dRsv===k?'予約':k;after(dRsv)};S.appendChild(b)});
      kwTail(S,RSV_BASE,'nippov2_rsv_custom','予約元',drawRsv)}
  }else{
  ['なし'].concat(rsvList()).forEach(k=>{const v=k==='なし'?'':k,b=document.createElement('button');b.className='chip'+(dRsv===v?' on':'');b.textContent=k;
    b.onclick=()=>{dRsv=v;after(v)};el.appendChild(b)});
  kwTail(el,RSV_BASE,'nippov2_rsv_custom','ご予約',drawRsv);if($('dpRsvSrcBox'))$('dpRsvSrcBox').style.display='none'}
  $('dpRsvNameBox').style.display=dRsv&&dRsv!=='出前'&&dRsv!==RSV_NOW?'':'none';$('dpRsvName').value=dRsvName;
  $('dpRsvList').innerHTML=regs().map(r=>`<option value="${esc(san(r.name))}">`).join('');rsvHint()}
// 予約名が常連さんと同じなら、来店経緯を「リピーター」にすると結びつくことを知らせる
function rsvHint(){const h=$('dpRsvHint');if(!h)return;const n=dRsvName.trim(),r=n&&regs().find(x=>san(x.name)===n);
  h.textContent=r&&!(qReg===r.id)?(LAYOUT()==='new'?`常連の「${n}」さんです。「リピーター」→「${n}」を選ぶと、来店回数がたまります`:`常連の「${n}」さんです。来店経緯で「リピーター」→「${n}」を選ぶと、来店回数がたまります`):''}
$('dpRsvName').oninput=e=>{dRsvName=e.target.value;rsvHint()};

// 開く：新しく記録（orderId＝伝票。null＝伝票なし）／記録した組を直す（custId）
function openDeep(orderId,custId){
  const c=custId!=null?R.customers.find(x=>x.id===custId):null;
  resetPanel();qAuto=false;editId=c?c.id:null;dRel='';dSub='';dMem=[];dFirst='';dWith='';dPurpose='';dPSub='';dRsv=c?c.rsv||'':'';dRsvName=c?c.rsvName||'':'';
  if(c){qN=+c.n||1;qTake=!!c.takeout;qSqs=(c.sqIds||[]).slice();qNone=!qSqs.length;qOrd=Object.assign({},c.ord);qOther=c.other||'';
    qSex.push(...(c.sex||[]));qAge.push(...(c.age||[]));qSrcs=c.srcs?Object.assign({},c.srcs):(c.src?{[c.src]:qN}:{});qReg=c.regId||null;qCountry=c.country||'';
    if(c.q){qWho.push(...(c.q.qWho||[]));qReact.push(...(c.q.qReact||[]));qWhoText=c.q.qWhoText||'';qReactText=c.q.qReactText||''}
    else{qWhoText=c.label||'';qReactText=c.comment||''}
    dRel=c.rel||'';dSub=c.relSub||'';dDohan=Object.assign({g:1,c:1},c.dohan);
    dWith=normW(c.with);dPurpose=c.purpose||'';dPSub=c.purposeSub||'';if(dPurpose==='同伴'&&!dWith)dWith='同伴';
    if(!dWith&&!dPurpose&&c.rel&&REL2[c.rel]){[dWith,dPurpose]=REL2[c.rel];if(dPurpose&&c.relSub&&(PURPOSE.find(x=>x[0]===dPurpose)||[,[]])[1].includes(c.relSub))dPSub=c.relSub}
    const ks=Object.keys(qSrcs);dFirst=c.first||(ks.length>1?'mix':ks[0]==='リピーター'?'rep':ks[0]==='出前'?'':ks.length?'new':'');if(ks.join()==='出前'&&!dRsv)dRsv='出前';dMem=JSON.parse(JSON.stringify(c.members||[])).map(m=>Object.assign({_t:1},m));if(dFirst==='mix')mixFromSrcs();else dMix=[]}
  else if(orderId){qSqs=[orderId];applySq()}
  else{qNone=true}
  if(isDohan()&&!c)fitDohan();applyLayout();
  stripInbound();renderQuick();drawDeep();drawRegTx();drawRsv();
  const s=selOrders();
  $('dpTitle').textContent=c?(c.time||'')+' の組を直す':s.length?s[0].time+(s[0].table?' '+s[0].table:'')+' の組':'伝票なしで記録';
  $('dpSub').textContent=c?'変えたら下の「直す」を押します':LAYOUT()==='new'?'①②を選べば記録できます。他は分かる範囲で':'来店経緯だけ選べば記録できます。ほかは分かるときだけ';
  $('dpDel').style.display=c?'':'none';
  const fx=document.querySelector('.dp-fix');fx.classList.toggle('on',!s.length);$('dpFixBtn').textContent=fx.classList.contains('on')?'閉じる':'人数・時間を直す';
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
  const nv=LAYOUT()==='new',rsv=dRsv,rsvName=dRsv&&dRsv!=='出前'?dRsvName.trim():'',doh=isDohan()?Object.assign({},dDohan):null;
  const ctx=nv?{first:dFirst,with:dWith,purpose:dPurpose,purposeSub:dPSub,rel:'',relSub:''}
    :{rel:dRel,relSub:dSub,first:old?old.first||'':'',with:old?old.with||'':'',purpose:old?old.purpose||'':'',purposeSub:old?old.purposeSub||'':''};
  _dr.apply(this,arguments);
  const c=R.customers[0];Object.assign(c,ctx,{q:raw,rsv,rsvName,dohan:doh,members:mem.some(m=>m.role||m.age||m.ate.length)?mem:[]});
  if(old){R.customers.shift();c.id=old.id;if(!(c.sqIds||[]).length)c.time=old.time;R.customers.splice(idx,1,c);toast('直しました')}
  save();editId=null;renderCustomers();renderSales();closeDeep()}}

// ページの「記録まだの伝票」
function renderSlips(){const L=$('slipList');if(!L)return;L.innerHTML='';L.classList.remove('hs');if($('slipMore'))$('slipMore').textContent='';
  const has=ls.get('nippov2_sqkey',''),list=SQ&&!editId?unassigned():[];
  $('slipCnt').textContent=SQ?`${list.length}件（USENレジ ${SQ.orders.length}件・${SQ.at}更新）`:'';
  if(!has){L.innerHTML='<div class="hint">設定で合言葉を入れると、USENレジの伝票がここに並びます</div>';return}
  if(!SQ){L.innerHTML=`<div class="hint">${sqErr?'⚠️ USENレジを読めませんでした（'+esc(sqErr)+'）。しばらくしてから右上の「USEN更新」を押してください':'右上の「USEN更新」を押すと、USENレジの伝票がここに並びます'}</div>`;return}
  if(!list.length){L.innerHTML='<div class="empty sm"><b>全部記録しました 🎉</b>新しい会計があると、ここに出ます</div>';return}
  L.classList.add('hs');
  list.forEach(o=>{const l=slipLine(o),b=document.createElement('button');b.className='slip';
    b.innerHTML=`<span class="t">${esc(o.time||'')}</span><span class="m"><b>${esc(l.head.replace(o.time||'','').trim()||'―')}</b><small>${esc(l.items)}</small></span><span class="y">${l.yen}<i>記録 ›</i></span>`;
    b.onclick=()=>openDeep(o.id,null);L.appendChild(b)});
  // 横に入りきらないときだけ「横にスクロールできます」と出す
  requestAnimationFrame(()=>{let m=$('slipMore');if(!m){m=document.createElement('div');m.id='slipMore';m.className='slip-more';L.after(m)}
    m.textContent=L.scrollWidth>L.clientWidth+4?'← 横にスクロールで続き（新しい順）':''})}
{const _rq=renderSqBox;renderSqBox=function(){_rq.apply(this,arguments);if(!$('deep').classList.contains('on'))renderSlips();drawRegTx()}}
// 記録した組：カードを押すとシートで直せる。関係性などは小さな札で出す
{const _rc=renderCustomers;renderCustomers=function(){openId=null;_rc.apply(this,arguments);
  const cards=[...document.querySelectorAll('#custList .cust')];
  cards.forEach((d,i)=>{const c=R.customers[i];if(!c)return;d.querySelectorAll('.small-btn').forEach(b=>b.remove());
    const tags=[];if(c.rsv)tags.push(['rsv',rsvText(c)]);if(ctxText(c))tags.push(['rel','🔒 '+ctxText(c)]);if((c.members||[]).length)tags.push(['','内訳あり']);if(!ctxText(c)&&!c.rsv&&!(c.members||[]).length&&!c.comment)tags.push(['todo','深掘りまだ']);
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

// ===== 新しい並び（① はじめて？ ② 知ったきっかけ ④ 誰と？ ⑤ 何のために？）=====
function applyLayout(){const nv=LAYOUT()==='new';
  $('nvA').style.display=nv?'':'none';$('nvRel').style.display=nv?'':'none';$('oldRel').style.display=nv?'none':'';
  $('oldSrc').style.display=!nv?'':'none';
  // ⑤どんな方・⑥反応：新しい並びでは表に出す（前の並びでは「お客さんの様子・反応」の中）
  // 文の欄はマイク🎤ごと動かす
  const mw=id=>{const e=$(id);if(!e.closest('.mic-wrap')){delete e.dataset.mic;addMic(e);document.querySelectorAll('.mic-wrap').forEach(x=>{if(!x.querySelector('textarea,input')){const l=x.nextElementSibling;if(l&&l.classList.contains('mic-live'))l.remove();x.remove()}})}
    const w=e.closest('.mic-wrap')||e,l=w.nextElementSibling&&w.nextElementSibling.classList.contains('mic-live')?w.nextElementSibling:null;return l?[w,l]:[w]};
  if(nv){$('nvWhoSlot').append($('whoRow'),...mw('whoText'));$('nvReactSlot').append($('reactRow'),...mw('reactText'))}
  else{$('optWhoL').after($('whoRow'),...mw('whoText'));$('optReactL').after($('reactRow'),...mw('reactText'))}
  if(!nv)$('nvPurBox').style.display='none';$('nvWR').style.display=nv?'':'none';$('nvWho').style.display=nv?'':'none';$('nvLock').style.display=nv?'':'none';$('dpOpt').closest('.dp-sec').style.display=nv?'none':'';
  $('memNo').innerHTML=nv?'<span class="no">7</span>':'';
  const rn=document.querySelector('#dpRsv')&&document.querySelector('#dpRsv').previousElementSibling;
  if(rn)rn.innerHTML=nv?'<span class="no">3</span>ご予約<small class="opt-t">予約・直前の電話のときだけ押す</small>':'<span class="no">2</span>予約<small class="opt-t">任意（どこから予約したか）</small>'}
function drawNew(){if(LAYOUT()!=='new'||!$('nvFirst'))return;applyLayout();
  const del=Object.keys(qSrcs).join()==='出前'&&dRsv==='出前';
  const F=$('nvFirst');F.innerHTML='';F.style.display=del||dFirst==='mix'?'none':'';
  const rg=dFirst==='rep'&&qReg?regById(qReg):null;
  [['new','新規','初めてのご来店'],['rep','リピーター',rg?san(rg.name)+(/(さん|様|さま)$/.test(san(rg.name))?'':'さん')+'（押すと変えられます）':'2回目以上・常連さんを選びます']].forEach(([k,t,sub])=>{
    const b=document.createElement('button');b.className=dFirst===k?'on':'';b.innerHTML=`<b>${t}</b><small>${esc(sub)}</small>`;
    b.onclick=()=>{if(k==='new'){if(dFirst==='new'){dFirst='';qSrcs={}}else{dFirst='new';const ks=Object.keys(qSrcs);if(ks.includes('リピーター')||ks.includes('出前')||ks.length>1)qSrcs={};qReg=null}if(dRsv==='出前')dRsv='';renderSrc();drawNew();drawRsv();return}
      openRegPicker(id=>{dFirst='rep';qSrcs={'リピーター':qN};qReg=id;if(dRsv==='出前')dRsv='';renderSrc();drawNew();drawRsv()})};F.appendChild(b)});
  $('nvMix').parentNode.style.display=del?'none':'';$('nvMix').textContent=dFirst==='mix'?'‹ 全員同じに戻す':'新規とリピーターが混ざっているとき（例：3名のうち1名が常連さん）';drawMix();
  $('nvDel').style.display=del?'':'none';
  $('nvB').style.display=dFirst==='new'&&!del?'':'none';
  const S=$('nvSrc');S.innerHTML='';
  sources().filter(x=>x!=='リピーター'&&x!=='出前').forEach(k=>{const b=document.createElement('button');const on=k in qSrcs;
    b.className=[k===SRC_UNKNOWN?'oth':'',on?'sel':''].join(' ').trim();b.textContent=k;
    b.onclick=()=>{qSrcs=on?{}:{[k]:qN};renderSrc();drawNew()};S.appendChild(b)});
  const ad=document.createElement('button');ad.className='oth add';ad.textContent='＋追加';
  ad.onclick=()=>{const w=addSourcePrompt();if(w){qSrcs={[w]:qN};renderSrc()}drawNew()};S.appendChild(ad);
  const chip=(row,list,cur,set)=>{row.innerHTML='';list.forEach(([k,sub])=>{const b=document.createElement('button');b.className='chip'+(cur===k?' on':'');b.innerHTML=esc(k)+(sub?`<small>${esc(sub)}</small>`:'');
    b.onclick=()=>{set(cur===k?'':k);const rs=roleList();dMem.forEach(m=>{if(m.role&&!rs.includes(m.role))m.role=''});drawDeep()};row.appendChild(b)})};
  chip($('nvWith'),withList(),dWith,v=>{dWith=v;if(v==='同伴'){if(dPurpose!=='同伴'){dPurpose='同伴';dPSub='';fitDohan()}}
    else{if(dPurpose==='同伴'){dPurpose='';dPSub=''}}});
  kwTail($('nvWith'),WITH.map(x=>x[0]),'nippov2_with','どなたと一緒',drawNew);
  const pc=purChoices();chip($('nvPur'),pc.map(k=>[k,'']),dPurpose,v=>{dPurpose=v;dPSub=''});
  if(pc.length)kwTail($('nvPur'),PURPOSE.map(x=>x[0]),'nippov2_pur','どんな集まり',drawNew);
  $('nvPur').style.display=pc.length?'':'none';$('nvPurL').textContent=dWith==='同伴'?'お店の種類（分かれば）':'どんな集まり？（分かれば）';
  const subs=(PURPOSE.find(x=>x[0]===dPurpose)||[,[]])[1],ps=$('nvPSub');ps.innerHTML='';ps.style.display=subs.length?'':'none';$('nvPurBox').style.display=pc.length||subs.length?'':'none';
  // 1名のときは「どんな集まり？」を出さない（12/17）
  if((+qN||1)<=1&&dWith!=='同伴'){$('nvPurBox').style.display='none';if(dPurpose&&dPurpose!=='同伴'){dPurpose='';dPSub=''}}
  // 同伴のときは「お店の種類」を⑤の下に、それ以外は④の下に置く
  const pb=$('nvPurBox');if(dWith==='同伴'){if(pb.parentNode!==$('nvRel'))$('nvRel').appendChild(pb)}else if(pb.nextElementSibling!==$('nvRel'))$('nvRel').before(pb);
  subs.forEach(k=>{const b=document.createElement('button');b.className='chip sm'+(dPSub===k?' on':'');b.textContent=k;b.onclick=()=>{dPSub=dPSub===k?'':k;drawDeep()};ps.appendChild(b)});
  if(subs.length){const b=document.createElement('button');b.className='chip sm add';b.textContent=dPSub&&!subs.includes(dPSub)?dPSub:'＋書く';
    b.onclick=()=>{const w=(prompt('詳しく（例：IT企業の役員を接待）',dPSub)||'').trim();dPSub=w;drawDeep()};ps.appendChild(b)}}
// 記録ボタンの文：新しい並びでは、まだ選んでいない所を言う
{const _rs=renderSrc;renderSrc=function(){_rs.apply(this,arguments);if(LAYOUT()!=='new'||!$('deep')||!$('deep').classList.contains('on'))return;
  const b=$('btnCommit');if(Object.keys(qSrcs).length)return;
  b.textContent=dFirst==='new'?'②を選ぶと記録できます':dFirst==='mix'?'全員分を選ぶと記録できます':'①を選ぶと記録できます'}}
// 足りないときに光らせる場所も、新しい並びに合わせる
$('btnCommit').addEventListener('click',()=>{if(LAYOUT()!=='new'||Object.keys(qSrcs).length)return;const g=dFirst==='new'?$('nvSrc'):$('nvFirst');
  setTimeout(()=>{g.scrollIntoView({behavior:'smooth',block:'center'});g.classList.remove('flash');void g.offsetWidth;g.classList.add('flash')},50)},true);
// 設定：記録の画面の並び（新しい並び／前の並び）。押すとすぐ切り替わる
function drawLayoutSel(){const el=$('layoutSel');if(!el)return;el.innerHTML='';
  [['new','新しい並び','新規かリピーター → 知ったきっかけ → ご予約 → どんなお客さん → どなたと → 反応 → 内訳'],['old','前の並び','来店経緯 ・ 予約 ・ どんな組？']].forEach(([k,t,d])=>{
    const b=document.createElement('button');b.className=LAYOUT()===k?'on':'';b.innerHTML=`<b>${t}</b><small>${d}</small>`;
    b.onclick=()=>{ls.set('nippov2_layout',k);drawLayoutSel();setVals();toast(k==='new'?'新しい並びにしました':'前の並びに戻しました')};el.appendChild(b)})}
{const _sv=setVals;setVals=function(){_sv.apply(this,arguments);const v=document.querySelector('[data-val="2"]');if(v)v.textContent=LAYOUT()==='new'?'新しい並び':'前の並び'}}
drawLayoutSel();setVals();
{const _rq=renderQuick;renderQuick=function(){_rq.apply(this,arguments);if($('deep')&&$('deep').classList.contains('on'))drawNew()}}

// ===== 新規とリピーターが混ざっているとき：一人ずつ選ぶ =====
// 例：3名で1名が常連さん → 1人目「リピーター」（名前を選ぶ）、2・3人目「新規」＋知ったきっかけ
let dMix=[];
function mixFromSrcs(){dMix=[];const s=Object.assign({},qSrcs);
  for(let i=0;i<(s['リピーター']||0);i++)dMix.push({t:'rep',src:''});delete s['リピーター'];delete s['出前'];
  Object.entries(s).forEach(([k,n])=>{for(let i=0;i<n;i++)dMix.push({t:'new',src:k})});
  while(dMix.length<qN)dMix.push({t:'',src:''});dMix.length=Math.min(dMix.length,qN)}
function mixToSrcs(){const m={};dMix.forEach(x=>{const k=x.t==='rep'?'リピーター':x.t==='new'&&x.src?x.src:'';if(k)m[k]=(m[k]||0)+1});
  qSrcs=m;if(!m['リピーター'])qReg=null}
function drawMix(){const box=$('nvMixRows');if(!box)return;box.innerHTML='';box.style.display=dFirst==='mix'?'':'none';if(dFirst!=='mix')return;
  if(dMix.length!==qN){while(dMix.length<qN)dMix.push({t:'',src:''});dMix.length=qN;mixToSrcs();setTimeout(renderSrc)}
  const srcs=sources().filter(x=>x!=='リピーター'&&x!=='出前');let firstRep=true;
  dMix.forEach((x,i)=>{const row=document.createElement('div');row.className='mixrow';
    row.innerHTML=`<b>${i+1}人目</b><div class="seg2"><button data-t="new" class="${x.t==='new'?'on':''}">新規</button><button data-t="rep" class="${x.t==='rep'?'on':''}">リピーター</button></div><div class="mixr"></div>`;
    row.querySelectorAll('.seg2 button').forEach(b=>b.onclick=()=>{x.t=x.t===b.dataset.t?'':b.dataset.t;if(x.t!=='new')x.src='';mixToSrcs();renderSrc();drawMix()});
    const R2=row.querySelector('.mixr');
    if(x.t==='new'){const sel=document.createElement('select');sel.innerHTML='<option value="">知ったきっかけ ▾</option>'+srcs.map(k=>`<option${x.src===k?' selected':''}>${esc(k)}</option>`).join('');
      sel.className=x.src?'':'empty';sel.onchange=()=>{x.src=sel.value;mixToSrcs();renderSrc();drawMix()};R2.appendChild(sel)}
    else if(x.t==='rep'){const b=document.createElement('button');b.className='link';
      if(firstRep){const rg=qReg?regById(qReg):null;b.textContent=rg?san(rg.name)+' ›':'名前を選ぶ ›';
        b.onclick=()=>openRegPicker(id=>{qReg=id;drawMix()});firstRep=false}else{b.textContent='常連さん';b.disabled=true}
      R2.appendChild(b)}
    box.appendChild(row)});
  const left=dMix.filter(x=>!(x.t==='rep'||(x.t==='new'&&x.src))).length;
  const h=document.createElement('div');h.className='hint'+(left?' warn':'');h.textContent=left?`あと${left}人分です`:'内訳：'+Object.entries(qSrcs).map(([k,v])=>k+v+'名').join('・');box.appendChild(h)}
// 新規とリピーターが混ざった組は、日報の頭を「新規＋リピーター」に
{const _ct2=custTitle;custTitle=function(c){const t=_ct2.apply(this,arguments),k=Object.keys(c.srcs||{});
  return k.includes('リピーター')&&k.some(x=>x!=='リピーター')?t.replace(/^新規｜/,'新規＋リピーター｜'):t}}
