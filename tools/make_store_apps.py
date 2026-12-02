"""他店舗用の日報アプリを、今の店の nippo.html から作る。

  python3 tools/make_store_apps.py

nippo.html を直したら、これを実行し直すと nippo-air.html / nippo-usen.html にも反映される。
置き換える場所が見つからないとエラーで止まる（nippo.html 側の書き方が変わったときは、ここを合わせる）。

- nippo-air.html  … Airレジの店（ハンバーグ日和）。LINEは hamburg-biyori-bot から送る。「Airレジ更新」を押すと、サーバーがAirレジの管理画面（取引履歴）から会計を取ってくる
- nippo-usen.html … USENレジの店（六本木）。サーバーがUSENレジの管理画面（伝票明細）から会計を取ってくる。
                    つながらないときは、伝票明細のPDF・汎用検索のCSVも読み込める
どちらも、ブラウザの保存場所・サーバーの同期の保存場所を今の店と分け、
LINEは勤怠Bot（今の店のグループに投稿する）ではなく共有メニューで送る。
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Doc:
    def __init__(self, text):
        self.s = text

    def rep(self, old, new, count=1):
        n = self.s.count(old)
        if n != count:
            sys.exit(f'置き換える場所が {n} か所あります（{count} か所のはず）:\n{old[:120]}')
        self.s = self.s.replace(old, new)


def common(d, ls_prefix, sync_store, title, reg_name, bot_url=None):
    """どの店にも共通の変更。"""
    d.s = d.s.replace("'nippo_", f"'{ls_prefix}_")  # 同じサイト上の今の店のアプリと、端末内の保存場所を分ける
    # 在庫の「今の在庫表の品目を入れる」は今の店(鰻)の品目なので、ほかの店では出さない
    d.s = re.sub(r'^const STOCK_PRESET=\[.*\];$', 'const STOCK_PRESET=[];', d.s, count=1, flags=re.M)
    d.s = re.sub(r'^const VENDOR_PRESET=\[.*\];$', 'const VENDOR_PRESET=[];', d.s, count=1, flags=re.M)
    # 在庫の「LINEで送る（画像）」は勤怠Bot(今の店のグループに投稿する)を使うので、ほかの店では出さない
    d.rep('const STOCK_BOT=true;', 'const STOCK_BOT=false;')
    d.rep('<meta name="apple-mobile-web-app-title" content="日報">',
          f'<meta name="apple-mobile-web-app-title" content="日報（{title}）">')
    d.rep('<title>日報</title>', f'<title>日報（{title}）</title>')
    d.rep('<h1>日報<small id="hDate"></small></h1>', f'<h1>日報<small>{title}</small><small id="hDate"></small></h1>')
    # 売上をレジの精算画面と見比べたチェック（入れないと送れない）
    d.rep('<div class="src-grid" id="srcSum"></div>', f'''<div class="src-grid" id="srcSum"></div>
    <label class="regchk"><input type="checkbox" id="regChk"> {reg_name}の精算画面と見比べて、売上・客数が合っていることを確認しました</label>''')
    d.rep("  .hint.warn{", "  .regchk{display:flex;gap:10px;align-items:flex-start;margin-top:14px;padding:12px;border:1.5px solid var(--line);border-radius:12px;font-size:14px;font-weight:700;line-height:1.5}\n"
          "  .regchk input{width:22px;height:22px;flex:0 0 22px;margin-top:1px}\n  .hint.warn{")
    d.rep("""function check(){
  const left=SQ&&SQ.date===R.date?unassigned().length:0;""", f"""function check(){{
  if(!R.regChecked){{toast('「営業おわり」の画面で、{reg_name}の精算画面と見比べたチェックを入れてください');go('end');return false}}
  const left=SQ&&SQ.date===R.date?unassigned().length:0;""")
    d.rep("""$('cumBase').addEventListener('input',""", """$('regChk').addEventListener('change',()=>{R.regChecked=$('regChk').checked;save()});
// 売上・客数を書き換えたら、もう一度見比べてもらう
['sales','cum'].forEach(f=>$(f).addEventListener('input',()=>{if(R.regChecked){R.regChecked=false;$('regChk').checked=false;save()}}));
$('cumBase').addEventListener('input',""")
    d.rep("function renderSales(){", "function renderSales(){\n  $('regChk').checked=!!R.regChecked;")
    d.rep("`Squareの${+R.date.slice(5,7)}/1〜", "`"+reg_name+"の${+R.date.slice(5,7)}/1〜")
    # 設定：Squareの説明を外す（合言葉はスマホ同期にだけ使う）
    d.rep("<h2>Square連携・スマホ同期</h2>", "<h2>スマホ同期</h2>")
    d.rep("""<div class="hint">入れると、本日売上と会計ごとの注文がSquareから自動で入ります。<br>スマホでも""", """<div class="hint">スマホでも""")
    # サーバーの同期は、店ごとの保存場所に
    d.rep("var SYNC_API='https://task-app-nine-liard.vercel.app/api/nippo_sync';",
          f"var SYNC_API='https://task-app-nine-liard.vercel.app/api/nippo_sync',SYNC_STORE='{sync_store}'; // 今の店（鰻）と別の場所に保存する")
    d.rep("body:JSON.stringify(body)});\n  const j=await res.json().catch(()=>({}));",
          "body:JSON.stringify(Object.assign({store:SYNC_STORE},body))});\n  const j=await res.json().catch(()=>({}));")
    # LINE：その店の勤怠Botがあれば、そのBotからその店のスタッフのグループに投稿する。
    # 無ければ共有メニュー（今の店の勤怠Botは、今の店のグループに投稿してしまうので使わない）
    if bot_url:
        d.rep("const SEND_API='https://line-kintai-vercel.vercel.app/api/nippo_post';",
              f"const SEND_API='{bot_url}/api/nippo_post'; // この店の勤怠Bot（この店のスタッフのグループに投稿する）")
    else:
        d.rep("  if(!key){shareSend(t);return}",
              "  shareSend(t);return; // この店では勤怠Botを使わない（今の店のグループに投稿されるため）。共有メニュー・コピーで送る\n  if(!key){shareSend(t);return}")


def make_air(src):
    d = Doc(src)
    common(d, 'nippoair', 'air', 'ハンバーグ日和', 'Airレジ', bot_url='https://hamburg-biyori-bot.vercel.app')
    # 会計と売上は、「Airレジ更新」を押すと、サーバー（/api/nippo_air_sales）がAirレジの管理画面（取引履歴）から取ってくる。
    # （公式の「データ連携API」の審査が通ったら、そちらに切り替える）。規約への配慮で、押したときだけ読みに行く
    d.rep("const API='https://task-app-nine-liard.vercel.app/api/nippo_sales';",
          "const API='https://task-app-nine-liard.vercel.app/api/nippo_air_sales'; // Airレジの取引履歴から取る")
    d.rep('<button class="link" id="btnSq">Square更新</button>', '<button class="link" id="btnSq">Airレジ更新</button>')
    d.rep("sqBusy=false;$('btnSq').textContent='Square更新';", "sqBusy=false;$('btnSq').textContent='Airレジ更新';")
    d.rep("toast('Squareから更新しました')", "toast('Airレジから更新しました')")
    d.rep("async function fetchSquare(manual){",
          "// 読んだ会計は日付ごとに端末に残す（開き直しても一覧が消えないように。1週間分）\n"
          "const airStore=()=>ls.get('nippoair_reg',{});\n"
          "function airSave(date,sq){const a=airStore();a[date]=sq;Object.keys(a).sort().slice(0,-7).forEach(k=>delete a[k]);ls.set('nippoair_reg',a)}\n"
          "async function fetchSquare(manual){\n  if(!manual){const st=airStore()[R.date];if(st&&(!SQ||SQ.date!==R.date)){SQ=st;renderSqBox();renderSales()}return} // 自動では読みに行かない")
    d.rep("SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),date:R.date};",
          "SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),date:R.date};airSave(R.date,SQ);")
    d.rep("  fetchSquare(true);\n});", "  fetchSquare(false); // 日付を変えただけでは読みに行かない\n});")
    d.rep("}catch(e){sqErr=e.message||'通信エラー';if(manual)toast('Squareを読めませんでした：'+sqErr)}",
          "}catch(e){sqErr=e.message||'通信エラー';if(manual)toast('Airレジを読めませんでした：'+sqErr)}")
    d.rep("Squareの会計がここに並びます", "Airレジの会計がここに並びます")
    d.rep("⚠️ Squareを読めませんでした（", "⚠️ Airレジを読めませんでした（")
    d.rep("。合言葉を確認してください。会計なしでも記録はできます", "。会計なしでも記録はできます（売上は「営業おわり」で手入力できます）")
    d.rep("'Squareを読み込み中…'", "'まだ読み込んでいません。右上の「Airレジ更新」を押すと、Airレジの会計がここに並びます'")
    d.rep("<br>Squareと結びつけない", "<br>Airレジと結びつけない")
    d.rep("（Square ${SQ.orders.length}件・${SQ.at}更新）", "（Airレジ ${SQ.orders.length}件・${SQ.at}更新）", 2)
    d.rep("h.textContent=`Squareから自動（${SQ.at}更新・会計${SQ.count}件）`;", "h.textContent=`Airレジから自動（${SQ.at}更新・会計${SQ.count}件）`;")
    d.rep("h.textContent=ls.get('nippoair_sqkey','')?'':'設定で合言葉を入れるとSquareから自動で入ります';",
          "h.textContent=ls.get('nippoair_sqkey','')?'':'設定で合言葉を入れるとAirレジから自動で入ります';")
    d.rep('<h2>実績<span class="sub">最後の確認用。売上はSquareから自動で入ります</span></h2>',
          '<h2>実績<span class="sub">最後の確認用。売上はAirレジから自動で入ります</span></h2>')
    d.rep("<h2>スマホ同期</h2>", "<h2>Airレジ連携・スマホ同期</h2>")
    d.rep('<div class="hint">スマホでも', '<div class="hint">入れると、会計と本日売上がAirレジ（取引履歴）から入ります（「Airレジ更新」を押したとき）。<br>スマホでも')
    # 来店経緯のボタン：この店の過去の日報（LINE、2026/10〜11）に書かれた来店経緯を数えて、多かった順。
    # 看板113組・グーグル27・ご近所/近くで働く方15・インフルエンサー10・通りすがり9・BA7・インスタ5・スレッズ3・チラシ3・紹介2
    # （「聞けなかった」は最後に自動で付く）
    d.rep("const SRC_BASE=['リピーター','インスタ','スレッズ','X','看板','グーグル','チラシ','紹介','インフルエンサー','出前','声かけ','通りがかり'];",
          "const SRC_BASE=['看板','グーグル','リピーター','インフルエンサー','通りすがり','BA','インスタ','スレッズ','チラシ','紹介'];")  # ご近所はオーナーの判断で外した（2026-11-29）
    # 申し送りのよく使う言葉：この店の過去の日報に多かった話題（炊飯・お断り・Uber・売り切れ・満席・インフルエンサー・人通り・雨）
    i0 = d.s.index('const KW_HAND=[')
    i1 = d.s.index('];', i0) + 2
    d.s = d.s[:i0] + """const KW_HAND=[
  ['人通り多い','人通りが多かったです。'],['人通り少ない','人通りが少なかったです。'],['雨','雨で人通りが少なかったです。'],
  ['12:30〜13:00に集中','12:30〜13:00頃に来店が集中しました。'],['途切れず来店','開店から途切れることなくご来店いただきました。'],
  ['満席','満席の時間帯がありました。'],['お断りあり','◯組お断りしました。'],['綺麗に売り切れ','お断りなく綺麗に売り切れました。'],
  ['400gが売り切れ','400gが売り切れました。'],['ご飯が足りない','ご飯が足りなくなりました。'],['ご飯の追い炊き','ご飯の追い炊きが必要でした。'],
  ['Uberの注文','Uberの注文がありました。'],['お弁当の問い合わせ','お弁当の問い合わせがありました。'],['インフルエンサー来店','インフルエンサーの方がご来店されました。'],
  ['インバウンド来店','インバウンドのお客様がご来店されました。'],['オペレーションの課題','オペレーションで課題がありました：'],['備品切れ','◯◯がもうないです。'],
];""" + d.s[i1:]
    # スタッフの名前（勤怠記録アプリに登録されている人。同期でも配る）
    d.rep("const NAMES_DEFAULT=['江夏','工藤','上原','都丸'];",
          "const NAMES_DEFAULT=['江夏','河場','山下（慎）','ユリア','荻野','石川','千葉','氏原','山下（司）','西森'];")
    d.rep("（鰻と米は今までどおり在庫日報へ）", "")
    d.rep('placeholder="例：鰻のタレ"', 'placeholder="例：デミグラスソース"')
    # 端末に元の店（鰻）の名前が保存されていたら、一度だけこの店のスタッフに入れ替える
    d.rep("(()=>{const q=ls.get('nippoair_names',null);if(q&&q.includes('向井')){",
          "(()=>{const q=ls.get('nippoair_names',null);if(q&&!ls.get('nippoair_names_fixed',false)&&q.some(n=>['工藤','上原','都丸','向井'].includes(n))){ls.set('nippoair_names',NAMES_DEFAULT)}ls.set('nippoair_names_fixed',true)})();\n"
          "(()=>{const q=ls.get('nippoair_names',null);if(q&&q.includes('向井')){")
    # 「どんなお客さん」「反応」のよく使う言葉：この店の過去の日報の書き方から
    i0 = d.s.index('const KW_REACT=[')
    i1 = d.s.index('];', i0) + 2
    d.s = d.s[:i0] + """const KW_REACT=[
  ['美味しかった','「美味しかった」とのお声。'],['中が柔らかい','「中が柔らかい」とのお声。'],['提供が早い','「ハンバーグが早く出てくる」とのお声。'],
  ['コンソメが美味しい','「コンソメスープが美味しい」とのお声。'],['満足','満足していただきました。'],['完食','完食していただきました。'],
  ['また来ます','「また来ます」とのお言葉。'],['口コミを書いてくれた','口コミを書いていただきました。'],['ストーリー投稿','ストーリーでメンションしていただきました。'],
  ['400gを注文','400gを注文されました。'],['250gを注文','250gを注文されました。'],['お弁当を聞かれた','お弁当について聞かれました。'],
  ['少し残された','少し残されていました。'],['ご飯を残された','ご飯を残されていました。'],
  ['ボリュームのご意見','ご意見：価格に対してボリュームが少ない。'],['焼き加減のご意見','ご意見：焼き加減について。'],['英語でご案内','英語メニューでご案内しました。'],
];""" + d.s[i1:]
    d.rep("const KW_WHO=['出張の方','観光の方','近隣の会社','近所にお住まい','仕事で神田に来られる方','サラリーマン','カップル','ご夫婦','家族連れ','鰻好きの方','インバウンド','海外の方','久しぶりのご来店','以前から気になっていた'];",
          "const KW_WHO=['近くで働いている方','ご近所の方','サラリーマン','OL','女性1名','男性1名','女性同士','カップル','ご家族','お子様連れ','年配の方','若い女性','インバウンド','インフルエンサー','看板を見て','久しぶりのご来店'];")
    # ハンバーグの店のメニュー（Airレジに登録してあるメニューから決めたもの）。注文の名前でボタンに振り分ける
    d.rep("const MENU=['特上','上','並','おにぎり','混ぜご飯'];", "const MENU=['150g','250g','400g','弁当','ドリンク'];")
    d.rep("""    if(n.includes('おにぎり'))k='おにぎり';
    else if(n.includes('混ぜ'))k='混ぜご飯';
    else if(n.includes('重'))k=n.includes('特')?'特上':n.includes('並')?'並':'上';""",
          """    if(n.includes('弁当'))k='弁当';
    else if(/150\\s*g/i.test(n))k='150g';
    else if(/250\\s*g/i.test(n))k='250g';
    else if(/400\\s*g/i.test(n))k='400g';
    else if(/コーヒー|珈琲|ジンジャー|コーラ|ジュース|ビール|ワイン|ドリンク|ティー|茶/.test(n))k='ドリンク';""")
    # ---- 日報の形：この店のLINEの日報（売上・現金・Uber・組数/客数・お弁当・来店経路・流れ・課題）をもとに ----
    # 締めの画面：「営業の流れ」と「気づき・課題」を分け、現金・デリバリー（Uber・ロケットナウ）・お子様を入れる。話せた方は使わない
    d.rep('<div class="card"><h2>申し送り事項</h2><textarea id="handover" placeholder="キーボードのマイク🎤で話して入力もできます"></textarea><div id="handKw"></div></div>',
          '<div class="card"><h2>営業の流れ<span class="sub">時間帯の混み具合・人通りなど</span></h2><textarea id="flow" placeholder="例：オープン直後から13時半頃まで途切れず来店。12時頃ほぼ満席。"></textarea></div>\n'
          '  <div class="card"><h2>気づき・課題</h2><textarea id="handover" placeholder="キーボードのマイク🎤で話して入力もできます"></textarea><div id="handKw"></div></div>')
    d.rep("""      <div><label class="t">話せた方</label><div class="step" data-num="talked"></div></div>
      <div><label class="t">口コミ依頼できた人数</label><div class="step" data-num="review"></div></div>""",
          """      <div><label class="t">口コミ依頼できた人数</label><div class="step" data-num="review"></div></div>""")
    d.rep('<div class="stat"><span>客数（自動）</span><span class="big" id="guestTotal">0人</span></div>',
          '<div class="row" style="margin-top:10px">\n'
          '      <div><label class="t">うち現金（円）</label><input type="number" inputmode="numeric" id="cash"><div class="hint">Airレジのレシートから自動</div></div>\n'
          '      <div><label class="t">お子様（人）</label><div class="step" data-num="kids"></div></div>\n'
          '    </div>\n'
          '    <div class="stat"><span>客数（自動）</span><span class="big" id="guestTotal">0人</span></div>')
    # デリバリー売上は手で入れるので、申し送り・実績の画面の一番上に目立つ枠で置く。空のまま送ろうとしたら確認する
    d.rep('<button class="sumline" id="btnBackForm">‹ 会計の記録に戻る</button>',
          '<button class="sumline" id="btnBackForm">‹ 会計の記録に戻る</button>\n'
          '  <div class="card deliv"><h2>🛵 デリバリー売上<span class="sub">手で入力（自動では入りません）</span></h2>\n'
          '    <div class="row">\n'
          '      <div><label class="t">Uber（円）</label><input type="number" inputmode="numeric" id="uber" placeholder="なければ 0"></div>\n'
          '      <div><label class="t">ロケットナウ（円）</label><input type="number" inputmode="numeric" id="rocket" placeholder="なければ 0"></div>\n'
          '    </div><div class="hint">それぞれのアプリの管理画面で、今日の売上を見て入れてください。日報には「別途」として載ります</div></div>')
    d.rep("  .chip.add{", "  .card.deliv{border:2px solid #f59e0b;background:#fffbeb}\n  .chip.add{")
    d.rep("  const left=SQ&&SQ.date===R.date?unassigned().length:0;",
          "  if(String(R.uber||'').trim()===''||String(R.rocket||'').trim()===''){\n"
          "    if(!confirm('Uber・ロケットナウの売上がまだ入っていません。0円として進めますか？\\n（入れる場合は「キャンセル」→ 一番上の「デリバリー売上」に入力）')){go('end');scrollTo({top:0,behavior:'smooth'});return false}}\n"
          "  const left=SQ&&SQ.date===R.date?unassigned().length:0;")
    d.rep("const TEXT=['date','who','sales','cum','handover','inbound'];", "const TEXT=['date','who','sales','cum','handover','inbound','flow','cash','uber','rocket'];")
    # 現金はAirレジのレシートから（「Airレジ更新」を押したとき）
    d.rep("SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),date:R.date};airSave(R.date,SQ);",
          "SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),date:R.date};airSave(R.date,SQ);"
          "if(j.cash!=null){R.cash=String(j.cash);$('cash').value=R.cash}")
    # 日報の文面
    i0 = d.s.index('function reportText(){')
    i1 = d.s.index('\n}\n', i0) + 3
    d.s = d.s[:i0] + open(os.path.join(ROOT, 'tools', 'nippo_air_report.js'), encoding='utf-8').read().rstrip() + '\n' + d.s[i1:]
    # 「どんなお客さん」から、性別・年代のボタンで入れられる言葉は外す
    d.rep("'近くで働いている方','ご近所の方','サラリーマン','OL','女性1名','男性1名','女性同士','カップル','ご家族','お子様連れ','年配の方','若い女性','インバウンド','インフルエンサー','看板を見て','久しぶりのご来店'",
          "'近くで働いている方','ご近所の方','サラリーマン','OL','カップル','ご家族','お子様連れ','インバウンド','インフルエンサー','看板を見て','久しぶりのご来店'")
    d.rep('placeholder="今回のお客さんを書く（例：名古屋からの出張の方々）"', 'placeholder="今回のお客さんを書く（例：近くの会社にお勤めの方々）"')
    d.s = d.s.replace("placeholder='例：名古屋からの出張の方々'", "placeholder='例：近くの会社にお勤めの方々'")
    # 文字の欄ぜんぶに🎤（音声入力）を付ける
    d.rep("  .free{margin-top:8px}", "  .free{margin-top:8px}\n"
          "  .mic-wrap{position:relative}.mic-wrap>textarea,.mic-wrap>input{padding-right:52px}\n"
          "  .mic-btn{position:absolute;right:6px;bottom:6px;width:40px;height:40px;border-radius:50%;border:1.5px solid var(--line);background:#fff;font-size:19px;line-height:1}\n"
          "  .mic-btn.on{background:#fee2e2;border-color:#ef4444;animation:micp 1s infinite}@keyframes micp{50%{transform:scale(1.08)}}\n"
          "  .mic-live{display:none;margin-top:4px;padding:6px 8px;border-radius:8px;background:#fef2f2;font-size:13px;color:#7f1d1d;line-height:1.5}")
    d.rep("/* ---------- 画面描画 ---------- */", open(os.path.join(ROOT, 'tools', 'nippo_mic.js'), encoding='utf-8').read() + "\n/* ---------- 画面描画 ---------- */")
    # お子様ボタン：会計を記録するとき（とカードの編集）に、お子様の人数を押すたびに 0→1→2→3→0 で入れる。
    # 客数（大人）とは別に数え、日報の「お子様◯名」はこの合計＋締めの画面で足した分
    d.rep("let qN=1,qTake=false;", "let qN=1,qTake=false,qKids=0;")
    d.rep("const panelState=()=>({qN,qTake,", "const panelState=()=>({qN,qTake,qKids,")
    d.rep("function setPanel(x){qN=x.qN;qTake=x.qTake;", "function setPanel(x){qN=x.qN;qTake=x.qTake;qKids=+x.qKids||0;")
    d.rep("function resetPanel(){qN=1;qTake=false;", "function resetPanel(){qN=1;qTake=false;qKids=0;")
    # 記録パネル：「男性・女性」の並びの最後に「お子様」を置く（押した後も消えないよう、性別ボタンを描き直すたびに付け足す）
    d.rep("function toggleChips(el,list,sel,limit){", "function toggleChips(el,list,sel,limit,extra){")
    d.rep("toggleChips(el,list,sel,limit)};el.appendChild(b)});", "toggleChips(el,list,sel,limit,extra)};el.appendChild(b)});\n  if(extra)extra(el);")
    d.rep("toggleChips($('sexRow'),SEXES,qSex,()=>qN);",
          "toggleChips($('sexRow'),SEXES,qSex,()=>qN,el=>{const kb=document.createElement('button');kb.className='chip kid'+(qKids?' on':'');\n"
          "    kb.textContent=qKids?'👶お子様 '+qKids+'名':'👶お子様';kb.onclick=()=>{qKids=(qKids+1)%4;renderQuick()};el.appendChild(kb)});")
    d.rep('<div class="q-label">性別・年代（任意・人数分まで選べます）</div>', '<div class="q-label">性別・年代（任意）</div>')
    d.rep("  .chip.add{", "  .chip.kid{margin-left:14px;position:relative}.chip.kid::before{content:'';position:absolute;left:-9px;top:20%;bottom:20%;border-left:1px solid var(--line)}\n  .chip.add{")
    # カードの編集：性別の並びの最後にお子様
    d.rep("b.onclick=()=>{pickLimited(arr,t,+c.n||1);tog(el,list,arr);save()};el.appendChild(b)})};",
          "b.onclick=()=>{pickLimited(arr,t,+c.n||1);drawSA();save()};el.appendChild(b)})};")
    d.rep("tog(sr,SEXES,c.sex);tog(ar,AGES,c.age)};",
          "tog(sr,SEXES,c.sex);tog(ar,AGES,c.age);\n"
          "    const kb=document.createElement('button');kb.className='chip kid'+(c.kids?' on':'');kb.textContent=c.kids?'👶お子様 '+c.kids+'名':'👶お子様';\n"
          "    kb.onclick=()=>{c.kids=((+c.kids||0)+1)%4;drawSA();save()};sr.appendChild(kb)};")
    d.rep("n:qN,takeout:qTake,", "n:qN,takeout:qTake,kids:qKids,")
    d.rep("  if(!c.srcs)parts.push((+c.n||1)+'名');", "  if(!c.srcs)parts.push((+c.n||1)+'名');\n  if(+c.kids)parts.push('お子様'+c.kids+'名');")
    d.rep('<label class="t">お子様（人）</label>', '<label class="t">お子様（記録で入れていない分）</label>')

    d.rep("  ki.oninput=()=>{c.comment=ki.value;save()};k.appendChild(ki);", "  ki.oninput=()=>{c.comment=ki.value;save()};k.appendChild(ki);addMic(ki);")
    d.rep("  li.oninput=()=>{c.label=li.value;save()};l.appendChild(li);", "  li.oninput=()=>{c.label=li.value;save()};l.appendChild(li);addMic(li);")
    d.rep("load(allReports()[todayStr()]||blank());\ngo(R.started?'form':'start');",
          "['whoText','reactText','flow','handover','inbound'].forEach(id=>addMic($(id)));\nload(allReports()[todayStr()]||blank());\ngo(R.started?'form':'start');")
    # 記入者は勤怠（hamburg-biyori-bot の打刻）から：その日に出勤した人を自動で選ぶ。「勤怠から入れる」で入れ直せる
    d.rep('<div class="q-label" style="margin-top:18px">記入者（複数選べます）<button class="link" id="nameDel">名前を整理</button></div>',
          '<div class="q-label" style="margin-top:18px">記入者（複数選べます）<button class="link" id="kintaiBtn">勤怠から入れる</button><button class="link" id="nameDel">名前を整理</button></div>\n'
          '    <div class="hint" id="kintaiHint" style="margin:-4px 0 8px"></div>')
    d.rep("function renderStart(){renderNames();renderWeather();updBegin()}",
          """// 勤怠の打刻から、その日に出勤した人を記入者に入れる（名前のボタンは名字。「山下（慎）」のように括弧の字でも見分ける）
const KINTAI_STAFF_API='https://hamburg-biyori-bot.vercel.app/api/nippo_staff';
function matchName(full,chip){const f=String(full).replace(/[\\s　]/g,''),base=chip.replace(/[（(].*?[）)]/g,''),hint=(chip.match(/[（(](.*?)[）)]/)||[])[1]||'';
  return !!base&&f.startsWith(base)&&(!hint||f.slice(base.length).includes(hint))}
let kintaiAt='';
async function kintaiWriters(manual){
  const key=ls.get('nippoair_sqkey','');
  if(!key){if(manual)toast('設定で合言葉を入れると、勤怠から記入者を入れられます');return}
  try{
    const res=await fetch(KINTAI_STAFF_API,{method:'POST',headers:{'Content-Type':'application/json','X-App-Token':key},body:JSON.stringify({date:R.date})});
    const j=await res.json().catch(()=>({}));if(!res.ok||!j.ok)throw new Error(j.error||res.status);
    const names=getNames(),picked=[];(j.working||[]).forEach(full=>{const n=names.find(c=>matchName(full,c));if(n&&!picked.includes(n))picked.push(n)});
    kintaiAt=R.date;$('kintaiHint').textContent=(j.working||[]).length?`勤怠：${j.working.join('・')} が出勤`:'勤怠：まだ誰も出勤していません';
    if(picked.length&&(manual||!whosOf().length)){setWhos(picked);save();renderNames();updBegin();renderSummary();if(manual)toast('勤怠から記入者を入れました')}
    else if(manual&&!picked.length)toast('出勤している人が、名前のボタンに見つかりませんでした');
  }catch(e){if(manual)toast('勤怠を読めませんでした：'+(e.message||e))}
}
function renderStart(){renderNames();renderWeather();updBegin();if(kintaiAt!==R.date)kintaiWriters(false)}""")
    d.rep("$('nameDel').onclick=()=>{nameDel=!nameDel;renderNames()};", "$('nameDel').onclick=()=>{nameDel=!nameDel;renderNames()};\n$('kintaiBtn').onclick=()=>kintaiWriters(true);")
    # 名前の一覧が空になっていたら（名前を整理で全部消した、など）、この店のスタッフを出す
    d.rep("const getNames=()=>ls.get('nippoair_names',NAMES_DEFAULT);",
          "const getNames=()=>{const q=ls.get('nippoair_names',null);return Array.isArray(q)&&q.length?q:NAMES_DEFAULT};")
    # 勤怠で出勤しているのに名前のボタンが無い人は、ボタンを足してから選ぶ
    d.rep("const names=getNames(),picked=[];(j.working||[]).forEach(full=>{const n=names.find(c=>matchName(full,c));if(n&&!picked.includes(n))picked.push(n)});",
          "const names=getNames().slice(),picked=[];let added=false;(j.working||[]).forEach(full=>{let n=names.find(c=>matchName(full,c));"
          "if(!n){n=String(full).replace(/[\\s　]+/g,'');names.push(n);added=true}if(!picked.includes(n))picked.push(n)});if(added)ls.set('nippoair_names',names);")
    # 会計を選んだら、Airレジの人数を人数に入れる
    d.rep("  qOrd=ord;qOther=other.join('・');\n  if(qSqs.length){qTake=take;",
          "  qOrd=ord;qOther=other.join('・');\n"
          "  const g=qSqs.reduce((s,id)=>{const o=SQ&&SQ.orders.find(x=>x.id===id);return s+(o&&+o.guests||0)},0);if(g&&g!==qN){qN=g;fitMap(qSrcs,qN);setTimeout(renderQuick,0)} // Airレジの人数を入れる（一覧を描いている途中なので、描き直しは後で）\n"
          "  if(qSqs.length){qTake=take;")
    return d.s


# USENレジのCSV（伝票データ）を読む。列の名前は店の設定で違うことがあるので、よくある名前から探す
USEN_CSV_JS = r"""
/* ---------- USENレジのCSV（伝票データ）を読み込む ----------
   USENレジの管理画面「帳票管理」→「汎用検索」→ データ形式「売上データ(伝票)」→「CSV出力」したファイル。
   読み込んだ会計は、Squareの会計と同じ一覧に並び、押して記録できる。読み込み直しても二重にならない
   （伝票番号で見分ける）。列の名前は店の設定で違うことがあるので、よくある名前から探す。 */
const CSV_COLS={
  id:/伝票(番号|No|NO|ＮＯ|ID)|会計(番号|No|ID)|取引(番号|ID)|レシート(番号|No)|^伝票$/,
  date:/^(営業日|会計日|売上日|日付|伝票日付|精算日)$/,
  time:/会計(日時|時刻|時間)|精算(日時|時刻)|伝票(日時|時刻)|取引日時|^日時$|^時刻$|^時間$|退店|会計$/,
  total:/伝票合計|会計合計|合計金額|総合計|お会計|支払合計|売上合計|税込合計|^合計$/,
  amount:/^金額$|小計|売上金額|税込金額|商品金額|明細金額/,
  name:/商品名|メニュー名|品名|^メニュー$|^商品$/,
  qty:/^数量$|個数|^点数$/,
  table:/テーブル|卓/,
  guests:/客数|人数/,
  status:/取消|キャンセル|状態|区分/};
function csvDecode(buf){try{return new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){return new TextDecoder('shift_jis').decode(buf)}}
function csvRows(text){const rows=[];let row=[],cur='',q=false;text=text.replace(/^﻿/,'');
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){cur+='"';i++}else q=false}else cur+=c}
    else if(c==='"')q=true;else if(c===','){row.push(cur);cur=''}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cur);rows.push(row);row=[];cur=''}
    else cur+=c}
  if(cur||row.length){row.push(cur);rows.push(row)}
  return rows.map(r=>r.map(x=>x.trim())).filter(r=>r.some(Boolean))}
