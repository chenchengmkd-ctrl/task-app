/* ===== 確定の直前に、レジをもう一度読んで日報と比べる（2026-12-31） =====
   「この内容で確定」を押したとき（レジの合言葉が入っているときだけ）、USENレジを読み直して、
   日報の本日売上（ご招待を引き、Uber Eats を足した後の数字）と、会計の件数（レジの伝票の枚数）を、読み直す前と比べる。
   ・同じ　　→ そのまま確定に進む
   ・違う　　→ 何がいくら違うかを出して選んでもらう。「レジの数字に直す」は直した日報を見てもらい、もう一度押して確定。
   　　　　　　「このまま確定する」は、読み直しで変わった数字だけを前に戻して確定する（手で直した売上も、そのまま）。
   　　　　　　売上と件数が同じでも、日報の文が変わるとき（累計など）は同じように知らせる
   ・PRE_SEC 秒待っても読めない → そう知らせた上で、比べないまま確定に進める
   保存する形は変えない（比べるための控えは、この画面を閉じるまでだけ） */
const PRE_SEC=20;
let preBusy=false;
const preOn=()=>page==='prev'&&!peek&&!(typeof sending!=='undefined'&&sending)&&!!ls.get('nippov2_sqkey','');
const preNow=()=>{const s=SQ&&SQ.date===R.date?SQ:null;return{sales:R.sales===''||R.sales==null?null:+R.sales,n:s?(s.count!=null?+s.count:(s.orders||[]).length):null}};
// レジを読み直す。読めたら true。ほかの読み込みの最中なら終わるのを待つ。全部で PRE_SEC 秒まで
async function preRead(){const end=Date.now()+PRE_SEC*1000;
  while(sqBusy&&Date.now()<end)await new Promise(r=>setTimeout(r,200));
  if(sqBusy)return false;
  const t0=Date.now(),ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),Math.max(0,end-t0)),_f=window.fetch;
  window.fetch=function(u,o){return u===API?_f.call(this,u,Object.assign({},o,{signal:ctl.signal})):_f.apply(this,arguments)};
  try{await fetchSquare(true)}catch(e){}finally{window.fetch=_f;clearTimeout(tm)}
  return !!(SQ&&SQ.date===R.date&&SQ.ts>=t0&&!sqErr)}
// 読み直す前の日報に戻す（このあと自動の読み込みで、また書きかわらないようにする）
// 戻すのは、読み直しで変わった項目だけ（窓を出している間に、ほかの端末から同期で届いた記録は消さない）。日付が変わっていたら何もしない
function preBack(r0,r1,sq0){const a=JSON.parse(r0),b=JSON.parse(r1);if(R.date!==a.date)return false;
  new Set(Object.keys(a).concat(Object.keys(b))).forEach(k=>{if(JSON.stringify(a[k])===JSON.stringify(b[k]))return;if(k in a)R[k]=a[k];else delete R[k]});
  SQ=sq0;if(sq0&&sq0.date===R.date)csvSave(R.date,sq0);
  if(typeof autoFail!=='undefined')autoFail=Date.now();
  save(true);renderAll();if(typeof renderPrevEdit==='function')renderPrevEdit();return true}
function preAsk(t,q,body,opts){return new Promise(res=>{const w=document.createElement('div');w.id='preAsk';w.className='free-ask';
  w.innerHTML=`<div class="fa-card" role="dialog" aria-label="${esc(q)}"><div class="fa-t">${esc(t)}</div><div class="fa-q">${esc(q)}</div>${body}`+
    opts.map((o,i)=>`<button type="button" class="fa-opt" data-i="${i}"><b>${esc(o[0])}</b><small>${esc(o[1])}</small></button>`).join('')+'</div>';
  document.body.appendChild(w);w.querySelectorAll('.fa-opt').forEach(b=>b.onclick=()=>{w.remove();res(+b.dataset.i)})})}
