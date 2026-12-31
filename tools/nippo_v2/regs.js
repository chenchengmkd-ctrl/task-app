/* ===== 常連さんの情報を増やす =====
   {id, name:呼び方（あだ名）, real:正式なお名前, feature:見た目の特徴, likes:よく頼む・よく言われること, howto:こう対応する, memo:その他, created}
   ・前からある name / feature / memo はそのまま使う（入れた内容は消えない）
   ・会計の記録で「リピーター」→常連さんを選ぶと、シートに「よく頼む・対応」を出す（その場で思い出せるように） */
// 12/17：お名前（real）を必須・いちばん上に。呼び名（name）は別の欄で任意。呼び名が空なら、お名前をそのまま呼び名にする（一覧・日報はこの呼び名で出す）
const REG_FIELDS=[['real','お名前','input','例：山田 太郎 様'],['name','呼び名','input','例：山田さん・メガネの部長さん（なければお名前で出ます）'],
  ['feature','見た目の特徴','area','例：50代・スーツ・メガネ・いつも窓側'],['likes','よく頼む・よく言われること','area','例：うな重上を山椒多め。「タレ少なめで」とよく言われる'],
  ['howto','こう対応する','area','例：来られたら窓側の席へ。おしぼりは2本。会計は領収書（会社名）'],['memo','その他メモ','area','例：お子さんが受験。話したこと・家族のこと など']];
const regText=r=>REG_FIELDS.map(([k])=>r[k]||'').join(' ');
// 一覧・選ぶときの2行目
regLine=function(r){const s=regStats(r.id);
  return [r.real&&r.real!==r.name?esc(r.real):'',r.feature?esc(r.feature):''].filter(Boolean).join('・')+(r.real||r.feature?'<br>':'')+`来店${s.count}回${s.last?'・前回 '+md(s.last):''}${s.fav?'・よく'+s.fav:''}`};
// 新しく登録するとき：呼び方・正式なお名前・見た目の特徴（ほかは常連のページであとから）
newRegForm=function(box,onDone){
  box.innerHTML=REG_FIELDS.slice(0,3).map(([k,t,ty,ph],i)=>`<label class="t"${i?' style="margin-top:10px"':''}>${t}${k==='real'?'<span class="req">必須</span>':'<small class="opt-t">任意</small>'}</label>`+
    (ty==='input'?`<input type="text" id="nr_${k}" placeholder="${ph}">`:`<textarea id="nr_${k}" style="min-height:64px" placeholder="${ph}"></textarea>`)).join('')+
    '<div class="hint">よく頼むこと・対応のしかたは、あとから「常連」のページで書けます</div><div class="row" style="margin-top:10px"><button class="del-btn" id="nrCancel">やめる</button><button class="done-btn" id="nrOk">登録</button></div>';
  box.querySelector('#nr_real').focus();box.querySelector('#nrCancel').onclick=()=>onDone(null);
  box.querySelector('#nrOk').onclick=()=>{const g=k=>box.querySelector('#nr_'+k).value.trim(),real=g('real'),name=g('name')||real;if(!real){alert('お名前を入れてください');box.querySelector('#nr_real').focus();return}
    const r={id:'r'+Date.now(),name,real,feature:g('feature'),likes:'',howto:'',memo:'',created:todayStr()};const a=regs();a.push(r);saveRegs(a);onDone(r.id)}};
