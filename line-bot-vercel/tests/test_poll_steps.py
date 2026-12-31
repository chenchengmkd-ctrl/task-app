"""見回り(/api/cron_poll)で動かすもの。止めた通知が、また動き出さないように。外にはつながない。"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app  # noqa: E402


def run(monkeypatch):
    ran = []
    for name in ('check_recurring_reminders', 'check_timed_reminders', 'check_daily_plan', 'check_weekly_actual',
                 'check_midday_sales', 'due_notify_step', 'dash_backfill_step', 'sns_collect_step'):
        if hasattr(app, name):
            monkeypatch.setattr(app, name, lambda a, b, n=name: ran.append(n))
    monkeypatch.setattr(app, '_has_poll_secret', lambda environ: True)
    out = {}
    app._run_poll({}, lambda status, headers: out.update(status=status))
    return ran, out['status']


def test_poll_runs_only_what_is_still_in_use(monkeypatch):
    """2026-12-31 依頼者: 毎日の予定・昼の売上・時刻のリマインド(LINE)は止める。週の実績・予定ページの期日の通知(端末)・伝票の読み直しは残す。"""
    ran, status = run(monkeypatch)
    assert status.startswith('200')
    assert ran == ['check_recurring_reminders', 'check_weekly_actual', 'due_notify_step', 'dash_backfill_step', 'sns_collect_step']  # sns_collect_step は別の作業(SNSレポート)で足された分


def test_poll_needs_the_secret(monkeypatch):
    monkeypatch.setattr(app, '_has_poll_secret', lambda environ: False)
    out = {}
    app._run_poll({}, lambda status, headers: out.update(status=status))
    assert out['status'].startswith('401')
