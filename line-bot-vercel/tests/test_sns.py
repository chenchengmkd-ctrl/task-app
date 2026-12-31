"""SNSレポート（linebot/sns.py）: Instagram・GBPの数字の読み方、さかのぼりの止め方、1日1回の取り直し、画面に返す絞り込み。

外（Instagram・Google・Supabase）にはつながない。HTTP と bot_state を、この中の偽物に差し替えて確かめる。
"""
import json
import os
import sys
from datetime import date, datetime, timedelta

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from linebot import config, sns  # noqa: E402

TODAY = date(2026, 1, 20)
NOW = datetime(2026, 1, 20, 11, 0, tzinfo=config.JST)


class Resp:
    def __init__(self, code, body):
        self.status_code, self._b, self.content, self.text = code, body, b'x', json.dumps(body)

    def json(self):
        return self._b


def ig_error(msg='bad'):
    return Resp(400, {'error': {'message': msg}})


@pytest.fixture
def env(monkeypatch):
    """bot_state を辞書にし、今日を 2026-01-20 11:00（JST）に固定する。連携の値は偽物。"""
    store = {}
    monkeypatch.setattr(sns, 'get_state', lambda k: json.loads(json.dumps(store[k])) if k in store else None)
    monkeypatch.setattr(sns, 'set_state', lambda k, v: store.__setitem__(k, json.loads(json.dumps(v))) or True)
    monkeypatch.setattr(sns, '_today', lambda: TODAY)
    monkeypatch.setattr(sns, '_now', lambda: NOW)
    monkeypatch.setattr(config, 'today_iso', lambda: TODAY.isoformat())
    monkeypatch.setattr(config, 'IG_ACCESS_TOKEN', 'IG-ENV-TOKEN')
    monkeypatch.setattr(config, 'GBP_CLIENT_ID', 'cid')
    monkeypatch.setattr(config, 'GBP_CLIENT_SECRET', 'csecret')
    monkeypatch.setattr(config, 'GBP_REFRESH_TOKEN', 'rtoken')
    monkeypatch.setattr(config, 'GBP_LOCATION', '')
    monkeypatch.setattr(sns, '_IG_TOKEN', {'v': None})
    monkeypatch.setattr(sns, '_GBP_TOKEN', {'v': 'g', 'exp': 9e18})
    return store


# ---------- Instagram の返事の読み方 ----------

def test_ig_values_reads_total_value_values_and_breakdowns():
    data = [
        {'name': 'views', 'total_value': {'value': 120}},
        {'name': 'reach', 'values': [{'value': 1}, {'value': 80}]},
        {'name': 'follows_and_unfollows', 'total_value': {'value': 5, 'breakdowns': [
            {'results': [{'dimension_values': ['FOLLOWER'], 'value': 7}, {'dimension_values': ['NON_FOLLOWER'], 'value': 2}]}]}},
    ]
    got = sns._ig_values(data)
    assert got['views'] == 120
    assert got['reach'] == 80            # values は最後の値
    assert got['follows_and_unfollows'] == 5
    assert got['follows_and_unfollows:FOLLOWER'] == 7
    assert got['follows_and_unfollows:NON_FOLLOWER'] == 2


@pytest.mark.parametrize('m,kind', [
    ({'media_product_type': 'REELS', 'media_type': 'VIDEO'}, 'REELS'),
    ({'media_product_type': 'STORY', 'media_type': 'IMAGE'}, 'STORY'),
    ({'media_product_type': 'FEED', 'media_type': 'CAROUSEL_ALBUM'}, 'CAROUSEL'),
    ({'media_product_type': 'FEED', 'media_type': 'IMAGE'}, 'FEED'),
    ({'media_type': 'VIDEO'}, 'FEED'),
])
def test_media_kind(m, kind):
    assert sns._media_kind(m) == kind


def test_jst_ts_is_midnight_in_japan():
    # 2026-01-10 00:00 JST = 2026-01-09 15:00 UTC
    assert sns._jst_ts(date(2026, 1, 10)) == int(datetime(2026, 1, 9, 15, 0, tzinfo=config.JST.__class__(timedelta(0))).timestamp())