// 常連さんを選ぶシート（探すときは全部の欄から）
openRegPicker=function(onPick){
  const bg=document.createElement('div');bg.className='sheet-bg';const sh=document.createElement('div');sh.className='sheet';bg.appendChild(sh);
  const close=()=>bg.remove();bg.onclick=e=>{if(e.target===bg)close()};
  sh.innerHTML=`<h2>どの常連さん？<button class="small-btn r" id="rpClose">閉じる</button></h2><input type="text" id="rpQ" placeholder="呼び方・お名前・特徴で探す"><div id="rpBody"></div>`;
  document.body.appendChild(bg);sh.querySelector('#rpClose').onclick=close;const body=sh.querySelector('#rpBody');
  function list(){const q=sh.querySelector('#rpQ').value.trim();body.innerHTML='';
    const sk=document.createElement('button');sk.className='reg skip';sk.textContent='登録しない（リピーターとだけ記録）';sk.onclick=()=>{close();onPick(null)};body.appendChild(sk);
    const nb=document.createElement('button');nb.className='reg addb';nb.textContent='＋ 新しい常連さんとして登録';nb.onclick=()=>newRegForm(body,id=>{if(id){close();onPick(id)}else list()});body.appendChild(nb);
    regs().filter(r=>!q||regText(r).includes(q)).map(r=>({r,last:regStats(r.id).last})).sort((a,b)=>b.last.localeCompare(a.last))
      .forEach(({r})=>{const b=document.createElement('button');b.className='reg';b.innerHTML=`<b>${esc(r.name)}</b><small>${regLine(r)}</small>`;b.onclick=()=>{close();onPick(r.id)};body.appendChild(b)})}
  sh.querySelector('#rpQ').oninput=list;list()};
// 常連のページ
renderRegs=function(){
  const q=$('regSearch').value.trim(),box=$('regList');box.innerHTML='';
  const all=regs().filter(r=>!q||regText(r).includes(q)).map(r=>({r,s:regStats(r.id)})).sort((a,b)=>b.s.last.localeCompare(a.s.last));
  if(!all.length)box.innerHTML='<div class="hint" style="margin-top:10px">まだ登録がありません。会計のとき「リピーター」を押すと登録できます</div>';
  all.forEach(({r,s})=>{const d=document.createElement('div');d.className='cust'+(regOpen===r.id?' open':'');
    const sub=[r.real&&r.real!==r.name?r.real:(r.real?'':'⚠ お名前未入力'),r.feature].filter(Boolean).join('・')||'特徴未入力';
    d.innerHTML=`<div class="sum"><div class="tx"><b>${esc(r.name)}</b><span class="reg-tag">${s.count}回</span><small>${esc(sub)}</small>${r.howto?`<small class="reg-how">対応：${esc(r.howto)}</small>`:''}</div></div>`;
    if(regOpen!==r.id){const b=document.createElement('button');b.className='small-btn';b.textContent='詳しく';b.onclick=()=>{regOpen=r.id;renderRegs()};d.querySelector('.sum').appendChild(b);box.appendChild(d);return}
    const e=document.createElement('div');e.className='ed';const upd=(k,v)=>{const a=regs(),x=a.find(y=>y.id===r.id);
      if(k==='real'&&(!x.name||x.name===x.real))x.name=v; // 呼び名がお名前と同じ（空だった）なら一緒に変える
      if(k==='name'&&!v)v=x.real||'';x[k]=v;saveRegs(a)};
    e.innerHTML=REG_FIELDS.map(([k,t,ty,ph])=>`<div><label class="t">${t}${k==='real'?'<span class="req">必須</span>':''}</label>${ty==='input'?`<input type="text" data-k="${k}" placeholder="${ph}">`:`<textarea data-k="${k}" style="min-height:64px" placeholder="${ph}"></textarea>`}</div>`).join('')
      +`<div class="hint">来店${s.count}回${s.last?'・前回 '+md(s.last):''}</div>`;
    e.querySelectorAll('[data-k]').forEach(i=>{i.value=r[i.dataset.k]||'';if(i.dataset.k==='name'&&r.name===r.real)i.value='';i.oninput=()=>upd(i.dataset.k,i.value.trim());if(i.tagName==='TEXTAREA')addMic(i)});
    const h=document.createElement('div');
    h.innerHTML='<label class="t">来店履歴</label>'+(s.visits.length?s.visits.map(v=>`<div class="visit"><b>${md(v.date)}</b> ${esc(v.time)}　${esc(ordText(v.c)||'')}${v.c.comment?'<br>💬'+esc(v.c.comment):''}</div>`).join(''):'<div class="hint">まだ来店記録がありません</div>');
    e.appendChild(h);const btns=document.createElement('div');btns.className='row';
    const del=document.createElement('button');del.className='del-btn';del.textContent='削除';
    del.onclick=()=>{if(confirm(`${r.name}を常連リストから削除しますか？（日報の記録は残ります）`)){saveRegs(regs().filter(x=>x.id!==r.id));regOpen=null;renderRegs();toast('削除しました')}};
    const ok=document.createElement('button');ok.className='done-btn';ok.textContent='閉じる';ok.onclick=()=>{regOpen=null;renderRegs()};
    btns.append(del,ok);e.appendChild(btns);d.appendChild(e);box.appendChild(d)})};
