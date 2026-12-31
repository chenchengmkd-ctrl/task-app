/* ===== 申し送り事項の中の小さな項目（2026-12-17） =====
   申し送り事項の下に「外の様子」のような小さな項目（見出し＋文）を足す。項目は店長用の設定で作る（お店の全部の端末で同じ）。
   項目ごとに「いつ出すか」を選ぶ：いつも／昼・夜・深夜に入ったとき（① 開始の「入った時間帯」）。はじめは「外の様子」（深夜に入ったとき）。
   書いた文は R.subs={項目名:文}。日報では申し送り事項の文の下に、1行あけて「項目名」と文を出す（書いた項目だけ。AIで整える対象にも入れる） */
const SUB_KEY='nippov2_subnotes';
if(typeof SHARED_KEYS!=='undefined'&&!SHARED_KEYS.includes(SUB_KEY))SHARED_KEYS.push(SUB_KEY);
const HAS_SLOTS=typeof SLOTS!=='undefined'&&SLOTS&&SLOTS.length>1;
const subDefs=()=>{const a=ls.get(SUB_KEY,null);return Array.isArray(a)?a:[{name:'外の様子',when:HAS_SLOTS?SLOTS.length-1:-1}]};
const curSlots=()=>HAS_SLOTS?(Array.isArray(R.slots)&&R.slots.length?R.slots:SLOTS.map((_,i)=>i)):[];
const subOn=d=>!HAS_SLOTS||d.when==null||d.when<0||curSlots().includes(d.when);
const subText=n=>((R.subs||{})[n]||'').trim();
// 日報の文：申し送り事項の下に足す
{const _rt7=reportText;reportText=function(){let t=_rt7.apply(this,arguments);
  const bl=subDefs().filter(d=>subText(d.name)).map(d=>d.name+'\n'+TT(subText(d.name)));if(!bl.length)return t;
  const h='▼申し送り事項',j=t.indexOf(h);if(j<0)return t;let k=t.indexOf('\n\n▼',j+1);if(k<0)k=t.length;
  const body=t.slice(j+h.length,k).trim();
  return t.slice(0,j+h.length)+'\n'+(body?body+'\n\n':'')+bl.join('\n\n')+t.slice(k)}}
{const _tt=tidyTargets;tidyTargets=function(){const a=_tt.apply(this,arguments);
  subDefs().forEach(d=>{const x=subText(d.name);if(x.length>=TIDY_MIN&&!a.includes(x))a.push(x)});return a}}
// 締めの画面：申し送り事項の欄の下に、項目ごとの欄
(()=>{const hk=$('handKw')||$('handover');if(!hk)return;const d=document.createElement('div');d.id='subNotes';hk.after(d)})();
let subTm=null;
function renderSubNotes(){const box=$('subNotes');if(!box)return;box.innerHTML='';
  subDefs().filter(d=>subOn(d)||subText(d.name)).forEach(d=>{
    const lab=document.createElement('label');lab.className='t sub-lab';lab.textContent=d.name;
    const ta=document.createElement('textarea');ta.className='sub-ta';ta.dataset.n=d.name;ta.value=(R.subs||{})[d.name]||'';
    ta.placeholder=d.name==='外の様子'?'例：人通り・まわりのお店の混み具合・気になったこと':d.name+'について';
    ta.oninput=()=>{R.subs=Object.assign({},R.subs,{[d.name]:ta.value});if(!ta.value.trim())delete R.subs[d.name];clearTimeout(subTm);subTm=setTimeout(save,400)};
    box.append(lab,ta);if(typeof addMic==='function')try{addMic(ta)}catch(e){}})}
// 別の画面・ほかの端末の文が入ったとき：いま打っている欄のほかを、新しい文にする
function subRefresh(){const a=document.activeElement;if(!(a&&a.classList&&a.classList.contains('sub-ta'))){renderSubNotes();return}
  document.querySelectorAll('#subNotes .sub-ta').forEach(t=>{const v=(R.subs||{})[t.dataset.n]||'';if(t!==a&&t.value!==v)t.value=v})}
{const _go4=go;go=function(p){const r=_go4.apply(this,arguments);if(p==='end')renderSubNotes();return r}}
{const _ld2=load;load=function(){const r=_ld2.apply(this,arguments);renderSubNotes();return r}}
// 店長用の設定：項目を作る・名前を変える・いつ出すか・並び・消す
(()=>{const ab=$('adminBody');if(!ab)return;const c=document.createElement('div');c.className='card';
  c.innerHTML='<h2>申し送り事項の中の項目<span class="sub">「外の様子」のように、申し送り事項の下に見出しと文を足せます（お店の全部の端末で同じ）</span></h2><div id="subNoteSel"></div>';ab.appendChild(c)})();
function drawSubSet(){const box=$('subNoteSel');if(!box)return;const L=subDefs();box.innerHTML='';
  const put=a=>{ls.set(SUB_KEY,a);drawSubSet();renderSubNotes()};
  const whens=[[-1,'いつも']].concat(HAS_SLOTS?SLOTS.map(([n],i)=>[i,n+'に入ったとき']):[]);
  L.forEach((d,i)=>{const row=document.createElement('div');row.className='sub-row';
    row.innerHTML=`<div class="sub-top"><b>${esc(d.name)}</b><span class="r"><button class="link" data-a="ren">名前を変える</button>${i?'<button class="link" data-a="up">↑上へ</button>':''}<button class="link danger" data-a="del">消す</button></span></div><div class="chips"></div>`;
    const ch=row.querySelector('.chips');
    whens.forEach(([v,t])=>{const b=document.createElement('button');b.className='chip'+(((d.when==null?-1:d.when)===v)?' on':'');b.textContent=t;
      b.onclick=()=>{const a=subDefs();a[i]=Object.assign({},a[i],{when:v});put(a)};ch.appendChild(b)});
    row.querySelector('[data-a=ren]').onclick=()=>{const n=(prompt('新しい名前',d.name)||'').trim();if(!n||n===d.name)return;
      const a=subDefs();if(a.some(x=>x.name===n)){toast('「'+n+'」はもうあります');return}a[i]=Object.assign({},a[i],{name:n});
      if(R.subs&&R.subs[d.name]!=null){R.subs[n]=R.subs[d.name];delete R.subs[d.name];save()}put(a)};
    const up=row.querySelector('[data-a=up]');if(up)up.onclick=()=>{const a=subDefs();[a[i-1],a[i]]=[a[i],a[i-1]];put(a)};
    row.querySelector('[data-a=del]').onclick=()=>{if(!confirm('「'+d.name+'」の項目を消しますか？（もう書いた日報の文はそのまま残ります）'))return;const a=subDefs();a.splice(i,1);put(a)};
    box.appendChild(row)});
  const add=document.createElement('button');add.className='chip add';add.textContent='＋ 項目を追加';
  add.onclick=()=>{const n=(prompt('項目の名前（例：外の様子、まわりのお店、備品）')||'').trim();if(!n)return;const a=subDefs();
    if(a.some(x=>x.name===n)){toast('「'+n+'」はもうあります');return}a.push({name:n,when:-1});put(a);toast('「'+n+'」を足しました。いつ出すかを選べます')};
  box.appendChild(add)}
{const _rs3=renderSettings;renderSettings=function(){const r=_rs3.apply(this,arguments);drawSubSet();return r}}
drawSubSet();renderSubNotes();