def test_post_row_uses_japan_date_for_late_utc_posts():
    # UTC 1/9 16:30 は日本時間 1/10 01:30 → 投稿日は 1/10
    row = sns._post_row({'id': 'x', 'timestamp': '2026-01-09T16:30:00+0000', 'media_product_type': 'REELS'}, None)
    assert row['date'] == '2026-01-10'
    assert row['time'] == '01:30'
    assert row['kind'] == 'REELS'


# ---------- アカウント全体の1日分：まとめて断られたら1つずつ ----------

def test_ig_day_falls_back_to_each_metric(env, monkeypatch):
    def fake(url, params=None, **kw):
        ms = params['metric'].split(',')
        if len(ms) > 1 or ms == ['shares']:
            return ig_error()
        return Resp(200, {'data': [{'name': ms[0], 'total_value': {'value': 3}}]})
    monkeypatch.setattr(sns.requests, 'get', fake)
    got, bad = sns._ig_day('99', date(2026, 1, 10), ['views', 'reach', 'shares'])
    assert got == {'views': 3, 'reach': 3}
    assert bad == ['shares']


def test_ig_day_raises_when_every_metric_refused(env, monkeypatch):
    monkeypatch.setattr(sns.requests, 'get', lambda url, params=None, **kw: ig_error('too old'))
    with pytest.raises(sns.SnsError):
        sns._ig_day('99', date(2026, 1, 10), ['views', 'reach'])


# ---------- 過去のさかのぼり：どこで止めるか ----------

def fake_ig(oldest_ok, limit_error=False, calls=None):
    """oldest_ok より前の日は断る Instagram の偽物。limit_error なら回数制限の言葉で断る。"""
    def get(url, params=None, **kw):
        p = params or {}
        if calls is not None:
            calls.append(url)
        if url.endswith('/me'):
            return Resp(200, {'user_id': '99', 'username': 'shop', 'followers_count': 10, 'media_count': 0})
        if url.endswith('refresh_access_token'):
            return Resp(200, {'access_token': 'IG-NEW-TOKEN', 'expires_in': 5184000})
        if url.endswith('/99/insights'):
            if p.get('metric') == 'follower_count':
                return Resp(200, {'data': []})
            d = datetime.fromtimestamp(p['since'], config.JST).date()
            if d < oldest_ok:
                return ig_error('Application request limit reached' if limit_error else 'too old')
            return Resp(200, {'data': [{'name': m, 'total_value': {'value': d.day}} for m in p['metric'].split(',')]})
        if url.endswith('me/media') or url.endswith('me/stories'):
            return Resp(200, {'data': []})
        raise AssertionError('想定外の呼び出し ' + url)
    return get


def run_ig(times):
    out = None
    for _ in range(times):
        out = sns.ig_collect(9e18)
    return out


def test_backfill_marks_oldest_after_three_refusals(env, monkeypatch):
    oldest_ok = TODAY - timedelta(days=20)
    monkeypatch.setattr(sns.requests, 'get', fake_ig(oldest_ok))
    st = run_ig(10)   # 1回に8日ずつ。20日さかのぼって、そこから3回断られたら止まる
    assert st['oldest'] == oldest_ok.isoformat()
    days = sns._load_months('sns:ig:day', TODAY - timedelta(days=40), TODAY)
    assert (oldest_ok.isoformat() in days) and ((oldest_ok - timedelta(days=1)).isoformat() not in days)
    assert days[(TODAY - timedelta(days=1)).isoformat()]['views'] == (TODAY - timedelta(days=1)).day


def test_backfill_does_not_stop_on_rate_limit(env, monkeypatch):
    monkeypatch.setattr(sns.requests, 'get', fake_ig(TODAY - timedelta(days=5), limit_error=True))
    st = run_ig(6)
    assert not st.get('oldest')       # 回数制限は「ここより前は無い」ではない。次の見回りで続ける


def test_backfill_steps_at_most_eight_days_per_run(env, monkeypatch):
    calls = []
    monkeypatch.setattr(sns.requests, 'get', fake_ig(TODAY - timedelta(days=400), calls=calls))
    sns.ig_collect(9e18)
    day_calls = [c for c in calls if c.endswith('/99/insights')]
    # 直近3日 + フォロワー1回 + さかのぼり8日
    assert len(day_calls) == sns.IG_REFRESH_DAYS + 1 + 8


