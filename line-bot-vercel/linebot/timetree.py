"""六本木の予約：TimeTree の予約カレンダーから、その日の予定を読む（2026-12-21）。

TimeTree の公式APIは2023年に終わっているので、Web版と同じ入口（timetreeapp.com/api/v1）にアカウントでログインして読む。
（公開されている TimeTree-Exporter と同じやり方。オーナーの判断で、TableCheck から取り込めるようになるまでのつなぎ）

- ログインは失敗するとロックされることがあるので、失敗したら30分は自動でログインし直さない（bot_state に記録）。
- ログインしたときの合い札（_session_id）は bot_state に置いて使い回す（毎回ログインしない）。
- 予定の題名・メモから「お名前・人数・予約元・メモ」を読むのは AI（nippo_rsv と同じ形で返す）。時間は TimeTree の時間をそのまま使う。
"""
import json
import re
import time
import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import requests

from . import config, gemini_client
from .nippo_sync import _existing, _upsert

BASE = 'https://timetreeapp.com/api/v1'
UA = 'web/2.1.0/en'
STATE_KEY = 'nippo-usen:timetree'
LOCK_SEC = 30 * 60
DAY_START = 5  # 営業日の区切り（朝5時）。深夜2時の予約は前の日の営業日
JST = ZoneInfo('Asia/Tokyo')


class TTError(Exception):
    pass


def _hdr():
    return {'Content-Type': 'application/json', 'X-Timetreea': UA}


def _state():
    return (_existing([STATE_KEY]).get(STATE_KEY) or {}) if config.SUPABASE_URL else {}


def _save_state(st):
    if config.SUPABASE_URL:
        _upsert([{'key': STATE_KEY, 'value': st}])


def _login(st):
    """ログインして合い札を返す。失敗したら30分はログインし直さない。"""
    if not (config.TIMETREE_EMAIL_USEN and config.TIMETREE_PASSWORD_USEN):
        raise TTError('TimeTreeのアカウントが未設定です（Vercelの TIMETREE_EMAIL_USEN・TIMETREE_PASSWORD_USEN）')
    if st.get('fail_at') and time.time() - st['fail_at'] < LOCK_SEC:
        raise TTError('TimeTreeへのログインに失敗したため、しばらく止めています（' + (st.get('fail_msg') or '') + '）。30分後に自動で試せます')
    res = requests.put(f'{BASE}/auth/email/signin', headers=_hdr(), timeout=15,
                       json={'uid': config.TIMETREE_EMAIL_USEN, 'password': config.TIMETREE_PASSWORD_USEN, 'uuid': uuid.uuid4().hex})
    sid = res.cookies.get('_session_id') if res.status_code == 200 else None
    if not sid:
        code = None
        try:
            code = (res.json().get('error') or {}).get('code')
        except (ValueError, AttributeError):
            pass
        msg = 'メールアドレスかパスワードが違います' if code == -702 else '回数が多すぎると言われました' if code == -495 else f'ログインできませんでした（{res.status_code}）'
        st.update({'fail_at': time.time(), 'fail_msg': msg, 'sid': None})
        _save_state(st)
        raise TTError('TimeTree：' + msg)
    st.update({'sid': sid, 'sid_at': time.time(), 'fail_at': None, 'fail_msg': None})
    _save_state(st)
    return sid


def _get(path, st):
    """合い札で読む。合い札が切れていたら（401）1回だけログインし直す。"""
    for i in range(2):
        sid = st.get('sid') or _login(st)
        res = requests.get(f'{BASE}{path}', headers=_hdr(), cookies={'_session_id': sid}, timeout=20)
        if res.status_code == 401 and i == 0:
            st['sid'] = None
            continue
        if res.status_code != 200:
            raise TTError(f'TimeTreeから読めませんでした（{res.status_code}）')
        return res.json()
    raise TTError('TimeTreeにログインできませんでした')


def _pick_calendar(cals):
    cals = [c for c in cals if isinstance(c, dict) and not c.get('deactivated_at')]
    want = (config.TIMETREE_CALENDAR_USEN or '').strip()
    if want:
        hit = [c for c in cals if want in str(c.get('name') or '') or str(c.get('id')) == want]
        if hit:
            return hit[0]
        raise TTError(f'「{want}」という名前のカレンダーが見つかりません（あるもの：' + '・'.join(str(c.get('name')) for c in cals[:8]) + '）')
    if len(cals) == 1:
        return cals[0]
    raise TTError('カレンダーが複数あります。Vercelの TIMETREE_CALENDAR_USEN に予約のカレンダーの名前を入れてください（あるもの：'
                  + '・'.join(str(c.get('name')) for c in cals[:8]) + '）')


def _events(cal_id, st):
    out, since = [], 0
    for _ in range(40):  # 予定がとても多いときの上限
        j = _get(f'/calendar/{cal_id}/events/sync?since={since}', st)
        out.extend(j.get('events') or [])
        if not j.get('chunk'):
            break
        since = j.get('since') or 0
    return out


