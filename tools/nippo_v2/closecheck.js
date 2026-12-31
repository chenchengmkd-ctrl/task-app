/* ===== 締め：「売上の確認」の欄と精算の見比べ（必須）をなくす（12/19） =====
   売上はUSENレジの伝票からそのまま入るので、精算画面と見比べるチェックはやめる。代わりに、締めの画面の上に1行だけ
   「売上・組数・人数・いつ読み込んだか」を出し、問題があるときだけ黄色で知らせる（読めていない・古い・まだ会計前の卓がある）。
   売上・累計を手で直したいときは「直す」で今までの欄を開く。「日報を確認する」を押したとき、数字が古ければ読み直してから進む。
   12/31：「この内容で確定」を押したときは、もう一度読み直して日報と比べる（precheck.js。違うときだけ知らせる） */
const SALE_OLD=15; // 分：これより前の読み込みは「古い」
const saleToday=()=>R.date===todayStr()&&!!ls.get('nippov2_sqkey','');
const saleAge=()=>SQ&&SQ.date===R.date&&SQ.ts?Math.floor((Date.now()-SQ.ts)/60000):null;
function saleWarn(){const w=[];if(!saleToday())return w;const a=saleAge();
  if(a==null)w.push(sqErr?'USENレジを読めませんでした（'+sqErr+'）':'まだUSENレジを読み込んでいません');
  else if(a>=SALE_OLD)w.push(`最後の読み込みから${a>=60?Math.floor(a/60)+'時間':a+'分'}たっています`);
  const st=typeof seatList==='function'?seatList().length:0;if(st)w.push(`まだ会計前の卓が${st}卓あります（会計が済んでから確定してください）`);
  return w}
let saleOpen=false;
// 組数：レジの伝票の数（1組でまとめて記録した伝票は1組）。実績の「③」と同じ数え方
const saleGroups=os=>{const own={};R.customers.forEach(c=>(c.sqIds||[]).forEach(id=>{own[id]=c.id}));return new Set(os.map(o=>own[o.id]||o.id)).size};
(()=>{const s=$('sales'),card=s&&s.closest('.card');if(!card)return;card.id='saleCard';
  const n=document.createElement('div');n.className='card sale-line';n.id='saleLine';const pg=$('p-end'),first=[...pg.children].find(x=>x.classList.contains('card'));if(first)first.before(n);else card.before(n);
  const h=card.querySelector('h2');if(h)h.innerHTML='売上を直す<span class="sub">ふだんはUSENレジから自動で入ります。違うときだけ直してください</span>';
  const rc=$('regChkBox');if(rc)rc.style.display='none'})();
function drawSaleLine(){const n=$('saleLine'),card=$('saleCard');if(!n||!card)return;
  const os=SQ&&SQ.date===R.date&&Array.isArray(SQ.orders)?SQ.orders:null,g=os?saleGroups(os):R.customers.length,p=os&&os.some(o=>+o.guests)?os.reduce((a,o)=>a+(+o.guests||0),0):guestTotal();
  const w=saleWarn(),need=!!($('cumBaseBox')&&$('cumBaseBox').style.display!=='none')||((R.sales===''||R.sales==null)&&!os);
  n.classList.toggle('warn',w.length>0);
  n.innerHTML=`<div class="sl-main"><b>売上 ${R.sales!==''&&R.sales!=null?yen(+R.sales):'—'}</b><span>${g}組${p}人</span></div>`+
    `<small>${os?'USENレジ '+esc(SQ.at||'')+'に読み込み':'USENレジの数字はまだありません'}${R.cum?'・累計 '+yen(+R.cum):''}</small>`+
    (w.length?`<ul>${w.map(x=>`<li>⚠️ ${esc(x)}</li>`).join('')}</ul>`:'')+
    `<div class="sl-btns"><button class="chip${w.length?' on':''}" id="slUpd">USEN更新</button><button class="chip" id="slFix">${saleOpen||need?'閉じる':'直す'}</button></div>`;
  card.style.display=saleOpen||need?'':'none';
  $('slUpd').onclick=async()=>{const b=$('slUpd');b.textContent='読込中…';b.disabled=true;await fetchSquare(true);drawSaleLine()};
  $('slFix').onclick=()=>{saleOpen=!(saleOpen||need);drawSaleLine();if(saleOpen)card.scrollIntoView({behavior:'smooth',block:'center'})}}
// 見比べのチェックは、いつも済んだことにする（送る前のチェックで止めない）
{const _ck=check;check=function(){R.regChecked=true;return _ck.apply(this,arguments)}}
// 送信前のチェック：「精算画面と見比べた」をなくし、「本日売上」を「USENレジの数字が新しい」にする
{const _rk=renderChk;renderChk=function(){_rk.apply(this,arguments);const L=$('chkList');if(!L)return;
  [...L.querySelectorAll('button')].forEach(b=>{const t=b.textContent;if(t.includes('精算画面と見比べた'))b.remove();
    else if(t.includes('本日売上が入っている')&&saleToday()){const w=saleWarn().filter(x=>!x.includes('会計前')),ok=!w.length&&R.sales!==''&&R.sales!=null;b.className=ok?'ok':'';
      b.innerHTML=`<span class="mk">${ok?'✓':''}</span><span class="t">${ok?'売上はUSENレジの新しい数字':esc(w[0]||'本日売上が入っていません')}</span><small>${ok?'':'更新 ›'}</small>`;
      b.onclick=ok?null:async()=>{await fetchSquare(true);renderChk();drawSaleLine()}}});
  const n=L.children.length,ok=L.querySelectorAll('.ok').length;$('chkCnt').textContent=ok===n?'送信できます 🎉':`あと${n-ok}つ`;$('chkBar').style.width=(n?ok/n*100:100)+'%';drawSaleLine()}}
// 「日報を確認する」：数字が古ければ読み直してから。会計前の卓が残っていたら確かめる
{const bs=$('btnShare'),_oc=bs.onclick;bs.onclick=async function(e){
  if(page!=='prev'&&saleToday()&&!(typeof sending!=='undefined'&&sending)){const a=saleAge();
    if(a==null||a>=5){const b=$('btnShare');b.textContent='USENレジを読み直しています…';await fetchSquare(true);renderShareBtn();drawSaleLine()}
    const st=typeof seatList==='function'?seatList().length:0;
    if(st&&!confirm(`まだ会計前の卓が${st}卓あります（会計が済むと売上に入ります）。\nこのまま日報の確認に進みますか？`))return}
  return _oc.call(this,e)}}
{const _rs=renderSales;renderSales=function(){const r=_rs.apply(this,arguments);drawSaleLine();return r}}
{const _rf=renderFlow;renderFlow=function(){const r=_rf.apply(this,arguments);const f=$('flEnd');if(f&&!R.sent)f.textContent='締め・日報を確認';return r}}
setInterval(()=>{if(page==='end'&&!document.hidden)drawSaleLine()},60000);
drawSaleLine();
