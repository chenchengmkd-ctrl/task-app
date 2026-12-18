/* ===== 使ってみて分かった不便を直す（2026-12-18） =====
   ・上の流れ（① 開始・② 会計を記録・③ 締め・送信）は、下へスクロールしても画面の上に残す。
     組が多い日（15組など）でも、一番下まで行かずに ③ へ移れる。スクロール中は小さい形にして、場所を取らない */
(()=>{const w=$('flowWrap'),h=document.querySelector('header');if(!w||!h)return;
  const fit=()=>document.documentElement.style.setProperty('--hd-h',h.offsetHeight+'px');
  const on=()=>{const m=w.classList.contains('min');if(!m&&scrollY>90)w.classList.add('min');else if(m&&scrollY<20)w.classList.remove('min')};
  fit();on();addEventListener('resize',fit);addEventListener('scroll',on,{passive:true})})();

/* ---------- 「今日の記録」：来店の時間順（新しい順）・見出しは日報と同じ短い1行 ----------
   並べ替えるのは画面の並びだけ（R.customers の順は変えない。記録の処理が「先頭＝いま入れた組」を使うため）。
   見出しは日報の1行（22時 男性1名（40代）／近所）と同じ。見出しに入った予約・誰と・国の札は、重なるので出さない。
   設定「日報の書き方」が「前の形」のときは、見出しは前のまま（並びだけ時間順） */
const cardLine=c=>{const w=inReport;inReport=true;try{return repLine(c,'')[0].replace(/^・/,'')}finally{inReport=w}};
{const _rc=renderCustomers;renderCustomers=function(){_rc.apply(this,arguments);
  const box=$('custList');if(!box)return;const cards=[...box.children].filter(d=>d.classList.contains('cust'));
  if(!cards.length||cards.length!==R.customers.length)return;
  const rows=cards.map((d,i)=>({d,c:R.customers[i],i}));box.classList.toggle('short-cards',repStyle()==='short');
  if(repStyle()==='short')rows.forEach(({d,c})=>{try{const b=d.querySelector('.tx b');if(!b)return;const tag=b.querySelector('.tag'),ks=Object.keys(c.srcs||{});
    const src=ks.length>1?'':(c.src&&c.src!=='リピーター'?c.src:'');
    if(tag&&src&&!tag.textContent.includes(src))tag.textContent=tag.textContent+'・'+src;
    b.textContent='';if(tag)b.appendChild(tag);b.appendChild(document.createTextNode(cardLine(c)));
    const sm=d.querySelector('.tx small');if(sm)sm.textContent=(shortOrd(c)||'注文なし')+(c.comment?'　💬'+c.comment:'');
    d.querySelectorAll('.ctags .rsv,.ctags .rel,.ctags .inb').forEach(x=>x.remove());const ct=d.querySelector('.ctags');if(ct&&!ct.children.length)ct.remove()}catch(e){}});
  rows.sort((a,b)=>bizT(b.c.time||'').localeCompare(bizT(a.c.time||''))||a.i-b.i).forEach(r=>box.appendChild(r.d))}}

/* ---------- 締め・プレビューの画面：下へスクロールしている間は、下のタブを隠す ----------
   「プレビュー」「日報を確定」は残し、入力する場所を広くする。上へ少し戻すか、一番上に来ると、タブがまた出る */
(()=>{let y0=scrollY;addEventListener('scroll',()=>{const y=scrollY,b=document.body;
  if(!b.classList.contains('has-bar')||y<60){b.classList.remove('tab-hide');y0=y;return}
  if(y>y0+8)b.classList.add('tab-hide');else if(y<y0-24)b.classList.remove('tab-hide');else return;y0=y},{passive:true});
  const _g=go;go=function(){document.body.classList.remove('tab-hide');return _g.apply(this,arguments)}})();

/* ---------- その場のひとことメモ ----------
   まだ記録していない伝票の「🎤 メモ」を押して、帰られた直後にひとこと話す（書いてもよい）。
   メモは R.memos={伝票ID:文} に持つ（日報と一緒に保存・ほかの端末にも届く）。
   あとでその伝票を記録するとき、「お客さんの反応」の欄に入った状態で始まる。記録したらメモは消す */