const csvNum=v=>{const n=Number(String(v||'').replace(/[¥￥,，円\s]/g,'').replace(/^\((.*)\)$/,'-$1'));return isNaN(n)?0:n};
function csvDate(v){const m=String(v||'').match(/(\d{4})[\/\-年.](\d{1,2})[\/\-月.](\d{1,2})/);return m?m[1]+'-'+String(m[2]).padStart(2,'0')+'-'+String(m[3]).padStart(2,'0'):''}
function csvTime(v){const m=String(v||'').match(/(\d{1,2}):(\d{2})/);return m?String(m[1]).padStart(2,'0')+':'+m[2]:''}
// CSVの文字列 → {date, total, orders:[{id,time,total,items,table,guests}], dates:[CSVに入っていた日付]}
function parseUsenCsv(text,want){
  const rows=csvRows(text);
  const hi=rows.findIndex(r=>r.filter(h=>Object.values(CSV_COLS).some(rx=>rx.test(h))).length>=2);
  if(hi<0)throw new Error('見出しの行（伝票番号・金額など）が見つかりません');
  const head=rows[hi],col={};
  Object.entries(CSV_COLS).forEach(([k,rx])=>{const i=head.findIndex(h=>rx.test(h));if(i>=0)col[k]=i});
  if(col.total==null&&col.amount==null)throw new Error('金額の列が見つかりません（見出し：'+head.join('、')+'）');
  const get=(r,k)=>col[k]==null?'':(r[col[k]]||'');
  const by=new Map(),dates=new Set();
  rows.slice(hi+1).forEach((r,ri)=>{
    if(/取消|キャンセル|返品|削除|VOID/i.test(get(r,'status')))return;
    const d=csvDate(get(r,'date'))||csvDate(get(r,'time'));if(d)dates.add(d);
    if(want&&d&&d!==want)return;
    const id=get(r,'id')||('row'+ri);
    if(!by.has(id))by.set(id,{id:'usen-'+id,time:'',total:0,_tot:null,items:[],table:'',guests:0});
    const o=by.get(id);
    o.time=o.time||csvTime(get(r,'time'));o.table=o.table||get(r,'table');
    if(col.guests!=null)o.guests=Math.max(o.guests,csvNum(get(r,'guests')));
    if(col.total!=null){const t=csvNum(get(r,'total'));if(t)o._tot=Math.max(o._tot||0,t)} // 伝票合計は明細の行ごとに同じ値が入るので、足さない
    else o.total+=csvNum(get(r,'amount'));
    const nm=get(r,'name');if(nm)o.items.push({name:nm,qty:col.qty!=null?(csvNum(get(r,'qty'))||1):1})});
  const orders=[...by.values()].map(o=>{if(o._tot!=null)o.total=o._tot;delete o._tot;return o}).filter(o=>o.total||o.items.length)
    .sort((a,b)=>(a.time||'').localeCompare(b.time||''));
  return {orders,total:orders.reduce((s,o)=>s+o.total,0),dates:[...dates].sort()}}
