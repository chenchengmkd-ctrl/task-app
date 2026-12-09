"""返済シート（Googleスプレッドシート「江夏返済記録」）へ、資金報告の返済にあたる出金を書き込む。

予定アプリ（yotei.html）の資金報告を送ったときに、個人口座の出金のうち決めた項目
（法人入金・鰻代金など）が送られてくる。シートの「日付・返済・内容」（D〜F列）の空いている行に書く。

- 書き込みはサービスアカウント（Googleカレンダーと同じ GOOGLE_SERVICE_ACCOUNT_JSON）で行う。
  シートをそのメールアドレスに「編集者」で共有しておく必要がある（info() で確認できる）
- シートのIDとタブ名は bot_state の repay:cfg に置く（{'sheet_id', 'tab'}）
- 同じ報告を送り直しても二重に書かない。送り直して金額が変わっていたら、その行の金額を直す
  （どの行に書いたかを repay:rows に覚えておく）
- 空いた行がなければ「合計」の行の上に1行足す（合計の式の範囲も一緒に広がる）
"""
import json
import time
from urllib.parse import quote

import requests

from . import config
from .supabase_client import get_state, set_state

CFG_KEY = 'repay:cfg'
ROWS_KEY = 'repay:rows'
SCOPES = ['https://www.googleapis.com/auth/spreadsheets']
_API = 'https://sheets.googleapis.com/v4/spreadsheets'
_TOKEN = {'token': None, 'exp': 0.0}


def _info():
    return json.loads(config.GOOGLE_SERVICE_ACCOUNT_JSON) if config.GOOGLE_SERVICE_ACCOUNT_JSON else None


def info():
    """共有に使うサービスアカウントのメールアドレスと、書き込み先。"""
    sa = _info() or {}
    cfg = get_state(CFG_KEY) or {}
    return {'email': sa.get('client_email', ''), 'sheet': bool(cfg.get('sheet_id')), 'tab': cfg.get('tab', '')}


def _token():
    now = time.time()
    if _TOKEN['token'] and now < _TOKEN['exp']:
        return _TOKEN['token']
    from google.oauth2 import service_account
    from google.auth.transport.requests import Request
    creds = service_account.Credentials.from_service_account_info(_info(), scopes=SCOPES)
    creds.refresh(Request())
    _TOKEN.update(token=creds.token, exp=now + 1800)
    return creds.token


def _req(method, path, **kw):
    res = requests.request(method, f'{_API}/{path}', headers={'Authorization': f'Bearer {_token()}'}, timeout=20, **kw)
    if res.status_code == 403:
        body = res.text[:600]
        set_state('repay:last_error', {'at': config.now_iso(), 'status': 403, 'body': body})
        if 'SERVICE_DISABLED' in body or 'has not been used' in body or 'is disabled' in body:
            sa = _info() or {}
            raise PermissionError('GoogleのSheets APIがオフです。Google Cloudのプロジェクト「' + str(sa.get('project_id', '')) +
                                  '」で「Google Sheets API」を有効にしてください')
        raise PermissionError('返済シートに書き込めません。シートを「' + info()['email'] + '」に編集者で共有してください')
    if res.status_code >= 300:
        set_state('repay:last_error', {'at': config.now_iso(), 'status': res.status_code, 'body': res.text[:600]})
        raise RuntimeError(f'Googleスプレッドシート {res.status_code}: {res.text[:160]}')
    return res.json() if res.text else {}


def _rng(tab, a1):
    return quote(f"'{tab}'!{a1}", safe='')


def _md(date_iso):
    d = config.parse_date(date_iso)
    return f'{d.month}/{d.day}'


def sync(entries, date=None):
    """entries：[{key, date:'YYYY-MM-DD', amount, label}] → {'added', 'updated', 'same', 'removed'}
    date を渡すと、その日の分で entries に無くなったもの（アプリで「返済」を外した行）をシートから消す。"""
    if not _info():
        raise RuntimeError('Googleのサービスアカウントが設定されていません')
    cfg = get_state(CFG_KEY) or {}
    sid, tab = cfg.get('sheet_id'), cfg.get('tab')
    if not sid or not tab:
        raise RuntimeError('返済シートの場所が設定されていません')
    rows = get_state(ROWS_KEY) or {}
    out = {'added': 0, 'updated': 0, 'same': 0, 'removed': 0}
    todo = []
    for e in entries:
        key, amt = str(e.get('key') or ''), int(round(float(e.get('amount') or 0)))
        if not key or amt <= 0 or not config.parse_date(e.get('date')):
            continue
        old = rows.get(key)
        if old and old.get('amount') == amt:
            out['same'] += 1
        elif old:
            _req('PUT', f"{sid}/values/{_rng(tab, 'E%d' % old['row'])}?valueInputOption=USER_ENTERED", json={'values': [[amt]]})
            old['amount'] = amt
            out['updated'] += 1
        else:
            todo.append((key, e, amt))
    if todo:
        col = _req('GET', f"{sid}/values/{_rng(tab, 'A1:F400')}").get('values', [])
        total = next((i + 1 for i, r in enumerate(col) if r and str(r[0]).strip() == '合計'), None)
        last = (total - 1) if total else max(len(col), 1) + len(todo)
        used = {i + 1 for i, r in enumerate(col) if len(r) > 3 and any(str(x).strip() for x in r[3:6])}
        used |= {v['row'] for v in rows.values()}
        free = [n for n in range(2, last + 1) if n not in used]
        sheet_gid = None
        for key, e, amt in todo:
            if free:
                n = free.pop(0)
            else:
                # 空きがない：合計の行の上に1行足す（合計の式の範囲も広がる）
                if sheet_gid is None:
                    meta = _req('GET', f'{sid}?fields=sheets.properties')
                    sheet_gid = next(s['properties']['sheetId'] for s in meta['sheets'] if s['properties']['title'] == tab)
                n = total if total else last + 1
                _req('POST', f'{sid}:batchUpdate', json={'requests': [{'insertDimension': {
                    'range': {'sheetId': sheet_gid, 'dimension': 'ROWS', 'startIndex': n - 1, 'endIndex': n},
                    'inheritFromBefore': True}}]})
                if total:
                    total += 1
                for v in rows.values():
                    if v['row'] >= n:
                        v['row'] += 1
            _req('PUT', f"{sid}/values/{_rng(tab, 'D%d:F%d' % (n, n))}?valueInputOption=USER_ENTERED",
                 json={'values': [[_md(e['date']), amt, str(e.get('label') or '')[:60]]]})
            rows[key] = {'row': n, 'amount': amt, 'at': config.now_iso()}
            out['added'] += 1
    if date and config.parse_date(date):
        keep = {str(e.get('key') or '') for e in entries}
        for key in [k for k in rows if k.startswith(str(date) + '|') and k not in keep]:
            _req('PUT', f"{sid}/values/{_rng(tab, 'D%d:F%d' % (rows[key]['row'], rows[key]['row']))}?valueInputOption=RAW",
                 json={'values': [['', '', '']]})
            del rows[key]
            out['removed'] += 1
    set_state(ROWS_KEY, rows)
    return out
