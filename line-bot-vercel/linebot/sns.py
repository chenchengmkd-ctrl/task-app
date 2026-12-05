"""SNSレポート（sns.html）用。Instagram と Googleビジネスプロフィール（GBP）の数字を集めて保存し、iPadの画面に返す。

■ 集め方
- 5分おきの見回り（/api/cron_poll）から collect_step() が呼ばれ、1日1回、直近の数字を取り直す。
  あわせて「過去の日別データ」を少しずつさかのぼって取り込む（1回の見回りで使う時間は20秒まで）。
- 画面の「今すぐ取得」からも同じ処理を呼べる。
- 保存先は bot_state（key/value）。トークン（合言葉）はここには平文で置かない。

■ 日別で取れる / 取れない（2026年12月時点のAPIの仕様。実際に取れたかは status に記録して画面に出す）
- Instagram アカウント全体：閲覧数・リーチ・反応（いいね・コメント・シェア・保存）は1日ずつ問い合わせて日別にする。
  どこまでさかのぼれるかはAPI側の保存期間次第なので、取れなくなった日を「ここより前は取れない」として記録する。
- Instagram 投稿ごと：APIが返すのは「投稿してから今までの合計」だけで、投稿ごとの日別推移は過去にさかのぼれない。
  → 集め始めた日から毎日その時点の合計を控えておき（投稿から30日以内のもの）、差を「その日の伸び」として出す。
- フォロワー数：API は直近30日ぶんしか日別で返さない。それより前は取れない。以後は毎日控える。
- GBP：表示回数（マップ／検索 × スマホ／パソコン）・ルート検索・電話・ウェブサイトのクリックなどは日別で約18か月さかのぼれる。
  検索キーワード（どんな言葉で検索されたか）は月単位しか取れない。
"""
import base64
import hashlib
import json
import time
from datetime import date, datetime, timedelta, timezone

import requests

from . import config
from .supabase_client import get_state, set_state

IG_API = 'https://graph.instagram.com/v23.0'
GBP_TOKEN_URL = 'https://oauth2.googleapis.com/token'
GBP_ACCOUNTS = 'https://mybusinessaccountmanagement.googleapis.com/v1/accounts'
GBP_INFO = 'https://mybusinessbusinessinformation.googleapis.com/v1'
GBP_PERF = 'https://businessprofileperformance.googleapis.com/v1'

STATUS_KEY = 'sns:status'
COLLECT_KEY = 'sns:collect'
MEDIA_KEY = 'sns:ig:media'
IG_TOKEN_KEY = 'sns:ig:token'
GBP_LOCS_KEY = 'sns:gbp:locs'

COLLECT_AFTER_HOUR = 10          # 毎日この時刻（JST）を過ぎてから取り直す（前日の数字が固まってから）
STEP_BUDGET_SEC = 20             # 1回の見回りで使う時間の上限
IG_BACKFILL_DAYS = 730           # Instagram の過去データは最大2年までさかのぼってみる
IG_REFRESH_DAYS = 3              # 毎日取り直す直近の日数（あとから数字が増えることがあるため）
GBP_BACKFILL_DAYS = 540          # GBP は約18か月
GBP_REFRESH_DAYS = 10            # GBP は数日遅れて数字が入るので、直近10日を毎日取り直す
SNAP_DAYS = 30                   # 投稿ごとの合計を毎日控えるのは、投稿から30日まで
MEDIA_KEEP = 500                 # 投稿一覧は最大500件まで保存
MEDIA_REFRESH_DAYS = 90          # 投稿ごとの合計は、投稿から90日以内のものを毎日取り直す

# アカウント全体の日別（1日ずつ total_value で問い合わせる）
IG_DAY_METRICS = ['views', 'reach', 'total_interactions', 'likes', 'comments', 'shares', 'saves',
                  'accounts_engaged', 'profile_links_taps', 'follows_and_unfollows']
IG_METRIC_JP = {
    'views': '閲覧数', 'reach': 'リーチ（見た人の数）', 'total_interactions': '反応の合計',
    'likes': 'いいね', 'comments': 'コメント', 'shares': 'シェア', 'saves': '保存',
    'accounts_engaged': '反応したアカウント数', 'profile_links_taps': 'プロフィールのリンク・ボタンのタップ',
    'follows_and_unfollows': 'フォロー・フォロー解除', 'follower_count': 'フォロワーの増減',
    'replies': '返信', 'saved': '保存', 'ig_reels_avg_watch_time': 'リールの平均視聴時間',
}
# 投稿の種類ごとに問い合わせる指標
IG_MEDIA_METRICS = {
    'REELS': ['views', 'reach', 'likes', 'comments', 'shares', 'saved', 'total_interactions', 'ig_reels_avg_watch_time'],
    'FEED': ['views', 'reach', 'likes', 'comments', 'shares', 'saved', 'total_interactions'],
    'STORY': ['views', 'reach', 'replies', 'shares', 'total_interactions'],
}
KIND_JP = {'REELS': 'リール', 'FEED': 'フィード', 'CAROUSEL': 'カルーセル', 'STORY': 'ストーリーズ'}

