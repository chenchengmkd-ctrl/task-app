document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{const t=b.dataset.tab;
  if(t==='close'&&!R.started){toast('先に「① 開始」で記入者と天気を選んでください');go('start');return}
  go(t==='today'?(R.started?'form':'start'):t==='close'?'end':t)});
document.querySelectorAll('#flow [data-step]').forEach(b=>b.onclick=()=>{const s=b.dataset.step;if(s!=='start'&&!R.started){toast('先に「① 開始」で記入者と天気を選んでください');go('start');return}go(s)});
// 上の流れ（① 開始 → ② 会計を記録 → ③ 締め・送信）：済んだところに ✓、今いるところを強調
function renderFlow(){
  if(!$('flow'))return;
  const d=new Date(R.date+'T00:00'),md=`${d.getMonth()+1}/${d.getDate()}（${'日月火水木金土'[d.getDay()]}）`;
  const n=(R.customers||[]).length,cur=page==='prev'?'end':page;
  const st={start:R.started,form:n>0,end:!!R.sent};
  $('flStart').textContent=R.started?`${md} ${R.weather||''}・${R.who||''}`:'記入者・天気';
  $('flForm').textContent=n?`${n}組 記録済み`:'1組ずつ記録';
  $('flEnd').textContent=R.sent?'送信済み':'売上確認・日報を確定';
  document.querySelectorAll('#flow [data-step]').forEach(b=>{const k=b.dataset.step;b.classList.toggle('cur',k===cur);b.classList.toggle('done',!!st[k]&&k!==cur);b.querySelector('i').textContent=st[k]&&k!==cur?'✓':({start:1,form:2,end:3}[k])});
  const past=R.date!==todayStr();$('pastBar').style.display=past?'flex':'none';
  if(past)$('pastTxt').textContent=`${md}の日報を開いています`;
}
{const _rc=renderCustomers;renderCustomers=function(){_rc.apply(this,arguments);renderFlow()}}
{const _rs=renderSummary;renderSummary=function(){_rs.apply(this,arguments);renderFlow()}}