$('regSearch').placeholder='呼び方・お名前・特徴で探す';
// 会計の記録：常連さんを選んだら「よく頼む・対応」を出す
(()=>{const f=$('nvFirst');if(!f)return;const d=document.createElement('div');d.id='nvRegInfo';d.className='reg-info';f.after(d)})();
function drawRegInfo(){const d=$('nvRegInfo');if(!d)return;const r=qReg&&(dFirst==='rep'||dFirst==='mix')?regById(qReg):null;
  const rows=r?[['お名前',r.real],['特徴',r.feature],['よく',r.likes],['対応',r.howto],['メモ',r.memo]].filter(x=>x[1]):[];
  d.style.display=rows.length?'':'none';d.innerHTML=r?`<b>📝 ${esc(san(r.name))}</b>`+rows.map(([k,v])=>`<div><small>${k}</small><span>${esc(v)}</span></div>`).join(''):''}
{const _dn3=drawNew;drawNew=function(){_dn3.apply(this,arguments);drawRegInfo()}}
{const _dm3=drawMix;drawMix=function(){_dm3.apply(this,arguments);drawRegInfo()}}
$('regSearch').oninput=()=>renderRegs();renderRegs();
/* ===== 伝票の中身を、記録と常連さんにひもづける =====
   ・記録するとき、その組のUSEN伝票の中身（品目・数・金額）を記録に写しておく（c.items / c.total）。
     端末に残る伝票は7日分だけなので、写しておけば常連さんの来店履歴にずっと残る（日報と一緒に同期）
   ・常連のページ：来店ごとの伝票の中身と、「よく頼むもの（伝票から）」「平均客単価」を自動で出す
   ・予約名が常連さんの呼び方・正式なお名前と同じなら「この常連さんの来店にする」ボタンを出す */
const itemNm=n=>String(n||'').replace(/\)/g,' ').replace(/\s+/g,' ').trim();
{const _dr4=doRecord;doRecord=function(){const s=selOrders(),ids=qSqs.slice();_dr4.apply(this,arguments);if(!s.length)return;
  const c=R.customers.find(x=>(x.sqIds||[]).length===ids.length&&ids.every(i=>(x.sqIds||[]).includes(i)))||R.customers[0];if(!c)return;
  const m={};s.forEach(o=>(o.items||[]).forEach(i=>{const k=itemNm(i.name);if(k)m[k]=(m[k]||0)+(+i.qty||1)}));
  c.items=Object.entries(m);c.total=s.reduce((a,o)=>a+(+o.total||0),0);save()}}
// 記録に写していない前の記録は、端末に残っている伝票から読む
function slipOf(c,date){if(c.items)return {items:c.items,total:c.total};const st=csvStore()[date]||(SQ&&SQ.date===date?SQ:null);
  const os=(c.sqIds||[]).map(id=>st&&(st.orders||[]).find(o=>o.id===id)).filter(Boolean);if(!os.length)return null;
  const m={};os.forEach(o=>(o.items||[]).forEach(i=>{const k=itemNm(i.name);if(k)m[k]=(m[k]||0)+(+i.qty||1)}));return {items:Object.entries(m),total:os.reduce((a,o)=>a+(+o.total||0),0)}}
function regSlipStats(id){const v=regVisits(id),cnt={};let sum=0,ppl=0;
  v.forEach(x=>{const s=slipOf(x.c,x.date);if(!s)return;s.items.forEach(([k])=>cnt[k]=(cnt[k]||0)+1);if(s.total){sum+=s.total;ppl+=(+x.c.n||1)}});
  return {top:Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]).slice(0,5).map(k=>[k,cnt[k]]),avg:ppl?Math.round(sum/ppl):null}}