GBP_METRICS = {
    'BUSINESS_IMPRESSIONS_MOBILE_MAPS': 'maps_m',
    'BUSINESS_IMPRESSIONS_DESKTOP_MAPS': 'maps_d',
    'BUSINESS_IMPRESSIONS_MOBILE_SEARCH': 'search_m',
    'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH': 'search_d',
    'BUSINESS_DIRECTION_REQUESTS': 'dir',
    'CALL_CLICKS': 'calls',
    'WEBSITE_CLICKS': 'web',
    'BUSINESS_CONVERSATIONS': 'chat',
    'BUSINESS_BOOKINGS': 'book',
    'BUSINESS_FOOD_ORDERS': 'food',
    'BUSINESS_FOOD_MENU_CLICKS': 'menu',
}
GBP_METRIC_JP = {
    'maps_m': 'マップでの表示（スマホ）', 'maps_d': 'マップでの表示（パソコン）',
    'search_m': '検索での表示（スマホ）', 'search_d': '検索での表示（パソコン）',
    'dir': 'ルート検索', 'calls': '電話', 'web': 'ウェブサイトのクリック', 'chat': 'メッセージ',
    'book': '予約', 'food': '料理の注文', 'menu': 'メニューのクリック',
}


class SnsError(Exception):
    pass


def _now():
    return config.now_jst()


def _today():
    return date.fromisoformat(config.today_iso())


def _month_key(prefix, d):
    return f'{prefix}:{str(d)[:7]}'


def _load_months(prefix, start, end):
    """月ごとに分けて保存している日別データを、start〜end の分だけ読んでまとめる。"""
    out = {}
    d = date(start.year, start.month, 1)
    while d <= end:
        v = get_state(_month_key(prefix, d)) or {}
        for k, row in v.items():
            if start.isoformat() <= k <= end.isoformat():
                out[k] = row
        d = date(d.year + (d.month == 12), d.month % 12 + 1, 1)
    return out


def _save_days(prefix, rows):
    """{日付: {...}} を月ごとのキーに上書きで書き込む。"""
    by_month = {}
    for k, row in rows.items():
        by_month.setdefault(k[:7], {})[k] = row
    for m, part in by_month.items():
        key = f'{prefix}:{m}'
        cur = get_state(key) or {}
        cur.update(part)
        set_state(key, cur)


def _status():
    return get_state(STATUS_KEY) or {}


def _set_status(src, **kw):
    st = _status()
    cur = st.get(src) or {}
    cur.update(kw)
    cur['at'] = _now().isoformat(timespec='seconds')
    st[src] = cur
    set_state(STATUS_KEY, st)
    return cur


# ======================================================================
# Instagram
# ======================================================================
# トークンは Vercel の環境変数 IG_ACCESS_TOKEN が元。長期トークンの期限は60日なので、
# こちらで自動更新し、更新後のトークンは暗号化して bot_state に置く（bot_state はアプリからも読めるため平文にしない）。
# 暗号の鍵は環境変数のトークンから作る＝環境変数を入れ替えると古い保存分は読めなくなり、新しい方が使われる。

def ig_enabled():
    return bool(config.IG_ACCESS_TOKEN)


def _fernet():
    from cryptography.fernet import Fernet
    k = hashlib.sha256(('sns-ig:' + config.IG_ACCESS_TOKEN).encode('utf-8')).digest()
    return Fernet(base64.urlsafe_b64encode(k))


_IG_TOKEN = {'v': None}


def _ig_token():
    if _IG_TOKEN['v']:
        return _IG_TOKEN['v']
    tok = config.IG_ACCESS_TOKEN
    saved = get_state(IG_TOKEN_KEY) or {}
    if saved.get('enc'):
        try:
            tok = _fernet().decrypt(saved['enc'].encode()).decode()
        except Exception:
            tok = config.IG_ACCESS_TOKEN
    _IG_TOKEN['v'] = tok
    return tok


def _ig_refresh_token_if_needed():
    """前回の更新から7日以上たっていたら長期トークンを延長する（期限60日）。失敗しても今のトークンで続ける。"""
    saved = get_state(IG_TOKEN_KEY) or {}
    last = saved.get('refreshed_at') or ''
    if last and (_now() - datetime.fromisoformat(last)).days < 7:
        return
    try:
        res = requests.get(f'{IG_API.rsplit("/", 1)[0]}/refresh_access_token',
                           params={'grant_type': 'ig_refresh_token', 'access_token': _ig_token()}, timeout=20)
        j = res.json()
        if res.status_code == 200 and j.get('access_token'):
            exp = _now() + timedelta(seconds=int(j.get('expires_in') or 0))
            set_state(IG_TOKEN_KEY, {'enc': _fernet().encrypt(j['access_token'].encode()).decode(),
                                     'refreshed_at': _now().isoformat(timespec='seconds'),
                                     'expires': exp.isoformat(timespec='seconds')})
            _IG_TOKEN['v'] = j['access_token']
        else:
            print('ig refresh failed', res.status_code, str(j)[:200])
    except Exception as e:
        print('ig refresh error', e)