const preRow=(name,b,a,f,unit)=>{const d=b!=null&&a!=null?a-b:null;
  return `<tr><th style="text-align:left;padding:4px 8px 4px 0;font-weight:700">${name}</th><td style="padding:4px 8px;text-align:right">${b==null?'—':f(b)}</td><td style="padding:4px 0">→</td><td style="padding:4px 8px;text-align:right;font-weight:800">${a==null?'—':f(a)}</td><td style="padding:4px 0;font-size:12px;color:var(--muted)">${d?'（'+(d>0?'+':'−')+f(Math.abs(d))+'）':''}</td></tr>`};
{const bs=$('btnShare'),_oc=bs.onclick;bs.onclick=async function(e){
  if(!preOn())return _oc.call(this,e);
  if(preBusy)return;preBusy=true;
  try{
    if(typeof prevEditing!=='undefined'&&prevEditing){saveEdit();peClose()}
    // R0：同期が届くと R は新しい入れ物に入れかわる（load）。入れかわっていたら比べずにやめる（ほかの端末の記録を消さない）
    const tx0=reportText(),R0=R,r0=JSON.stringify(R),sq0=SQ,b=preNow(),btn=$('btnShare');
    const moved=()=>{if(page==='prev'&&R===R0)return false;toast('日報が変わったので、確定をやめました。内容を見て、もう一度押してください');if(typeof renderPrevEdit==='function'&&page==='prev')renderPrevEdit();return true};
    btn.textContent='レジを確かめています…';btn.disabled=true;
    const t0=Date.now();let ok=false;try{ok=await preRead()}finally{btn.disabled=false;renderShareBtn()}
    if(moved())return;
    if(!ok){const late=Date.now()-t0>=PRE_SEC*1000-500;
      const c=await preAsk('確定の前の確認','USENレジを読み直せませんでした',`<p style="font-size:14px;line-height:1.6;margin:0 0 12px">${late?PRE_SEC+'秒待ちましたが、返事がありませんでした':'レジの数字を確かめられませんでした'+(sqErr?'（'+esc(sqErr)+'）':'')}。日報の数字は、前に読み込んだときのままです。</p>`,
        [['やめる（もう一度ためす）','電波を確かめて、もう一度「この内容で確定」を押します'],['レジと比べないまま確定に進む','今の日報の数字のまま送ります']]);
      if(c!==1||moved())return;
    }else{
      const a=preNow(),r1=JSON.stringify(R),num=a.sales!==b.sales||(b.n!=null&&a.n!==b.n);
      if(typeof renderPrevEdit==='function')renderPrevEdit();
      // 売上と件数が同じでも、日報の文が変わるとき（累計・現金・時間帯など）は、見ていない文を黙って送らない
      if(num||reportText()!==tx0){
        const c=await preAsk('確定の前の確認',num?'レジの数字が、日報と違います':'日報の数字が、レジで変わりました',
          `<table style="font-size:14px;border-collapse:collapse;margin:0 0 6px"><tr><td></td><td style="padding:0 8px;text-align:right;font-size:12px;color:var(--muted)">日報</td><td></td><td style="padding:0 8px;text-align:right;font-size:12px;color:var(--muted)">今のレジ</td><td></td></tr>${preRow('本日売上',b.sales,a.sales,yen)}${preRow('会計の件数',b.n,a.n,v=>v+'件')}</table><p style="font-size:12px;line-height:1.6;color:var(--muted);margin:0 0 12px">${num?'日報を作ったあとに会計や伝票の直しがあったか、売上を手で直してあります。':'売上と件数は同じですが、累計などほかの数字が変わりました。'}</p>`,
          [['レジの数字に直す','日報を今のレジの数字にします。直した日報を見てから、もう一度確定を押します'],['このまま確定する','日報の数字は変えずに送ります（手で直した売上も、そのまま）']]);
        if(c!==1){if(moved())return;toast('レジの数字に直しました。内容を見て、もう一度「この内容で確定」を押してください');window.scrollTo(0,0);return}
        if(moved())return;
        if(!preBack(r0,r1,sq0)||reportText()!==tx0){toast('日報が変わったので、確定をやめました。内容を見て、もう一度押してください');return}
      }
    }
  }finally{preBusy=false}
  return _oc.call(this,e)}}