const memoOf=id=>((R.memos||{})[id]||'').trim();
function memoSet(id,t){const m=Object.assign({},R.memos);t=(t||'').trim();if(t)m[id]=t;else delete m[id];R.memos=m;save();renderSlips()}
function memoClose(){const s=$('memoSheet');if(s)s.remove()}
function memoOpen(o){memoClose();const s=document.createElement('div');s.id='memoSheet';s.className='memo-sheet';
  s.innerHTML=`<div class="memo-bg"></div><div class="memo-box"><b>${esc(o.time||'')} の伝票にメモ</b><small>帰られた直後に、ひとことだけ。「新規、グーグルで、近所」のように区切って入れると、記録するときに自動で項目に入ります</small>
    <textarea id="memoTa" placeholder="例：新規、グーグルで。ご夫婦、5丁目在住。「味もよかった」とのこと。名刺を渡した"></textarea>
    <div class="memo-row"><button class="link danger" id="memoDel">メモを消す</button><span></span><button id="memoNo">やめる</button><button class="commit" id="memoOk">保存</button></div></div>`;
  document.body.appendChild(s);const ta=$('memoTa');ta.value=memoOf(o.id);if(typeof addMic==='function')try{addMic(ta)}catch(e){}
  $('memoDel').style.display=memoOf(o.id)?'':'none';
  const stop=async()=>{if(typeof voiceRec!=='undefined'&&voiceRec&&voiceRec.el===ta)await voiceStop()};
  s.querySelector('.memo-bg').onclick=$('memoNo').onclick=async()=>{await stop();memoClose()};
  $('memoDel').onclick=async()=>{await stop();memoSet(o.id,'');memoClose();toast('メモを消しました')};
  $('memoOk').onclick=async()=>{const b=$('memoOk');b.disabled=true;b.textContent='保存しています…';await stop();memoSet(o.id,ta.value);memoClose();toast(ta.value.trim()?'メモを残しました。あとで記録するときに入ります':'メモは空でした')};
  // 押したらすぐ話せるように、録音を始める（マイクが使えないときは、そのまま書ける）
  const mb=s.querySelector('.mic-btn');if(mb&&!ta.value&&typeof voiceStart==='function'&&ls.get('nippov2_sqkey','')&&navigator.mediaDevices&&navigator.mediaDevices.getUserMedia)voiceStart(mb);else ta.focus()}
{const _rs=renderSlips;renderSlips=function(){_rs.apply(this,arguments);const L=$('slipList');if(!L||!SQ)return;const list=unassigned();
  [...L.querySelectorAll('.slip')].forEach((b,i)=>{const o=list[i];if(!o||b.parentNode.classList.contains('slip-w'))return;
    const w=document.createElement('div');w.className='slip-w';b.parentNode.insertBefore(w,b);w.appendChild(b);
    const m=document.createElement('button');m.className='slip-memo'+(memoOf(o.id)?' has':'');m.textContent=memoOf(o.id)?'📝 '+memoOf(o.id):'🎤 ひとことメモ';if(memoOf(o.id)){const sp=document.createElement('span');sp.textContent=m.textContent;m.textContent='';m.appendChild(sp)}
    m.onclick=e=>{e.stopPropagation();memoOpen(o)};w.appendChild(m)})}}
// 伝票を開いたとき：メモを「お客さんの反応」に入れる
let memoUsed=new Set(); // メモの中身を項目に分けて入れた伝票（記録するときに、メモをもう一度足さない）
{const _od=openDeep;openDeep=function(orderId,custId){memoUsed=new Set();const r=_od.apply(this,arguments);
  if(orderId&&custId==null&&memoOf(orderId)&&!qReactText){qReactText=memoOf(orderId);renderQuick();const o=$('dpOpt');if(o)o.open=true}return r}}
// 記録するとき：まとめた伝票のメモも入れて、使ったメモは消す
{const _dr=doRecord;doRecord=function(){const ids=qSqs.slice();
  ids.forEach(id=>{const t=memoOf(id);if(t&&!memoUsed.has(id)&&!(qReact.join('')+qReactText).includes(t))qReactText=(qReactText.trim()?qReactText.trim()+(/[。！？」]$/.test(qReactText.trim())?'':'。'):'')+t});
  const r=_dr.apply(this,arguments);
  if(ids.some(id=>memoOf(id))){const m=Object.assign({},R.memos);ids.forEach(id=>delete m[id]);R.memos=m;save()}return r}}

/* ---------- 1組を入れる画面：「日報ではこう出ます」 ----------
   いま選んでいる内容が日報のどんな1行になるかを、シートの上に出す（押すたびに変わる）。
   書きすぎに気づけて、プレビューまで行かなくても確かめられる */
function sheetCust(){const old=editId!=null?R.customers.find(x=>x.id===editId):null,s=selOrders(),ks=Object.keys(qSrcs),nv=LAYOUT()==='new';
  const cm=typeof qCtys!=='undefined'&&qCtys?qCtys:{},cks=Object.keys(cm);
  return {n:qN,takeout:qTake,ord:qOrd,other:qOther,sex:qSex,age:qAge,regId:qReg,
    label:qWho.filter(w=>typeof INBOUND_WORDS==='undefined'||!INBOUND_WORDS.includes(w)).concat(qWhoText.trim()?[qWhoText.trim()]:[]).join('・'),
    country:cks.length?cks.slice().sort((a,b)=>cm[b]-cm[a])[0]:(qCountry||''),comment:qReact.join('')+qReactText.trim(),
    src:ks.length?mainSrc(qSrcs):'',srcs:ks.length>1?qSrcs:null,
    time:s.length?s.map(o=>o.time).sort()[0]:(old?old.time:new Date().toTimeString().slice(0,5)),
    rsv:dRsv,rsvName:dRsv&&dRsv!=='出前'?dRsvName.trim():'',
    with:nv?dWith:(old?old.with||'':''),purpose:nv?dPurpose:(old?old.purpose||'':''),purposeSub:nv?dPSub:(old?old.purposeSub||'':''),rel:nv?'':dRel,relSub:nv?'':dSub,
    dohan:isDohan()?dDohan:null,members:[]}}