// 常連のページ：来店履歴を伝票の中身つきに、上に「よく頼むもの」
{const _rr=renderRegs;renderRegs=function(){_rr.apply(this,arguments);if(!regOpen)return;const ed=document.querySelector('#regList .cust.open .ed');if(!ed)return;
  const st=regSlipStats(regOpen),v=regVisits(regOpen),hl=[...ed.querySelectorAll('label.t')].find(l=>l.textContent==='来店履歴');if(!hl)return;
  const box=hl.parentNode;box.innerHTML='<label class="t">伝票から（自動）</label>'+(st.top.length?`<div class="reg-top">${st.top.map(([k,n])=>`<span>${esc(k)}<b>${n}回</b></span>`).join('')}</div>`:'<div class="hint">まだ伝票つきの来店がありません</div>')
    +(st.avg?`<div class="hint">平均客単価 ${yen(st.avg)}</div>`:'')
    +'<label class="t" style="margin-top:12px">来店履歴</label>'+(v.length?v.map(x=>{const s=slipOf(x.c,x.date),ct=typeof ctxText==='function'?ctxText(x.c):'';
      return `<div class="visit"><b>${md(x.date)}</b> ${esc(x.time)}・${+x.c.n||1}名${ct?'・'+esc(ct):''}${s&&s.total?`<span class="r">${yen(s.total)}</span>`:''}<br><small>${esc(s?s.items.map(([k,q])=>k+'×'+q).join('・'):ordText(x.c)||'')}</small>${x.c.comment?'<br>💬'+esc(x.c.comment):''}</div>`}).join(''):'<div class="hint">まだ来店記録がありません</div>')}}
// 会計の記録で常連さんを選んだときのメモにも「よく頼む（伝票から）」「前回」
{const _dri=drawRegInfo;drawRegInfo=function(){_dri.apply(this,arguments);const d=$('nvRegInfo');if(!d||!qReg||!regById(qReg)||!(dFirst==='rep'||dFirst==='mix'))return;
  const st=regSlipStats(qReg),v=regVisits(qReg).filter(x=>!(x.date===R.date&&x.c.id===editId)),last=v[0],ls2=last&&slipOf(last.c,last.date);
  const add=[];if(st.top.length)add.push(['よく頼む',st.top.slice(0,3).map(([k,n])=>k+'（'+n+'回）').join('・')]);
  if(last)add.push(['前回',md(last.date)+(ls2?' '+ls2.items.slice(0,4).map(([k,q])=>k+'×'+q).join('・'):'')]);
  if(add.length){if(!d.innerHTML)d.innerHTML=`<b>📝 ${esc(san(regById(qReg).name))}</b>`;d.style.display='';d.insertAdjacentHTML('beforeend',add.map(([k,t])=>`<div><small>${k}</small><span>${esc(t)}</span></div>`).join(''))}}}
// 予約名が常連さんと同じなら、ワンタップでその常連さんの来店にする
const nmKey=n=>String(n||'').replace(/[\s　]|様|さま|さん|ちゃん|くん/g,'');
rsvHint=function(){const h=$('dpRsvHint');if(!h)return;const k=nmKey(dRsvName);h.innerHTML='';if(!k)return;
  const r=regs().find(x=>nmKey(x.name)===k||nmKey(x.real)===k);if(!r||qReg===r.id)return;
  h.innerHTML=`常連の「${esc(san(r.name))}」${r.real?'（'+esc(r.real)+'）':''}かもしれません <button class="link" id="rsvToReg">この常連さんの来店にする</button>`;
  $('rsvToReg').onclick=()=>{dFirst='rep';qSrcs={'リピーター':qN};qReg=r.id;renderSrc();drawNew();rsvHint();toast(san(r.name)+'の来店にしました')}};
// 予約名の候補に正式なお名前も
{const _dr5=drawRsv;drawRsv=function(){_dr5.apply(this,arguments);const l=$('dpRsvList');if(l)l.innerHTML=regs().flatMap(r=>[san(r.name),r.real].filter(Boolean)).map(n=>`<option value="${esc(n)}">`).join('')}}