def test_refreshed_token_is_stored_encrypted(env, monkeypatch):
    monkeypatch.setattr(sns.requests, 'get', fake_ig(TODAY - timedelta(days=2)))
    sns.ig_collect(9e18)
    raw = json.dumps(env)
    assert 'IG-NEW-TOKEN' not in raw and 'IG-ENV-TOKEN' not in raw
    sns._IG_TOKEN['v'] = None
    assert sns._ig_token() == 'IG-NEW-TOKEN'


def test_token_falls_back_to_env_when_env_changed(env, monkeypatch):
    monkeypatch.setattr(sns.requests, 'get', fake_ig(TODAY - timedelta(days=2)))
    sns.ig_collect(9e18)
    monkeypatch.setattr(config, 'IG_ACCESS_TOKEN', 'IG-ENV-TOKEN-2')   # 環境変数を入れ替えた
    sns._IG_TOKEN['v'] = None
    assert sns._ig_token() == 'IG-ENV-TOKEN-2'


# ---------- 投稿ごとの合計と、毎日の控え ----------

def test_media_snapshot_only_for_posts_within_30_days(env, monkeypatch):
    new_ts = (NOW - timedelta(days=3)).strftime('%Y-%m-%dT03:00:00+0000')
    old_ts = (NOW - timedelta(days=45)).strftime('%Y-%m-%dT03:00:00+0000')

    def get(url, params=None, **kw):
        if url.endswith('me/media'):
            return Resp(200, {'data': [
                {'id': 'new', 'media_product_type': 'REELS', 'media_type': 'VIDEO', 'timestamp': new_ts},
                {'id': 'old', 'media_product_type': 'FEED', 'media_type': 'IMAGE', 'timestamp': old_ts}]})
        if url.endswith('me/stories'):
            return Resp(200, {'data': []})
        ms = params['metric'].split(',')
        if 'ig_reels_avg_watch_time' in ms:
            return ig_error()
        return Resp(200, {'data': [{'name': m, 'values': [{'value': 50}]} for m in ms]})
    monkeypatch.setattr(sns.requests, 'get', get)
    n, bad = sns.ig_collect_media(9e18)
    assert n == 2
    assert bad == ['REELS:ig_reels_avg_watch_time']
    snap = env[f'sns:ig:snap:{TODAY:%Y-%m}'][TODAY.isoformat()]
    assert set(snap) == {'new'}
    assert snap['new'] == [50, 50, 50]


# ---------- GBP の返事の読み方 ----------

def gbp_series(start, end, metrics, skip_day=None):
    out, d = [], start
    for m in metrics:
        dv, d = [], start
        while d <= end:
            item = {'date': {'year': d.year, 'month': d.month, 'day': d.day}}
            if d != skip_day:
                item['value'] = str(d.day)
            dv.append(item)
            d += timedelta(days=1)
        out.append({'dailyMetric': m, 'timeSeries': {'datedValues': dv}})
    return {'multiDailyMetricTimeSeries': [{'dailyMetricTimeSeries': out}]}


def test_gbp_missing_value_is_zero_and_every_day_present(env, monkeypatch):
    s, e = date(2026, 1, 1), date(2026, 1, 3)
    monkeypatch.setattr(sns, '_gbp_get', lambda url, params=None: gbp_series(s, e, list(sns.GBP_METRICS), skip_day=date(2026, 1, 2)))
    rows, bad = sns.gbp_fetch_days('locations/1', s, e)
    assert sorted(rows) == ['2026-01-01', '2026-01-02', '2026-01-03']
    assert rows['2026-01-02']['dir'] == 0          # 値の無い日は0
    assert rows['2026-01-03']['maps_m'] == 3
    assert bad == []


def test_gbp_refused_metric_is_reported(env, monkeypatch):
    s = e = date(2026, 1, 1)

    def get(url, params=None):
        ms = [v for k, v in params if k == 'dailyMetrics']
        if 'BUSINESS_FOOD_ORDERS' in ms:
            raise sns.SnsError('GBP 400: bad metric')
        return gbp_series(s, e, ms)
    monkeypatch.setattr(sns, '_gbp_get', get)
    rows, bad = sns.gbp_fetch_days('locations/1', s, e)
    assert bad == ['food']
    assert 'food' not in rows['2026-01-01'] and rows['2026-01-01']['calls'] == 1