def _ig_get(path, params=None):
    p = dict(params or {})
    p['access_token'] = _ig_token()
    url = path if path.startswith('http') else f'{IG_API}/{path}'
    res = requests.get(url, params=p, timeout=25)
    try:
        j = res.json()
    except ValueError:
        j = {}
    if res.status_code != 200 or 'error' in j:
        err = (j.get('error') or {}) if isinstance(j, dict) else {}
        raise SnsError(f"Instagram {res.status_code}: {err.get('message') or res.text[:160]}")
    return j


def _ig_user():
    return _ig_get('me', {'fields': 'user_id,username,account_type,media_count,followers_count'})


def _jst_ts(d):
    """その日の0時（JST）のUNIX秒。"""
    return int(datetime(d.year, d.month, d.day, tzinfo=config.JST).timestamp())


def _ig_values(data):
    """insights の data 配列を {指標: 数値} にする。total_value・values のどちらの形でも読む。"""
    out = {}
    for m in data or []:
        name = m.get('name')
        if 'total_value' in m:
            tv = m['total_value'] or {}
            out[name] = tv.get('value', 0)
            # follows_and_unfollows などは内訳で返る
            for b in tv.get('breakdowns') or []:
                for r in b.get('results') or []:
                    dims = '_'.join(str(x) for x in r.get('dimension_values') or [])
                    if dims:
                        out[f'{name}:{dims}'] = r.get('value', 0)
        elif m.get('values'):
            out[name] = m['values'][-1].get('value', 0)
    return out


def _ig_day(uid, d, metrics):
    """1日ぶんのアカウント全体の数字。指標をまとめて聞き、断られたら1つずつ聞き直す。→ ({指標: 値}, [取れない指標])"""
    base = {'period': 'day', 'metric_type': 'total_value',
            'since': _jst_ts(d), 'until': _jst_ts(d + timedelta(days=1))}
    try:
        j = _ig_get(f'{uid}/insights', {**base, 'metric': ','.join(metrics)})
        return _ig_values(j.get('data')), []
    except SnsError as e:
        first_err = str(e)
    got, bad = {}, []
    for m in metrics:
        params = dict(base, metric=m)
        if m == 'follows_and_unfollows':
            params['breakdown'] = 'follow_type'
        try:
            got.update(_ig_values(_ig_get(f'{uid}/insights', params).get('data')))
        except SnsError:
            bad.append(m)
    if len(bad) == len(metrics):
        raise SnsError(first_err)
    return got, bad


def _ig_follower_series(uid):
    """フォロワー数の増減（日別・直近30日まで）。"""
    end = _today()
    start = end - timedelta(days=29)
    j = _ig_get(f'{uid}/insights', {'metric': 'follower_count', 'period': 'day',
                                     'since': _jst_ts(start), 'until': _jst_ts(end)})
    out = {}
    for m in j.get('data') or []:
        for v in m.get('values') or []:
            t = v.get('end_time')
            if t:
                # end_time はその日の終わり（太平洋時間）。1日前の日付として扱う
                dt = datetime.fromisoformat(t.replace('Z', '+00:00').replace('+0000', '+00:00'))
                out[(dt - timedelta(hours=1)).astimezone(config.JST).date().isoformat()] = v.get('value', 0)
    return out


def _media_kind(m):
    pt = (m.get('media_product_type') or '').upper()
    if pt == 'REELS':
        return 'REELS'
    if pt == 'STORY':
        return 'STORY'
    if (m.get('media_type') or '').upper() == 'CAROUSEL_ALBUM':
        return 'CAROUSEL'
    return 'FEED'


def _media_insights(mid, kind, known_bad):
    metrics = [x for x in IG_MEDIA_METRICS['REELS' if kind == 'REELS' else 'STORY' if kind == 'STORY' else 'FEED']
               if f'{kind}:{x}' not in known_bad]
    try:
        return _ig_values(_ig_get(f'{mid}/insights', {'metric': ','.join(metrics)}).get('data')), []
    except SnsError:
        pass
    got, bad = {}, []
    for x in metrics:
        try:
            got.update(_ig_values(_ig_get(f'{mid}/insights', {'metric': x}).get('data')))
        except SnsError:
            bad.append(f'{kind}:{x}')
    return got, bad


def _ig_media_list(limit=MEDIA_KEEP):
    fields = 'id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count'
    out, url, params = [], 'me/media', {'fields': fields, 'limit': 50}
    while url and len(out) < limit:
        j = _ig_get(url, params)
        out += j.get('data') or []
        url = ((j.get('paging') or {}).get('next'))
        params = None   # next のURLに条件が全部入っている
        if url:
            # next には古いトークンが入っていることがあるので外して付け直す
            from urllib.parse import urlsplit, parse_qsl, urlencode, urlunsplit
            s = urlsplit(url)
            q = [(k, v) for k, v in parse_qsl(s.query) if k != 'access_token']
            url = urlunsplit((s.scheme, s.netloc, s.path, urlencode(q), ''))
    try:   # ストーリーズは24時間で消えるので、見えているうちに控える
        out += (_ig_get('me/stories', {'fields': fields}).get('data') or [])
    except SnsError:
        pass
    return out


