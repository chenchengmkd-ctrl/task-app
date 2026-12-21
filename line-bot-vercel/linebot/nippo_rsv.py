"""日報アプリ：予約の画面（TimeTree など）の写真・スクショから、予約の一覧を読み取る（2026-12-21）。

いまは TimeTree の共有カレンダーで予約を見ているので、その画面を撮った画像を AI（Gemini）で読み、
「日付・時間・お名前・人数・予約元・メモ」の一覧にする。画像は保存しない（Geminiに通すだけ）。
アプリ側では、読み取った一覧を人が確かめてから取り込む（そのまま入れない）。
"""
import base64
import binascii
import json
import re

from . import gemini_client

MAX_IMAGES = 4
MAX_B64 = 3_600_000  # 合わせて約2.7MB。Vercelの受け取れる大きさ（4.5MB）より小さく

SYSTEM = """あなたは飲食店の予約の読み取り係です。渡された画像は、予約を書き込んでいるカレンダーアプリ（TimeTree など）や予約台帳の画面です。
画像に書いてある予約を、1件ずつ読み取ります。

出力は次の形のJSONオブジェクト1つだけ（説明やコードブロックは付けない）：
{"items":[{"date":"", "time":"", "name":"", "n":0, "src":"", "memo":""}]}

各キーの意味：
- date：予約の日付 "YYYY-MM-DD"。画像の中の日付・曜日・見出しから分かるときだけ。分からなければ ""。年が書いていなければ「今日の日付」の年（12月の画面に1月の予約があれば翌年）。
- time：来店の時間 "HH:MM"（24時間）。「19時」「7pm」「19:00〜21:00」なら "19:00"。終日・時間なしは ""。
- name：予約のお名前の苗字だけ（フルネームなら苗字。「様」「さん」は付けない。英字の名前は書き方のまま）。分からなければ ""。
- n：人数（「4名」「4人」「4P」「4」など）。分からなければ 0。
- src：予約元。「選べる予約元」の中にある言葉なら、その言葉を一字も変えずに。画像に書いてあるときだけ（例：「TC」「テーブルチェック」→ TableCheck、「食べログ」「TL」→ 食べログ、「一休」、「電話」「TEL」→ 電話、「LINE」→ 公式LINE、「Google」→ Google）。一覧にない予約元は、画像の書き方のまま。書いていなければ ""。
- memo：コース・お祝い・アレルギー・席の希望など、上に入れなかった予約の内容。短く、画像の言葉のまま。なければ ""。

きまり：
- 画像に書いてあることだけを読む。推測で埋めない。読めない字は空にする。
- 予約ではない予定（シフト・仕入れ・定休日・休み・メモだけの予定など）は入れない。
- 同じ予約が画像の中で2回出ていたら1件にする。
- 予約が1件もなければ {"items":[]} を返す。"""

_MIMES = ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif')


def _check_item(it, srcs, today):
    if not isinstance(it, dict):
        return None
    s = lambda v, n: (v if isinstance(v, str) else '').strip()[:n]
    d = s(it.get('date'), 10)
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', d):
        d = ''
    t = s(it.get('time'), 5)
    m = re.fullmatch(r'(\d{1,2}):(\d{2})', t)
    t = f'{int(m.group(1)):02d}:{m.group(2)}' if m and int(m.group(1)) < 30 and int(m.group(2)) < 60 else ''
    name = re.sub(r'\s*(様|さま|さん)$', '', s(it.get('name'), 20))
    try:
        n = int(it.get('n') or 0)
    except (TypeError, ValueError):
        n = 0
    n = n if 0 < n <= 200 else 0
    src = s(it.get('src'), 20)
    memo = s(it.get('memo'), 80)
    if not (t or name or n):
        return None
    return {'date': d, 'time': t, 'name': name, 'n': n, 'src': src, 'memo': memo}


def read(images, today='', srcs=None, api_key=None):
    imgs = [x for x in (images or []) if isinstance(x, dict) and x.get('data')][:MAX_IMAGES]
    if not imgs:
        return {'ok': False, 'error': '画像がありません'}
    if sum(len(x['data']) for x in imgs) > MAX_B64:
        return {'ok': False, 'error': '画像が大きすぎます（枚数を減らしてください）'}
    parts = []
    for x in imgs:
        data = str(x['data']).strip()
        try:
            base64.b64decode(data[:4000], validate=True)
        except (binascii.Error, ValueError):
            return {'ok': False, 'error': '画像の形が読めません'}
        mime = x.get('mime') if x.get('mime') in _MIMES else 'image/jpeg'
        parts.append({'inline_data': {'mime_type': mime, 'data': data}})
    srcs = [str(v)[:20] for v in (srcs or []) if isinstance(v, str) and v.strip()][:30]
    today = today if re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(today or '')) else ''
    parts.append({'text': f'今日の日付：{today or "不明"}\n選べる予約元：{json.dumps(srcs, ensure_ascii=False)}\n\nこの画像の予約を読み取ってください。'})
    out = gemini_client.call_gemini(SYSTEM, parts, max_tokens=4000, retries=1, api_key=api_key, temperature=0)
    if not out:
        return {'ok': False, 'error': 'AIで読み取れませんでした' + (f'（{gemini_client.LAST_ERROR[:80]}）' if gemini_client.LAST_ERROR else '')}
    m = re.search(r'\{.*\}', out, re.S)
    try:
        raw = json.loads(m.group(0) if m else out)
    except (ValueError, AttributeError):
        return {'ok': False, 'error': 'AIの返事が読めませんでした'}
    items = raw.get('items') if isinstance(raw, dict) else None
    items = [y for y in (_check_item(x, srcs, today) for x in (items or [])[:80]) if y]
    return {'ok': True, 'items': items}
