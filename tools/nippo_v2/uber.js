/* ===== Uber Eats（2026-12-22） =====
   USENレジに入れるかはまだ決まっていないので、日報アプリで別に1件ずつ入れて、本日の売上に足す。
   持ち方：R.uber={id:{t:'19:10',amt:3200,menu:{'うな重 特上':1},items:'肝吸い',who:'新規'|'リピーター'|'',name:'田中',memo:'',_del:消した}}
          （予約と同じく1件ずつの形なので、2台のiPadで別々に足しても同期で消えない）
   売上：R.sales に Uber Eats の合計を足す（R.uberAmt に足した額を覚えておき、増減した分だけ R.sales を動かす。
         売上を手で直していても、その直しは残る）。レジを読み直したときも「レジの合計 − ご招待 ＋ Uber Eats」。
   累計：今月の前の日の Uber Eats（R.uberAmt）も足す。
   日報：① の内訳（ランチ／ディナー／21時以降）にその時間のUber Eatsを入れて、すぐ下に「└ウーバー：¥…」、来店経緯の下に「▼Uber Eats」（1件ずつ：時刻・金額・新規かリピーターか・お名前・注文）。
   客数（③）には入れない（お店に来た組・人数だけのまま） */
const ubAll=()=>{if(!R.uber||typeof R.uber!=='object'||Array.isArray(R.uber))R.uber={};return R.uber};
const ubArr=()=>Object.entries(ubAll()).filter(([k,v])=>v&&!v._del).map(([id,v])=>Object.assign({id},v)).sort((a,b)=>(bizT(a.t||'')||'99').localeCompare(bizT(b.t||'')||'99'));
const ubNewId=()=>'u'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
function uberAmt(){return ubArr().reduce((s,v)=>s+(+v.amt||0),0)}
function uberMonth(){const m=R.date.slice(0,7),a=allReports();let s=uberAmt();Object.keys(a).forEach(d=>{if(d.slice(0,7)===m&&d<R.date)s+=+a[d].uberAmt||0});return s}
// 売上に足した額を合わせる（増減した分だけ動かす）
function applyUber(){const u=uberAmt(),was=+R.uberAmt||0;if(u===was)return false;
  if(R.sales!==''&&R.sales!=null)R.sales=String(Math.max(0,(+R.sales||0)-was+u));else if(u)R.sales=String(u);
  if(u)R.uberAmt=u;else delete R.uberAmt;
  if($('sales'))$('sales').value=R.sales;try{autoCum()}catch(e){}return true}
{const _sv=save;save=function(){let ch=false;try{ch=applyUber()}catch(e){}const r=_sv.apply(this,arguments);if(ch){try{renderSales()}catch(e){}try{renderSummary()}catch(e){}}return r}}
function ubPut(id,v){ubAll()[id]=v;save();drawUber()}
const ubWho=v=>v.who==='新規'||v.who==='リピーター'?v.who:'';
const ubName=v=>v.name?String(v.name).replace(/\s*(様|さま|さん)$/,'')+'様':'';
// 時間帯（日報の内訳の名前：ランチ／ディナー／21時以降）
const ubBands=()=>SLOTS.map(x=>x[0]==='昼'?'ランチ':x[0]==='夜'?'ディナー':x[0]==='深夜'?(+x[1].slice(0,2))+'時以降':x[0]);
function ubBand(t){const b=bizT(t||'');if(!b)return 0;for(let i=SLOTS.length-1;i>=0;i--)if(b>=SLOTS[i][1])return i;return 0}
const ubPad=n=>{let w=0;for(const ch of String(n))w+=/[ -~｡-ﾟ]/.test(ch)?0.5:1;return n+'　'.repeat(Math.max(0,Math.round(4-w)))};
// 12/22 メニューは押して選ぶ（押すと1つ増える・「−」で減る）。持ち方：v.menu={'うな重 特上':2,…}。ほかの品は v.items（手で書く）
const UB_MENU=[['うな重',['特上','上','並']],['ひつまぶし',['特上','上','並']]];
const ubMenuText=m=>Object.entries(m||{}).filter(([k,n])=>+n>0).map(([k,n])=>k+(+n>1?'×'+n:'')).join('・');
const ubItems=v=>[ubMenuText(v.menu),v.items].filter(Boolean).join('・');
const ubLine=v=>{const h=(v.t||'').match(/^(\d{1,2})/);return `・${h?(+h[1])+'時 ':''}${yen(+v.amt||0)}`+[ubWho(v),ubName(v)].filter(Boolean).map(x=>'／'+x).join('')+(ubItems(v)?`（${ubItems(v)}）`:'')+(v.memo?'　'+v.memo:'')};