def _post_row(m, prev):
    ts = m.get('timestamp') or ''
    try:
        dt = datetime.fromisoformat(ts.replace('+0000', '+00:00')).astimezone(config.JST)
    except ValueError:
        dt = _now()
    kind = _media_kind(m)
    row = dict(prev or {})
    row.update({
        'id': m['id'], 'date': dt.date().isoformat(), 'time': dt.strftime('%H:%M'), 'kind': kind,
        'caption': (m.get('caption') or '').strip().replace('\n', ' ')[:120],
        'url': m.get('permalink') or row.get('url') or '',
        'thumb': m.get('thumbnail_url') or (m.get('media_url') if m.get('media_type') == 'IMAGE' else '') or row.get('thumb', ''),
    })
    met = dict(row.get('m') or {})
    if m.get('like_count') is not None:
        met.setdefault('likes', m.get('like_count'))
    if m.get('comments_count') is not None:
        met.setdefault('comments', m.get('comments_count'))
    row['m'] = met
    return row


def ig_collect_media(deadline):
    """投稿一覧と、投稿ごとの合計（閲覧数・反応）を取り直し、投稿から30日以内のものは今日の合計を控える。"""
    st = _status().get('ig') or {}
    known_bad = set(st.get('media_bad') or [])
    saved = {p['id']: p for p in (get_state(MEDIA_KEY) or [])}
    items = _ig_media_list()
    today = _today()
    rows, new_bad, snaps = [], set(), {}
    for m in items:
        row = _post_row(m, saved.get(m['id']))
        age = (today - date.fromisoformat(row['date'])).days
        need = (age <= MEDIA_REFRESH_DAYS or not row.get('fetched')) and time.time() < deadline
        if need:
            got, bad = _media_insights(row['id'], row['kind'], known_bad)
            new_bad.update(bad)
            if got:
                row['m'] = {**row.get('m', {}), **got}
                row['fetched'] = today.isoformat()
        if age <= SNAP_DAYS and row.get('fetched') == today.isoformat():
            mm = row['m']
            snaps[row['id']] = [mm.get('views', 0), mm.get('reach', 0), mm.get('total_interactions', 0)]
        rows.append(row)
    # 消えたストーリーズなど、今回の一覧に無いものも残しておく
    seen = {r['id'] for r in rows}
    rows += [p for k, p in saved.items() if k not in seen]
    rows.sort(key=lambda r: (r['date'], r.get('time', '')), reverse=True)
    set_state(MEDIA_KEY, rows[:MEDIA_KEEP])
    if snaps:
        key = _month_key('sns:ig:snap', today)
        cur = get_state(key) or {}
        cur[today.isoformat()] = snaps
        set_state(key, cur)
    return len(rows), sorted(known_bad | new_bad)


def ig_collect(deadline, force=False):
    """Instagram の1回分の取り込み。直近の取り直し → 投稿 → 過去の日別のさかのぼり、の順で、時間内にできるところまで。"""
    if not ig_enabled():
        return {'enabled': False}
    _ig_refresh_token_if_needed()
    st = _status().get('ig') or {}
    col = get_state(COLLECT_KEY) or {}
    igc = col.get('ig') or {}
    today = _today()
    note = {}
    try:
        user = _ig_user()
    except SnsError as e:
        return _set_status('ig', ok=False, error=str(e)[:300])
    uid = user.get('user_id') or user.get('id')
    bad = set(st.get('day_bad') or [])
    metrics = [m for m in IG_DAY_METRICS if m not in bad]
    done_today = igc.get('daily') == today.isoformat()
    rows = {}
    errors = []

    if force or not done_today:
        # 直近数日を取り直す
        for i in range(1, IG_REFRESH_DAYS + 1):
            if time.time() > deadline:
                break
            d = today - timedelta(days=i)
            try:
                got, b = _ig_day(uid, d, metrics)
                bad.update(b)
                rows[d.isoformat()] = got
            except SnsError as e:
                errors.append(f'{d}: {e}')
        # フォロワー数（その時点の人数を毎日控える＋直近30日の増減）
        rows.setdefault(today.isoformat(), {})['followers'] = user.get('followers_count')
        try:
            for k, v in _ig_follower_series(uid).items():
                rows.setdefault(k, {})['follower_change'] = v
        except SnsError as e:
            note['follower_count'] = str(e)[:160]
        try:
            n, media_bad = ig_collect_media(deadline)
            note['posts'] = n
            st['media_bad'] = media_bad
        except SnsError as e:
            errors.append(f'投稿: {e}')
        igc['daily'] = today.isoformat()

    # 過去の日別をさかのぼる（取れなくなったらそこで止める）
    cursor = date.fromisoformat(igc.get('cursor') or (today - timedelta(days=IG_REFRESH_DAYS + 1)).isoformat())
    limit = today - timedelta(days=IG_BACKFILL_DAYS)
    fails = int(igc.get('fails') or 0)
    n_back = 0
    # Instagram は1時間あたりの呼び出し回数に上限があるので、1回の見回りでさかのぼるのは8日まで
    while not igc.get('oldest') and cursor >= limit and time.time() < deadline and n_back < 8:
        n_back += 1
        try:
            got, b = _ig_day(uid, cursor, metrics)
            bad.update(b)
            prev = rows.get(cursor.isoformat()) or {}
            rows[cursor.isoformat()] = {**prev, **got}
            fails = 0
            cursor -= timedelta(days=1)
        except SnsError as e:
            msg = str(e).lower()
            if 'limit' in msg or 'try again' in msg or ' 5' in msg[:14]:
                break         # 回数制限・一時的な障害。次の見回りで同じ日から続ける
            fails += 1
            if fails >= 3:    # 3回続けて断られた日を「ここより前は取れない」とする
                igc['oldest'] = (cursor + timedelta(days=1)).isoformat()
                igc['oldest_reason'] = str(e)[:200]
            break
    if cursor < limit and not igc.get('oldest'):
        igc['oldest'] = (limit + timedelta(days=1)).isoformat()
        igc['oldest_reason'] = f'{IG_BACKFILL_DAYS}日前までで止めています'
    igc['cursor'] = cursor.isoformat()
    igc['fails'] = fails
    col['ig'] = igc
    set_state(COLLECT_KEY, col)

    # 既存の日の値（follower など）を消さないよう、日ごとにまとめて書く
    if rows:
        old = _load_months('sns:ig:day', min(date.fromisoformat(k) for k in rows), max(date.fromisoformat(k) for k in rows))
        _save_days('sns:ig:day', {k: {**old.get(k, {}), **v} for k, v in rows.items()})
    return _set_status('ig', ok=not errors or bool(rows), username=user.get('username'),
                       account_type=user.get('account_type'), followers=user.get('followers_count'),
                       media_count=user.get('media_count'), day_bad=sorted(bad),
                       media_bad=st.get('media_bad') or [], oldest=igc.get('oldest'),
                       oldest_reason=igc.get('oldest_reason'), backfill_cursor=igc['cursor'],
                       errors=errors[-5:], note=note, error=None)