(()=>{const hd=document.querySelector('#deep .dp-head');if(!hd)return;const p=document.createElement('div');p.id='dpPrev';p.className='dp-prev';
  p.innerHTML='<small>日報ではこう出ます</small><b id="dpPrevL"></b><span id="dpPrevB"></span>';hd.after(p);p.addEventListener('click',()=>p.classList.toggle('open'));let last='';
  setInterval(()=>{if(!$('deep').classList.contains('on'))return;let l='',b='',k='';
    try{const c=sheetCust(),w=inReport;inReport=true;try{const r=repLine(c,'');l=r[0].replace(/^・/,'');b=(r[1]||'').trim()}finally{inReport=w}
      const ks=Object.keys(qSrcs);k=!ks.length?'':ks.length>1?'新規＋リピーター':ks[0]==='リピーター'?'リピーター':ks[0]==='出前'?'出前':ks[0]}catch(e){return}
    const key=k+'|'+l+'|'+b;if(key===last)return;last=key;
    p.querySelector('small').textContent='日報ではこう出ます'+(k?'（'+k+'）':'');$('dpPrevL').textContent=l;$('dpPrevB').textContent=b;$('dpPrevB').style.display=b?'':'none'},350)})();

/* ---------- 「外の様子」：時間帯のボタン ／ 手で書く欄の例を短い形に ----------
   ボタンを押すと「23時台：」が入り、そのまま話す・書く。日報の「・23時台：…」の形にそのまま入る。
   出すのは、この日報の時間（始まり〜終わり）の中の時間帯 */
function bandList(){let h=R.hours&&R.hours.from?R.hours:null;if(!h&&typeof hDefault==='function')try{h=hDefault()}catch(e){}
  if(Array.isArray(h))h={from:h[0],to:h[1]};if(!h||!h.from||!h.to)h={from:'17:00',to:'03:00'};
  let a=+String(h.from).slice(0,2),b=+String(h.to).slice(0,2);if(isNaN(a)||isNaN(b))return[];if(b<=a)b+=24;if(+String(h.to).slice(3,5)>0)b++;const out=[];
  for(let x=a;x<b&&out.length<24;x++)out.push((x%24===0?24:x%24)+'時台');return out}
{const _rsn=renderSubNotes;renderSubNotes=function(){_rsn.apply(this,arguments);const box=$('subNotes');if(!box)return;
  [...box.querySelectorAll('textarea.sub-ta')].forEach(ta=>{const wrap=ta.closest('.mic-wrap')||ta,lab=wrap.previousElementSibling;
    if(!lab||!/外の様子/.test(lab.textContent)||(wrap.previousElementSibling&&wrap.previousElementSibling.classList.contains('band-row')))return;
    ta.placeholder='時間帯のボタンを押してから、ひとことずつ（例：23時台：サラリーマン中心、若い方が多い）';
    const row=document.createElement('div');row.className='band-row scroll-row';
    bandList().forEach(t=>{const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=t;
      b.onclick=()=>{const v=ta.value.replace(/\s+$/,'');if(new RegExp('(^|\\n)'+t+'：\\s*$').test(v)){ta.focus();return}
        ta.value=(v?v+'\n':'')+t+'：';ta.dispatchEvent(new Event('input'));ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);ta.scrollTop=ta.scrollHeight};row.appendChild(b)});
    if(row.children.length)wrap.before(row)})}}
(()=>{const w=$('whoText'),r=$('reactText');
  if(w)w.placeholder='短く書く（例：5丁目在住、会社が月島）';
  if(r)r.placeholder='お客さんの言葉や様子を短く（例：「味もよかった」とのこと。30分待っていただいた）'})();
// ここより前に描いてある分を、新しい形で描き直す（開いた直後の一覧・伝票）
try{renderCustomers()}catch(e){}try{if(!$('deep').classList.contains('on'))renderSlips()}catch(e){}
// 売上の確認：本日売上・累計売上の行に目印（スマホでは縦に並べる）
try{const sr=$('salesView')&&$('salesView').closest('.row');if(sr)sr.classList.add('row-sales')}catch(e){}