def _day_events(evs, date):
    """その営業日（朝5時〜翌朝5時）の予定。消された予定は入れない。"""
    d = datetime.strptime(date, '%Y-%m-%d').replace(tzinfo=JST)
    lo, hi = d + timedelta(hours=DAY_START), d + timedelta(days=1, hours=DAY_START)
    out = []
    for e in evs:
        if not isinstance(e, dict) or e.get('deactivated_at') or e.get('deleted_at'):
            continue
        try:
            st = datetime.fromtimestamp(int(e.get('start_at')) / 1000, ZoneInfo(e.get('start_timezone') or 'Asia/Tokyo')).astimezone(JST)
        except (TypeError, ValueError, KeyError):
            continue
        if e.get('all_day'):
            if st.date() != d.date():
                continue
            t = ''
        elif lo <= st < hi:
            t = st.strftime('%H:%M')
        else:
            continue
        out.append({'id': str(e.get('id') or e.get('uuid') or ''), 'time': t, 'title': str(e.get('title') or '')[:100],
                    'note': str(e.get('note') or '')[:200]})
    out.sort(key=lambda x: (x['time'] == '', ('1' if x['time'] and x['time'] < '05:00' else '0') + x['time']))
    return out


SYSTEM = """あなたは飲食店の予約の読み取り係です。予約を書き込んでいるカレンダー（TimeTree）の予定の一覧を渡します。
予定ごとに、予約かどうかと、予約の内容を読み取ります。

出力は次の形のJSONオブジェクト1つだけ（説明やコードブロックは付けない）：
{"items":[{"i":0, "rsv":true, "name":"", "n":0, "src":"", "memo":""}]}

- i：渡した予定の番号（そのまま返す）
- rsv：お客様の予約なら true。予約ではない予定（シフト・仕入れ・定休日・休み・業者・打ち合わせ・メモだけ など）は false
- name：予約のお名前の苗字だけ（フルネームなら苗字。「様」「さん」は付けない。英字の名前は書き方のまま）。分からなければ ""
- n：人数（「4名」「4人」「4P」「4」など）。分からなければ 0
- src：予約元。「選べる予約元」の中にある言葉なら、その言葉を一字も変えずに（例：「TC」「テーブルチェック」→ TableCheck、「TL」→ 食べログ、「TEL」→ 電話、「LINE」→ 公式LINE）。一覧にない予約元は書き方のまま。書いていなければ ""
- memo：コース・お祝い・アレルギー・席の希望など、上に入れなかった予約の内容。短く、元の言葉のまま。なければ ""

きまり：書いてあることだけを読む。推測で埋めない。全部の予定について1件ずつ返す。"""


def _ai_parse(day, srcs, api_key):
    if not day:
        return []
    lines = [{'i': i, 'time': e['time'] or '時間なし', 'title': e['title'], 'note': e['note']} for i, e in enumerate(day)]
    user = '選べる予約元：' + json.dumps(srcs, ensure_ascii=False) + '\n\n予定：\n' + json.dumps(lines, ensure_ascii=False)
    out = gemini_client.call_gemini(SYSTEM, user, max_tokens=4000, retries=1, api_key=api_key, temperature=0)
    if not out:
        raise TTError('AIで読み取れませんでした' + (f'（{gemini_client.LAST_ERROR[:80]}）' if gemini_client.LAST_ERROR else ''))
    m = re.search(r'\{.*\}', out, re.S)
    try:
        raw = json.loads(m.group(0) if m else out).get('items') or []
    except (ValueError, AttributeError):
        raise TTError('AIの返事が読めませんでした')
    by = {}
    for x in raw:
        if isinstance(x, dict) and isinstance(x.get('i'), int):
            by[x['i']] = x
    items = []
    for i, e in enumerate(day):
        x = by.get(i) or {}
        if x.get('rsv') is False:
            continue
        s = lambda v, n: (v if isinstance(v, str) else '').strip()[:n]
        try:
            n = int(x.get('n') or 0)
        except (TypeError, ValueError):
            n = 0
        items.append({'time': e['time'], 'name': re.sub(r'\s*(様|さま|さん)$', '', s(x.get('name'), 20)) if x else e['title'][:20],
                      'n': n if 0 < n <= 200 else 0, 'src': s(x.get('src'), 20), 'memo': s(x.get('memo'), 80), 'ext': 'tt:' + e['id']})
    return items


def read_day(date, srcs=None, api_key=None):
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(date or '')):
        return {'ok': False, 'error': '日付がありません'}
    srcs = [str(v)[:20] for v in (srcs or []) if isinstance(v, str) and v.strip()][:30]
    st = _state()
    try:
        cal = _pick_calendar(_get('/calendars?since=0', st).get('calendars') or [])
        day = _day_events(_events(cal.get('id'), st), date)
        items = _ai_parse(day, srcs, api_key)
    except TTError as e:
        return {'ok': False, 'error': str(e)}
    for x in items:
        x['date'] = date
    return {'ok': True, 'items': items, 'calendar': str(cal.get('name') or ''), 'events': len(day)}