def test_gbp_all_refused_raises_original_error(env, monkeypatch):
    def get(url, params=None):
        raise sns.SnsError('GBP 400: range too old')
    monkeypatch.setattr(sns, '_gbp_get', get)
    with pytest.raises(sns.SnsError, match='range too old'):
        sns.gbp_fetch_days('locations/1', date(2024, 1, 1), date(2024, 1, 2))


def test_gbp_keywords_value_and_threshold(env, monkeypatch):
    monkeypatch.setattr(sns, '_gbp_get', lambda url, params=None: {'searchKeywordsCounts': [
        {'searchKeyword': 'b', 'insightsValue': {'threshold': '15'}},
        {'searchKeyword': 'a', 'insightsValue': {'value': '40'}}]})
    assert sns.gbp_keywords('locations/1', '2026-01') == [{'k': 'a', 'v': 40}, {'k': 'b', 'lt': 15}]


# ---------- 1日1回の取り直し ----------

def test_collect_step_waits_until_10am(env, monkeypatch):
    called = []
    monkeypatch.setattr(sns, '_now', lambda: NOW.replace(hour=9, minute=59))
    monkeypatch.setattr(sns, 'collect', lambda **kw: called.append(1))
    sns.collect_step()
    assert called == []


def test_collect_step_skips_when_today_done_and_backfill_finished(env, monkeypatch):
    called = []
    env[sns.COLLECT_KEY] = {'ig': {'daily': TODAY.isoformat(), 'oldest': '2025-01-01'},
                            'gbp': {'locs': {'locations/1': {'daily': TODAY.isoformat(), 'oldest': '2024-08-01'}}}}
    monkeypatch.setattr(sns, 'collect', lambda **kw: called.append(1))
    sns.collect_step()
    assert called == []


def test_collect_step_runs_while_backfill_unfinished(env, monkeypatch):
    called = []
    env[sns.COLLECT_KEY] = {'ig': {'daily': TODAY.isoformat()},
                            'gbp': {'locs': {'locations/1': {'daily': TODAY.isoformat(), 'oldest': '2024-08-01'}}}}
    monkeypatch.setattr(sns, 'collect', lambda **kw: called.append(1))
    sns.collect_step()
    assert called == [1]


def test_collect_step_does_nothing_without_any_connection(env, monkeypatch):
    called = []
    monkeypatch.setattr(config, 'IG_ACCESS_TOKEN', '')
    monkeypatch.setattr(config, 'GBP_REFRESH_TOKEN', '')
    monkeypatch.setattr(sns, 'collect', lambda **kw: called.append(1))
    sns.collect_step()
    assert called == []


# ---------- 画面に返す数字の絞り込み ----------

def test_data_filters_posts_and_snapshots_to_period(env):
    env[sns.MEDIA_KEY] = [
        {'id': 'in', 'date': '2026-01-10', 'kind': 'REELS', 'm': {}},
        {'id': 'out', 'date': '2025-12-01', 'kind': 'FEED', 'm': {}},
    ]
    env['sns:ig:snap:2026-01'] = {'2026-01-11': {'in': [1, 1, 1], 'out': [9, 9, 9]}, '2026-01-12': {'out': [9, 9, 9]}}
    env['sns:ig:day:2026-01'] = {'2026-01-09': {'views': 1}, '2026-01-10': {'views': 2}}
    d = sns.data('2026-01-10', '2026-01-15')
    assert [p['id'] for p in d['ig']['posts']] == ['in']
    assert d['ig']['snaps'] == {'2026-01-11': {'in': [1, 1, 1]}}
    assert list(d['ig']['days']) == ['2026-01-10']


def test_missing_lists_unconnected_sources(env, monkeypatch):
    monkeypatch.setattr(config, 'IG_ACCESS_TOKEN', '')
    monkeypatch.setattr(config, 'GBP_REFRESH_TOKEN', '')
    items = sns.data('2026-01-10', '2026-01-15')['missing']
    assert {(x['src'], x['item']) for x in items} == {('Instagram', 'すべて'), ('GBP', 'すべて')}


# ---------- 見直しの指摘（2026-12-31）を再現するテスト ----------

