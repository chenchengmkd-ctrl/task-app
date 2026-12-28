"""日報アプリ：伝票に残した「ひとことメモ」から、記録の項目を読み取る。

スタッフがお客さんの帰られた直後に残したメモ（声で入れた文など）から、
「新規かリピーターか・知ったきっかけ・予約・国・年代・どんなお客さん・どなたと・どんな集まり・何回目・どのくらいぶり」を取り出す。
選べる言葉（お店ごとの一覧）はアプリから届く。メモに書いてあることだけを入れ、書いていない項目は空のまま返す。
アプリ側では、入れた項目を画面に出して、人が直せるようにする（そのまま記録はしない）。
"""
import json
import re

from . import gemini_client

MAX_LEN = 600
MAX_OPTS = 40

SYSTEM = """あなたは飲食店の日報アプリの入力を手伝う係です。スタッフが、お客様が帰られた直後に残した短いメモ（声で入れた文のこともある）を読み、記録の項目に分けます。

出力は次のキーを持つJSONオブジェクト1つだけ（説明やコードブロックは付けない）：
{"first":"", "src":"", "rsv":"", "rsvName":"", "country":"", "ages":[], "who":[], "whoText":"", "with":"", "purpose":"", "repN":0, "repGap":"", "react":""}

各キーの意味：
- first：初めての来店なら "new"、2回目以上（リピーター・常連・「また来た」「○回目」「○ぶり」など）なら "rep"。メモから分からなければ ""。
- src：お店を知ったきっかけ。「選べる言葉」の src の中から1つ。お客様がそれで店を知った・それを見て来た、とメモに書いてあるときだけ。
  （「Googleの口コミをお願いした」「名刺を渡した」のように、スタッフがしたことは、きっかけではない。そのときは ""）
- rsv：予約して来られたとメモにあるとき、「選べる言葉」の rsv の中から1つ（どこからの予約か分からなければ "予約"）。予約と書いていなければ ""。
- rsvName：予約のお名前がメモにあれば、その名前（「様」「さん」は付けない）。なければ ""。
- country：海外からのお客様で、国がメモにあるとき、「選べる言葉」の country の中から1つ。一覧にない国は、メモの書き方のまま。日本のお客様・書いていないときは ""。
- ages：年代がメモにあるとき、「選べる言葉」の age の中から（いくつでも）。
- who：どんなお客様か。「選べる言葉」の who の中で、メモの内容に当てはまるものだけ（いくつでも）。
- whoText：どんなお客様かのうち、who の一覧に当てはまらないこと（例：「5丁目在住」「近くのホテルに宿泊」「会社が月島」）。短く、メモの言葉のまま。なければ ""。
- with：どなたと一緒か。「選べる言葉」の with の中から1つ。書いていなければ ""。
- purpose：どんな集まりか。「選べる言葉」の purpose の中から1つ。書いていなければ ""。
- repN：何回目の来店か、メモに数字があるとき、その数（2以上）。なければ 0。
- repGap：どのくらいぶりの来店か、メモにあるとき、短い言葉で（例：「1か月ぶり」「半年ぶり」「久しぶり」）。なければ ""。
- react：上のどの項目にも入れなかった残りの内容（お客様の言葉・様子・スタッフがしたこと など）。言葉は変えず、メモのまま。何も残らなければ ""。

きまり：
- メモに書いてあることだけを入れる。推測で埋めない。迷ったら空（""・[]・0）にする。
- 「選べる言葉」から選ぶ項目は、一覧にある言葉を一字も変えずに返す。
- メモの内容を捨てない。項目に入れなかったことは、すべて react に残す。人の名前（「下条さん」など。予約のお名前として rsvName に入れたものは除く）も react に残す。

推測しない例：
- ages：「30代」「40代くらい」のように年代の数字が書いてあるときだけ。「若い」「年配」「学生」だけでは入れない（react に残す）。
- with：「友人と」「ご夫婦」「上司と」のように関係が書いてあるときだけ。「2人組」「男女」だけでは入れない。
- purpose：「接待」「デート」「誕生日」「飲み会」のように集まりの種類が書いてあるときだけ。「打ち合わせ」「仕事の話」は接待ではない（一覧に同じ意味の言葉がなければ ""、内容は react に残す）。「観光」は who の「観光の方」で表し、purpose には入れない。
- who の「近隣の会社」「近所にお住まい」：この店の近くだと書いてあるときだけ。別の町の名前（「会社が月島」など）は whoText にそのまま書く。
- src：「たまたま通った」「前を通って」は「通りがかり」。「グーグルで調べて」「マップを見て」は「グーグル」（一覧にあるとき）。「レッドブック」「Redbook」「小紅書」「RED」は「レッドノート」（一覧にあるとき）。"""