# ======================================================================
# Googleビジネスプロフィール
# ======================================================================
_GBP_TOKEN = {'v': None, 'exp': 0}


def gbp_enabled():
    return bool(config.GBP_CLIENT_ID and config.GBP_CLIENT_SECRET and config.GBP_REFRESH_TOKEN)


def _gbp_token():
    if _GBP_TOKEN['v'] and time.time() < _GBP_TOKEN['exp']:
        return _GBP_TOKEN['v']
    res = requests.post(GBP_TOKEN_URL, data={
        'client_id': config.GBP_CLIENT_ID, 'client_secret': config.GBP_CLIENT_SECRET,
        'refresh_token': config.GBP_REFRESH_TOKEN, 'grant_type': 'refresh_token'}, timeout=20)
    j = res.json() if res.content else {}
    if res.status_code != 200 or not j.get('access_token'):
        raise SnsError(f"Googleのログイン {res.status_code}: {j.get('error_description') or j.get('error') or res.text[:160]}")
    _GBP_TOKEN['v'] = j['access_token']
    _GBP_TOKEN['exp'] = time.time() + int(j.get('expires_in') or 3600) - 300
    return _GBP_TOKEN['v']


def _gbp_get(url, params=None):
    res = requests.get(url, params=params, headers={'Authorization': f'Bearer {_gbp_token()}'}, timeout=30)
    try:
        j = res.json()
    except ValueError:
        j = {}
    if res.status_code != 200:
        err = (j.get('error') or {}) if isinstance(j, dict) else {}
        msg = err.get('message') or res.text[:200]
        if res.status_code == 429 or 'quota' in msg.lower():
            msg += '（APIの利用申請が承認されていない可能性があります。GBP API の申請フォームから申請してください）'
        raise SnsError(f'GBP {res.status_code}: {msg}')
    return j


def gbp_locations(refresh=False):
    """お店（ロケーション）の一覧。→ [{'name': 'locations/123', 'title': '店名'}]"""
    if not refresh:
        v = get_state(GBP_LOCS_KEY)
        if v:
            return v
    locs = []
    accounts = _gbp_get(GBP_ACCOUNTS).get('accounts') or []
    for a in accounts:
        token = None
        while True:
            p = {'readMask': 'name,title,storefrontAddress', 'pageSize': 100}
            if token:
                p['pageToken'] = token
            j = _gbp_get(f"{GBP_INFO}/{a['name']}/locations", p)
            for loc in j.get('locations') or []:
                addr = loc.get('storefrontAddress') or {}
                locs.append({'name': loc['name'], 'title': loc.get('title') or loc['name'],
                             'area': ''.join((addr.get('addressLines') or [])[:1]) or addr.get('locality', '')})
            token = j.get('nextPageToken')
            if not token:
                break
    if config.GBP_LOCATION:
        want = {x.strip() for x in config.GBP_LOCATION.split(',') if x.strip()}
        locs = [x for x in locs if x['name'] in want or x['name'].split('/')[-1] in want] or locs
    set_state(GBP_LOCS_KEY, locs)
    return locs


def _gbp_range_params(start, end):
    return [('dailyRange.start_date.year', start.year), ('dailyRange.start_date.month', start.month),
            ('dailyRange.start_date.day', start.day), ('dailyRange.end_date.year', end.year),
            ('dailyRange.end_date.month', end.month), ('dailyRange.end_date.day', end.day)]


