"""日報アプリ：週報の「日報から（AIのまとめ）」と「来週の伸びしろ」を作る。

アプリから、その週の数字（週報の文）と、日ごとの手書きのメモ（お客さんの反応・申し送り・お断りの理由）を受け取り、
オーナーが読む短いまとめにする。書かれていないことは足さない。
"""
import json
import re

from . import gemini_client

MAX_NOTES = 400
MAX_LEN = 300

SYSTEM = """あなたは飲食店のオーナーに週次の報告を書く係です。1週間分の「数字」と、スタッフが日報に書いた「メモ」を読んで、オーナーが次の手を決められる短いまとめを作ります。

ルール：
- 数字とメモに書かれていることだけを使う。書かれていない事実・数字・固有名詞を足さない。推測は「〜の可能性があります」と分かるように書く。
- お客様の個人名は書かない。
- です・ます調。1項目は1〜2文。難しい言葉・カタカナ語は使わない。
- summary は見出しごとの箇条書き。見出しは「お客様の反応」「申し送り・課題」「売上の動き」の3つ。それぞれ最大3項目。書くことが無い見出しは空の配列にする。
- next は来週やることを3つ。数字かメモのどこを根拠にしたかを一言添え、店で実際にできる具体的な行動にする。

出力はJSONだけ（説明やコードブロックは付けない）：
{"summary": {"お客様の反応": ["…"], "申し送り・課題": ["…"], "売上の動き": ["…"]}, "next": ["…", "…", "…"]}"""


def week(numbers, notes, api_key=None):
    numbers = str(numbers or '')[:6000]
    rows = []
    for n in (notes or [])[:MAX_NOTES]:
        if isinstance(n, dict) and str(n.get('t') or '').strip():
            rows.append({'d': str(n.get('d') or '')[:12], 'k': str(n.get('k') or '')[:12], 't': str(n.get('t'))[:MAX_LEN]})
    if not numbers.strip() and not rows:
        return {'ok': False, 'error': 'まとめる内容がありません'}
    user = '【数字】\n' + numbers + '\n\n【日報のメモ（d=日付, k=種類, t=内容）】\n' + json.dumps(rows, ensure_ascii=False)
    out = gemini_client.call_gemini(SYSTEM, user, max_tokens=3000, retries=1, api_key=api_key)
    if not out:
        return {'ok': False, 'error': 'AIでまとめられませんでした' + (f'（{gemini_client.LAST_ERROR[:80]}）' if gemini_client.LAST_ERROR else '')}
    m = re.search(r'\{.*\}', out, re.S)
    try:
        j = json.loads(m.group(0) if m else out)
    except (ValueError, AttributeError):
        return {'ok': False, 'error': 'AIの返事が読めませんでした'}
    summary = {}
    if isinstance(j.get('summary'), dict):
        for k, v in j['summary'].items():
            if isinstance(v, list):
                items = [str(x).strip()[:200] for x in v if str(x).strip()][:3]
                if items:
                    summary[str(k)[:20]] = items
    nxt = [str(x).strip()[:200] for x in (j.get('next') or []) if str(x).strip()][:3] if isinstance(j.get('next'), list) else []
    if not summary and not nxt:
        return {'ok': False, 'error': 'AIの返事が空でした'}
    return {'ok': True, 'summary': summary, 'next': nxt}