def test_connection_error_does_not_leak_token(env, monkeypatch):
    """つながらなかった時のエラー文に、トークン（URLのaccess_token）を残さない"""
    def boom(url, params=None, **kw):
        raise sns.requests.exceptions.ConnectionError(
            f"HTTPSConnectionPool: Max retries exceeded with url: /v23.0/me?fields=x&access_token={params.get('access_token')}")
    monkeypatch.setattr(sns.requests, 'get', boom)
    sns.collect(force=True, budget=5)
    assert 'IG-ENV-TOKEN' not in json.dumps(env)


def test_scrub_removes_tokens():
    s = sns._scrub("url: /me?fields=a&access_token=IGAAxyz123&x=1 token IGAAabc")
    assert 'IGAAxyz123' not in s and 'IGAAabc' not in s


def test_rate_limit_during_fallback_does_not_mark_metric_bad(env, monkeypatch):
    """1つずつの聞き直しの途中で回数制限にかかっても、その指標を「取れない」にしない"""
    def fake(url, params=None, **kw):
        ms = params['metric'].split(',')
        if len(ms) > 1:
            return ig_error()
        if ms == ['reach']:
            return Resp(400, {'error': {'message': 'Application request limit reached', 'code': 4}})
        return Resp(200, {'data': [{'name': ms[0], 'total_value': {'value': 1}}]})
    monkeypatch.setattr(sns.requests, 'get', fake)
    with pytest.raises(sns.SnsError) as ei:
        sns._ig_day('99', date(2026, 1, 10), ['views', 'reach', 'shares'])
    assert ei.value.transient


def test_backfill_ignores_limit_word_in_permanent_error(env, monkeypatch):
    """古すぎる日を断る文に limit という語が入っていても、回数制限と取り違えない（コードで見分ける）"""
    oldest_ok = TODAY - timedelta(days=6)
    monkeypatch.setattr(sns.requests, 'get', fake_ig(oldest_ok))
    real = fake_ig(oldest_ok)

    def get(url, params=None, **kw):
        r = real(url, params, **kw)
        if r.status_code == 400:
            return Resp(400, {'error': {'message': 'since is beyond the limit of retention', 'code': 100}})
        return r
    monkeypatch.setattr(sns.requests, 'get', get)
    st = run_ig(6)
    assert st['oldest'] == oldest_ok.isoformat()


def test_auth_error_does_not_mark_oldest(env, monkeypatch):
    """権限エラーは「ここより前は無い」ではない"""
    real = fake_ig(TODAY - timedelta(days=400))

    def get(url, params=None, **kw):
        if url.endswith('/99/insights') and params.get('metric') != 'follower_count':
            d = datetime.fromtimestamp(params['since'], config.JST).date()
            if d < TODAY - timedelta(days=4):
                return Resp(400, {'error': {'message': 'missing permission', 'code': 10}})
        return real(url, params, **kw)
    monkeypatch.setattr(sns.requests, 'get', get)
    for _ in range(5):
        st = sns.ig_collect(9e18, force=True)
    assert not st.get('oldest')


def test_failed_login_backs_off(env, monkeypatch):
    """つながらない時は、5分ごとに試し続けない（次に試す時刻を置く）"""
    calls = []

    def get(url, params=None, **kw):
        calls.append(url)
        return Resp(400, {'error': {'message': 'Invalid OAuth access token', 'code': 190}})
    monkeypatch.setattr(sns.requests, 'get', get)
    monkeypatch.setattr(config, 'GBP_REFRESH_TOKEN', '')
    sns.collect_step()
    n = len(calls)
    assert n > 0
    sns.collect_step()
    assert len(calls) == n


def test_gbp_unapproved_backs_off(env, monkeypatch):
    calls = []
    monkeypatch.setattr(config, 'IG_ACCESS_TOKEN', '')

    def get(url, params=None):
        calls.append(url)
        raise sns.SnsError('GBP 429: quota', status=429, transient=True)
    monkeypatch.setattr(sns, '_gbp_get', get)
    sns.collect_step()
    n = len(calls)
    assert n > 0
    sns.collect_step()
    assert len(calls) == n


