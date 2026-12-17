"""日報アプリ：音声入力などで口語のまま書かれた文を、日報に載せる前に読みやすく整える。

入力欄の文はそのまま残し（アプリ側で保存）、日報の文面にするときだけ、整えた文を使う。
事実を足したり消したりせず、話し言葉の言いよどみ・繰り返し・つなぎ言葉を取って、短い報告の文にする。
"""
import json
import re

from . import gemini_client

MAX_TEXTS = 40
MAX_LEN = 1500

SYSTEM = """あなたは飲食店の日報の文章を整える係です。スタッフが音声入力やメモで書いた文を、店長やオーナーが読む日報の文にします。

ルール：
- 書かれている事実・数字・固有名詞・お客様の言葉（「」の中）は変えない。新しい事実を足さない。推測で補わない。
- 「えー」「あの」「なんか」「えっと」などのつなぎ言葉、言い直し、同じことの繰り返しは取る。
- 話し言葉を、丁寧で簡潔な報告の文（です・ます調）にする。長いときは句点で文を区切る。箇条書きにはしない。
- すでに読みやすい短い文は、ほぼそのまま返す。
- 意味が分からない部分は、元の言葉をそのまま残す。

入力はJSONの配列（文の一覧）。出力は、同じ順番・同じ個数のJSONの文字列の配列だけを返す（説明やコードブロックは付けない）。"""

# 短いメモの文にする整え方（日報アプリの「日報の書き方：短い形」。style='short' のときだけ使う）
SYSTEM_SHORT = """あなたは飲食店の日報の文章を整える係です。スタッフが音声入力やメモで書いた文を、店長やオーナーがスマホのLINEでさっと読める、短いメモの文にします。

ルール：
- 書かれている事実・数字・固有名詞は変えない。新しい事実を足さない。推測で補わない。
- 「えー」「あの」「なんか」「えっと」などのつなぎ言葉、言い直し、同じことの繰り返しは取る。
- 元の文より長くしない。敬語やていねいな言い回し（「〜されました」「〜いただきました」「〜とのことです」「〜でございます」）を足さない。
- 文の終わりは「〜だった」「〜が多い」「〜と来店」や体言止めなど、短い形にする。「です・ます」は元の文にあっても取ってよい。
- お客様が言った言葉は「」に入れ、言った内容を変えずに短く書く。「〜とのお言葉をいただきました」とは書かず、「…」とのこと、のように短く終える。
- 80字より短い文、話題が1つの文は、1行のまま返す（行を分けない。行の頭に「・」を付けない）。
- 話題がいくつもある長い文や、もとから行が分かれている文は、話題ごとに行を分け、各行の頭に「・」を付ける。時間帯ごとの話は「・23時台：…」の形にする。
- すでに短くて読みやすい文は、そのまま返す。
- 意味が分からない部分は、元の言葉をそのまま残す。

入力はJSONの配列（文の一覧）。出力は、同じ順番・同じ個数のJSONの文字列の配列だけを返す（説明やコードブロックは付けない）。行を分けるときは、文字列の中に改行（\\n）を入れる。"""


def tidy(texts, api_key=None, style=None):
    texts = [str(t or '')[:MAX_LEN] for t in (texts or [])][:MAX_TEXTS]
    if not texts:
        return {'ok': True, 'texts': []}
    out = gemini_client.call_gemini(SYSTEM_SHORT if style == 'short' else SYSTEM, json.dumps(texts, ensure_ascii=False), max_tokens=4000, retries=1, api_key=api_key)
    if not out:
        return {'ok': False, 'error': 'AIで整えられませんでした' + (f'（{gemini_client.LAST_ERROR[:80]}）' if gemini_client.LAST_ERROR else '')}
    m = re.search(r'\[.*\]', out, re.S)
    try:
        arr = json.loads(m.group(0) if m else out)
    except (ValueError, AttributeError):
        return {'ok': False, 'error': 'AIの返事が読めませんでした'}
    if not isinstance(arr, list) or len(arr) != len(texts):
        return {'ok': False, 'error': 'AIの返事の数が合いませんでした'}
    return {'ok': True, 'texts': [str(a).strip() or t for a, t in zip(arr, texts)]}
