"""日報の同期: サーバーのその日が空のとき、中身のある日報を断らない。"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from linebot import nippo_sync as ns  # noqa: E402

DAY = '2026-01-10'


def run_push(monkeypatch, old, rep):
    prefix, _ = ns.keys_for('usen')
    saved = []
    monkeypatch.setattr(ns, '_existing', lambda keys: {prefix + DAY: old} if old else {})
    monkeypatch.setattr(ns, '_upsert', lambda rows: saved.extend(rows) or True)
    return ns.push({DAY: rep}, None, 'usen'), saved


def test_filled_replaces_empty_even_if_base_is_old(monkeypatch):
    """前に揃えた時刻（_b）が古くても、サーバーが空なら受け取る（断ると端末が送り続けて止まらない）"""
    old = {'date': DAY, 'customers': [], '_u': 5000}
    rep = {'date': DAY, 'customers': [{'id': 1}], '_u': 4000, '_b': 1000}
    r, saved = run_push(monkeypatch, old, rep)
    assert r['reports'] == {}
    assert saved[0]['value']['customers'] == [{'id': 1}]
    assert '_b' not in saved[0]['value']


def test_filled_vs_filled_with_old_base_is_returned(monkeypatch):
    old = {'date': DAY, 'customers': [{'id': 2}], '_u': 5000}
    rep = {'date': DAY, 'customers': [{'id': 1}], '_u': 6000, '_b': 1000}
    r, saved = run_push(monkeypatch, old, rep)
    assert r['reports'] == {DAY: old}
    assert saved == []


def test_empty_never_replaces_filled(monkeypatch):
    old = {'date': DAY, 'customers': [{'id': 2}], '_u': 5000}
    rep = {'date': DAY, 'customers': [], '_u': 6000, '_b': 5000}
    r, saved = run_push(monkeypatch, old, rep)
    assert r['reports'] == {DAY: old}
    assert saved == []


def test_reservations_on_empty_day_are_kept(monkeypatch):
    """サーバーの日に予約・メモだけがあるとき、受け取っても予約は消さない。端末にも届くように時刻を進める"""
    old = {'date': DAY, 'customers': [], 'rsvs': {'a': {'n': 2}, 'b': {'n': 3}}, '_u': 5000}
    rep = {'date': DAY, 'customers': [{'id': 1}], 'rsvs': {'b': {'n': 4}}, '_u': 4000, '_b': 1000}
    r, saved = run_push(monkeypatch, old, rep)
    v = saved[0]['value']
    assert r['reports'] == {}
    assert v['customers'] == [{'id': 1}]
    assert v['rsvs'] == {'a': {'n': 2}, 'b': {'n': 4}}
    assert v['_u'] > 5000


def test_reservations_are_kept_without_base(monkeypatch):
    """端末がその日をまだ受け取っていない（_b なし）ときも、サーバーの予約・メモを消さない"""
    old = {'date': DAY, 'customers': [], 'rsvs': {'a': {'n': 2}}, 'memos': {'m': 'x'}, 'subs': {'s': 'y'}, '_u': 5000}
    rep = {'date': DAY, 'customers': [{'id': 1}], '_u': 6000}
    r, saved = run_push(monkeypatch, old, rep)
    v = saved[0]['value']
    assert r['reports'] == {}
    assert (v['rsvs'], v['memos'], v['subs']) == ({'a': {'n': 2}}, {'m': 'x'}, {'s': 'y'})
    assert v['_u'] > 6000


def test_reservation_deleted_by_up_to_date_device_stays_deleted(monkeypatch):
    """端末が今の中身を知っていて（_b が同じ）消した予約は、戻さない"""
    old = {'date': DAY, 'customers': [], 'rsvs': {'a': {'n': 2}}, '_u': 5000}
    rep = {'date': DAY, 'customers': [{'id': 1}], 'rsvs': {}, '_u': 6000, '_b': 5000}
    r, saved = run_push(monkeypatch, old, rep)
    assert saved[0]['value']['rsvs'] == {}
    assert saved[0]['value']['_u'] == 6000


def test_reservations_from_two_devices_on_empty_day_are_both_kept(monkeypatch):
    """まだ誰も書き始めていない日に、2台が別々に予約を入れたとき、両方残す"""
    old = {'date': DAY, 'customers': [], 'rsvs': {'a': {'n': 2}}, '_u': 5000}
    rep = {'date': DAY, 'customers': [], 'rsvs': {'b': {'n': 3}}, '_u': 6000}
    r, saved = run_push(monkeypatch, old, rep)
    assert saved[0]['value']['rsvs'] == {'a': {'n': 2}, 'b': {'n': 3}}