// 「売上管理」→「伝票明細」の画面を印刷→PDFで保存したもの（またはその画面の文字）から会計を拾う。
// 1件ごとに「伝票番号 … テーブル/T3 … 会計済 … 金額:¥4,100 … 人数:1 … 営業日:2026/11/23 … 退店:2026/11/23 14:30」と並んでいる
function parseUsenSlipText(text,want){
  const flat=String(text).replace(/\s+/g,' '),rx=/(?:^|[^\d])(20\d{5})\s?(\d{8})(?!\d)/g,hits=[];let m;
  while((m=rx.exec(flat)))hits.push({id:m[1]+m[2],at:m.index+m[0].length});
  const orders=[],dates=new Set(),seen=new Set();
  hits.forEach((h,i)=>{
    const seg=flat.slice(h.at,i+1<hits.length?hits[i+1].at:flat.length),tight=seg.replace(/\s+/g,'');
    const amt=tight.match(/金額:?[¥￥]?([\d,]+)/);if(!amt)return; // 金額のない番号（検索欄の日付など）は会計ではない
    if(seen.has(h.id))return;seen.add(h.id);
    if(/取消|キャンセル|返品|削除/.test(tight)&&!/会計済/.test(tight))return;
    const day=seg.match(/営\s*業\s*日\s*:?\s*(\d{4}\/\d{1,2}\/\d{1,2})/),out=seg.match(/退\s*店\s*:?\s*(\d{4}\/\d{1,2}\/\d{1,2})\s*(\d{1,2}:\d{2})/),
      inn=seg.match(/入\s*店\s*:?\s*(\d{4}\/\d{1,2}\/\d{1,2})\s*(\d{1,2}:\d{2})/);
    const d=csvDate(day?day[1]:out?out[1]:inn?inn[1]:'');if(d)dates.add(d);if(want&&d&&d!==want)return;
    const tb=tight.match(/(テーブル|カウンター|座敷|個室|テラス|テイクアウト|持ち帰り)[^\/]{0,6}\/([A-Za-z0-9０-９\-]+)/),ppl=tight.match(/人数:?(\d+)/);
    orders.push({id:'usen-'+h.id,time:csvTime(out?out[2]:inn?inn[2]:''),total:csvNum(amt[1]),items:[],table:tb?tb[2]:'',guests:ppl?+ppl[1]:0,
      takeout:!!(tb&&/テイクアウト|持ち帰り/.test(tb[1]))})});
  orders.sort((a,b)=>(a.time||'').localeCompare(b.time||''));
  return {orders,total:orders.reduce((s,o)=>s+o.total,0),dates:[...dates].sort()}}