def gbp_fetch_days(loc, start, end):
    """1店舗・期間ぶんの日別の数字。→ ({日付: {短い名前: 値}}, [取れない指標])"""
    metrics = list(GBP_METRICS)
    params = [('dailyMetrics', m) for m in metrics] + _gbp_range_params(start, end)
    try:
        j = _gbp_get(f'{GBP_PERF}/{loc}:fetchMultiDailyMetricsTimeSeries', params)
        series, bad = j.get('multiDailyMetricTimeSeries') or [], []
    except SnsError as err:
        if ' 400' not in str(err)[:10]:
            raise
        e = err
        # どれかの指標が断られたときは1つずつ聞き直す
        series, bad = [], []
        for m in metrics:
            try:
                jj = _gbp_get(f'{GBP_PERF}/{loc}:fetchMultiDailyMetricsTimeSeries',
                              [('dailyMetrics', m)] + _gbp_range_params(start, end))
                series += jj.get('multiDailyMetricTimeSeries') or []
            except SnsError:
                bad.append(GBP_METRICS[m])
        if len(bad) == len(metrics):
            raise e
    out = {}
    d = start
    while d <= end:
        out[d.isoformat()] = {}
        d += timedelta(days=1)
    for block in series:
        for s in block.get('dailyMetricTimeSeries') or []:
            short = GBP_METRICS.get(s.get('dailyMetric'))
            if not short:
                continue
            for dv in ((s.get('timeSeries') or {}).get('datedValues') or []):
                dd = dv.get('date') or {}
                try:
                    k = date(dd['year'], dd['month'], dd['day']).isoformat()
                except (KeyError, ValueError):
                    continue
                out.setdefault(k, {})[short] = int(dv.get('value') or 0)
    return out, bad


def gbp_keywords(loc, month):
    """その月の検索キーワード（上位）。月単位しか取れない。少ない語は「15未満」のように幅で返る。"""
    y, m = int(month[:4]), int(month[5:7])
    params = {'monthlyRange.start_month.year': y, 'monthlyRange.start_month.month': m,
              'monthlyRange.end_month.year': y, 'monthlyRange.end_month.month': m, 'pageSize': 100}
    j = _gbp_get(f'{GBP_PERF}/{loc}/searchkeywords/impressions/monthly', params)
    out = []
    for r in j.get('searchKeywordsCounts') or []:
        iv = r.get('insightsValue') or {}
        if 'value' in iv:
            out.append({'k': r.get('searchKeyword'), 'v': int(iv['value'])})
        else:
            out.append({'k': r.get('searchKeyword'), 'lt': int(iv.get('threshold') or 0)})
    out.sort(key=lambda x: -(x.get('v') or 0))
    return out[:30]


def gbp_collect(deadline, force=False):
    if not gbp_enabled():
        return {'enabled': False}
    col = get_state(COLLECT_KEY) or {}
    gc = col.get('gbp') or {}
    today = _today()
    errors = []
    bad_all = set((_status().get('gbp') or {}).get('metric_bad') or [])
    try:
        locs = gbp_locations(refresh=force or gc.get('locs_at') != today.isoformat())
        gc['locs_at'] = today.isoformat()
    except SnsError as e:
        return _set_status('gbp', ok=False, error=str(e)[:300])
    if not locs:
        return _set_status('gbp', ok=False, error='このGoogleアカウントで管理しているお店が見つかりません')
    per = gc.get('locs') or {}
    for loc in locs:
        name = loc['name']
        lc = per.get(name) or {}
        prefix = f"sns:gbp:day:{name.split('/')[-1]}"
        try:
            if force or lc.get('daily') != today.isoformat():
                end = today - timedelta(days=1)
                rows, bad = gbp_fetch_days(name, end - timedelta(days=GBP_REFRESH_DAYS - 1), end)
                bad_all.update(bad)
                _save_days(prefix, rows)
                lc['daily'] = today.isoformat()
                # 先月と今月の検索キーワード（月に1回で十分）
                kw_key = f'sns:gbp:kw:{name.split("/")[-1]}'
                kw = get_state(kw_key) or {}
                first = today.replace(day=1)
                last_month = (first - timedelta(days=1)).strftime('%Y-%m')
                for mo in (last_month, today.strftime('%Y-%m')):
                    if mo not in kw or kw[mo].get('at') != today.isoformat():
                        try:
                            kw[mo] = {'at': today.isoformat(), 'items': gbp_keywords(name, mo)}
                        except SnsError as e:
                            kw[mo] = {'at': today.isoformat(), 'items': [], 'error': str(e)[:160]}
                set_state(kw_key, dict(sorted(kw.items())[-18:]))
            # 過去にさかのぼる（約18か月まで、90日ずつ）
            cursor = date.fromisoformat(lc.get('cursor') or (today - timedelta(days=GBP_REFRESH_DAYS + 1)).isoformat())
            limit = today - timedelta(days=GBP_BACKFILL_DAYS)
            while not lc.get('oldest') and cursor > limit and time.time() < deadline:
                start = max(limit, cursor - timedelta(days=89))
                try:
                    rows, bad = gbp_fetch_days(name, start, cursor)
                except SnsError as e:
                    if ' 400' in str(e)[:10]:     # 期間が古すぎる
                        lc['oldest'] = (cursor + timedelta(days=1)).isoformat()
                        lc['oldest_reason'] = str(e)[:200]
                        break
                    raise
                bad_all.update(bad)
                _save_days(prefix, rows)
                cursor = start - timedelta(days=1)
            if cursor <= limit and not lc.get('oldest'):
                lc['oldest'] = (limit + timedelta(days=1)).isoformat()
                lc['oldest_reason'] = 'GBPのAPIでさかのぼれるのは約18か月までです'
            lc['cursor'] = cursor.isoformat()
        except SnsError as e:
            errors.append(f"{loc['title']}: {e}")
        per[name] = lc
    gc['locs'] = per
    col['gbp'] = gc
    set_state(COLLECT_KEY, col)
    return _set_status('gbp', ok=not errors, locations=locs, metric_bad=sorted(bad_all),
                       progress={k: {'oldest': v.get('oldest'), 'cursor': v.get('cursor'),
                                     'oldest_reason': v.get('oldest_reason')} for k, v in per.items()},
                       errors=errors[-5:], error=errors[0][:300] if errors and len(errors) == len(locs) else None)