def test_daily_done_is_saved_before_backfill(env, monkeypatch):
    """毎日の分が済んだことは、さかのぼりの前に保存する（途中で止められても、取り直しを繰り返さない）"""
    monkeypatch.setattr(sns.requests, 'get', fake_ig(TODAY - timedelta(days=400)))
    saved_daily = []
    real_set = sns.set_state

    def spy(k, v):
        if k == sns.COLLECT_KEY:
            saved_daily.append((v.get('ig') or {}).get('daily'))
        return real_set(k, v)
    monkeypatch.setattr(sns, 'set_state', spy)
    real_day = sns._ig_day
    n = {'c': 0}

    def day(uid, d, metrics, deadline=None):
        n['c'] += 1
        if n['c'] > sns.IG_REFRESH_DAYS:      # さかのぼりに入ったところで止められた
            raise KeyboardInterrupt
        return real_day(uid, d, metrics)
    monkeypatch.setattr(sns, '_ig_day', day)
    with pytest.raises(KeyboardInterrupt):
        sns.ig_collect(9e18)
    assert TODAY.isoformat() in saved_daily


def test_follower_end_time_is_previous_day():
    """end_time（太平洋時間のその日の終わり）は、前の日の数字"""
    data = [{'values': [{'value': 3, 'end_time': '2026-12-30T08:00:00+0000'},
                        {'value': 4, 'end_time': '2026-07-30T07:00:00+0000'}]}]
    assert sns._follower_days(data) == {'2026-12-29': 3, '2026-07-29': 4}


def test_post_url_must_be_https():
    row = sns._post_row({'id': 'x', 'timestamp': '2026-01-09T03:00:00+0000', 'permalink': 'javascript:alert(1)',
                         'thumbnail_url': 'javascript:x'}, None)
    assert row['url'] == '' and row['thumb'] == ''


def test_gbp_400_on_recent_range_is_not_oldest(env, monkeypatch):
    """約18か月より新しい期間で400が出ても「ここより前は無い」にしない"""
    monkeypatch.setattr(config, 'IG_ACCESS_TOKEN', '')
    monkeypatch.setattr(sns, 'gbp_locations', lambda refresh=False: [{'name': 'locations/1', 'title': 'A'}])
    monkeypatch.setattr(sns, 'gbp_keywords', lambda loc, mo: [])
    t = {'n': 0}

    def fetch(loc, s, e):
        t['n'] += 1
        if t['n'] == 1:
            return {}, []
        raise sns.SnsError('GBP 400: something else', status=400)
    monkeypatch.setattr(sns, 'gbp_fetch_days', fetch)
    st = sns.gbp_collect(9e18, force=True)
    assert not (st['progress']['locations/1'] or {}).get('oldest')


# ---------- 2回目の見直し（2026-12-31）を再現するテスト ----------

def advance(monkeypatch, minutes):
    """時計を進める"""
    cur = sns._now()
    monkeypatch.setattr(sns, '_now', lambda: cur + timedelta(minutes=minutes))


def gbp_two_stores(env, monkeypatch, bad_store_error):
    monkeypatch.setattr(config, 'IG_ACCESS_TOKEN', '')
    monkeypatch.setattr(sns, 'gbp_locations', lambda refresh=False: [{'name': 'locations/A', 'title': 'A'},
                                                                      {'name': 'locations/B', 'title': 'B'}])
    monkeypatch.setattr(sns, 'gbp_keywords', lambda loc, mo: [])
    calls = []

    def fetch(loc, s, e):
        calls.append(loc)
        if loc == 'locations/A':
            raise bad_store_error
        return {}, []
    monkeypatch.setattr(sns, 'gbp_fetch_days', fetch)
    return calls


def test_gbp_store_error_backs_off_that_store_only(env, monkeypatch):
    """1つの店で決まって断られても、5分ごとに聞き直さない。ほかの店は進める"""
    calls = gbp_two_stores(env, monkeypatch, sns.SnsError('GBP 404: not found', status=404))
    sns.collect_step()
    assert 'locations/B' in calls and 'locations/A' in calls
    b_prog = env[sns.COLLECT_KEY]['gbp']['locs']['locations/B']
    assert b_prog.get('oldest')                   # B はさかのぼりまで済む
    n = calls.count('locations/A')
    sns.collect_step()
    assert calls.count('locations/A') == n        # A は時間をあけるまで聞かない


