/* ===== 12/24 画面の見直し（選んでもらった12件） ===== */

// ボタンが多い列：よく使う分だけ出して、残りは「ほか ▾」を押すと出る（選んであるものはいつも出す）
function foldChips(box,keep,key){if(!box)return;const open=box.dataset.foldOpen==='1';[...box.querySelectorAll('.fold-more')].forEach(x=>x.remove());
  const cs=[...box.children].filter(c=>!c.classList.contains('add'));let hid=0;
  cs.forEach((c,i)=>{const show=open||(typeof keep==='function'?keep(c,i):i<keep)||c.classList.contains('on')||c.classList.contains('sel');c.style.display=show?'':'none';if(!show)hid++});
  if(!hid&&!open)return;const m=document.createElement('button');m.type='button';m.className='chip add fold-more';m.textContent=open?'少なく ▴':`ほか ${hid} ▾`;
  m.onclick=()=>{box.dataset.foldOpen=open?'':'1';foldChips(box,keep,key)};const tail=[...box.children].find(c=>c.classList.contains('add')&&!c.classList.contains('fold-more'));if(tail)tail.before(m);else box.appendChild(m)}

/* 1 海外：国が分からないときは「欧米系・アジア系・その他」の3つだけ（前に入れた「ヨーロッパ系」などの記録はそのまま残る） */
CTY_ROUGH.splice(0,CTY_ROUGH.length,'欧米系','アジア系','その他');
{const _dc=drawCountry;drawCountry=function(){const r=_dc.apply(this,arguments);try{document.querySelectorAll('#ctyRough .chip').forEach(c=>{
    const t=[...c.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();if(!CTY_ROUGH.includes(t)&&!c.classList.contains('on'))c.remove()})}catch(e){}return r}}

/* 2 年代を、ご予約・海外より上に */
function ageUp(){try{const a=$('ageSec'),r=document.querySelector('#dpBody .rsv-sec');if(a&&r&&a.previousElementSibling!==r.previousElementSibling&&r.previousElementSibling!==a)r.before(a);if(typeof renumber==='function')renumber()}catch(e){}}

/* 3 お客さんの反応：よく押す6個だけ出す */
const foldReact=()=>{try{foldChips($('reactRow'),6)}catch(e){}};
{const _pc=panelChips;panelChips=function(el){const r=_pc.apply(this,arguments);if(el&&el.id==='reactRow')foldReact();return r}}

/* 13 「任意」の表示は消す（「必須」だけ付ける） */
function noOpt(){try{document.querySelectorAll('.opt-t, h2 .sub, .sec small, .q-label small').forEach(e=>{const t=e.textContent;if(!/^[（(]?任意/.test(t))return;
    const n=t.replace(/^[（(]?任意[）)]?[・　 ]*/,'');if(n===t)return;if(e.children.length)return;e.textContent=n;if(!n)e.style.display='none'});
    document.querySelectorAll('#deep small, #p-end small').forEach(e=>{if(!e.children.length&&/（任意）$/.test(e.textContent))e.textContent=e.textContent.replace(/（任意）$/,'')})}catch(e){}}

{const _od=openDeep;openDeep=function(){const r=_od.apply(this,arguments);ageUp();foldReact();noOpt();return r}}
{const _dn=drawNew;drawNew=function(){const r=_dn.apply(this,arguments);ageUp();noOpt();return r}}
{const _go=go;go=function(){const r=_go.apply(this,arguments);noOpt();return r}}
setTimeout(noOpt,0);

/* 4 今日の予約：ボタンは、前に使った1つだけ出す（はじめは「＋手で足す」）。残りは「ほか ▾」 */
{const _dc=drawRsvCard;drawRsvCard=function(){const r=_dc.apply(this,arguments);try{const ids=['rsvImp','rsvImg','rsvAdd'],box=$('rsvAdd')&&$('rsvAdd').parentNode;if(!box)return r;if(box._draw){box._draw();return r}
    const main=()=>{const m=localStorage.getItem('nippov2_rsvbtn');return ids.includes(m)?m:'rsvAdd'};
    const mo=document.createElement('button');mo.type='button';mo.className='link';mo.id='rsvMore';box.appendChild(mo);
    const draw=()=>{const open=box.dataset.open==='1',m=main();ids.forEach(i=>{$(i).style.display=open||i===m?'':'none'});mo.textContent=open?'少なく ▴':'ほか ▾';
      const h=$('rsvCard')&&$('rsvCard').querySelector('.hint');if(h&&/TimeTreeから取り込む/.test(h.textContent)&&!/ほか/.test(h.textContent))h.textContent='予約があれば「＋手で足す」で入れます。「ほか ▾」から、TimeTreeの予約カレンダーやスクショの画像を読み込むこともできます'};
    ids.forEach(i=>$(i).addEventListener('click',()=>{localStorage.setItem('nippov2_rsvbtn',i);box.dataset.open='';draw()}));
    mo.onclick=()=>{box.dataset.open=box.dataset.open==='1'?'':'1';draw()};box._draw=draw;draw()}catch(e){}return r}}

/* 5 Uber Eats：注文がない日は「＋ Uber Eatsの注文」の1行だけ */
{const _du=drawUber;drawUber=function(){const r=_du.apply(this,arguments);try{const c=$('uberCard');if(c){const none=!ubArr().length;c.classList.toggle('ub-empty',none);$('ubAdd').textContent=none?'＋ Uber Eatsの注文':'＋注文を足す'}}catch(e){}return r}}

/* 6 天気：よく使う6個だけ出す（これまでの日報で多い順。まだ少ないときは 晴・曇・雨 など） */
{const _rw=renderWeather;renderWeather=function(){const r=_rw.apply(this,arguments);try{const cnt={};Object.values(allReports()).forEach(o=>{if(o&&o.weather)cnt[o.weather]=(cnt[o.weather]||0)+1});
    const base=['晴','曇','雨','快晴','小雨','曇時々晴'],top=WEATHERS.slice().sort((a,b)=>(cnt[b]||0)-(cnt[a]||0)||((base.indexOf(a)+99)%99)-((base.indexOf(b)+99)%99)).slice(0,6);
    foldChips($('weather'),c=>top.includes(c.textContent))}catch(e){}return r}}

/* 8 申し送り事項のボタン：「満席」「お断りあり」は外す（「お断り」の欄と重なるため） */
{const cut=['満席','お断りあり'];for(let i=KW_HAND.length-1;i>=0;i--)if(cut.includes(KW_HAND[i][0]))KW_HAND.splice(i,1);
  const _kl=kwList;kwList=function(defs,key){const L=_kl.apply(this,arguments);return /kw_hand$/.test(key||'')?L.filter(d=>!cut.includes(d[0])):L};
  setTimeout(()=>{try{document.querySelectorAll('#handKw .chip').forEach(c=>{if(cut.includes(c.textContent))c.remove()})}catch(e){}},0)}

/* 9 口コミ：「今日増えたGoogleの口コミ」の入力を、まとめの数字より上に */
{const _dr=drawRevSum;drawRevSum=function(){const r=_dr.apply(this,arguments);try{const e=$('revSum'),n=e&&e.querySelector('.rev-new');if(n&&e.firstElementChild!==n)e.prepend(n)}catch(e){}return r}}

/* 10〜12 履歴：人数は日報と同じ数え方（レジの人数＋お子さん＋Uber Eats）・何も入っていない日は出さない・削除は「︙」の中 */
{const _sv=save;save=function(){try{if(SQ&&SQ.date===R.date&&SQ.orders&&SQ.orders.some(o=>+o.guests)){R.regN=SQ.orders.reduce((s,o)=>s+(+o.guests||0),0)}}catch(e){}return _sv.apply(this,arguments)}}
function histN(o,k){const x=histN0(o,k);return (x.reg?'':'記録')+x.n+'人'}
function histN0(o,k){let n=+o.regN||0;if(!n){try{const st=csvStore()[k];if(st&&st.orders&&st.orders.some(x=>+x.guests))n=st.orders.reduce((s,x)=>s+(+x.guests||0),0)}catch(e){}}
  if(!n)n=(o.customers||[]).reduce((s,c)=>s+(+c.n||0),0);
  const reg=n>0; // レジの人数が分かる日。分からない前の日は、記録した組の人数だけなので「記録○人」と書く
  n+=(o.customers||[]).reduce((s,c)=>s+(+c.kids||0),0)+Object.values(o.uber||{}).filter(v=>v&&!v._del).length;return {n,reg}}
renderHist=function(){const a=allReports();
  const keys=Object.keys(a).filter(k=>{const o=a[k];return (o.customers||[]).length||+o.sales>0||Object.values(o.uber||{}).some(v=>v&&!v._del)}).sort().reverse();
  const L=$('histList');L.innerHTML=keys.length?'':'<div class="hint">まだ保存された日報はありません</div>';
  keys.forEach(k=>{const o=a[k],r=document.createElement('div');r.className='h-item';const dn=`${k.replace(/-/g,'/')}（${wdOf(k)}）`;
    r.innerHTML=`<div class="d"><b>${dn}</b> ${esc(o.weather||'')}<small>売上 ${yen(o.sales)}・${histN(o,k)}・${esc(o.who||'')}${o.sent?'・送信済み':''}</small></div>`;
    const b=document.createElement('button');b.className='small-btn';b.textContent='開く';b.onclick=()=>{autoToday=false;SQ=null;load(o);go('form')};
    const mo=document.createElement('button');mo.className='small-btn h-more';mo.textContent='︙';mo.setAttribute('aria-label','その他');
    mo.onclick=()=>{const w=rsvModal(`<div class="fa-q">${dn} の日報</div><div class="hint" style="margin:6px 0 14px">削除すると、ほかの端末からも消えます</div>
        <div class="rsv-btns"><button type="button" class="rsv-del" id="hDel">この日の日報を削除</button><button type="button" class="rsv-cancel" id="hX">やめる</button></div>`);
      w.querySelector('#hX').onclick=()=>w.remove();
      w.querySelector('#hDel').onclick=()=>{if(!confirm(dn+' の日報を削除しますか？'))return;w.remove();
        const all=allReports();delete all[k];ls.set('nippov2_all',all);
        const dl=ls.get('nippov2_dels',{});dl[k]={date:k,_del:true,_u:Date.now()};ls.set('nippov2_dels',dl);markDirty(k);
        if(R.date===k)load(blank(k));renderHist();toast('日報を削除しました')}};
    r.appendChild(b);r.appendChild(mo);L.appendChild(r)})};