# ======================================================================
# まとめ
# ======================================================================

def collect(force=False, budget=STEP_BUDGET_SEC):
    deadline = time.time() + budget
    out = {}
    for name, fn in (('ig', ig_collect), ('gbp', gbp_collect)):
        try:
            out[name] = fn(deadline, force=force)
        except Exception as e:
            print('sns collect error', name, e)
            out[name] = _set_status(name, ok=False, error=repr(e)[:300])
    return out


def collect_step(push_text_fn=None, get_users_fn=None):
    """5分おきの見回りから呼ばれる。毎日10時以降に1回、直近を取り直し、残りの時間で過去をさかのぼる。"""
    if not (ig_enabled() or gbp_enabled()):
        return
    if _now().hour < COLLECT_AFTER_HOUR:
        return
    col = get_state(COLLECT_KEY) or {}
    today = config.today_iso()
    ig_done = not ig_enabled() or (((col.get('ig') or {}).get('daily') == today) and (col.get('ig') or {}).get('oldest'))
    gbp_locs = ((col.get('gbp') or {}).get('locs') or {})
    gbp_done = not gbp_enabled() or (gbp_locs and all(v.get('daily') == today and v.get('oldest') for v in gbp_locs.values()))
    if ig_done and gbp_done:
        return
    collect(force=False)


def _missing_items(st, ig_days, posts, snaps):
    """取れなかった項目・制限を、画面とレポートに書き添える文にする。"""
    out = []
    ig, gbp = st.get('ig') or {}, st.get('gbp') or {}
    if not ig_enabled():
        out.append({'src': 'Instagram', 'item': 'すべて', 'why': 'まだ連携していません（SNS_SETUP.md の手順でトークンを登録）'})
    else:
        if ig.get('error'):
            out.append({'src': 'Instagram', 'item': '取得', 'why': ig['error']})
        for m in ig.get('day_bad') or []:
            out.append({'src': 'Instagram', 'item': IG_METRIC_JP.get(m, m) + '（日別）', 'why': 'APIが返しませんでした'})
        for m in ig.get('media_bad') or []:
            kind, _, name = m.partition(':')
            label = IG_METRIC_JP.get(name, name)
            out.append({'src': 'Instagram', 'item': label if label.startswith(KIND_JP.get(kind, kind)) else f"{KIND_JP.get(kind, kind)}の{label}",
                        'why': 'この種類の投稿ではAPIが返しませんでした'})
        if ig.get('oldest'):
            out.append({'src': 'Instagram', 'item': f"{ig['oldest']} より前のアカウント全体の日別",
                        'why': ig.get('oldest_reason') or 'APIが返しませんでした'})
        first_snap = min(snaps) if snaps else None
        out.append({'src': 'Instagram', 'item': '投稿ごとの閲覧数・反応の日別推移',
                    'why': 'APIは投稿ごとに「今までの合計」しか返さないため、過去の日別は取れません。'
                           + (f'{first_snap} から毎日控えているので、それ以降の伸びは出せます。' if first_snap
                              else '集め始めた日から毎日控えて、伸びを出します。')})
        out.append({'src': 'Instagram', 'item': 'フォロワー数の日別（30日より前）',
                    'why': 'APIは直近30日ぶんしか返しません。以後は毎日控えます。'})
    if not gbp_enabled():
        out.append({'src': 'GBP', 'item': 'すべて', 'why': 'まだ連携していません（SNS_SETUP.md の手順で登録）'})
    else:
        if gbp.get('error'):
            out.append({'src': 'GBP', 'item': '取得', 'why': gbp['error']})
        for e in gbp.get('errors') or []:
            if e != gbp.get('error'):
                out.append({'src': 'GBP', 'item': '取得', 'why': e})
        for m in gbp.get('metric_bad') or []:
            out.append({'src': 'GBP', 'item': GBP_METRIC_JP.get(m, m), 'why': 'APIが返しませんでした'})
        out.append({'src': 'GBP', 'item': '検索キーワードの日別',
                    'why': 'APIは月単位でしか返しません（月ごとの上位キーワードは出します）。'})
        out.append({'src': 'GBP', 'item': '直近2〜3日の数字',
                    'why': 'Google側の集計が数日遅れるため、最後の数日は0や少なめに出ることがあります（毎日取り直します）。'})
        for name, p in (gbp.get('progress') or {}).items():
            if p.get('oldest'):
                title = next((x['title'] for x in gbp.get('locations') or [] if x['name'] == name), name)
                out.append({'src': 'GBP', 'item': f"{title}：{p['oldest']} より前の日別", 'why': p.get('oldest_reason') or ''})
    return out


