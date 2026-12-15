/* ===== 常連さんの情報を増やす =====
   {id, name:呼び方（あだ名）, real:正式なお名前, feature:見た目の特徴, likes:よく頼む・よく言われること, howto:こう対応する, memo:その他, created}
   ・前からある name / feature / memo はそのまま使う（入れた内容は消えない）
   ・会計の記録で「リピーター」→常連さんを選ぶと、シートに「よく頼む・対応」を出す（その場で思い出せるように） */
const REG_FIELDS=[['name','呼び方（あだ名）','input','例：メガネの部長さん'],['real','正式なお名前','input','例：山田 太郎 様（分かれば）'],
  ['feature','見た目の特徴','area','例：50代・スーツ・メガネ・いつも窓側'],['likes','よく頼む・よく言われること','area','例：うな重上を山椒多め。「タレ少なめで」とよく言われる'],
  ['howto','こう対応する','area','例：来られたら窓側の席へ。おしぼりは2本。会計は領収書（会社名）'],['memo','その他メモ','area','例：お子さんが受験。話したこと・家族のこと など']];
const regText=r=>REG_FIELDS.map(([k])=>r[k]||'').join(' ');
// 一覧・選ぶときの2行目
regLine=function(r){const s=regStats(r.id);
  return [r.real?esc(r.real):'',r.feature?esc(r.feature):''].filter(Boolean).join('・')+(r.real||r.feature?'<br>':'')+`来店${s.count}回${s.last?'・前回 '+md(s.last):''}${s.fav?'・よく'+s.fav:''}`};
// 新しく登録するとき：呼び方・正式なお名前・見た目の特徴（ほかは常連のページであとから）
newRegForm=function(box,onDone){
  box.innerHTML=REG_FIELDS.slice(0,3).map(([k,t,ty,ph],i)=>`<label class="t"${i?' style="margin-top:10px"':''}>${t}${k==='name'?'<span class="req">必須</span>':''}</label>`+
    (ty==='input'?`<input type="text" id="nr_${k}" placeholder="${ph}">`:`<textarea id="nr_${k}" style="min-height:64px" placeholder="${ph}"></textarea>`)).join('')+
    '<div class="hint">よく頼むこと・対応のしかたは、あとから「常連」のページで書けます</div><div class="row" style="margin-top:10px"><button class="del-btn" id="nrCancel">やめる</button><button class="done-btn" id="nrOk">登録</button></div>';
  box.querySelector('#nr_name').focus();box.querySelector('#nrCancel').onclick=()=>onDone(null);
  box.querySelector('#nrOk').onclick=()=>{const g=k=>box.querySelector('#nr_'+k).value.trim(),name=g('name');if(!name){alert('呼び方を入れてください');return}
    const r={id:'r'+Date.now(),name,real:g('real'),feature:g('feature'),likes:'',howto:'',memo:'',created:todayStr()};const a=regs();a.push(r);saveRegs(a);onDone(r.id)}};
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
    const sub=[r.real,r.feature].filter(Boolean).join('・')||'特徴未入力';
    d.innerHTML=`<div class="sum"><div class="tx"><b>${esc(r.name)}</b><span class="reg-tag">${s.count}回</span><small>${esc(sub)}</small>${r.howto?`<small class="reg-how">対応：${esc(r.howto)}</small>`:''}</div></div>`;
    if(regOpen!==r.id){const b=document.createElement('button');b.className='small-btn';b.textContent='詳しく';b.onclick=()=>{regOpen=r.id;renderRegs()};d.querySelector('.sum').appendChild(b);box.appendChild(d);return}
    const e=document.createElement('div');e.className='ed';const upd=(k,v)=>{const a=regs(),x=a.find(y=>y.id===r.id);x[k]=v;saveRegs(a)};
    e.innerHTML=REG_FIELDS.map(([k,t,ty,ph])=>`<div><label class="t">${t}</label>${ty==='input'?`<input type="text" data-k="${k}" placeholder="${ph}">`:`<textarea data-k="${k}" style="min-height:64px" placeholder="${ph}"></textarea>`}</div>`).join('')
      +`<div class="hint">来店${s.count}回${s.last?'・前回 '+md(s.last):''}${s.fav?'・よく頼む（記録から）：'+s.fav:''}</div>`;
    e.querySelectorAll('[data-k]').forEach(i=>{i.value=r[i.dataset.k]||'';i.oninput=()=>upd(i.dataset.k,i.value.trim());if(i.tagName==='TEXTAREA')addMic(i)});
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