// PDFの文字を取り出す（pdf.js を必要なときだけ読み込む）
async function pdfText(buf){
  if(!window.pdfjsLib)await new Promise((ok,ng)=>{const sc=document.createElement('script');sc.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';sc.onload=ok;sc.onerror=()=>ng(new Error('PDFを読む部品を読み込めませんでした（電波を確認してください）'));document.head.appendChild(sc)});
  pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const pdf=await pdfjsLib.getDocument({data:new Uint8Array(buf)}).promise,out=[];
  for(let i=1;i<=pdf.numPages;i++){const c=await (await pdf.getPage(i)).getTextContent();out.push(c.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join(''))}
  return out.join('\n')}
// 読み込んだ会計は日付ごとに端末に残す（開き直しても一覧が消えないように。1週間分）
const csvStore=()=>ls.get('nippousen_csv',{});
function csvSave(date,sq){const a=csvStore();a[date]=sq;Object.keys(a).sort().slice(0,-7).forEach(k=>delete a[k]);ls.set('nippousen_csv',a)}
async function importCsv(file){
  try{
    const buf=await file.arrayBuffer(),head=new Uint8Array(buf.slice(0,4)),sig=String.fromCharCode(...head);
    // CSV以外を選んだときは、何のファイルか教える（iPadではCSV以外も選べるようにしてある）
    if(sig.startsWith('PK')){toast(`「${file.name}」はExcelのファイルです。CSVか、伝票明細を印刷→PDFで保存したものを選んでください`);return}
    let p;
    if(sig==='%PDF'){toast('PDFを読み込んでいます…');p=parseUsenSlipText(await pdfText(buf),R.date);if(!p.orders.length&&!p.dates.length)throw new Error('PDFの中に伝票（伝票番号と金額）が見つかりません。「売上管理」→「伝票明細」の一覧を印刷→PDFで保存したものを選んでください')}
    else{const text=csvDecode(buf);try{p=parseUsenCsv(text,R.date)}catch(e){p=parseUsenSlipText(text,R.date);if(!p.orders.length&&!p.dates.length)throw e}}
    if(!p.orders.length){
      const other=p.dates.filter(d=>d!==R.date);
      if(other.length){toast(`このCSVは ${other.map(d=>+d.slice(5,7)+'/'+(+d.slice(8,10))).join('・')} の分です（${+R.date.slice(5,7)}/${+R.date.slice(8,10)}の会計は入っていません）`);return}
      toast('会計が見つかりませんでした');return}
    SQ={total:p.total,count:p.orders.length,orders:p.orders,at:new Date().toTimeString().slice(0,5),date:R.date};csvSave(R.date,SQ);
    R.sales=String(p.total);$('sales').value=R.sales;autoCum();save(true);
    qAuto=true;renderSqBox();renderSales();toast(`読み込みました：会計${p.orders.length}件・${yen(p.total)}`);
  }catch(e){toast('CSVを読めませんでした：'+(e.message||e))}
}
"""


def make_usen(src):
    d = Doc(src)
    common(d, 'nippousen', 'usen', '六本木', 'USENレジ')
    # 会計と売上は、「USEN更新」を押すと、サーバー（/api/nippo_usen_sales）がUSENレジの「伝票明細」から取ってくる。
    # つながらないときの予備として、伝票明細のPDF・汎用検索のCSVも読み込める
    d.rep("const API='https://task-app-nine-liard.vercel.app/api/nippo_sales';",
          "const API='https://task-app-nine-liard.vercel.app/api/nippo_usen_sales'; // USENレジの伝票明細から取る")
    d.rep('<button class="link" id="btnSq">Square更新</button>',
          '<button class="link" id="btnSq">USEN更新</button><button class="link" id="btnCsv">読込</button><input type="file" id="csvFile" style="display:none">')
    d.rep("sqBusy=false;$('btnSq').textContent='Square更新';", "sqBusy=false;$('btnSq').textContent='USEN更新';")
    d.rep("toast('Squareから更新しました')", "toast('USENレジから更新しました')")
    # 規約への配慮で、自動では読みに行かない（「USEN更新」を押したときだけ）。読んだ一覧は端末に残して、開き直しても出す
    d.rep("async function fetchSquare(manual){",
          "async function fetchSquare(manual){\n  if(!manual){const st=csvStore()[R.date];if(st&&(!SQ||SQ.date!==R.date)){SQ=st;renderSqBox();renderSales()}return} // 自動では読みに行かない")
    d.rep("SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),date:R.date};",
          "SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),date:R.date};csvSave(R.date,SQ);")
    d.rep("  fetchSquare(true);\n});", "  fetchSquare(false); // 日付を変えただけでは読みに行かない\n});")
    d.rep("}catch(e){sqErr=e.message||'通信エラー';if(manual)toast('Squareを読めませんでした：'+sqErr)}",
          "}catch(e){sqErr=e.message||'通信エラー';if(manual)toast('USENレジを読めませんでした：'+sqErr);"
          "if(!SQ||SQ.date!==R.date){const st=csvStore()[R.date];if(st)SQ=st}} // つながらないときは、読み込んだPDF・CSVの会計を出す")
    d.rep("Squareの会計がここに並びます", "USENレジの会計がここに並びます")
    d.rep("⚠️ Squareを読めませんでした（", "⚠️ USENレジを読めませんでした（")
    d.rep("。合言葉を確認してください。会計なしでも記録はできます", "。右上の「読込」で伝票明細のPDF・CSVを読み込むこともできます。会計なしでも記録はできます")
    d.rep("'Squareを読み込み中…'", "'まだ読み込んでいません。右上の「USEN更新」を押すと、USENレジの会計がここに並びます'")
    d.rep("<br>Squareと結びつけない", "<br>USENレジと結びつけない")
    d.rep("（Square ${SQ.orders.length}件・${SQ.at}更新）", "（USENレジ ${SQ.orders.length}件・${SQ.at}更新）", 2)
    d.rep("h.textContent=`Squareから自動（${SQ.at}更新・会計${SQ.count}件）`;", "h.textContent=`USENレジから自動（${SQ.at}更新・会計${SQ.count}件）`;")
    d.rep("h.textContent=ls.get('nippousen_sqkey','')?'':'設定で合言葉を入れるとSquareから自動で入ります';",
          "h.textContent=ls.get('nippousen_sqkey','')?'':'設定で合言葉を入れるとUSENレジから自動で入ります';")
    d.rep('<h2>実績<span class="sub">最後の確認用。売上はSquareから自動で入ります</span></h2>',
          '<h2>実績<span class="sub">最後の確認用。売上はUSENレジから自動で入ります</span></h2>')
    d.rep("<h2>スマホ同期</h2>", "<h2>USENレジ連携・スマホ同期</h2>")
    d.rep('<div class="hint">スマホでも', '<div class="hint">入れると、会計と本日売上がUSENレジ（伝票明細）から自動で入ります。<br>スマホでも')
    # 会計の一覧にテーブル番号も出す。会計を選んだら、USENレジの人数を人数に入れる
    d.rep("b.innerHTML=`<b>${esc(o.time)}</b> ${yen(o.total)}",
          "b.innerHTML=`<b>${esc(o.time)}</b>${o.table?' '+esc(o.table):''} ${yen(o.total)}")
    d.rep("  qOrd=ord;qOther=other.join('・');\n  if(qSqs.length){qTake=take;",
          "  qOrd=ord;qOther=other.join('・');\n"
          "  const g=qSqs.reduce((s,id)=>{const o=SQ&&SQ.orders.find(x=>x.id===id);return s+(o&&+o.guests||0)},0);if(g&&g!==qN){qN=g;fitMap(qSrcs,qN);setTimeout(renderQuick,0)} // USENレジの人数を入れる（一覧を描いている途中なので、描き直しは後で）\n"
          "  if(qSqs.length){qTake=take;")
    d.rep("$('btnSq').onclick=()=>fetchSquare(true);",
          "$('btnSq').onclick=()=>fetchSquare(true);\n$('btnCsv').onclick=()=>$('csvFile').click();\n"
          "$('csvFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)importCsv(f)};")
    # 六本木のメニュー（USENレジの伝票 2026/11/26〜27 にあった名前）：「うな重)特上」「ひつまぶし)並」「6600円コース」。
    # うな重・ひつまぶしは特上・上・並ごとにボタン。「特特上」「国産鰻重」「蒲焼き・白焼き」・一品・ドリンクは「他」として表示だけ
    d.rep("const MENU=['特上','上','並','おにぎり','混ぜご飯'];",
          "const MENU=['うな重特上','うな重上','うな重並','ひつまぶし特上','ひつまぶし上','ひつまぶし並','コース'];")
    d.rep("""    if(n.includes('おにぎり'))k='おにぎり';
    else if(n.includes('混ぜ'))k='混ぜご飯';
    else if(n.includes('重'))k=n.includes('特')?'特上':n.includes('並')?'並':'上';""",
          """    const g=/\\)\\s*(特上|上|並)\\s*$/.exec(n); // 「うな重)特上」の ) のあとが等級
    if(/コース/.test(n))k='コース';
    else if(g&&/^うな重/.test(n))k='うな重'+g[1];
    else if(g&&/^ひつまぶし/.test(n))k='ひつまぶし'+g[1];""")
    d.rep("// Squareの品名 → 特上/上/並（鰻重だけ数える。それ以外は「他」として表示だけ）",
          "// USENレジの品名 → うな重・ひつまぶしの特上/上/並、コース（それ以外は「他」として表示だけ）")
    d.rep("'仕事で神田に来られる方'", "'仕事で六本木に来られる方'")
    # 一番上の1行（組数・人数・売上・客単価）は共通。六本木は昼・夜に分け（16時から夜）、現金は出さない
    d.rep("const NIGHT_FROM=null,SHOW_CASH=true;", "const NIGHT_FROM='16:00',SHOW_CASH=false;")
    # 営業時間中は、アプリを開いている間、30分ごとに自動でUSENレジを読む（オーナーの判断で。表示されていないときは読まない）
    d.rep("""async function fetchSquare(manual){
  if(!manual){""", """const AUTO_HOURS=[['11:00','15:00'],['17:00','21:00']],AUTO_MIN=30; // 六本木の営業時間（昼・夜）の間だけ、30分ごとに自動で読む
async function fetchSquare(manual,auto){
  if(!manual&&!auto){""")
    d.rep("SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),date:R.date};csvSave(R.date,SQ);",
          "SQ={total:j.total,count:j.count,month:j.month_total,orders:j.orders||[],at:new Date().toTimeString().slice(0,5),ts:Date.now(),date:R.date};csvSave(R.date,SQ);")
    d.rep("$('btnSq').onclick=()=>fetchSquare(true);", """$('btnSq').onclick=()=>fetchSquare(true);
// 自動の読み取り：今日の日報を開いていて、画面が表示されていて、営業時間中で、前に読んでから30分たったとき
let autoFail=0;
function autoCheck(){
  if(document.visibilityState!=='visible'||R.date!==todayStr()||!ls.get('nippousen_sqkey','')||sqBusy)return;
  const now=new Date().toTimeString().slice(0,5);if(!AUTO_HOURS.some(([a,b])=>now>=a&&now<b))return;
  const last=SQ&&SQ.date===R.date?(SQ.ts||0):0;
  if(Date.now()-Math.max(last,autoFail)<AUTO_MIN*60000)return;
  autoFail=Date.now(); // 失敗しても30分は待つ
  fetchSquare(false,true);
}
setInterval(autoCheck,60000);
document.addEventListener('visibilitychange',autoCheck);
setTimeout(autoCheck,3000);""")
    # ---- 屋台うなぎ（元の店）の言葉を外す ----
    # スタッフ：元の店の人は出さない（端末やスマホ同期に残っていても外す）。江夏さんは六本木でも記入している
    d.rep("const NAMES_DEFAULT=['江夏','工藤','上原','都丸'];", "const NAMES_DEFAULT=['江夏'];\nconst OLD_STORE_NAMES=['工藤','上原','都丸','向井']; // 屋台うなぎのスタッフ")
    d.rep("// 以前に保存した一覧に「向井」が残っていたら「上原」に入れ替える\n(()=>{const q=ls.get('nippousen_names',null);if(q&&q.includes('向井')){ls.set('nippousen_names',q.map(n=>n==='向井'?'上原':n).filter((n,i,a)=>a.indexOf(n)===i))}})();\n", "")
    d.rep("const getNames=()=>ls.get('nippousen_names',NAMES_DEFAULT);", "const getNames=()=>ls.get('nippousen_names',NAMES_DEFAULT).filter(n=>!OLD_STORE_NAMES.includes(n));")
    # お客さんの反応・申し送りの言葉：屋台うなぎの日報から拾った言葉（安さ・おにぎり・吉野家・11時台など）を外し、どの鰻の店でも使う言葉だけに
    i0 = d.s.index('// よく使う言葉（2026年5〜10月の日報116件から多かった表現を拾ったもの）。[ボタン名, 入る文]')
    i1 = d.s.index('];', d.s.index('const KW_REACT=[', i0)) + 2
    d.s = d.s[:i0] + """// よく使う言葉。[ボタン名, 入る文]（六本木の過去の日報が届いたら、そこから選び直す）
const KW_REACT=[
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
    d.rep('placeholder="今回のお客さんを書く（例：名古屋からの出張の方々）"', 'placeholder="今回のお客さんを書く（例：近くの会社にお勤めの方々）"')
    d.rep("placeholder='例：名古屋からの出張の方々'", "placeholder='例：近くの会社にお勤めの方々'")
    d.rep("（鰻と米は今までどおり在庫日報へ）", "")
    d.rep("/* ---------- 画面描画 ---------- */", USEN_CSV_JS + "\n/* ---------- 画面描画 ---------- */")
    return d.s


def main():
    src = open(os.path.join(ROOT, 'nippo.html'), encoding='utf-8').read()
    for name, fn in (('nippo-air.html', make_air), ('nippo-usen.html', make_usen)):
        out = fn(src)
        with open(os.path.join(ROOT, name), 'w', encoding='utf-8') as f:
            f.write(out)
        print('wrote', name)


if __name__ == '__main__':
    main()
