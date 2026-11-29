/* ---------- 音声入力（🎤ボタン） ----------
   文字の欄の右下に🎤を付ける。押すと聞き取りを始め、話している間は欄の下に聞き取った文字を出す。
   もう一度押すと止まり、聞き取った文字を欄の最後に入れる（黙っていて自動で止まったときも入れる）。
   iPadのSafariは「確定した結果」を返さず途中の結果だけのことがあるので、途中の結果も使う。
   使えない端末では、キーボードのマイクを使うよう案内する */
const SpeechRec=window.SpeechRecognition||window.webkitSpeechRecognition;
let micBusy=null;
function addMic(el){
  if(!el||el.dataset.mic)return;el.dataset.mic='1';
  const wrap=document.createElement('div');wrap.className='mic-wrap';el.parentNode.insertBefore(wrap,el);wrap.appendChild(el);
  const b=document.createElement('button');b.type='button';b.className='mic-btn';b.textContent='🎤';b.setAttribute('aria-label','音声で入力');wrap.appendChild(b);
  const live=document.createElement('div');live.className='mic-live';wrap.after(live);
  const put=t=>{t=(t||'').trim();if(!t)return;const v=el.value.replace(/\s+$/,'');
    el.value=v?(/[。！？」]$/.test(v)?v+t:v+(el.tagName==='TEXTAREA'?'。':'・')+t):t;el.dispatchEvent(new Event('input'))};
  b.onclick=()=>{
    if(!SpeechRec){toast('この端末では、キーボードのマイク🎤から話して入力してください');el.focus();return}
    if(micBusy){micBusy.stop();return} // もう一度押したら止めて、聞き取った分を入れる
    const r=new SpeechRec();r.lang='ja-JP';r.interimResults=true;r.continuous=true;
    let fin='',tmp='',done=false;micBusy=r;b.classList.add('on');live.textContent='聞き取り中…（終わったら🎤をもう一度押す）';live.style.display='block';
    r.onresult=e=>{fin='';tmp='';for(let i=0;i<e.results.length;i++){const x=e.results[i];if(x.isFinal)fin+=x[0].transcript;else tmp+=x[0].transcript}
      live.textContent=(fin+tmp)||'聞き取り中…'};
    const finish=()=>{if(done)return;done=true;put(fin+tmp);micBusy=null;b.classList.remove('on');live.style.display='none';live.textContent=''};
    r.onerror=e=>{const m={'not-allowed':'マイクの使用を許可してください（設定→Safari→マイク）','service-not-allowed':'音声入力がオフです（設定→一般→キーボード→音声入力）',
      'no-speech':'声が聞き取れませんでした。もう一度🎤を押して、すぐに話してください','audio-capture':'マイクが使えません','network':'通信できず、聞き取れませんでした'}[e.error];
      if(e.error!=='aborted')toast(m||('音声入力のエラー：'+e.error))};
    r.onend=finish;
    try{r.start()}catch(e){finish();toast('音声入力を始められませんでした')}
  };
}
