/* ===== ③ 締め・送信の見直し =====
   ・申し送り事項をいちばん上に
   ・売上はカンマ付きで大きく見せる（押すと直せる）。USENの支払い方法ごとの金額（現金・クレジット・電子マネーなど）も出す
   ・インバウンド・口コミは、組ごとの記録から集計して見せる。手で書くのは補足だけ */
(()=>{const P=$('p-end'),hc=$('handover').closest('.card');P.insertBefore(hc,$('chkCard'));
  hc.querySelector('h2').innerHTML='申し送り事項<span class="sub">任意・次の人や明日に伝えること</span>';
  // 売上：数字の欄はそのまま使い、見せるときだけカンマ付きにする
  ['sales','cum'].forEach(id=>{const i=$(id),v=document.createElement('button');v.type='button';v.className='yenv';v.id=id+'View';i.before(v);i.classList.add('yen-in');
    v.onclick=()=>{v.style.display='none';i.style.display='block';i.focus();i.select&&i.select()};
    i.addEventListener('blur',()=>{i.style.display='none';v.style.display='';updYen()});i.addEventListener('input',updYen)});
  const pay=document.createElement('div');pay.id='payBox';pay.className='pay-box';$('sales').closest('.row').after(pay);
  // インバウンド・口コミ：手で数える欄はしまって、補足の欄だけ
  const st=document.querySelector('[data-num="talkedExtra"]');if(st)st.closest('.row').style.display='none';
  const ib=$('inbound');ib.placeholder='補足があれば（例：台湾のお客さんがインスタを見て来られた。次はメニューの写真を見せると早い）';
  const lab=document.createElement('label');lab.className='t';lab.textContent='補足';ib.closest('.mic-wrap')?ib.closest('.mic-wrap').before(lab):ib.before(lab);
  const rs=$('revSum');if(rs&&rs.parentNode!==lab.parentNode)lab.before(rs);
})();
function updYen(){['sales','cum'].forEach(id=>{const i=$(id),v=$(id+'View');if(!v)return;const n=i.value.trim();
  v.innerHTML=n!==''&&!isNaN(+n)?`<b>¥${(+n).toLocaleString('ja-JP')}</b><small>直す</small>`:'<span class="ph">まだ入っていません（押して入れる）</span>';
  if(document.activeElement!==i){i.style.display='none';v.style.display=''}});drawPay()}
// 支払い方法ごとの金額（USENの伝票の「現金・クレジット・電子マネー…」を足したもの）
const PAY_LABEL=[['cash','現金'],['credit','クレジット'],['emoney','電子マネー・QR'],['point','ポイント'],['other','その他']];
function drawPay(){const box=$('payBox');if(!box)return;const os=SQ&&SQ.date===R.date?SQ.orders||[]:[];const sum={};let has=false;
  os.forEach(o=>{if(!o.pay)return;has=true;PAY_LABEL.forEach(([k])=>{if(+o.pay[k])sum[k]=(sum[k]||0)+(+o.pay[k])})});
  if(!has&&SQ&&SQ.date===R.date&&SQ.cash!=null){sum.cash=+SQ.cash;has=true}
  if(!has){box.style.display='none';return}box.style.display='';
  box.innerHTML='<div class="pay-cap">支払いの内訳（USENレジから）</div><div class="pay-row">'+PAY_LABEL.filter(([k])=>sum[k]||k==='cash'||k==='credit')
    .map(([k,t])=>`<div><small>${t}</small><b>¥${(sum[k]||0).toLocaleString('ja-JP')}</b></div>`).join('')+'</div>'}
{const _rs2=renderSales;renderSales=function(){_rs2.apply(this,arguments);updYen()}}
{const _go2=go;go=function(p){_go2.apply(this,arguments);if(p==='end')updYen()}}
// 口コミの数は、組ごとの記録だけから数える（手で足す欄はしまったので）
syncRev=function(){if(!feat('rev'))return;const s=revStats();R.talked=s.talk;R.review=s.askG}; // 12/17 依頼は組の数
// 集計に「海外のお客さん（国ごとの人数）」も出す
{const _drs=drawRevSum;drawRevSum=function(){_drs.apply(this,arguments);const e=$('revSum');if(!e)return;if(!feat('rev'))e.innerHTML='';if(!feat('inb')&&!feat('rev')){e.style.display='none';return}e.style.display='';
  const c={};R.customers.forEach(x=>Object.entries(ctyOf(x)).forEach(([k,n])=>c[k]=(c[k]||0)+n));const k=Object.keys(c);
  const line=document.createElement('div');line.innerHTML=`<small>海外</small><b>${k.length?k.map(x=>x+' '+c[x]+'名').join('・'):'今日はまだいません'}</b>`;
  e.prepend(line);const h=e.querySelector('.hint');if(h)h.textContent='お願いした組は、記録の画面の「⭐ 口コミ」で入れます。投稿は営業のあと、口コミのサイトを見てここで入れます'}}
// 日報の文：「話せた方」の行はもう使わない
{const _rt2=reportText;reportText=function(){return _rt2.apply(this,arguments).replace(/話せた方：\d+人\n?/,'')}}
updYen();