def data(start, end):
    """画面に返す数字一式（見るだけ）。"""
    s, e = date.fromisoformat(start), date.fromisoformat(end)
    st = _status()
    ig_days = _load_months('sns:ig:day', s, e) if ig_enabled() else {}
    posts = [p for p in (get_state(MEDIA_KEY) or []) if start <= p.get('date', '') <= end] if ig_enabled() else []
    # 投稿ごとの毎日の控え（その期間の投稿の伸びを出すため、投稿日から30日先まで）
    snaps = _load_months('sns:ig:snap', s, min(e + timedelta(days=SNAP_DAYS), _today())) if ig_enabled() else {}
    ids = {p['id'] for p in posts}
    snaps = {d: {k: v for k, v in row.items() if k in ids} for d, row in snaps.items()}
    snaps = {d: row for d, row in snaps.items() if row}
    gbp = []
    if gbp_enabled():
        for loc in (st.get('gbp') or {}).get('locations') or get_state(GBP_LOCS_KEY) or []:
            lid = loc['name'].split('/')[-1]
            kw = get_state(f'sns:gbp:kw:{lid}') or {}
            months = sorted({start[:7], end[:7]})
            gbp.append({'name': loc['name'], 'title': loc['title'], 'area': loc.get('area', ''),
                        'days': _load_months(f'sns:gbp:day:{lid}', s, e),
                        'keywords': {m: kw.get(m) for m in kw if months[0] <= m <= months[-1]}})
    col = get_state(COLLECT_KEY) or {}
    return {
        'ok': True,
        'enabled': {'ig': ig_enabled(), 'gbp': gbp_enabled()},
        'ig': {'days': ig_days, 'posts': posts, 'snaps': snaps,
               'account': {k: (st.get('ig') or {}).get(k) for k in ('username', 'followers', 'media_count', 'at')}},
        'gbp': gbp,
        'missing': _missing_items(st, ig_days, posts, snaps),
        'collected': {'ig': (col.get('ig') or {}).get('daily'),
                      'gbp': max([v.get('daily') or '' for v in ((col.get('gbp') or {}).get('locs') or {}).values()] or [''])},
        'labels': {'ig': IG_METRIC_JP, 'gbp': GBP_METRIC_JP, 'kind': KIND_JP},
    }


def probe():
    """つながるか・どの項目が取れるかを確かめる（保存はしない）。"""
    out = {'ok': True}
    if ig_enabled():
        r = {}
        try:
            u = _ig_user()
            r['account'] = {k: u.get(k) for k in ('username', 'account_type', 'followers_count', 'media_count')}
            uid = u.get('user_id') or u.get('id')
            y = _today() - timedelta(days=1)
            got, bad = _ig_day(uid, y, IG_DAY_METRICS)
            r['yesterday'] = got
            r['not_available'] = [IG_METRIC_JP.get(m, m) for m in bad]
            for days in (90, 365, 729):
                try:
                    old, _ = _ig_day(uid, _today() - timedelta(days=days), ['views', 'reach'])
                    r[f'{days}日前'] = old or '空'
                except SnsError as e:
                    r[f'{days}日前'] = '取れない：' + str(e)[:120]
        except SnsError as e:
            r['error'] = str(e)
        out['ig'] = r
    else:
        out['ig'] = {'error': 'IG_ACCESS_TOKEN が未設定です'}
    if gbp_enabled():
        r = {}
        try:
            locs = gbp_locations(refresh=True)
            r['locations'] = locs
            if locs:
                y = _today() - timedelta(days=4)
                rows, bad = gbp_fetch_days(locs[0]['name'], y, y)
                r['sample'] = rows
                r['not_available'] = [GBP_METRIC_JP.get(m, m) for m in bad]
                try:
                    old, _ = gbp_fetch_days(locs[0]['name'], _today() - timedelta(days=530), _today() - timedelta(days=530))
                    r['530日前'] = old
                except SnsError as e:
                    r['530日前'] = '取れない：' + str(e)[:120]
        except SnsError as e:
            r['error'] = str(e)
        out['gbp'] = r
    else:
        out['gbp'] = {'error': 'GBP_CLIENT_ID / GBP_CLIENT_SECRET / GBP_REFRESH_TOKEN が未設定です'}
    return out
