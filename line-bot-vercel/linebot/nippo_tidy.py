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


def tidy(texts, api_key=None):
    texts = [str(t or '')[:MAX_LEN] for t in (texts or [])][:MAX_TEXTS]
    if not texts:
        return {'ok': True, 'texts': []}
    out = gemini_client.call_gemini(SYSTEM, json.dumps(texts, ensure_ascii=False), max_tokens=4000, retries=1, api_key=api_key)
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