// ---- 記録の画面：「Uber Eats」の欄（まだ記録していない伝票の欄のすぐ下。12/22） ----
function drawUber(){let c=$('uberCard');const sc=$('slipCard');if(!sc)return;
  if(!c){c=document.createElement('div');c.className='card rsv-card uber-card';c.id='uberCard';
    c.innerHTML='<h2>Uber Eats <span class="sub" id="ubCnt"></span><span class="r"><button class="link" id="ubAdd">＋注文を足す</button></span></h2><div id="ubList"></div>';
    sc.after(c);$('ubAdd').onclick=()=>ubEdit(null)}
  const a=ubArr(),L=$('ubList');$('ubCnt').textContent=a.length?`${a.length}件 ${yen(uberAmt())}（本日の売上に入っています）`:'';
  if(!a.length){L.innerHTML='<div class="hint rsv-empty">Uber Eatsの注文があったら「＋注文を足す」で入れます。金額は本日の売上に足されます</div>';return}
  L.innerHTML='';a.forEach(v=>{const d=document.createElement('button');d.type='button';d.className='rsv-row ub-row';
    d.innerHTML=`<b class="rt">${esc(v.t||'—')}</b><span class="rn">${esc([ubWho(v),ubName(v)].filter(Boolean).join('・')||'Uber Eats')}<small>${esc([ubItems(v),v.memo].filter(Boolean).join('・'))}</small></span><span class="rp">${yen(+v.amt||0)}</span>`;
    d.onclick=()=>ubEdit(v.id);L.appendChild(d)})}
function ubEdit(id){const v=id?Object.assign({},ubAll()[id]):{t:new Date().toTimeString().slice(0,5),amt:'',items:'',who:'',name:'',memo:''};
  const w=rsvModal(`<div class="fa-q">${id?'Uber Eatsの注文を直す':'Uber Eatsの注文を足す'}</div>
    <div class="rsv-f"><label>時刻<input id="ubT" type="time" value="${esc(v.t||'')}"></label><label>金額（税込）<input id="ubA" type="text" inputmode="numeric" value="${v.amt||''}" placeholder="例：3200"></label></div>
    <div class="rsv-l">注文（押すと1つ増える・「−」で減る）</div><div id="ubMenu" class="ub-menu"></div>
    <label class="rsv-l">ほかの品（任意）<input id="ubI" type="text" value="${esc(v.items||'')}" placeholder="例：肝吸い・う巻き"></label>
    <div class="rsv-l">お客さん</div><div class="rsv-st" id="ubW">${[['','分からない'],['新規','新規'],['リピーター','リピーター']].map(([k,t])=>`<button type="button" class="chip${(ubWho(v))===k?' on':''}" data-k="${k}">${t}</button>`).join('')}</div>
    <label class="rsv-l">お名前（任意）<input id="ubN" type="text" value="${esc(v.name||'')}" placeholder="例：田中"></label>
    <label class="rsv-l">メモ（任意）<input id="ubM" type="text" value="${esc(v.memo||'')}" placeholder="例：お届け先は近くのオフィス・箸多め・評価コメントなど"></label>
    <div class="rsv-btns">${id?'<button type="button" class="rsv-del" id="ubDel">消す</button>':''}<button type="button" class="rsv-cancel" id="ubX">閉じる</button><button type="button" class="rsv-ok" id="ubOk">保存</button></div>`);
  const mc=Object.assign({},v.menu||{});
  const drawMenu=()=>{const box=w.querySelector('#ubMenu');box.innerHTML='';UB_MENU.forEach(([g,ks])=>{const r=document.createElement('div');r.className='ub-mrow';r.innerHTML=`<span class="ub-mg">${g}</span>`;
    ks.forEach(k=>{const name=g+' '+k,n=+mc[name]||0,b=document.createElement('button');b.type='button';b.className='chip loss-chip ub-mchip'+(n?' on':'');
      b.innerHTML=(n?'<span class="lm" data-m="1">−</span>':'')+k+(n?`<b>${n}</b>`:'');
      b.onclick=e=>{if(e.target.dataset.m)mc[name]=Math.max(0,n-1);else mc[name]=n+1;if(!mc[name])delete mc[name];drawMenu()};r.appendChild(b)});box.appendChild(r)})};
  drawMenu();
  w.querySelectorAll('#ubW .chip').forEach(b=>b.onclick=()=>{w.querySelectorAll('#ubW .chip').forEach(y=>y.classList.toggle('on',y===b))});
  $('ubX').onclick=()=>w.remove();
  if($('ubDel'))$('ubDel').onclick=()=>{if(!confirm(`${v.t||''} ${yen(+v.amt||0)} のUber Eatsの注文を消します。売上からも引きます。よろしいですか？`))return;ubPut(id,{_del:true});w.remove();toast('Uber Eatsの注文を消しました')};
  $('ubOk').onclick=()=>{const amt=+($('ubA').value.replace(/[^\d]/g,''))||0;if(!amt){toast('金額を入れてください');$('ubA').focus();return}
    const wb=w.querySelector('#ubW .chip.on');
    const x=Object.assign({},id?ubAll()[id]:{},{t:$('ubT').value,amt,menu:Object.keys(mc).length?mc:null,items:$('ubI').value.trim(),who:wb?wb.dataset.k:'',name:$('ubN').value.trim().replace(/\s*(様|さま|さん)$/,''),memo:$('ubM').value.trim()});
    ['menu','items','who','name','memo'].forEach(k=>{if(!x[k])delete x[k]});ubPut(id||ubNewId(),x);w.remove();toast(`Uber Eats ${yen(amt)} を本日の売上に足しました`)};
  if(!id)setTimeout(()=>{try{$('ubA').focus()}catch(e){}},50)}