def test_gbp_recent_400_does_not_loop(env, monkeypatch):
    calls = gbp_two_stores(env, monkeypatch, sns.SnsError('GBP 400: bad', status=400))
    sns.collect_step()
    n = len(calls)
    sns.collect_step()
    assert len(calls) == n


def test_gbp_forgets_stores_no_longer_listed(env, monkeypatch):
    env[sns.COLLECT_KEY] = {'gbp': {'locs': {'locations/OLD': {'daily': '2025-01-01'}}}}
    calls = gbp_two_stores(env, monkeypatch, sns.SnsError('x', status=404))
    sns.gbp_collect(9e18)
    assert 'locations/OLD' not in env[sns.COLLECT_KEY]['gbp']['locs']


def test_ig_backfill_transient_backs_off_and_eventually_stops(env, monkeypatch):
    """古い日だけ決まって「一時的な障害」を返しても、5分ごとに聞き続けず、いずれ「ここより前は取れない」にする"""
    oldest_ok = TODAY - timedelta(days=6)
    real = fake_ig(oldest_ok)
    calls = []

    def get(url, params=None, **kw):
        calls.append(url)
        r = real(url, params, **kw)
        if r.status_code == 400:
            return Resp(500, {'error': {'message': 'An unknown error occurred', 'code': 1}})
        return r
    monkeypatch.setattr(sns.requests, 'get', get)
    monkeypatch.setattr(config, 'GBP_REFRESH_TOKEN', '')
    sns.collect_step()
    n = len(calls)
    sns.collect_step()
    assert len(calls) == n                        # すぐには聞き直さない
    for _ in range(30):
        advance(monkeypatch, 61)
        sns.collect_step()
    assert env[sns.COLLECT_KEY]['ig'].get('oldest') == oldest_ok.isoformat()


def test_metric_refused_only_on_old_days_still_read_for_recent_days(env, monkeypatch):
    """古い日でだけ断られる指標を、最近の日の取り直しから外さない"""
    real = fake_ig(TODAY - timedelta(days=400))

    def get(url, params=None, **kw):
        if url.endswith('/99/insights') and params.get('metric') != 'follower_count':
            d = datetime.fromtimestamp(params['since'], config.JST).date()
            if 'saves' in params['metric'].split(',') and d < TODAY - timedelta(days=5):
                return ig_error('saves not available for this date')
        return real(url, params, **kw)
    monkeypatch.setattr(sns.requests, 'get', get)
    sns.ig_collect(9e18)                         # さかのぼりで古い日に saves が断られる
    st = sns.ig_collect(9e18, force=True)        # もう一度、最近の日を取り直す
    assert 'saves' not in st['day_bad']
    y = (TODAY - timedelta(days=1)).isoformat()
    assert sns._load_months('sns:ig:day', TODAY - timedelta(days=2), TODAY)[y]['saves'] == (TODAY - timedelta(days=1)).day


def test_auth_error_in_daily_waits_six_hours(env, monkeypatch):
    real = fake_ig(TODAY - timedelta(days=400))

    def get(url, params=None, **kw):
        if url.endswith('/99/insights'):
            return Resp(400, {'error': {'message': 'permission', 'code': 10}})
        return real(url, params, **kw)
    monkeypatch.setattr(sns.requests, 'get', get)
    sns.ig_collect(9e18)
    ra = datetime.fromisoformat(env[sns.COLLECT_KEY]['ig']['retry_at'])
    assert ra - NOW >= timedelta(hours=6)


def test_gbp_auth_error_waits_six_hours(env, monkeypatch):
    monkeypatch.setattr(config, 'IG_ACCESS_TOKEN', '')

    def get(url, params=None):
        raise sns.SnsError('GBP 403: denied', status=403, auth=True)
    monkeypatch.setattr(sns, '_gbp_get', get)
    sns.gbp_collect(9e18)
    ra = datetime.fromisoformat(env[sns.COLLECT_KEY]['gbp']['retry_at'])
    assert ra - NOW >= timedelta(hours=6)


# ---------- 直した仕組みが動くことの確認 ----------