_KEYS_ONE = ('src', 'rsv', 'with', 'purpose')
# 「どんなお客さん」のうち、メモにそれらしい言葉がなければ入れないもの（AIが気を利かせて足すのを防ぐ）
_WHO_NEEDS = {'観光の方': r'観光|旅行|ツアー', '出張の方': r'出張', '近隣の会社': r'(近|この辺|このあたり).{0,12}(会社|勤|職場|働|オフィス)|(会社|勤|職場|働|オフィス).{0,12}(近|この辺|このあたり)',
              '近所にお住まい': r'近所|近く|近隣|この辺|このあたり|丁目', '鰻好きの方': r'(鰻|うなぎ|ウナギ).{0,6}好'}


def _clean_opts(opts):
    out = {}
    for k in ('src', 'rsv', 'country', 'age', 'who', 'with', 'purpose'):
        v = (opts or {}).get(k) or []
        out[k] = [str(x)[:30] for x in v if isinstance(x, str) and x.strip()][:MAX_OPTS]
    return out


def check(raw, opts, memo):
    """AIの返事を確かめる：一覧にない言葉は捨てる。形が違えば空にする。"""
    raw = raw if isinstance(raw, dict) else {}
    s = lambda v, n=60: (v if isinstance(v, str) else '').strip()[:n]
    f = {'first': raw.get('first') if raw.get('first') in ('new', 'rep') else ''}
    for k in _KEYS_ONE:
        v = s(raw.get(k))
        f[k] = v if v in opts[k] else ''
    f['rsvName'] = re.sub(r'(様|さま|さん)$', '', s(raw.get('rsvName'), 20)) if f['rsv'] else ''
    c = s(raw.get('country'), 20)
    f['country'] = c if c and (c in opts['country'] or c in memo) else ''
    ages = raw.get('ages') if isinstance(raw.get('ages'), list) else []
    f['ages'] = [a for a in opts['age'] if a in ages]
    who = raw.get('who') if isinstance(raw.get('who'), list) else []
    f['who'] = [w for w in opts['who'] if w in who and (w not in _WHO_NEEDS or re.search(_WHO_NEEDS[w], memo))]
    f['whoText'] = s(raw.get('whoText'), 60)
    try:
        n = int(raw.get('repN') or 0)
    except (TypeError, ValueError):
        n = 0
    f['repN'] = n if 2 <= n <= 999 else 0
    f['repGap'] = s(raw.get('repGap'), 20)
    f['react'] = s(raw.get('react'), MAX_LEN)
    return f


def fill(memo, opts, api_key=None):
    memo = str(memo or '').strip()[:MAX_LEN]
    if not memo:
        return {'ok': True, 'fill': None}
    opts = _clean_opts(opts)
    user = '選べる言葉：\n' + json.dumps(opts, ensure_ascii=False) + '\n\nメモ：\n' + memo
    out = gemini_client.call_gemini(SYSTEM, user, max_tokens=1200, retries=1, api_key=api_key, temperature=0)
    if not out:
        return {'ok': False, 'error': 'AIで読み取れませんでした' + (f'（{gemini_client.LAST_ERROR[:80]}）' if gemini_client.LAST_ERROR else '')}
    m = re.search(r'\{.*\}', out, re.S)
    try:
        raw = json.loads(m.group(0) if m else out)
    except (ValueError, AttributeError):
        return {'ok': False, 'error': 'AIの返事が読めませんでした'}
    return {'ok': True, 'fill': check(raw, opts, memo)}