// ---- 日報の文 ----
{const _rtU=reportText;reportText=function(){let t=_rtU.apply(this,arguments);const all=ubArr();if(!all.length)return t;
  try{const sl=typeof repSlots==='function'?repSlots():null,m=t.match(/^① (.+?)[　 ]*：¥([\d,]+)/m);if(!m)return t;
    const whole=m[1]==='本日売上',list=whole||!sl?all:all.filter(v=>inSl(v.t,sl)),u=list.reduce((s,v)=>s+(+v.amt||0),0);
    // ①：時間帯だけの日報は、その時間帯の売上に足す（本日売上はもう足してある）
    if(!whole&&u)t=t.replace(/^(① .+?[　 ]*：)¥([\d,]+)/m,(x,h,n)=>h+yen((+n.replace(/,/g,''))+u));
    // 12/22 ランチ／ディナー／21時以降の内訳に、その時間のUber Eatsを入れて、すぐ下に「└ウーバー：¥…」
    if(u){const blk=t.match(/^① [^\n]*(?:\n　 [^\n]*)*/m)[0],lines=blk.split('\n'),bn=ubBands(),by={};
      list.forEach(v=>{const k=ubBand(v.t);by[k]=(by[k]||0)+(+v.amt||0)});
      const idx=l=>{const m=l.match(/^　 (.+?)[　 ]*：¥/);return m?bn.indexOf(m[1]):-1};
      const out=[lines[0]];let has=lines.slice(1).some(l=>idx(l)>=0);
      if(!has){out.push(`　 　└ウーバー：${yen(u)}`);out.push(...lines.slice(1))}
      else{const rest=lines.slice(1),done=new Set();
        const put=k=>{if(by[k])out.push(`　 　└ウーバー：${yen(by[k])}`);done.add(k)};
        const addMissing=lim=>Object.keys(by).map(Number).filter(k=>!done.has(k)&&k<lim&&!rest.some(l=>idx(l)===k)).sort((a,b)=>a-b).forEach(k=>{out.push(`　 ${ubPad(bn[k])}：${yen(by[k])}`);put(k)});
        rest.forEach(l=>{const k=idx(l);if(k<0){out.push(l);return}addMissing(k);
          out.push(by[k]?l.replace(/：¥([\d,]+)/,(x,n)=>'：'+yen((+n.replace(/,/g,''))+by[k])):l);put(k)});
        // 最後の内訳の行のすぐ後ろに、まだ出していない時間帯（伝票が無くUber Eatsだけの時間帯）
        const last=out.map(idx).reduce((a,k,i)=>k>=0||/^　 　└/.test(out[i])?i:a,-1),tail=out.splice(last+1);addMissing(99);out.push(...tail)}
      t=t.replace(blk,out.join('\n'))}
    if(!list.length)return t;
    const L=[`▼Uber Eats：${list.length}件 ${yen(u)}`].concat(list.map(ubLine));
    const i=t.indexOf('▼申し送り事項');if(i<0)return t+'\n＝＝＝＝＝＝＝＝＝＝＝＝＝\n'+L.join('\n');
    const k=t.lastIndexOf('\n＝',i),at=k>=0&&i-k<30?k:i;
    return t.slice(0,at)+'\n＝＝＝＝＝＝＝＝＝＝＝＝＝\n'+L.join('\n')+(at===i?'\n＝＝＝＝＝＝＝＝＝＝＝＝＝\n':'')+t.slice(at)}catch(e){return t}}}

{const _rc=renderCustomers;renderCustomers=function(){const r=_rc.apply(this,arguments);try{drawUber()}catch(e){}return r}}
{const _go=go;go=function(p){const r=_go.apply(this,arguments);if(p==='form')try{drawUber()}catch(e){}return r}}
{const _ld=load;load=function(){const r=_ld.apply(this,arguments);try{drawUber()}catch(e){}return r}}
setTimeout(()=>{try{drawUber()}catch(e){}},0);
