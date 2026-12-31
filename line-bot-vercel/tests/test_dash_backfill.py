"""過ぎた日の注文の中身を読む見回り(dash.backfill_step)。外(USENレジ・Supabase)にはつながない。"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from linebot import airregi_web, config, dash, usen  # noqa: E402

TODAY = '2026-12-31'


class World:
    def __init__(self):
        self.state = {}      # 保存先
        self.slips = {}      # 日付 → [(伝票の番号, 注文の数。None は詳細を開けない伝票)]
        self.broken = set()  # 開いても中身が読めない伝票
        self.searched = []   # 検索した日(順番)
        self.opened = []     # 詳細を開いた伝票
        self.now = 1000.0
        self.search_sec = 1.0


@pytest.fixture
def w(monkeypatch):
    w = World()
    monkeypatch.setattr(config, 'today_iso', lambda: TODAY)
    monkeypatch.setattr(usen, 'is_enabled', lambda: True)
    monkeypatch.setattr(airregi_web, 'is_enabled', lambda: False)
    monkeypatch.setattr(dash, 'get_state', lambda k: w.state.get(k))
    monkeypatch.setattr(dash, 'set_state', lambda k, v: w.state.__setitem__(k, v))
    monkeypatch.setattr(dash.time, 'time', lambda: w.now)

    def search(a, b):
        w.searched.append(a)
        w.now += w.search_sec
        return a

    def parse(day):
        return [{'id': i, 'date': day, 'args': None if n is None else ['a'], 'n': n} for i, n in w.slips.get(day, [])]

    def fill_items(day, html, orders, limit=30):
        """本物と同じ決まり: まだ読んでいない伝票を limit 件まで開いて保存し、読み残しの数を返す。"""
        cache = w.state.setdefault('usen:items3:' + day, {})
        for o in [o for o in orders if o['id'] not in cache and o['args']][:limit]:
            w.opened.append(o['id'])
            if o['id'] not in w.broken:
                cache[o['id']] = {'items': [{'name': '品', 'qty': 1}] * o['n']}
        for o in orders:
            o['items'] = (cache.get(o['id']) or {}).get('items', [])
        return sum(1 for o in orders if o['id'] not in cache and o['args'])

    monkeypatch.setattr(usen, '_search', search)
    monkeypatch.setattr(usen, 'parse_slips', parse)
    monkeypatch.setattr(usen, '_fill_items', fill_items)
    return w


def cursor(w):
    return w.state['dash:backfill:usen']['cursor']


def test_walks_back_many_days_in_one_step(w):
    """1回の見回りで、時間の中で何日も進む(見回りは数時間に1回しか来ないことがある)。"""
    w.slips = {f'2026-12-{d:02d}': [(f's{d}', 2)] for d in range(20, 31)}
    dash.backfill_step()
    assert w.searched[:3] == ['2026-12-30', '2026-12-29', '2026-12-28'] and len(w.searched) >= 5
    assert 's30' in w.state['usen:items3:2026-12-30']


def test_stops_within_the_time_budget(w):
    w.search_sec = 5.0
    dash.backfill_step()
    assert 1 <= len(w.searched) <= 1 + dash.BACKFILL_SEC // 5
    assert w.now - 1000 <= dash.BACKFILL_SEC + 5


def test_slip_with_no_items_does_not_block_the_days_before(w):
    """注文が0件の伝票(読めてはいる)があっても、その日で止まらない。"""
    w.slips = {'2026-12-30': [('a', 2), ('zero', 0)], '2026-12-29': [('b', 1)]}
    dash.backfill_step()
    assert 'zero' in w.state['usen:items3:2026-12-30'] and 'b' in w.state['usen:items3:2026-12-29']
    dash.backfill_step()
    assert w.opened.count('zero') == 1  # 開き直さない


def test_slip_that_cannot_be_opened_does_not_block(w):
    w.slips = {'2026-12-30': [('noargs', None)], '2026-12-29': [('b', 1)]}
    dash.backfill_step()
    assert 'b' in w.state['usen:items3:2026-12-29']


def test_unreadable_slip_is_retried_then_skipped_until_tomorrow(w):
    """開いても読めない伝票は、何回か試してから先へ進む(その日より前が、ずっと読まれないままにならない)。"""
    w.slips = {'2026-12-30': [('bad', 2)], '2026-12-29': [('b', 1)]}
    w.broken = {'bad'}
    for _ in range(dash.BACKFILL_TRIES - 1):
        dash.backfill_step()
        assert cursor(w) == '2026-12-30' and 'usen:items3:2026-12-29' not in w.state
    dash.backfill_step()
    assert 'b' in w.state['usen:items3:2026-12-29'] and w.opened.count('bad') == dash.BACKFILL_TRIES


def test_day_with_many_slips_continues_next_time_without_being_skipped(w):
    """30件より多い日は、次の見回りで続きを読む。進んでいる間は、あきらめて飛ばさない。"""
    w.slips = {'2026-12-30': [(f's{i}', 1) for i in range(100)], '2026-12-29': [('b', 1)]}
    for n in (30, 60, 90):
        dash.backfill_step()
        assert len(w.state['usen:items3:2026-12-30']) == n and cursor(w) == '2026-12-30'
    dash.backfill_step()
    assert len(w.state['usen:items3:2026-12-30']) == 100 and 'b' in w.state['usen:items3:2026-12-29']


def test_after_two_days_starts_again_from_yesterday(w, monkeypatch):
    """2日たったら昨日からやり直す(前の日に直した伝票＝黒伝票を拾う)。2026-12-31 依頼者: 毎日から2日に1回へ。"""
    w.slips = {'2026-12-30': [('a', 1)]}
    dash.backfill_step()
    assert cursor(w) < '2026-12-30'
    monkeypatch.setattr(config, 'today_iso', lambda: '2027-01-02')
    w.slips['2026-12-30'].append(('black', 1))
    w.searched.clear()
    dash.backfill_step()
    assert w.searched[0] == '2027-01-01' and 'black' in w.state['usen:items3:2026-12-30']


def test_goes_back_45_days_and_then_rests(w):
    w.search_sec = 0.01
    dash.backfill_step()
    assert len(w.searched) == dash.BACKFILL_DAYS and w.searched[-1] == '2026-11-16'
    dash.backfill_step()
    assert len(w.searched) == dash.BACKFILL_DAYS  # 今日の分は終わり。もう行かない


def test_error_on_one_day_is_retried_next_time(w, monkeypatch):
    def boom(a, b):
        raise RuntimeError('レジにつながらない')
    monkeypatch.setattr(usen, '_search', boom)
    dash.backfill_step()  # 落ちない
    assert w.state.get('dash:backfill:usen', {}).get('cursor', '2026-12-30') == '2026-12-30'


def test_real_fill_items_reports_how_many_are_left(monkeypatch):
    """本物の _fill_items は、読み残しの数を返す(注文0件で読めた伝票・開けない伝票は数えない)。"""
    saved = {'usen:items3:2026-12-30': {'old': {'items': []}}}
    from linebot import supabase_client
    monkeypatch.setattr(supabase_client, 'get_state', lambda k: saved.get(k))
    monkeypatch.setattr(supabase_client, 'set_state', lambda k, v: saved.__setitem__(k, v))
    monkeypatch.setattr(usen, '_session', lambda: None)
    monkeypatch.setattr(usen, '_open_detail', lambda s, page, args: 'ng' if args == ['bad'] else 'ok')
    monkeypatch.setattr(usen, '_items_from_detail', lambda d: None if d == 'ng' else [])
    monkeypatch.setattr(usen, '_search', lambda a, b: 'list')
    orders = [{'id': 'old', 'args': ['x']}, {'id': 'new', 'args': ['y']}, {'id': 'bad', 'args': ['bad']}, {'id': 'noargs', 'args': None}]
    assert usen._fill_items('2026-12-30', 'list', orders) == 1
    assert set(saved['usen:items3:2026-12-30']) == {'old', 'new'}


def test_starts_over_only_every_two_days(w, monkeypatch):
    """読み直しは2日に1回(2026-12-31 依頼者)。次の日は、やり直さない。途中なら続きだけ読む。"""
    w.search_sec = 0.01
    dash.backfill_step()
    n = len(w.searched)
    monkeypatch.setattr(config, 'today_iso', lambda: '2027-01-01')
    dash.backfill_step()
    assert len(w.searched) == n  # 次の日は行かない
    monkeypatch.setattr(config, 'today_iso', lambda: '2027-01-02')
    dash.backfill_step()
    assert w.searched[n] == '2027-01-01' and len(w.searched) == n + dash.BACKFILL_DAYS


def test_unfinished_walk_continues_on_the_next_day(w, monkeypatch):
    w.search_sec = 5.0
    dash.backfill_step()
    last = w.searched[-1]
    monkeypatch.setattr(config, 'today_iso', lambda: '2027-01-01')
    n = len(w.searched)
    dash.backfill_step()
    assert w.searched[n] < last  # 昨日からやり直さず、続きから


def test_broken_saved_day_starts_over(w):
    """保存の日付がおかしくても止まらず、昨日からやり直す。"""
    for bad in (20261231, 'x', None, '2099-01-01'):
        w.state['dash:backfill:usen'] = {'today': bad, 'cursor': '2026-12-01'}
        w.searched.clear()
        dash.backfill_step()
        assert w.searched and w.searched[0] == '2026-12-30', bad