def test_retry_resumes_after_wait(env, monkeypatch):
    calls = []
    state = {'ok': False}
    real = fake_ig(TODAY - timedelta(days=400))

    def get(url, params=None, **kw):
        calls.append(url)
        if not state['ok']:
            return Resp(400, {'error': {'message': 'Invalid OAuth access token', 'code': 190}})
        return real(url, params, **kw)
    monkeypatch.setattr(sns.requests, 'get', get)
    monkeypatch.setattr(config, 'GBP_REFRESH_TOKEN', '')
    sns.collect_step()
    state['ok'] = True
    advance(monkeypatch, 361)
    n = len(calls)
    sns.collect_step()
    assert len(calls) > n
    assert 'retry_at' not in env[sns.COLLECT_KEY]['ig']
    assert env[sns.COLLECT_KEY]['ig']['daily'] == TODAY.isoformat()


def test_bad_metrics_are_retried_next_week(env, monkeypatch):
    asked = []
    real = fake_ig(TODAY - timedelta(days=400))

    def get(url, params=None, **kw):
        if url.endswith('/99/insights'):
            asked.append(params.get('metric'))
        return real(url, params, **kw)
    monkeypatch.setattr(sns.requests, 'get', get)
    env[sns.STATUS_KEY] = {'ig': {'day_bad': ['reach'], 'bad_week': '2025-W01'}}
    sns.ig_collect(9e18)
    assert any('reach' in (m or '').split(',') for m in asked)


def test_oldest_by_error_is_rechecked_weekly(env, monkeypatch):
    monkeypatch.setattr(sns.requests, 'get', fake_ig(TODAY - timedelta(days=400)))
    env[sns.COLLECT_KEY] = {'ig': {'daily': TODAY.isoformat(), 'oldest': (TODAY - timedelta(days=30)).isoformat(),
                                   'oldest_by': 'error', 'cursor': (TODAY - timedelta(days=31)).isoformat(), 'fails': 3}}
    st = sns.ig_collect(9e18)
    assert not st.get('oldest')


def test_keyword_months_backfill_to_18(env, monkeypatch):
    monkeypatch.setattr(config, 'IG_ACCESS_TOKEN', '')
    monkeypatch.setattr(sns, 'gbp_locations', lambda refresh=False: [{'name': 'locations/1', 'title': 'A'}])
    monkeypatch.setattr(sns, 'gbp_fetch_days', lambda loc, s, e: ({}, []))
    monkeypatch.setattr(sns, 'gbp_keywords', lambda loc, mo: [{'k': mo, 'v': 1}])
    for _ in range(25):
        sns.gbp_collect(9e18)
    kw = env['sns:gbp:kw:1']
    assert len(kw) == 18 and max(kw) == '2026-01' and min(kw) == '2024-08'
    assert env[sns.COLLECT_KEY]['gbp']['locs']['locations/1']['kw_done']


def call_api(monkeypatch, body):
    import io
    import app as appmod
    from linebot import dash
    monkeypatch.setattr(dash, 'check_key', lambda k: (True, False))
    monkeypatch.setattr(sns, 'data', lambda s, e: {'ok': True, 's': s, 'e': e})
    raw = json.dumps(body).encode()
    got = {}
    out = appmod._handle_sns({'CONTENT_LENGTH': str(len(raw)), 'wsgi.input': io.BytesIO(raw)},
                             lambda status, headers: got.setdefault('status', status))
    return got['status'], json.loads(out[0])


def test_api_rejects_unknown_op(monkeypatch):
    st, _ = call_api(monkeypatch, {'key': 'k' * 8, 'op': 'oops', 'start': '2026-01-01', 'end': '2026-01-02'})
    assert st.startswith('400')


def test_api_accepts_slash_dates(monkeypatch):
    st, body = call_api(monkeypatch, {'key': 'k' * 8, 'start': '2026/1/5', 'end': '2026/1/7'})
    assert st.startswith('200') and body['s'] == '2026-01-05' and body['e'] == '2026-01-07'


def test_api_range_limit(monkeypatch):
    st, _ = call_api(monkeypatch, {'key': 'k' * 8, 'start': '2023-01-01', 'end': '2026-01-07'})
    assert st.startswith('400')
    st, _ = call_api(monkeypatch, {'key': 'k' * 8, 'start': '2023-02-01', 'end': '2026-01-07'})
    assert st.startswith('200')
