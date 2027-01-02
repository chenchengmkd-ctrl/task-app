"""新UIの日報アプリ（試作）を作る。

  python3 tools/make_v2.py

- 機能は屋台うなぎの前の日報（もと：tools/nippo_base.txt。2027-01-02 まで nippo.html）をそのまま使う（鰻・米、レジ金、在庫、常連、AIのまとめ直しなど）
- レジまわりだけ USENレジ（六本木の nippo-usen.html と同じ読み取り。PDF・CSVの読み込み、開くたびの自動読み込み）
- その上に、新しい見た目と使い勝手（tools/nippo_v2/ の CSS・JS）を重ねる
- 試作の間は、保存場所を本番と分け、同期・LINEへの送信はしない（V2_TEST）

tools/nippo_base.txt を直したら、これを実行し直すと全部の版に反映される。
置き換える場所が見つからないとエラーで止まる。
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_store_apps import Doc, USEN_CSV_JS, ROOT  # noqa: E402

V2 = os.path.join(ROOT, 'tools', 'nippo_v2')


def part(name):
    return open(os.path.join(V2, name), encoding='utf-8').read()


def base(d, usen=True):
    """屋台うなぎの日報を、試作用の保存場所・USENレジの精算チェックつきにする。
    usen=False は屋台うなぎの新しい画面（Squareのまま・ボットの名前は白洲のまま）。"""
    if usen:
        d.s = d.s.replace('白洲', '勤怠Bot')
    d.s = d.s.replace("'nippo_", "'nippov2_")  # 本番の日報と、端末内の保存場所を分ける
    d.rep("'▼実績',`① 本日売上", "'▼実績（税込）',`① 本日売上")  # 12/19：売上は税込みと分かるように
    d.rep('<title>日報</title>', '<title>日報 新UI（試作）</title>')
    # 無償のご招待（free.js）：レジの合計から、その組の伝票の金額を引く
    d.rep("R.sales=String(j.total);$('sales').value=R.sales;autoCum();save(true);", "R.sales=String(j.total-freeAmt()+uberAmt());{const f=freeAmt();if(f)R.freeAmt=f;else delete R.freeAmt}{const u=uberAmt();if(u)R.uberAmt=u;else delete R.uberAmt}$('sales').value=R.sales;autoCum();save(true);")
    d.rep("const sources=()=>SRC_BASE.concat(", "var sources=()=>SRC_BASE.concat(")  # 12/23 よく押す順に並べかえる（fix1223.js）
    d.rep("SQ.month!=null?+SQ.month:null", "SQ.month!=null?+SQ.month-freeMonth()+uberMonth():null")
    d.rep('texts:need})', "texts:need,style:typeof repStyle==='function'&&repStyle()==='short'?'short':''})")  # 文の整え方（短い形）をサーバーへ伝える（short.js）
    d.rep('<meta name="theme-color" content="#ff7a50">', '<meta name="theme-color" content="#eef5fc">')
    d.rep('<h1>日報<small id="hDate"></small></h1>', '<h1>日報<small>新UI試作</small><small id="hDate"></small></h1>')
    # 売上をレジの精算画面と見比べたチェック（入れないと送れない）
    d.rep('<div class="src-grid" id="srcSum"></div>', '''<div class="src-grid" id="srcSum"></div>
    <label class="regchk" id="regChkBox"><input type="checkbox" id="regChk"><span><span class="req" style="margin:0 6px 0 0">必須</span>USENレジの精算画面と見比べて、売上・客数が合っていることを確認しました</span></label>''')
    d.rep("  .hint.warn{", "  .regchk{display:flex;gap:10px;align-items:flex-start;margin-top:14px;padding:12px;border:1.5px solid var(--line);border-radius:12px;font-size:14px;font-weight:700;line-height:1.5}\n"
          "  .regchk input{width:22px;height:22px;flex:0 0 22px;margin-top:1px}\n  .regchk.flash{animation:srcFlash .9s 2}#regChkBox{scroll-margin-top:120px}\n  .hint.warn{")
    d.rep("""function check(){
  const left=SQ&&SQ.date===R.date?unassigned().length:0;""", """function check(){
  if(!R.regChecked){toast('精算画面と見比べたチェック（必須）を入れてください');go('end');
    setTimeout(()=>{const g=$('regChkBox');g.scrollIntoView({behavior:'smooth',block:'center'});g.classList.remove('flash');void g.offsetWidth;g.classList.add('flash')},100);return false}
  const left=SQ&&SQ.date===R.date?unassigned().length:0;""")
    d.rep("""$('cumBase').addEventListener('input',""", """$('regChk').addEventListener('change',()=>{R.regChecked=$('regChk').checked;save()});
['sales','cum'].forEach(f=>$(f).addEventListener('input',()=>{if(R.regChecked){R.regChecked=false;$('regChk').checked=false;save()}}));
$('cumBase').addEventListener('input',""")
    d.rep("function renderSales(){", "function renderSales(){\n  $('regChk').checked=!!R.regChecked;")
    if usen:
        d.rep("`Squareの${+R.date.slice(5,7)}/1〜", "`USENレジの${+R.date.slice(5,7)}/1〜")
    d.rep("var SYNC_API='https://task-app-nine-liard.vercel.app/api/nippo_sync';",
          "var SYNC_API='https://task-app-nine-liard.vercel.app/api/nippo_sync',SYNC_STORE='" + ('usen' if usen else '') + "';")  # 屋台うなぎは ''（今の保存場所 nippo:r: と白洲の鍵）
    d.rep("body:JSON.stringify(body)});\n  const j=await res.json().catch(()=>({}));",
          "body:JSON.stringify(Object.assign({store:SYNC_STORE},body))});\n  const j=await res.json().catch(()=>({}));")


def usen_register(d):
    """レジまわりを USENレジに（六本木の日報と同じ読み取り）。"""
    d.rep("const API='https://task-app-nine-liard.vercel.app/api/nippo_sales';",
          "const API='https://task-app-nine-liard.vercel.app/api/nippo_usen_sales'; // USENレジの伝票明細から取る")
    d.rep('<button class="link" id="btnSq">Square更新</button>',
          '<button class="link" id="btnSq">USEN更新</button><button class="link" id="btnCsv" style="display:none">読込</button><input type="file" id="csvFile" style="display:none">')
    d.rep("sqBusy=false;$('btnSq').textContent='Square更新';", "sqBusy=false;$('btnSq').textContent='USEN更新';")
    d.rep("toast('Squareから更新しました')", "toast('USENレジから更新しました')")
    d.rep("async function fetchSquare(manual){",
          "const AUTO_HOURS=[['10:30','24:00'],['00:00','05:00']],AUTO_MIN=10; // 12/22 開いたままでも10分ごとに読む（12/21は5分、前は30分）。サーバーはログインを使い回し、2台で4分以内の結果を分け合う\n"
          "async function fetchSquare(manual,auto){\n  if(!manual&&!auto){const st=csvStore()[R.date];if(st&&(!SQ||SQ.date!==R.date)){SQ=st;renderSqBox();renderSales()}return} // 自動の読み込みは autoCheck が決める")
    # 来店経緯：英字は全角にして、全角の空白で「：」をそろえる（12/22 半角だと端末・LINEごとに幅が違ってずれるので、元の形に戻した）
    d.rep("body:JSON.stringify({date:R.date})});", "body:JSON.stringify({date:R.date,auto:!!auto})});")
    d.rep("SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),date:R.date};",
          "SQ={total:j.total,count:j.count,month:j.month_total,orders:byIn(j.orders),at:new Date().toTimeString().slice(0,5),ts:Date.now(),date:R.date};csvSave(R.date,SQ);")
    d.rep("  fetchSquare(true);\n});", "  fetchSquare(false); // 日付を変えただけでは読みに行かない\n});")
    d.rep("}catch(e){sqErr=e.message||'通信エラー';if(manual)toast('Squareを読めませんでした：'+sqErr)}",
          "}catch(e){sqErr=e.message||'通信エラー';if(manual)toast('USENレジを読めませんでした：'+sqErr);"
          "if(!SQ||SQ.date!==R.date){const st=csvStore()[R.date];if(st)SQ=st}}")
    d.rep("Squareの会計がここに並びます", "USENレジの会計がここに並びます")
    d.rep("⚠️ Squareを読めませんでした（", "⚠️ USENレジを読めませんでした（")
    d.rep("。合言葉を確認してください。会計なしでも記録はできます", "。しばらくしてから「USEN更新」を押してください。会計なしでも記録はできます")
    d.rep("'Squareを読み込み中…'", "'まだ読み込んでいません。右上の「USEN更新」を押すと、USENレジの会計がここに並びます'")
    d.rep("<br>Squareと結びつけない", "<br>USENレジと結びつけない")
    d.rep("（Square ${SQ.orders.length}件・${SQ.at}更新）", "（USENレジ ${SQ.orders.length}件・${SQ.at}更新）", 2)
    d.rep("h.textContent=`Squareから自動（${SQ.at}更新・会計${SQ.count}件）`;", "h.textContent=`USENレジから自動（${SQ.at}更新・会計${SQ.count}件）`;")
    d.rep("h.textContent=ls.get('nippov2_sqkey','')?'':'設定で合言葉を入れるとSquareから自動で入ります';",
          "h.textContent=ls.get('nippov2_sqkey','')?'':'設定で合言葉を入れるとUSENレジから自動で入ります';")
    d.rep('<h2>実績<span class="sub">最後の確認用。売上はSquareから自動で入ります</span></h2>',
          '<h2>実績<span class="sub">最後の確認用。売上はUSENレジから自動で入ります</span></h2>')
    d.rep("<h2>Square連携・スマホ同期</h2>", "<h2>USENレジ連携・スマホ同期</h2>")
    d.rep("入れると、本日売上と会計ごとの注文がSquareから自動で入ります。", "入れると、会計と本日売上がUSENレジ（伝票明細）から自動で入ります（六本木の合言葉）。")
    # レジ金：USENレジからは現金売上が取れないので、手で入れる
    d.rep("本日の現金売上はSquareから自動で入ります", "本日の現金売上は、USENレジの精算画面を見て入れます")
    d.rep("$('rejiCashHint').textContent=rejiOf().cash!=null?'手で直した金額です（消すとSquareの金額に戻ります）':R.cash!=null&&R.cash!==''?'Squareの現金売上':'Squareを読むと自動で入ります';",
          "$('rejiCashHint').textContent='USENレジの精算画面の現金売上を入れてください';")
    # 会計の一覧にテーブル番号・男女・国。会計を選んだら、USENレジの人数・男女・国を入れる
    d.rep("b.innerHTML=`<b>${esc(o.time)}</b> ${yen(o.total)}",
          "b.innerHTML=`<b>${esc(o.time)}</b>${o.table?' '+esc(o.table):''}${o.male||o.female?' '+(o.male?'男'+o.male:'')+(o.female?'女'+o.female:''):''}${(o.countries||[]).length?' '+esc(o.countries.join('・')):''} ${yen(o.total)}")
    d.rep("  qOrd=ord;qOther=other.join('・');\n  if(qSqs.length){qTake=take;",
          "  qOrd=ord;qOther=other.join('・');\n"
          "  const g=qSqs.reduce((s,id)=>{const o=SQ&&SQ.orders.find(x=>x.id===id);return s+(o&&+o.guests||0)},0);if(g&&g!==qN){qN=g;fitMap(qSrcs,qN);setTimeout(renderQuick,0)}\n"
          "  const sx=qSqs.reduce((a,id)=>{const o=SQ&&SQ.orders.find(x=>x.id===id);if(o){a.m+=+o.male||0;a.f+=+o.female||0}return a},{m:0,f:0});\n"
          "  if(sx.m||sx.f){qSex.length=0;if(sx.m)qSex.push('男性');if(sx.f)qSex.push('女性');setTimeout(renderQuick,0)}\n"
          "  const cty=qSqs.map(id=>SQ&&SQ.orders.find(x=>x.id===id)).filter(Boolean).flatMap(o=>o.countries||[])[0];\n"
          "  if(cty){if(!qWho.some(w=>INBOUND_WORDS.includes(w)))qWho.push('インバウンド');qCountry=cty;\n"
          "    if(!countries().includes(cty))ls.set('nippov2_countries',ls.get('nippov2_countries',[]).concat(cty));setTimeout(renderQuick,0)}\n"
          "  if(qSqs.length){qTake=take;")
    # メニュー：USENレジの品名（今の読み取り先は六本木のUSENレジ）
    d.rep("const MENU=['特上','上','並','おにぎり','混ぜご飯'];",
          "const MENU=['うな重特上','うな重上','うな重並','ひつまぶし特上','ひつまぶし上','ひつまぶし並','コース'];")
    d.rep("""    if(n.includes('おにぎり'))k='おにぎり';
    else if(n.includes('混ぜ'))k='混ぜご飯';
    else if(n.includes('重'))k=n.includes('特')?'特上':n.includes('並')?'並':'上';""",
          """    const g=/\\)\\s*(特上|上|並)\\s*$/.exec(n);
    if(/コース/.test(n))k='コース';
    else if(g&&/^うな重/.test(n))k='うな重'+g[1];
    else if(g&&/^ひつまぶし/.test(n))k='ひつまぶし'+g[1];""")
    # 営業日は朝5時で切り替え（深夜営業）。昼・夜・深夜に分けて集計。現金はUSENレジから取れないので出さない
    d.rep("const DAY_START='00:00';", "const DAY_START='05:00';")
    d.rep("const SLOTS=null,SHOW_CASH=true;", "const SLOTS=[['昼','00:00'],['夜','16:00'],['深夜','21:00']],SHOW_CASH=false;")
    # 開くたびに（前回から5分以内なら読まない）、開いている間は営業時間中30分ごとに読む
    d.rep("$('btnSq').onclick=()=>fetchSquare(true);", """$('btnSq').onclick=()=>fetchSquare(true);
$('btnCsv').onclick=()=>$('csvFile').click();
$('csvFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)importCsv(f)};
const OPEN_MIN=5;
let autoFail=0;
function autoCheck(opened){
  if(document.visibilityState!=='visible'||R.date!==todayStr()||!ls.get('nippov2_sqkey','')||sqBusy)return;
  const now=new Date().toTimeString().slice(0,5);if(!opened&&!AUTO_HOURS.some(([a,b])=>now>=a&&now<b))return;
  const last=SQ&&SQ.date===R.date?(SQ.ts||0):0;
  if(Date.now()-Math.max(last,autoFail)<(opened?OPEN_MIN:AUTO_MIN)*60000)return;
  autoFail=Date.now();
  fetchSquare(false,true);
}
setInterval(()=>autoCheck(false),60000);
document.addEventListener('visibilitychange',()=>autoCheck(true));
setTimeout(()=>autoCheck(true),1500);""")
    d.rep("/* ---------- 画面描画 ---------- */", USEN_CSV_JS.replace("'nippousen_", "'nippov2_") + "\n/* ---------- 画面描画 ---------- */")
    # 伝票の時刻は「入店（伝票を作った時刻）」にする。会計の時刻は paid に残す（2026-12-16）。
    # 並び・昼/夜/深夜の分け方・記録した組の時刻も、これで入店の時刻になる
    d.rep("const csvStore=()=>ls.get('nippov2_csv',{});",
          "// USENの伝票：time を入店の時刻に（入店が無い伝票・PDF/CSVから読んだ伝票はそのまま）。何度通しても同じ\n"
          "function byIn(os){return (os||[]).map(o=>o&&o.in&&o.paid==null?Object.assign({},o,{time:o.in,paid:o.time}):o)}\n"
          "const csvStore=()=>{const a=ls.get('nippov2_csv',{});Object.values(a).forEach(s=>{if(s&&s.orders)s.orders=byIn(s.orders)});return a};")


def test_mode(d, usen=True):
    """試作の間：本番と保存場所を分け、初回だけ本番のデータを写す。同期・LINEへの送信はしない。"""
    d.rep("var SYNC_API=", """// ===== 新UIの試作 =====
// 試作の間は本番と保存場所を分ける。初回だけ、屋台うなぎの日報の設定・データを写す（合言葉はUSENレジを読めるよう六本木のもの）。本番側は書き換えない
const V2_TEST=true;
(()=>{if(localStorage.getItem('nippov2_seeded'))return;
  for(const k of Object.keys(localStorage)){if(k&&k.startsWith('nippo_')){const nk='nippov2_'+k.slice(6);if(localStorage.getItem(nk)==null)localStorage.setItem(nk,localStorage.getItem(k))}}
""" + ("  const uk=localStorage.getItem('nippousen_sqkey');if(uk)localStorage.setItem('nippov2_sqkey',uk);\n" if usen else '') + """  ['nippov2_sync_init','nippov2_sync_since','nippov2_dirty','nippov2_shared_dirty'].forEach(k=>localStorage.removeItem(k));
  localStorage.setItem('nippov2_seeded','1')})();
// 送る通信は止める（勤怠Bot・同期）。USENレジ・AIのまとめ直しの読み取りだけ通す
{const _f=window.fetch;window.fetch=function(u,o){const s=String(u);
  if(V2_TEST&&(/line-kintai|unaichi-bot|hamburg-biyori|nippo_sync/.test(s)))return Promise.reject(new Error('試作版のため送信しません'));
  return _f.apply(this,arguments)}}
var SYNC_API=""")
    d.rep("async function syncNow(){\n", "async function syncNow(){\n  if(V2_TEST)return;\n")
    i = d.s.rindex("</script>")
    d.s = d.s[:i] + "// 試作の間は、LINEの共有メニューも開かない（送る文はプレビューで見られる）\nif(V2_TEST)shareSend=async t=>{toast('試作版のため送信しません');go('prev')};\n" + d.s[i:]
    d.rep('<header>', '<div style="background:#ede9fe;color:#5b21b6;font-size:11px;text-align:center;padding:3px">試作版：本番の日報とは別に保存しています（同期・LINE送信なし）</div>\n<header>')


def ui(d, usen=True):
    """新しい見た目と使い勝手。usen=False は屋台うなぎ（Square）。"""
    reg = 'USENレジ' if usen else 'Square'
    d.rep("</style>\n</head>", part('ui.css') + "</style>\n</head>")
    d.rep("<body>\n", "<body>\n<div id=\"splash\"><b>日報</b></div>\n")
    i = d.s.index("<script>\n")
    d.s = d.s[:i] + "<script>\n" + part('head.js') + "</script>\n" + d.s[i:]
    # ヘッダーの右のボタンは、下のタブへ
    d.rep("""  <button data-go="hist">履歴</button>
  <button data-go="reg">常連</button>
  <button data-go="stock">在庫</button>
  <button data-go="set">設定</button>
  <button id="btnNew">新規</button>
</header>

<main>""", """</header>

<main>
<div id="flowWrap">
  <div class="pastbar" id="pastBar" style="display:none"><span id="pastTxt"></span><button id="btnNew">今日の日報へ</button></div>
  <div class="flow" id="flow">
    <button data-step="start"><i>1</i><b>開始</b><small id="flStart"></small></button>
    <button data-step="form"><i>2</i><b>会計を記録</b><small id="flForm"></small></button>
    <button data-step="end"><i>3</i><b>締め・送信</b><small id="flEnd"></small></button>
  </div>
</div>""")
    # 記録の画面：番号つきの手順、任意の欄はまとめて折りたためる
    d.rep('  <button class="sumline" id="btnStart"></button>', '  <button class="sumline" id="btnStart" style="display:none"></button>')
    d.rep('    <h2>会計を記録<span class="sub">1組分を選んで、一番下のボタンで記録します（来店経緯は必須）</span>',
          '    <h2>1組ずつ記録<span class="sub">上から順に選んで、「記録する」を押します</span>')
    d.rep('    <div class="q-label">人数</div>', '    <div class="sec"><span class="no">1</span>人数</div>')
    d.rep('    <div class="q-label">食べたもの<button class="link" id="ordClear">クリア</button></div>',
          '    <div class="sec"><span class="no">2</span>食べたもの<span class="r"><button class="link" id="ordClear">クリア</button></span></div>')
    d.rep('    <div class="q-label" id="srcLabel">来店経緯<span class="req">必須</span></div>',
          '    <div class="sec" id="srcLabel"><span class="no">3</span>来店経緯<span class="req">必須</span></div>')
    d.rep('    <div class="q-label">性別・年代（任意・人数分まで選べます）</div>',
          '    <details class="opt" open><summary>お客さんの様子<small>任意（書けるときだけ）</small></summary>\n    <div class="q-label">性別・年代（人数分まで選べます）</div>')
    d.rep('    <textarea id="reactText" class="free" placeholder="今回の反応を具体的に書く（マイク🎤も使えます）"></textarea>\n    <button',
          '    <textarea id="reactText" class="free" placeholder="今回の反応を具体的に書く（マイク🎤も使えます）"></textarea>\n    </details>\n    <button')
    d.rep('    <div class="q-label">どんなお客さん（任意）</div>', '    <div class="q-label">どんなお客さん</div>')
    d.rep('    <div class="q-label">反応（任意）</div>', '    <div class="q-label">反応</div>')
    d.rep('    <h2>記録済み <span id="custCount" class="sub"></span><span class="sub">記録した組は営業報告に載ります（設定で変えられます）</span>',
          '    <h2>今日の記録 <span id="custCount" class="sub"></span><span class="sub">押すと直せます</span>')
    d.rep('  <button class="commit" id="btnToEnd" style="margin-top:4px">営業おわり → 申し送り・実績へ</button>',
          '  <button class="next" id="btnToEnd">営業が終わったら：③ 締め・送信へ ›</button>')
    d.rep("""  if(!R.customers.length)box.innerHTML='<div class="hint">まだ記録がありません</div>';""",
          """  if(!R.customers.length)box.innerHTML='<div class="empty"><svg viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 8.5h8M8 12.5h8M8 16.5h5"/></svg><b>まだ記録がありません</b>上で人数と来店経緯を選んで「記録する」を押すと、ここに並びます</div>';""")
    # 締めの画面：送信前のチェックを一番上、必須の売上確認、その下に任意の申し送り・インバウンド
    d.rep('  <button class="sumline" id="btnBackForm">‹ 会計の記録に戻る</button>',
          '  <button class="sumline" id="btnBackForm" style="display:none">‹ 会計の記録に戻る</button>\n'
          '  <div class="card chk" id="chkCard"><h2>送信前のチェック<span class="cnt" id="chkCnt"></span></h2><div class="bar2"><i id="chkBar"></i></div><div id="chkList"></div></div>')
    d.rep(f'    <h2>実績<span class="sub">最後の確認用。売上は{reg}から自動で入ります</span></h2>',
          f'    <h2>売上の確認<span class="req">必須</span><span class="sub">売上は{reg}から自動で入ります</span></h2>')
    i0 = d.s.index('  <div class="card"><h2>申し送り事項')
    i1 = d.s.index('  <div class="card">\n    <h2>売上の確認')
    i2 = d.s.index('  <div class="hint" style="margin:4px 4px 14px">入力できたら')
    d.s = d.s[:i0] + d.s[i1:i2] + d.s[i0:i1] + d.s[i2:]
    # 開始の画面：はじめてのガイド、日付は横に並べて選ぶ
    # ガイドはふだん出さない。上の小さい「?」で出す（12/17：使う人が何人もいるので、閉じても誰でもまた見られるように）
    d.rep('</h1>\n</header>', '</h1><button id="helpQ" class="help-q" aria-label="使い方を見る"><i>?</i></button>\n</header>')
    d.rep('<div class="page" id="p-start">\n', """<div class="page" id="p-start">
  <div class="guide" id="guide" style="display:none"><button class="x" id="guideX" aria-label="閉じる">×</button><b>はじめての日報（3ステップ）</b>
    <ol><li>① 開始：記入者と天気を選ぶ</li><li>② 会計を記録：レジの伝票を押して、来店経緯と「どんな組か」を入れる（人数・注文はレジから自動）</li><li>③ 締め・送信：営業が終わったら、売上を確認して「日報を確定」を押す</li></ol></div>
""")
    d.rep("""    <h2 style="font-size:20px">今日の日報</h2>
    <div class="hint" style="margin:-6px 0 14px">最初に1回だけ入れます。入れたあとは、この画面は出ません。</div>""",
          """    <h2 style="font-size:20px">今日の日報をはじめる</h2>
    <div class="hint" style="margin:-6px 0 14px">最初に1回だけ入れます。あとから上の「① 開始」で直せます。</div>""")
    d.rep('    <label class="t">日付</label><div class="datebox"><input type="date" id="date"></div>',
          '    <label class="t">日付</label><div class="dstrip" id="dstrip"></div><input type="date" id="date" style="display:none">')
    # 各ページの大きな見出し
    d.rep('<div class="page" id="p-hist"><div class="card"><h2>過去の日報</h2>',
          '<div class="page" id="p-hist"><div class="pagehead">履歴<small>前の日の日報を開いて、見直し・送り直しができます</small></div><div class="card"><h2>過去の日報</h2>')
    d.rep('<div class="page" id="p-reg">\n  <div class="card">',
          '<div class="page" id="p-reg">\n  <div class="pagehead">常連さん<small>記録で「リピーター」を選ぶと、ここに回数・注文がたまります</small></div>\n  <div class="card">')
    d.rep('<div class="page" id="p-stock">',
          '<div class="page" id="p-stock">\n  <div class="pagehead">在庫<small>閉店時に数えて、それぞれ「確定」を押します。品目・発注先は「設定」で変えられます</small></div>\n'
          '  <div class="seg" id="stSeg"><button data-st="eel">鰻・米</button><button data-st="stock">棚卸・発注</button></div>')
    # 「どんなお客さん」は、ほかの欄と重なる言葉を外す（カップル・ご夫婦・家族連れ→どんな組、インバウンド・海外の方→国、久しぶり→常連の来店履歴）
    d.rep("const KW_WHO=['出張の方','観光の方','近隣の会社','近所にお住まい','仕事で神田に来られる方','サラリーマン','カップル','ご夫婦','家族連れ','鰻好きの方','インバウンド','海外の方','久しぶりのご来店','以前から気になっていた'];",
          "const KW_WHO=['出張の方','観光の方','近隣の会社','近所にお住まい','仕事でこの辺りに来られる方','サラリーマン','鰻好きの方','以前から気になっていた'];" if usen else
          # 屋台うなぎ：誰と来たか（カップル・ご夫婦・家族連れ）は「どなたと一緒」で入れるので外す（2027-01-02 依頼者）。国は「海外のお客さん」の欄で入れる
          "const KW_WHO=['出張の方','観光の方','近隣の会社','近所にお住まい','仕事で神田に来られる方','サラリーマン','鰻好きの方','久しぶりのご来店','以前から気になっていた'];")
    d.rep("const KW_TITLE={'nippov2_kw_who':'どんなお客さん',", "const KW_TITLE={'nippov2_kw_who':'どんなお客さん',")
    # 設定：見た目を一番上に。見出しで分ける（一覧の形は tail.js で作る）
    d.rep(f'<div class="page" id="p-set">\n  <div class="card">\n    <h2>{reg}連携・スマホ同期</h2>',
          '<div class="page" id="p-set">\n  <div class="pagehead">設定</div>\n  <div class="grp">見た目</div>\n  <div class="card">\n'
          '    <h2>色の組み合わせ<span class="sub">この端末だけに保存されます（iPadとスマホで別々に選べます）</span></h2>\n    <div class="themes" id="themes"></div>\n  </div>\n'
          f'  <div class="grp">つなぐ</div>\n  <div class="card">\n    <h2>{reg}連携・スマホ同期</h2>')
    d.rep('  <div class="card">\n    <h2>累計売上</h2>', '  <div class="grp">日報</div>\n  <div class="card">\n    <h2>記録の画面の並び<span class="sub">うまくいかなければ、ここで「前の並び」に戻せます（この端末だけ）</span></h2>\n    <div class="layout-sel" id="layoutSel"></div>\n  </div>\n  <div class="card">\n    <h2>使う機能<span class="sub">お店ごとに、いらない欄を消せます。消しても、入れた記録は消えません（お店の全部の端末で同じになります）</span></h2>\n    <div class="feat-sel" id="featSel"></div>\n  </div>\n  <div class="card">\n    <h2>累計売上</h2>')
    d.rep('  <div class="card">\n    <h2>在庫：発注先', '  <div class="grp">在庫</div>\n  <div class="card">\n    <h2>在庫：発注先')
    # 下のタブ・浮かぶ記録ボタン・読み込み中
    d.rep('<div id="toast"></div>', """<nav class="tabbar" id="tabbar">
  <button data-tab="today"><svg viewBox="0 0 24 24"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 6.5l3 3"/></svg>今日の日報</button>
  <button data-tab="reg"><svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>常連</button>
  <button data-tab="stock"><svg viewBox="0 0 24 24"><path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/></svg>在庫</button>
  <button data-tab="hist"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>履歴</button>
  <button data-tab="set"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/></svg>設定</button>
</nav>
<div id="toast"></div>
<button id="fabCommit" class="off"></button>
<div id="busy"><div><i></i></div></div>""")
    # 画面切替：下の操作は締め・プレビューだけ。上の流れ・下のタブの今いる場所
    d.rep("  $('bar').style.display=(p==='form'||p==='end'||p==='prev')?'flex':'none';",
          """  const showBar=(p==='end'||p==='prev');$('bar').style.display=showBar?'flex':'none';document.body.classList.toggle('has-bar',showBar);
  $('flowWrap').style.display=['start','form','end','prev'].includes(p)?'block':'none';
  const tab=['start','form','end','prev'].includes(p)?'today':p;
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  renderFlow();""")
    d.rep("  document.querySelectorAll('[data-go]').forEach(b=>b.textContent=b.dataset.go===p?'戻る':({hist:'履歴',reg:'常連',stock:'在庫',set:'設定'}[b.dataset.go]));\n", "")
    d.rep("document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>go(page===b.dataset.go?lastMain:b.dataset.go));", part('core.js'))
    # 一番上の数字（売上を大きく）
    i0 = d.s.index("function renderNow(){")
    i1 = d.s.index("const b=$('nowUpd');if(b)b.onclick=()=>fetchSquare(true)}", i0) + len("const b=$('nowUpd');if(b)b.onclick=()=>fetchSquare(true)}")
    d.s = d.s[:i0] + part('now.js').rstrip('\n') + d.s[i1:]
    # 色の組み合わせ
    d.rep("function renderSettings(){", part('themes.js') + "function renderSettings(){renderThemes();")
    # 最後に、動き・タイミー風・UX
    i = d.s.rindex("</script>")
    # 屋台うなぎ（usen=False）は、USENレジだけの部品（テスト伝票・会計前の卓）と六本木のお知らせを入れない
    only = (lambda n: part(n) if usen else '')
    d.s = d.s[:i] + part('tail.js') + part('deep.js') + only('demo.js') + part('feat.js') + part('rules.js') + part('end.js') + part('regs.js') + part('cty.js') + part('report.js') + part('split.js') + part('tidy.js') + part('admin.js') + part('polish.js') + part('schema.js') + part('shift.js') + part('notes.js') + part('voice.js') + only('news.js') + part('update.js') + part('forecast.js') + part('short.js') + part('ux.js') + part('color.js') + part('rsv.js') + part('free.js') + part('uber.js') + part('prevedit.js') + part('repeat.js') + part('memofill.js') + part('draft.js') + only('seat.js') + part('review.js') + part('closecheck.js') + part('precheck.js') + part('editmerge.js') + part('nav.js') + part('syncmerge.js') + part('fix1221.js') + part('fix1222.js') + part('fix1223.js') + part('fix1224.js') + part('histsum.js') + part('regsync.js') + part('fix1228.js') + part('rename.js') + part('tabguard.js') + ('' if usen else part('yatai_stock.js') + part('yatai_nav.js') + part('yatai_miss.js')) + (part('trial.js') if getattr(d, 'trial', False) else '') + part('gate.js') + d.s[i:]



def yatai_register(d):
    """屋台うなぎ：レジは Square のまま。部品が使う「その日の会計の控え」（csvStore）と、読み込んだ時刻（ts）を足す。"""
    d.rep("SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),date:R.date};",
          "SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),ts:Date.now(),date:R.date};csvSave(R.date,SQ);")
    d.rep("/* ---------- 画面描画 ---------- */",
          "// その日の会計の控え（この端末に7日分。常連さんの来店履歴・テイクアウトの数・確定前の見比べに使う）\n"
          "const csvStore=()=>ls.get('nippov2_csv',{});\n"
          "function csvSave(date,sq){const a=csvStore();a[date]=sq;Object.keys(a).sort().slice(0,-7).forEach(k=>delete a[k]);ls.set('nippov2_csv',a)}\n"
          "/* ---------- 画面描画 ---------- */")


def yatai(d):
    """屋台うなぎの新しい画面：六本木の部品の USEN・六本木向けの所を、Square・屋台うなぎ向けにする（2027-01-02）。"""
    d.rep('<title>日報 新UI（試作）</title>', '<title>日報</title>')
    d.rep('<h1>日報<small>新UI試作</small><small id="hDate"></small></h1>', '<h1>日報<small id="hDate"></small></h1>')
    # テスト伝票（demo.js）は入れないので、使う機能の「テスト伝票」を Uber Eats に（はじめは切っておく）
    d.rep("['demo','テスト伝票','記録の画面の「テスト伝票で試す」']];", "['uber','Uber Eats','記録の画面の「Uber Eats」']];")
    # 六本木向けの欄（同伴・おひとりずつの内訳）は切る。「どなたと一緒・どんな集まり」は使う（2027-01-02 依頼者。家族・恋人と一緒 などを入れる）
    d.rep('const FEAT_OFF=[];', "const FEAT_OFF=['uber','dohan','mem'];\nconst demoOn=()=>false;")
    d.rep("function drawUber(){", "function drawUber(){if(!feat('uber')){const c=$('uberCard');if(c)c.remove();return}")
    # 時間帯を分けない（SLOTS=null）ので、時間帯ごとの数は「営業」1つにまとめる
    d.rep("const ubBands=()=>SLOTS.map(", "const ubBands=()=>(SLOTS||[['営業','00:00']]).map(")
    d.rep("function ubBand(t){const b=bizT(t||'');", "function ubBand(t){if(!SLOTS)return 0;const b=bizT(t||'');")
    d.rep("y=SLOTS.map(()=>0);", "y=(SLOTS||[0]).map(()=>0);")
    # Square には支払い方法ごとの内訳が無い（現金だけ分かる）ので、内訳は出さない
    d.rep("  if(!has&&SQ&&SQ.date===R.date&&SQ.cash!=null){sum.cash=+SQ.cash;has=true}\n", "")
    # 履歴の数字の一覧：月ごとにレジを読む入口は USEN だけなので、この端末の控えと日報から出す
    d.rep("async function hsFetch(m){", "async function hsFetch(m){if(!/usen/.test(API))return;")
    d.rep("body:JSON.stringify({store:'usen',numbers:", "body:JSON.stringify({store:SYNC_STORE,numbers:")
    # 伝票一覧の見出しに移すレジのボタンは「Square更新」だけ（CSVの読み込みは USEN だけ）
    d.rep("list.querySelector('#slipBtns').append(el('btnSq'),el('btnCsv'),el('csvFile'));", "list.querySelector('#slipBtns').append(el('btnSq'));")
    # 「外の様子」の時間帯のボタン：屋台の昼の営業（10時台〜14時台）。時間帯を分けないので、六本木の夜の時間にしない
    d.rep("if(!h||!h.from||!h.to)h={from:'17:00',to:'03:00'};", "if(!h||!h.from||!h.to)h={from:'10:00',to:'15:00'};")
    d.rep('placeholder="理由（例：20時台に満席で2組、完売で1組）"', 'placeholder="理由（例：12時台に満席で2組、完売で1組）"')
    # 人数：Square の会計には人数が無いので、会計を押して開く画面では「人数・時間を直す」をはじめから開いておく。
    # 伝票カードから画面を開かずに記録する速い道は、人数が分からないので画面を開く（選んだ新規・きっかけ／リピーターは入れておく）
    d.rep("fx.classList.toggle('on',!s.length);", "fx.classList.toggle('on',!s.length||!s.some(o=>+o.guests));")
    d.rep("function quickRec(o,first,src){const n0=R.customers.length;",
          "function quickRec(o,first,src){if(!+o.guests){try{openDeep(o.id,null);dFirst=first;qSrcs={[first==='rep'?'リピーター':src]:Math.max(1,+qN||1)};renderSrc();drawDeep();updCommitText()}catch(e){}sqOpen=null;return}\n  const n0=R.customers.length;")
    # TimeTree の取り込みは六本木だけ（サーバーが断る）。屋台うなぎは「画像から」と「手で足す」
    d.rep('<button class="link" id="rsvImp">TimeTreeから取り込む</button>', '<button class="link" id="rsvImp" style="display:none">TimeTreeから取り込む</button>')
    d.rep("「TimeTreeから取り込む」を押すと、TimeTreeの予約カレンダーから今日の予約を読んで、ここに並べます（スクショは「画像から」）", "予約があれば「＋手で足す」か、予約の画面のスクショを「画像から」で読み込めます")
    # 一括の置き換えで意味が変わるコメントを直す（屋台うなぎは六本木の合言葉を写さない）
    if '（合言葉はUSENレジを読めるよう六本木のもの）' in d.s:  # 確認版（test_mode）のときだけある文
        d.rep("（合言葉はUSENレジを読めるよう六本木のもの）", "（合言葉も今の日報のもの）")
    # 営業報告の【新規】の中、知ったきっかけ（〈グーグル　3組〉）ごとの間を1行空ける（2027-01-02 依頼者。見やすく）
    d.rep("forEach(s=>{out.push(`〈${s}　${g[s].length}組〉`)", "forEach((s,gi)=>{if(gi)out.push('');out.push(`〈${s}　${g[s].length}組〉`)")
    # 鰻のロス：1つの欄で尾数を入れ、理由（焦がした・落とした）を選ぶ（2027-01-02 依頼者）。理由は R.eel.lossWhy（無ければ焦がした）。
    # LINE は「N尾焦がしました（ロス）」「N尾落としました（ロス）」。白洲は「N尾焦…」「N尾落と…」のどちらもロスとして読む
    d.rep("['burned','焦がした（ロス）','焦がした鰻（尾）','num']", "['burned','ロス（焦がした・落とした）','ロスの鰻（尾）','num']")
    d.rep("burned:'焦がした鰻（尾）'", "burned:'ロスの鰻（尾）'")
    d.rep("尾焦がしました（ロス）`);", "尾${(R.eel||{}).lossWhy==='落とした'?'落としました':'焦がしました'}（ロス）`);")
    d.rep('}else d.innerHTML=`<label class="t">${esc(title)}</label><select class="cnt eel" data-eel="${k}" data-max="30" data-step="0.5"></select>`;',
          '}else{d.innerHTML=`<label class="t">${esc(title)}</label><select class="cnt eel" data-eel="${k}" data-max="30" data-step="0.5"></select>`;\n'
          "      if(k==='burned'){const w=document.createElement('div');w.className='chips';w.style.marginTop='8px';\n"
          "        const why=()=>(R.eel||{}).lossWhy==='落とした'?'落とした':'焦がした';\n"
          "        ['焦がした','落とした'].forEach(t=>{const c=document.createElement('button');c.className='chip'+(why()===t?' on':'');c.textContent=t;\n"
          "          c.onclick=()=>{R.eel=Object.assign({},R.eel);if(t==='焦がした')delete R.eel.lossWhy;else R.eel.lossWhy=t;save();renderEel();w.querySelectorAll('.chip').forEach(x=>x.classList.toggle('on',x.textContent===why()))};w.appendChild(c)});\n"
          "        d.appendChild(w)}}")
    # 上の流れに「4 鰻と米」「5 在庫」を足す（2027-01-02 依頼者）。押すと在庫の画面のその欄へ移り、確定すると✓（R.stockSent・R.eelSent）
    d.rep('<button data-step="end"><i>3</i><b>締め・送信</b><small id="flEnd"></small></button>',
          '<button data-step="end"><i>3</i><b>締め・送信</b><small id="flEnd"></small></button>\n'
          '    <button data-step="eel"><i>4</i><b>鰻と米</b><small id="flEel"></small></button>\n'
          '    <button data-step="inv"><i>5</i><b>在庫</b><small id="flInv"></small></button>')  # 在庫の画面の切り替え（鰻・米｜棚卸・発注）と同じ順（2027-01-02 依頼者）
    d.rep("$('flowWrap').style.display=['start','form','end','prev'].includes(p)?'block':'none';",
          "flowSub=p==='stock'?(ls.get('nippov2_stseg','eel')==='stock'?'inv':'eel'):'';$('flowWrap').style.display=['start','form','end','prev','stock'].includes(p)?'block':'none';")
    d.rep("if(s!=='start'&&!R.started){toast('先に「① 開始」で記入者と天気を選んでください');go('start');return}go(s)});",
          "if(s!=='start'&&!R.started){toast('先に「① 開始」で記入者と天気を選んでください');go('start');return}\n"
          "  if(s==='inv'||s==='eel'){go('stock');const sb=document.querySelector('#stSeg [data-st=\"'+(s==='inv'?'stock':'eel')+'\"]');if(sb)sb.click();flowSub=s;renderFlow();scrollTo(0,0);return}go(s)});\n"
          "document.querySelectorAll('#stSeg [data-st]').forEach(b=>b.addEventListener('click',()=>{if(page==='stock'){flowSub=b.dataset.st==='stock'?'inv':'eel';renderFlow()}}));\n"
          "{const _rk=renderStock;renderStock=function(){const r=_rk.apply(this,arguments);renderFlow();return r}}\n"
          "{const _re=renderEel;renderEel=function(){const r=_re.apply(this,arguments);renderFlow();return r}}")
    # 使う機能で「鰻・米」「棚卸・発注」を切ったら、4・5も出さない（feat は後ろで作られるので、保存された設定を直接読む。どちらも FEAT_OFF に無い）
    d.rep("function renderFlow(){", "var flowSub='';\nfunction flowFeat(k){const a=ls.get('nippov2_features',{});return !(k in a)||a[k]!==false}\nfunction renderFlow(){")
    d.rep("document.querySelectorAll('#flow [data-step]').forEach(b=>{const k=b.dataset.step;", "document.querySelectorAll('#flow [data-step]').forEach(b=>{const k=b.dataset.step;if(k==='inv'||k==='eel')b.style.display=flowFeat(k==='inv'?'stock':'eel')?'':'none';")
    d.rep("const st={start:R.started,form:n>0,end:!!R.sent};", "const st={start:R.started,form:n>0,end:!!R.sent,inv:!!R.stockSent,eel:!!R.eelSent};")
    d.rep("const n=(R.customers||[]).length,cur=page==='prev'?'end':page;", "const n=(R.customers||[]).length,cur=page==='prev'?'end':page==='stock'?flowSub:page;")
    d.rep("$('flEnd').textContent=R.sent?'送信済み':'売上確認・日報を確定';",
          "$('flEnd').textContent=R.sent?'送信済み':'売上確認・日報を確定';$('flInv').textContent=R.stockSent?'確定済み':'数えて確定';$('flEel').textContent=R.eelSent?'確定済み':'数えて確定';")
    d.rep("b.querySelector('i').textContent=st[k]&&k!==cur?'✓':({start:1,form:2,end:3}[k])", "b.querySelector('i').textContent=st[k]&&k!==cur?'✓':({start:1,form:2,end:3,eel:4,inv:5}[k])")
    # 5つ並ぶので、せまい画面では横に送れるようにする
    d.rep("</style>", "  .flow{overflow-x:auto;scrollbar-width:none}.flow::-webkit-scrollbar{display:none}.flow button{flex:1 0 0;min-width:108px}.flow button b{white-space:nowrap}\n</style>")
    # 今日家から持ってくるもの（持ってきた・持ってこなかった）と、発注した・発注しない（2027-01-02 依頼者。部品は yatai_stock.js）
    d.rep("const need=items.filter(it=>needOrder(it)&&!fromHome(it));", "const need=items.filter(it=>needOrder(it)&&!fromHome(it)&&!ordHide(it)&&!noOrder(it));")
    d.rep("${it.place?'・'+esc(it.place):''}</small></div>`}).join('')+'</div>'}).join('')", "${it.place?'・'+esc(it.place):''}</small>${ysOrdBtns(it)}</div>`}).join('')+'</div>'}).join('')")
    d.rep("const byV={};items.filter(it=>needOrder(it)&&!fromHome(it)).forEach(", "const byV={};items.filter(it=>needOrder(it)&&!fromHome(it)&&!ordActive(it)&&!noOrder(it)).forEach(")
    d.rep("  return {date:R.date,writer:R.who||'',bring,orders,rows};",
          "  // 発注した品目（届くまで）・今日発注しない品目。白洲は14時のリスト・「今日の発注」に出さない\n"
          "  const ordered=items.filter(it=>!fromHome(it)&&ordActive(it)).map(it=>{const o=ordActive(it),v=vendorOf(it.vendor);return {id:it.id,name:it.name,qty:o.q!=null?o.q+(o.u||''):'',vendor:it.vendor||'',date:o.date,arrive:o.arrive||'',late:ordLate(o)}});\n"
          "  const skipped=items.filter(it=>!fromHome(it)&&noOrder(it)&&needOrder(it)).map(it=>{const c=curCount(it),h=curHome(it);return {id:it.id,name:it.name,cd:[c&&c.date,h&&h.date].filter(Boolean).sort().pop()||''}});\n"
          "  return Object.assign({date:R.date,writer:R.who||'',bring,orders,rows},ordered.length?{ordered}:{},skipped.length?{skipped}:{});")  # 無い日は前と同じ形（前に確定した日の✓が消えないように）
    # 前からある「家から持ってくるもの」（今日の数で判断）は、次の日に持ってくるもの。上の「今日家から持ってくるもの」と分かるように見出しを変える
    d.rep('<h2>家から持ってくるもの<span class="sub">お店の数が「補充点」以下で、家に残っている品目</span></h2>', '<h2>次に家から持ってくるもの<span class="sub">今の数で、お店の数が「補充点」以下で、家に残っている品目</span></h2>')
    d.rep("+(needOrder(it)&&!fromHome(it)?`<span class=\"reg-tag\" style=\"background:#dc2626\">", "+(ordHide(it)?'<span class=\"reg-tag\">発注済み</span>':'')+(needOrder(it)&&!fromHome(it)&&!ordHide(it)&&!noOrder(it)?`<span class=\"reg-tag\" style=\"background:#dc2626\">")
    d.rep("line.append(mv);row.appendChild(line)", "row.appendChild(line)")
    # 持ってきただけでまだ数えていない品目は、数える欄を空のまま出す（お店の数には持ってきた分が入っている）
    d.rep("const lc=lastCount(it.id,R.date),v=(R.inv||{})[it.id];", "const lc=lastCount(it.id,R.date),v=(R.bringc||{})[it.id]?undefined:(R.inv||{})[it.id];")  # 品目ごとの「持ってきた」は、上の「今日家から持ってくるもの」へ
    d.rep("const stockLeft=()=>stockItems().filter(it=>it.name&&stockDue(it)&&(R.inv||{})[it.id]==null);",
          "const stockLeft=()=>stockItems().filter(it=>it.name&&stockDue(it)&&((R.inv||{})[it.id]==null||(R.bringc||{})[it.id]));")
    d.rep("    setCount(key,it,val);\n    if(key==='invh')", "    setCount(key,it,val);if(key==='inv'&&R.bringc&&R.bringc[it.id]){delete R.bringc[it.id];if(!Object.keys(R.bringc).length)delete R.bringc}\n    if(key==='invh')")
    d.rep("</style>", "  .ys-btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}.ys-btns .small-btn{padding:6px 12px;font-size:13px}.ys-btns .ys-go{background:var(--sel,#2563eb);color:#fff}\n"
          "  .ys-no.on{background:#fef3c7;color:#92400e}.ys-late{display:block;color:#b45309;font-weight:700;margin-top:4px}\n"
          "  .ys-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;padding:10px 0;border-top:1px solid var(--line)}.ys-row:first-of-type{border-top:none}\n"
          "  .ys-row .tx{flex:1;min-width:180px}.ys-row small{display:block;color:var(--muted)}.ys-row.ok b{color:var(--muted)}.ys-st{color:#047857;font-weight:700}.ys-q{color:#c2410c;font-weight:700}\n"
          "  .ys-done{margin-top:10px;padding-top:8px;border-top:1px dashed var(--line);font-size:14px}.ys-done>b{display:block;margin-top:6px;font-size:13px;color:var(--muted)}.ys-done small{color:var(--muted)}.ys-done .link{margin-left:8px;font-size:12px}\n</style>")
    # 見た目と言葉（2027-01-02 依頼者：数字のずれ・押した感・立体感・ひらがなを漢字に・言葉遣い。初めてのスタッフにも分かるように）
    d.rep("</style>", part('yatai_look.css') + "</style>")
    # 通信の失敗は、英語のエラー（Unexpected end of JSON input など）をそのまま出さず、分かる言葉にする（サーバーの日本語の理由はそのまま）
    d.rep("}catch(e){sqErr=e.message||'通信エラー';", "}catch(e){sqErr=ysPlainErr(e);")
    d.rep("}catch(e){syncMsg='⚠️ 同期できませんでした（'+(e.message||'通信エラー')+'）。電波が戻ったら自動で送り直します'}",
          "}catch(e){syncMsg='⚠️ ほかの端末と合わせられませんでした（'+ysPlainErr(e)+'）。電波が戻ったら自動で送り直します'}")
    d.rep("async function fetchSquare(manual){", "function ysPlainErr(e){const m=String(e&&e.message||'');if(/[ぁ-んァ-ン一-龥]/.test(m))return m;\n"
          "  if(m==='401'||m==='403')return '合言葉が違います';\n"
          "  // 通信が切れた・相手が日本語でない返事をした（電波・サーバーの不調）ときだけ電波のせいにする。それ以外（画面の不具合など）は中身を残す\n"
          "  if(/^\\d+$/.test(m)||(e&&e.name==='SyntaxError')||(e&&e.name==='AbortError')||/^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\\.?|The network connection was lost\\.?)$/.test(m))return '電波が弱いか、相手の調子が悪いようです';\n"
          "  return '思わぬエラー：'+m}\nasync function fetchSquare(manual){")
    d.rep("。合言葉を確認してください。", "。電波を確かめて、それでもだめなら合言葉を確かめてください。")
    # ひらがな → 漢字・言葉遣い（ふつう漢字で書く所だけ。「こと」「ください」などの仮名で書く言葉はそのまま）
    for a_, b_ in [
        ('今日の日報をはじめる', '今日の日報を始める'),
        ('ひとことずつ', '一言ずつ'),
        ('まだ入っていません（押して入れる）', '未入力（押して入力）'),
        ('深掘りまだ', '詳細 未入力'),
        ('だいたいの数（日報に「約」と付ける）', '大体の数（日報に「約」と付ける）'),
        ('売上を直す<span class="sub">ふだんは', '売上を直す<span class="sub">普段は'),
        ('3. 合計（たまっている現金売上・円）', '3. 合計（手元に溜まっている現金売上・円）'),
        ('回数・注文が自動でたまります', '回数・注文が自動で記録されます'),
        ('予約の画面のスクショを「画像から」で読み込めます', '予約画面のスクリーンショットを「画像から」で読み込めます'),
        ('今日あったこと（あった時だけ押す）', '今日あったこと（あった時だけ押します）'),
        ('なければ0のまま（1組以上あった日だけ日報に出ます）', '無ければ0のまま（1組以上あった日だけ日報に出ます）'),
    ]:
        assert d.s.count(a_) == 1, (a_, d.s.count(a_))
        d.s = d.s.replace(a_, b_)
    # 客数の内訳：名前と人数を分け、人数を右にそろえる
    d.rep("map(s=>`<span class=\"${sc[s]?'':'z'}\">${esc(s)}：${sc[s]}人</span>`)", "map(s=>`<span class=\"${sc[s]?'':'z'}\"><i style=\"font-style:normal\">${esc(s)}</i><b style=\"font-weight:${sc[s]?700:400}\">${sc[s]}人</b></span>`)")
    # ボタンを押したとき、対応している端末（Android など）は短く震わせる（押した感）
    d.rep("</body>", "<script>document.addEventListener('click',e=>{if(e.target.closest('button,.chip,.cust,label.regchk')&&navigator.vibrate)try{navigator.vibrate(8)}catch(_){}},true)</script>\n</body>")
    # 場所の使い方と次の手順（2027-01-02 依頼者：丸いボタンで次の手順へ・下のタブは在庫を常連の前に・鰻と米を詰める・「持ってくるもの」を上から動かす。部品は yatai_nav.js）
    _reg = '  <button data-tab="reg"><svg viewBox="0 0 24 24"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>常連</button>\n'
    _stk = '  <button data-tab="stock"><svg viewBox="0 0 24 24"><path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/></svg>在庫</button>\n'
    d.rep(_reg + _stk, _stk + _reg)
    d.rep("const TAB_ORDER=['today','reg','stock','hist','set'];", "const TAB_ORDER=['today','stock','reg','hist','set'];")
    # 鰻と米：6つの欄を3列に（鰻ストッカー・スタート・残り／米袋・米冷蔵・米冷凍庫）
    d.rep('今までの在庫日報と同じ形で送ります</span></h2>\n    <div class="row">', '今までの在庫日報と同じ形で送ります</span></h2>\n    <div class="ys-eelgrid"><div class="row">')
    d.rep('data-eel="riceFreezer" data-max="10" data-step="0.05" data-unit="kg"></select></div>\n    </div>',
          'data-eel="riceFreezer" data-max="10" data-step="0.05" data-unit="kg"></select></div>\n    </div></div>')
    # 今日あったこと：ボタンの名前を短くして横に並べる（入れる欄の名前・LINEの文はそのまま）
    d.rep("['fridge','鰻を冷蔵庫に入れた',", "['fridge','冷蔵庫に入れた',")
    d.rep("['burned','ロス（焦がした・落とした）',", "['burned','ロス',")
    d.rep("['added','営業中に追加で仕込んだ',", "['added','追加で仕込んだ',")
    # 在庫の「表示」「並べ方」を1行に（横に送れる）
    d.rep("    b.onclick=()=>{ls.set('nippov2_stock_group',k);renderStock()};tabs.appendChild(b)});",
          "    b.onclick=()=>{ls.set('nippov2_stock_group',k);renderStock()};tabs.appendChild(b)});\n"
          "  tabs.classList.add('ys-tabs');tabs.querySelectorAll('.tabl').forEach(x=>x.remove());{const sp=[...tabs.children].find(x=>x.tagName==='SPAN');if(sp){sp.className='ys-div';sp.style.cssText=''}}")
    # 「はじめての日報」の案内を、上の流れの5つに合わせる（2027-01-02 依頼者）
    d.rep('<b>はじめての日報（3ステップ）</b>', '<b>はじめての日報（5ステップ）</b>')
    d.rep('<li>③ 締め・送信：営業が終わったら、売上を確認して「日報を確定」を押す</li></ol>',
          '<li>③ 締め・送信：営業が終わったら、売上・レジ金を確認して「日報を確認する」→「この内容で確定」を押す</li>'
          '<li>④ 鰻と米：閉店時に鰻と米を数えて「鰻・米を確定」を押す</li>'
          '<li>⑤ 在庫：閉店時に棚卸をして「在庫を確定」を押す。家から持ってくるもの・発注が必要なものもここで確認</li></ol>'
          '<div class="hint" style="margin-top:6px">右下の丸いボタンで、次の手順へ進めます。確定したものは、最後の人の「退勤」のときにLINEグループへ送られます</div>')
    # 在庫の並べ方は「数える日ごと」だけ（置き場所ごとは使わない。2027-01-02 依頼者）
    d.rep("  const grpBy=ls.get('nippov2_stock_group','freq');", "  const grpBy='freq';")
    d.rep("  tabs.classList.add('ys-tabs');", "  {const dv=[...tabs.children].findIndex(x=>x.tagName==='SPAN'&&!x.classList.contains('tabl'));if(dv>=0)[...tabs.children].slice(dv).forEach(x=>x.remove())}\n  tabs.classList.add('ys-tabs');")
    # 設定の「メニューの短い名前」は六本木用なので出さない（2027-01-02 依頼者。短くする処理そのものは今のまま）
    d.rep("if(nx)nx.after(g);else pg.appendChild(g); // 「日報」のまとまりの中へ", "g.style.display='none';if(nx)nx.after(g);else pg.appendChild(g); // 「日報」のまとまりの中へ")
    # 締めの客数：1人以上の経緯を先に出し、0人の経緯は押すと出す
    d.rep(".map(s=>`<span class=\"${sc[s]?'':'z'}\"><i style=", ".sort((a,b)=>(sc[b]?1:0)-(sc[a]?1:0)).map(s=>`<span class=\"${sc[s]?'':'z'}\"><i style=")
    d.rep("${sc[s]}人</b></span>`).join('');",
          "${sc[s]}人</b></span>`).join('')+(Object.keys(sc).some(s=>sources().includes(s)&&!sc[s])?'<button class=\"link ys-zero\" onclick=\"this.parentNode.classList.toggle(\\'all\\');this.textContent=this.parentNode.classList.contains(\\'all\\')?\\'0人の経緯を閉じる\\':\\'0人の経緯も見る\\'\">'+($('srcSum').classList.contains('all')?'0人の経緯を閉じる':'0人の経緯も見る')+'</button>':'');")
    # 古くなった画面の文を今の作りに合わせる（2027-01-02 依頼者「陳腐化しているものを一通り」。表示の文だけ）
    for a_, b_ in [
        # 予約の「ほか ▾」で、隠した「TimeTreeから取り込む」を出し直さない
        ("const ids=['rsvImp','rsvImg','rsvAdd']", "const ids=['rsvImg','rsvAdd']"),
        # コピーは使わない
        ('<button class="copy-link" id="btnCopy">文をコピーする</button>', '<button class="copy-link" id="btnCopy" style="display:none">文をコピーする</button>'),
        ('この文でコピー・日報の確定（送信）をします', 'この文で日報を確定します'),
        ('共有メニュー（メール・コピーなど）で送りますか？', '共有メニュー（メール・LINEなど）で送りますか？'),
        # 本番なのに「試作版」
        ('（試作版の分だけ）', ''),
        ('この端末の試作版のデータ（', 'この端末の日報のデータ（'),
        ('この試作版で書き出したファイルではありません', 'この日報アプリで書き出したファイルではありません'),
        # 記録の画面
        ('上で人数と来店経緯を選んで「記録する」を押すと、ここに並びます', '上のSquareの会計の「記録 ›」を押すと、ここに並びます'),
        ('営業が終わったら：③ 締め・送信へ ›', '営業が終わったら ③ 締め・送信へ ›'),
        ('23時台：サラリーマン中心、若い方が多い', '12時台：サラリーマン中心、若い方が多い'),
        ('決済は深夜、注文はディナー', '注文は12時、会計は13時'),
        # 在庫・設定の場所の案内（設定は下のタブ、数える日は設定の中の別の画面）
        ('上の「設定」の「在庫：品目リスト」で登録してください', '下の「設定」→「品目リスト」で登録してください'),
        ('日にちは上の「数える日」で', '日にちは設定の「数える日」で'),
        # 使う機能：同伴・おひとりずつの内訳は屋台うなぎでは使わない。④⑤の名前に合わせる
        ("['dohan','同伴','「どなたと一緒？」に同伴を出す（バー・ラウンジ向け）'],\n  ['mem','おひとりずつの内訳','性別・年代・食べたもの'],", "\n  "),
        ("['eel','鰻・米の在庫','在庫タブの「鰻・米」'],['stock','棚卸・発注','在庫タブの「棚卸・発注」']", "['eel','④ 鰻と米','在庫の画面の「鰻・米」（切ると上の流れの④も消えます）'],['stock','⑤ 在庫（棚卸・発注）','在庫の画面の「棚卸・発注」（切ると上の流れの⑤も消えます）']"),
        ("['soloMem','おひとり（1名）','「どなたと一緒？」「おひとりずつの内訳」を隠す']", "['soloMem','おひとり（1名）','「どなたと一緒？」を隠す']"),
        ('お店の中のこと（どんなお客さん〜内訳）・海外のお客さん・口コミを隠す', 'お店の中のこと（どんなお客さん〜反応）・海外のお客さん・口コミを隠す'),
        # 番号・日付のずれ
        ('日報の「④ 着地予想」＝', '日報の「着地予想」の行＝'),
        ('「前の形」を押すと、12/17までの書き方に戻ります', '「前の形」を押すと、前の書き方に戻ります'),
        ('の会計の合計です（Uber Eatsを足しています）', "の会計の合計です${feat('uber')?'（Uber Eatsを足しています）':''}"),
        # 確定したときの説明を、確認の文（白洲が預かって、そろったら投稿）にそろえる
        ("['「鰻・米を確定」を押すと','確定すると、最後の人の「退勤」のときに日報と一緒にLINEグループへ送られます']", "['「鰻・米を確定」を押すと','確定すると白洲が預かり、日報・鰻と米・在庫がそろうと、最後の人の「退勤」のときにLINEグループへ投稿されます']"),
        ("['「レジ金を確定」を押すと','確定すると、最後の人の「退勤」のときに日報と一緒にLINEグループへ送られます']", "['「レジ金を確定」を押すと','確定すると白洲が預かり、日報と一緒に、最後の人の「退勤」のときにLINEグループへ投稿されます']"),
        ("['「在庫を確定」を押すと','確定すると、最後の人の「退勤」のときにLINEグループへ送られます']", "['「在庫を確定」を押すと','確定すると白洲が預かり、日報・鰻と米・在庫がそろうと、最後の人の「退勤」のときにLINEグループへ投稿されます']"),
    ]:
        assert d.s.count(a_) == 1, (a_, d.s.count(a_))
        d.s = d.s.replace(a_, b_)
    # 日報を確定したら、次の日へ移らず同じ日の ④ 鰻と米（無ければ ⑤ 在庫）へ進む（③ のあとに ④⑤ を入れる流れ。2027-01-02）
    d.rep("  const nd=nextDay(sentDate);SQ=null;autoToday=true;\n  load(allReports()[nd]||blank(nd));go('start');\n  toast(`送信しました。${+nd.slice(5,7)}/${+nd.slice(8,10)}の開始画面です`);",
          "  const nx=flowFeat('eel')?'eel':flowFeat('stock')?'inv':'';const fb=nx&&document.querySelector('#flow [data-step=\"'+nx+'\"]');\n"
          "  if(fb){fb.click();toast(`日報を確定しました。次は ${nx==='eel'?'④ 鰻と米':'⑤ 在庫'}`);return}\n"
          "  const nd=nextDay(sentDate);SQ=null;autoToday=true;\n  load(allReports()[nd]||blank(nd));go('start');\n  toast(`送信しました。${+nd.slice(5,7)}/${+nd.slice(8,10)}の開始画面です`);")
    # 日報を確定したあとは在庫の画面にいるので、開き直して日をまたいでいたら、在庫・開始の画面でも今日の日報に替える
    d.rep("document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(page==='form'||page==='end')){",
          "document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(page==='stock'||page==='start')&&autoToday&&R.date<todayStr()){SQ=null;load(allReports()[todayStr()]||blank());if(page==='stock'){renderStock();renderEel()}else go('start');return}\n"
          "  if(!document.hidden&&(page==='form'||page==='end')){")
    d.rep('押したあと、明日の開始画面に進みます。', '押したあと、④ 鰻と米 に進みます。')
    # 店のアイコン（屋台うなぎの絵。2027-01-02 依頼者）：ホーム画面とタブのアイコン
    d.rep("<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%F0%9F%93%9D%3C/text%3E%3C/svg%3E\">",
          '<link rel="icon" type="image/png" href="line-assets/yatai-icon-192.png">\n<link rel="apple-touch-icon" href="line-assets/yatai-icon-180.png">')
    # 「どなたと一緒・どんな集まり」(ctx)を設定で切ったときは、伝票のメモからの自動入力でも入れず、日報の文にも出さない
    # feat は後ろ（feat.js）で作られるので、読み込みの途中（今日の組がある端末で開いたとき）に呼ぶと止まる（2027-01-02 丸いボタン・日報のボタンが出なかった）。
    # 保存された設定を直接読む ctxOn を使う（屋台うなぎは ctx をはじめから使う＝FEAT_OFF に無い）
    d.rep("const ctxText=c=>{", "function ctxOn(){const a=ls.get('nippov2_features',{});return !('ctx' in a)||a.ctx!==false}\nconst ctxText=c=>{if(!ctxOn())return '';")
    d.rep("if(f.with&&!dWith&&(n>1||f.with==='おひとり')){", "if(ctxOn()&&f.with&&!dWith&&(n>1||f.with==='おひとり')){")
    d.rep("if(f.purpose&&!dPurpose&&n>1){", "if(ctxOn()&&f.purpose&&!dPurpose&&n>1){")
    d.rep("function shortCtx(c){", "function shortCtx(c){if(!ctxOn())return '';")
    # 気温は神田
    d.rep("const TEMP_AT=[35.6628,139.7314]; // 六本木", "const TEMP_AT=[35.6918,139.7709]; // 神田")
    d.rep("その日の六本木の気温", "その日の神田の気温")
    d.rep("② 会計を記録：レジの伝票を押して、来店経緯と「どんな組か」を入れる（人数・注文はレジから自動）",
          "② 会計を記録：Squareの会計を押して、人数・来店経緯と「どんな組か」を入れる（注文はSquareから自動）")
    # 文の言葉：USENレジ → Square、ボットは白洲
    for a, b in (('USENレジ', 'Square'), ('USEN更新', 'Square更新'), ('USEN伝票', 'Squareの会計'), ('レジ（USEN）', 'レジ（Square）'),
                 ('USENの', 'Squareの'), ('アームズ', '白洲'), ('勤怠Bot', '白洲')):
        d.s = d.s.replace(a, b)


def yatai_preview(d):
    """屋台うなぎの確認版：屋台うなぎの本番（nippo.html）とは別に保存し、同期・LINEへの送信はしない。"""
    d.rep('試作版：本番の日報とは別に保存しています（同期・LINE送信なし）', '新しい画面の確認版：今の日報とは別に保存しています（同期・LINE送信なし）')
    d.rep('<title>日報</title>', '<title>日報（新しい画面・確認版）</title>')
    # 合言葉の確かめだけは、止めていない通信で聞く（同期の入口に「何も取らない読み取り」を1回送るだけ。2027-01-02
    # 止めたままだと、今の日報と保存場所が別の端末（ホーム画面に置いた今の日報など）で「つながりません」になって開けなかった）
    d.rep("{const _f=window.fetch;window.fetch=function(u,o){", "{const _f=window.fetch;window.V2_RAW_FETCH=_f;window.fetch=function(u,o){")
    d.rep("async function gateCheck(key){try{const r=await fetch(SYNC_API,", "async function gateCheck(key){try{const r=await (window.V2_RAW_FETCH||fetch)(SYNC_API,")
    # ホーム画面に置いた時、今の日報（「日報」）と見分けられるように
    d.rep('<meta name="apple-mobile-web-app-title" content="日報">', '<meta name="apple-mobile-web-app-title" content="日報（確認版）">')


def roppongi(d):
    """六本木（うないち）の本番用：店の名前・アームズ・六本木の言葉。屋台うなぎだけの機能は、はじめは切っておく。"""
    d.rep('<title>日報 新UI（試作）</title>', '<title>日報（六本木）</title>')
    d.rep('<meta name="apple-mobile-web-app-title" content="日報">', '<meta name="apple-mobile-web-app-title" content="日報（六本木）">')
    d.rep('<h1>日報<small>新UI試作</small><small id="hDate"></small></h1>', '<h1>日報<small>六本木</small><small id="hDate"></small></h1>')
    # 在庫の「今の在庫表の品目を入れる」「在庫を確定（LINE）」は屋台うなぎのもの
    d.s = re.sub(r'^const STOCK_PRESET=\[.*\];$', 'const STOCK_PRESET=[];', d.s, count=1, flags=re.M)
    d.s = re.sub(r'^const VENDOR_PRESET=\[.*\];$', 'const VENDOR_PRESET=[];', d.s, count=1, flags=re.M)
    d.rep('const STOCK_BOT=true;', 'const STOCK_BOT=false;')
    # 鰻・米（屋台うなぎの在庫日報）・レジ金（アームズがまだ受け取れない）・テスト伝票は、はじめは切っておく（店長用の設定でオンにできる）
    d.rep('const FEAT_OFF=[];', "const FEAT_OFF=['eel','reji','demo'];")
    # 来店経緯：六本木はスレッズ・Xのアカウントが無いので外す（2026-12-16）。始めたら「＋追加」で足せる。前の日報で数があった日は、その日の日報にはそのまま出る
    d.rep("const SRC_BASE=['リピーター','インスタ','スレッズ','X','看板',", "const SRC_BASE=['リピーター','インスタ','看板',")
    # 日報は「日報を確定」（2026-12-16 に「LINEで送る」から変えた）：アームズに渡して預け、スタッフのLINEグループで「日報」と送るとアームズが投稿する
    d.rep('入力できたら下の「日報を確定」を押します。勤怠Botが預かり、日報・鰻・米・在庫が全部そろうとスタッフのLINEグループに投稿されます。押したあと、明日の開始画面に進みます。',  # 12/24 元の文が変わったので合わせる
          '入力できたら下の「日報を確定」を押します。アームズが預かり、スタッフのLINEグループで「日報」と送ると投稿されます。押したあと、明日の開始画面に進みます。')
    d.rep("['入力できたら下の「日報を確定」','下の「日報を確定」を押すと、最後の人の「退勤」のときにLINEグループへ送られます'],",
          "['入力できたら下の「日報を確定」','下の「日報を確定」を押すと、アームズが預かります。LINEグループで「日報」と送ると投稿されます'],")
    d.rep("  if(!confirm('勤怠Botにこの日報を預けます。\\n日報・鰻・米・在庫が全部そろうと、スタッフのLINEグループに投稿されます（グループで「日報」と送っても投稿されます）。よろしいですか？'))return;",
          "  if(!confirm('アームズにこの日報を渡します。\\nそのあとスタッフのLINEグループで「日報」と送ると、アームズが日報を投稿します。よろしいですか？'))return;")
    d.rep("const SEND_API='https://line-kintai-vercel.vercel.app/api/nippo_post';",
          "const SEND_API='https://unaichi-bot.vercel.app/api/nippo_post'; // 六本木のアームズ（六本木のスタッフのグループに投稿する）")
    d.s = d.s.replace('勤怠Bot', 'アームズ')
    # スタッフの名前：屋台うなぎの人は出さない
    d.rep("const NAMES_DEFAULT=['江夏','工藤','上原','都丸'];", "const NAMES_DEFAULT=['江夏'];")
    i0 = d.s.index("// 以前に保存した一覧に「向井」が残っていたら")
    i1 = d.s.index('\n', d.s.index('\n', i0) + 1) + 1
    d.s = d.s[:i0] + d.s[i1:]
    # お客さんの反応・申し送りの言葉：屋台うなぎの日報から拾った言葉を外す（今の六本木の日報と同じ）
    i0 = d.s.index('const KW_REACT=[')
    i1 = d.s.index('];', i0) + 2
    d.s = d.s[:i0] + """const KW_REACT=[
  ['美味しい','「美味しい」とのお言葉。'],['ふわふわ','「ふわふわで美味しい」とのお声。'],['ふっくら','「ふっくらして美味しい」とのお声。'],
  ['香ばしい','「香ばしくて美味しい」とのお声。'],['山椒が良い','「山椒がいい香り」とのお声。'],['臭みがない','「臭みがなく食べやすい」とのお声。'],
  ['小骨が少ない','「小骨が少なくて食べやすい」とのお声。'],['また来ます','「また来ます」とのお言葉。'],
  ['友達を連れてくる','「今度は友達を連れてきます」とのこと。'],['口コミを書いてくれた','口コミを書いていただきました。'],
];""" + d.s[i1:]
    i0 = d.s.index('const KW_HAND=[')
    i1 = d.s.index('];', i0) + 2
    d.s = d.s[:i0] + """const KW_HAND=[
  ['人通り多い','人通りが多かったです。'],['人通り少ない','人通りが少なかったです。'],['雨','雨で人通りが少なかったです。'],
  ['満席','満席の時間帯がありました。'],['お断りあり','◯名お断りしました。'],['鰻完売','鰻が完売しました。'],
  ['備品切れ','◯◯がもうないです。'],
];""" + d.s[i1:]
    d.s = d.s.replace('例：名古屋からの出張の方々', '例：近くの会社にお勤めの方々')
    d.s = d.s.replace('未設定なら工藤さん。', '').replace('（未設定なら工藤さん）', '')
    # ---- 屋台うなぎだけの仕組みを外す（画面に出ないだけでなく、オンにもできないように）----
    # 鰻・米（鰻ストッカー・米袋・吉野家の買い出しなど）：使う機能の一覧から外す
    d.rep("['eel','鰻・米の在庫','在庫タブの「鰻・米」'],", "")
    d.rep("const feat=k=>{const a=featAll();", "const feat=k=>{if(k==='eel')return false;const a=featAll();")
    d.rep("ls.get('nippov2_vendors',[]).map(v=>v.how==='店頭'?Object.assign({},v,{how:'買い出し'}):v)", "ls.get('nippov2_vendors',[])")
    # 在庫の「買い出し」「家から持ってくるもの」：発注のしかたから外し、家の在庫は使わない
    d.rep("const HOWS=['買い出し','ネット','電話','メール','LINE','FAX','家から'];", "const HOWS=['ネット','電話','メール','LINE','FAX'];")
    d.rep("const fromHome=it=>{const v=vendorOf(it.vendor);return !!v&&v.how==='家から'};", "const fromHome=it=>false;")
    d.rep("const needBring=it=>{if(!it.home", "const needBring=it=>{if(true)return false;if(!it.home")
    d.rep("$('stockBringCard').style.display=items.some(it=>it.home||fromHome(it))?'':'none';", "$('stockBringCard').style.display='none';")
    d.rep("const [hmW,hmC]=box('家にも置いている（お店が減ったら家から持ってくる）');", "const [hmW,hmC]=box('家にも置いている（お店が減ったら家から持ってくる）');hmW.style.display='none';")
    d.rep('<span class="sub">数が「発注点」以下の品目（家にも置いている品目は、お店＋家の合計で見る）</span>', '<span class="sub">数が「発注点」以下の品目</span>')
    d.rep('<h2>家から持ってくるもの<span class="sub">お店の数が「補充点」以下で、家に残っている品目</span></h2>', '<h2></h2>')
    # 「家にも置いている」品目は使わない（家の数・補充点・持ってきた を出さない）
    d.rep("const stockItems=()=>ls.get('nippov2_stock_items',[]);", "const stockItems=()=>ls.get('nippov2_stock_items',[]).map(it=>it.home?Object.assign({},it,{home:false}):it);")
    d.rep('数を入れると、この日の日報と一緒に保存・同期されます（鰻と米は上の「鰻・米」へ）', '数を入れると、この日の日報と一緒に保存・同期されます')
    # 例の文：屋台うなぎのお客さん（11時台）
    d.rep('placeholder="例：50代男性・スーツ・いつも11時台・山椒多め"', 'placeholder="例：50代男性・スーツ・いつもカウンター・山椒多め"')
    # 屋台うなぎのスタッフの名前が入った説明（画面には出ないメモ）も外す
    d.s = re.sub(r'\s*<!-- レジ金（今まで工藤さんが[^>]*-->', '', d.s)
    # 店のアイコン（うないち黒船）：ホーム画面のアイコンと、開いた瞬間の画面のロゴ（2026-12-16）
    d.rep("<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%F0%9F%93%9D%3C/text%3E%3C/svg%3E\">",
          '<link rel="icon" type="image/png" href="line-assets/unaichi-icon-192.png">\n<link rel="apple-touch-icon" href="line-assets/unaichi-icon-180.png">')
    import base64
    logo = base64.b64encode(open(os.path.join(ROOT, 'line-assets', 'unaichi-logo.png'), 'rb').read()).decode()
    d.rep('<div id="splash"><b>日報</b></div>', '<div id="splash"><i class="logo" role="img" aria-label="鰻いち黒船"></i></div>')
    # 画像の形（透明な部分）だけを使い、色は文字の色に合わせる。読み込みを待たないようページに埋め込む
    d.rep('  #splash.hide{opacity:0;pointer-events:none}',
          '  #splash.hide{opacity:0;pointer-events:none}\n'
          '  #splash .logo{display:block;height:min(52vh,340px);aspect-ratio:3990/5654;background:var(--ink);'
          f'-webkit-mask:url(data:image/png;base64,{logo}) center/contain no-repeat;mask:url(data:image/png;base64,{logo}) center/contain no-repeat;'
          'animation:pop .5s cubic-bezier(.3,.7,.4,1.4)}')


def preview(d, prefix):
    """切り替え前の確認版：本番とは別の保存場所に、初回だけ今の六本木のデータを写す。同期・LINEへの送信はしない。"""
    d.rep("const V2_TEST=true;\n(()=>{if(localStorage.getItem('nippov2_seeded'))return;\n"
          "  for(const k of Object.keys(localStorage)){if(k&&k.startsWith('nippo_')){const nk='nippov2_'+k.slice(6);if(localStorage.getItem(nk)==null)localStorage.setItem(nk,localStorage.getItem(k))}}\n"
          "  const uk=localStorage.getItem('nippousen_sqkey');if(uk)localStorage.setItem('nippov2_sqkey',uk);",
          "const V2_TEST=true;\n(()=>{if(localStorage.getItem('nippov2_seeded'))return;\n"
          "  for(const k of Object.keys(localStorage)){if(k&&k.startsWith('nippousen_')){const nk='nippov2_'+k.slice(10);if(localStorage.getItem(nk)==null)localStorage.setItem(nk,localStorage.getItem(k))}}")
    d.rep('試作版：本番の日報とは別に保存しています（同期・LINE送信なし）', '切り替え前の確認版：今の六本木の日報とは別に保存しています（同期・LINE送信なし）')


def lineqr(d):
    """試作版だけ：卓のQRで公式LINEを追加した方を伝票に出す（別のチャットで作ったもの・PR #43）。六本木には入れない"""
    d.rep("</style>\n</head>", part('lineqr.css') + "</style>\n</head>")
    d.rep("  if(V2_TEST&&(/line-kintai|unaichi-bot|hamburg-biyori|nippo_sync/.test(s)))return Promise.reject(new Error('試作版のため送信しません'));",
          "  // 卓のQRを読んだ方の読み取りと、その伝票の知らせ（お客さま配信のデモ用）だけは通す。日報そのものは送らない\n  if(V2_TEST&&(/line-kintai|unaichi-bot|hamburg-biyori|nippo_sync/.test(s))&&!/unaichi-bot\\.vercel\\.app\\/api\\/checkin(s|_slip)$/.test(s))return Promise.reject(new Error('試作版のため送信しません'));")
    a = "gateShow('合言葉が変わりました。新しい合言葉を入れてください')}})}\n"
    d.rep(a, a + part('lineqr.js'))


def build(target):
    src = open(os.path.join(ROOT, 'tools', 'nippo_base.txt'), encoding='utf-8').read()  # もと（前の屋台うなぎの日報。2027-01-02 まで nippo.html）
    d = Doc(src)
    d.trial = False  # 日報の追加案（trial.js・前週比・客単価・取りこぼし・週報月報など）。12/22 いったん全部なし。また試すときは target in ('proto', 'roppongi-preview')
    usen = not target.startswith('yatai')
    base(d, usen)
    if usen:
        usen_register(d)
    else:
        yatai_register(d)
    if target not in ('roppongi', 'yatai'):
        test_mode(d, usen)
    ui(d, usen)
    if not usen:
        yatai(d)
    if target == 'yatai-preview':
        yatai_preview(d)
    if target in ('roppongi', 'roppongi-preview'):
        roppongi(d)
    if target == 'roppongi-preview':
        preview(d, 'nippousenx_')
    if target == 'proto':
        lineqr(d)
    # 開発者用の「版」：部品の中身から作った短い番号と、いちばん新しい保存の日付
    import hashlib, subprocess
    h = hashlib.sha1(d.s.encode('utf-8')).hexdigest()[:7]
    try:
        day = subprocess.run(['git', 'log', '-1', '--format=%cd', '--date=format:%Y-%m-%d'], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    except OSError:
        day = ''
    d.rep("const V2_BUILD='__V2_BUILD__';", f"const V2_BUILD='{h}（{day}の版をもとに）';")
    # 保存場所の名前：試作は nippov2_、六本木の本番は今の六本木の日報と同じ nippousen_、確認版は nippousenx_
    prefix = {'proto': None, 'roppongi': 'nippousen_', 'roppongi-preview': 'nippousenx_', 'yatai-preview': 'nippoyx_', 'yatai': 'nippo_'}[target]
    if prefix:
        d.s = d.s.replace('nippov2_', prefix)
    return d.s


TARGETS = {'proto': 'nippo2.html', 'roppongi-preview': 'nippo-usen-next.html', 'roppongi': 'nippo-usen.html',
           'yatai-preview': 'nippo-next.html',  # 屋台うなぎの新しい画面の確認版（2027-01-02）
           'yatai': 'nippo.html'}  # 屋台うなぎの本番（2027-01-02 から新しい画面。前の画面は tools/nippo_base.txt が「もと」として残る）


def main():
    """python3 tools/make_v2.py                   … 試作版 nippo2.html
       python3 tools/make_v2.py roppongi-preview  … 六本木の切り替え前の確認版 nippo-usen-next.html
       python3 tools/make_v2.py roppongi          … 六本木の本番 nippo-usen.html（2026-12-16 から新しい形。前の版は nippo-usen-old.html）
       python3 tools/make_v2.py yatai-preview     … 屋台うなぎの新しい画面の確認版 nippo-next.html（Square・白洲のまま。2027-01-02）
       python3 tools/make_v2.py yatai             … 屋台うなぎの本番 nippo.html（2027-01-02 から新しい画面）"""
    targets = sys.argv[1:] or ['proto']
    for t in targets:
        out = build(t)
        with open(os.path.join(ROOT, TARGETS[t]), 'w', encoding='utf-8') as f:
            f.write(out)
        print('wrote', TARGETS[t])


if __name__ == '__main__':
    main()
