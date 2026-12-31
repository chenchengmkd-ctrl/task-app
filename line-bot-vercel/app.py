"""単一のWSGIアプリとして全エンドポイントをまとめたもの。
Vercelは requirements.txt しか無いPythonプロジェクトで /api/*.py が複数「handler」を
定義していると自動検出に失敗することがあるため、確実に動く単一エントリポイント方式
（ルート直下の app.py・トップレベル変数 app）に統一している。
URLパス自体は従来通り /api/webhook・/api/cron_* のまま（vercel.jsonのcrons設定もこのまま）。
"""
import hmac
import json
from urllib.parse import parse_qs

import requests

from linebot import config
from linebot.router import handle_event
from linebot.recurring import check_recurring_reminders
from linebot.agent import send_weekly_report
from linebot.heartbeat import push_heartbeat_commit
from linebot.richmenu import setup_rich_menu
from linebot.gemini_client import call_gemini
from linebot.reports import build_daily_report, build_weekly_report
from linebot.finance import (
    send_finance_report,
    build_daily_finance_report, build_month_finance_report, build_finance_reminder,
)
from linebot.line_client import push_text, get_users
# 起動時に読み込んでおく（構文エラーがあれば /api/health が落ちてデプロイ事故に気づける）
from linebot import receipt as receipt_mod
from linebot import weekly_cf as weekly_cf_mod
from linebot.weekly_actual import check_weekly_actual, build_weekly_actual_report
from linebot.due import notify_step as due_notify_step
from linebot.sns import collect_step as sns_collect_step
from linebot.dash import backfill_step as dash_backfill_step

# デプロイが反映されたかを /api/health で確認するための版数。コードを直すたびに上げる。
APP_VERSION = 130


def _respond(start_response, status, body, cors=False):
    payload = json.dumps(body).encode('utf-8')
    headers = [('Content-Type', 'application/json')]
    if cors:
        headers += [
            ('Access-Control-Allow-Origin', '*'),
            ('Access-Control-Allow-Headers', 'Content-Type, X-App-Token'),
            ('Access-Control-Allow-Methods', 'POST, OPTIONS'),
        ]
    start_response(status, headers)
    return [payload]


def _read_json_body(environ):
    """POSTのJSONボディを読む。壊れていればNoneを返す。"""
    try:
        length = int(environ.get('CONTENT_LENGTH') or 0)
    except ValueError:
        length = 0
    raw = environ['wsgi.input'].read(length) if length else b'{}'
    try:
        return json.loads(raw.decode('utf-8')) or {}
    except Exception:
        return None


def _has_cron_secret(environ):
    auth = environ.get('HTTP_AUTHORIZATION', '')
    return bool(config.CRON_SECRET) and auth == f'Bearer {config.CRON_SECRET}'


def _has_poll_secret(environ):
    qs = parse_qs(environ.get('QUERY_STRING', ''))
    key = (qs.get('key') or [None])[0]
    return bool(config.POLL_SECRET) and key == config.POLL_SECRET


def _handle_webhook(environ, start_response):
    try:
        length = int(environ.get('CONTENT_LENGTH') or 0)
    except ValueError:
        length = 0
    raw_body = environ['wsgi.input'].read(length) if length else b'{}'
    try:
        body = json.loads(raw_body.decode('utf-8'))
        for ev in body.get('events', []):
            try:
                handle_event(ev)
            except Exception as e:  # 1件の処理失敗で他のイベントを止めない
                print('handle_event error:', e)
    except Exception as e:
        print('webhook error:', e)
    return _respond(start_response, '200 OK', {'ok': True})


def _run_cron(environ, start_response, fn, name):
    if not _has_cron_secret(environ):
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'})
    try:
        fn(push_text, get_users)
    except Exception as e:
        print(f'{name} error:', e)
    return _respond(start_response, '200 OK', {'ok': True})


def _run_weekly_report(environ, start_response):
    if not _has_cron_secret(environ):
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'})
    try:
        send_weekly_report(push_text, get_users)
    except Exception as e:
        print('send_weekly_report error:', e)
    try:
        push_heartbeat_commit()
    except Exception as e:
        print('heartbeat error:', e)
    return _respond(start_response, '200 OK', {'ok': True})


def _run_poll(environ, start_response):
    if not _has_poll_secret(environ):
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'})
    for fn, name in (
        # 定期タスクの通知は停止中。呼び続けているのは、次回予定日だけ静かに進めるため
        # （recurring.PUSH_REMINDERS を True に戻せば通知が復活する）。
        (check_recurring_reminders, 'check_recurring_reminders'),
        # 止めたLINEの通知(2026-12-31 依頼者): 時刻のリマインド(tasks.check_timed_reminders)・毎日の予定(planning.check_daily_plan)・
        # 昼の売上(square.check_midday_sales)。見回りは5分おきの設定でも、実際は数時間に1回しか来ないことがあり、
        # たまたま時刻に当たった日だけ届く状態だった。戻す時は、ここに足し、tests/test_poll_steps.py と案内の文(router.py のヘルプ・guide.html)を直す。
        (check_weekly_actual, 'check_weekly_actual'),
        (due_notify_step, 'due_notify_step'),  # 予定ページの期日の通知(端末への通知。LINEではない)。画面に通知のオン・オフがあるので残す
        (dash_backfill_step, 'dash_backfill_step'),
        (sns_collect_step, 'sns_collect_step'),
    ):
        try:
            fn(push_text, get_users)
        except Exception as e:
            print(f'{name} error:', e)
    return _respond(start_response, '200 OK', {'ok': True})


def _handle_health(environ, start_response):
    """設定診断用。秘密の値そのものは返さず、「設定されているか」「余計な文字が混ざっていないか」だけを返す。
    実際にLINEのAPIを叩いて、チャネルアクセストークンが有効かどうかも確認する。
    """
    token = config.CHANNEL_ACCESS_TOKEN
    gkey = config.GEMINI_API_KEY

    def describe(v):
        return {
            'set': bool(v),
            'length': len(v),
            'has_whitespace_or_newline': any(c.isspace() for c in v),
            'looks_truncated_or_extra': ("'" in v or ';' in v),
        }

    info = {
        'version': APP_VERSION,
        'env': {
            'CHANNEL_ACCESS_TOKEN': describe(token),
            'GEMINI_API_KEY': describe(gkey),
            'GEMINI_MODEL': config.GEMINI_MODEL,
            'SUPABASE_URL': bool(config.SUPABASE_URL),
            'SUPABASE_ANON_KEY': bool(config.SUPABASE_ANON_KEY),
            'SUPABASE_SERVICE_KEY': bool(config.SUPABASE_SERVICE_KEY),
            'CRON_SECRET': bool(config.CRON_SECRET),
            'POLL_SECRET': bool(config.POLL_SECRET),
            'GITHUB_PAT': bool(config.GITHUB_PAT),
            'GOOGLE_SERVICE_ACCOUNT_JSON': bool(config.GOOGLE_SERVICE_ACCOUNT_JSON),
            'GOOGLE_CALENDAR_ID': config.GOOGLE_CALENDAR_ID,
            'SQUARE_ACCESS_TOKEN': describe(config.SQUARE_ACCESS_TOKEN),
            'SQUARE_LOCATION_ID': bool(config.SQUARE_LOCATION_ID),
            'AIRREGI_API_KEY': describe(config.AIRREGI_API_KEY),
            'AIRREGI_API_TOKEN': describe(config.AIRREGI_API_TOKEN),
            'AIRREGI_LOGIN_ID': bool(config.AIRREGI_LOGIN_ID),
            'AIRREGI_LOGIN_PASSWORD': describe(config.AIRREGI_LOGIN_PASSWORD),
            'NIPPO_TOKEN_AIR': bool(config.NIPPO_TOKEN_AIR),
            'NIPPO_TOKEN_USEN': bool(config.NIPPO_TOKEN_USEN),
            'GEMINI_API_KEY_USEN': bool(config.GEMINI_API_KEY_USEN),
            'IG_ACCESS_TOKEN': describe(config.IG_ACCESS_TOKEN),
            'GBP_CLIENT_ID': bool(config.GBP_CLIENT_ID),
            'GBP_CLIENT_SECRET': bool(config.GBP_CLIENT_SECRET),
            'GBP_REFRESH_TOKEN': describe(config.GBP_REFRESH_TOKEN),
            'USEN_COMPANY_CODE': bool(config.USEN_COMPANY_CODE),
            'USEN_USER_ID': bool(config.USEN_USER_ID),
            'USEN_PASSWORD': describe(config.USEN_PASSWORD),
        },
    }
    # Googleカレンダーが読めるか（共有設定・カレンダーIDの確認用）
    try:
        from linebot import gcal
        if gcal.is_enabled():
            events = gcal.get_events(config.today_iso())
            info['calendar_check'] = {
                'enabled': True, 'today_events': len(events),
                'sample': [e['summary'] for e in events[:3]],
                'free': gcal.free_summary(config.today_iso()),
            }
        else:
            # 連携前でも、必要なライブラリが入っているかだけは確かめておく
            from google.oauth2 import service_account  # noqa: F401
            info['calendar_check'] = {'enabled': False, 'library': 'ok'}
    except Exception as e:
        info['calendar_check'] = {'enabled': True, 'error': repr(e)}
    # Squareのトークンが有効か・店舗が見えるか（売上は取り込まず読むだけ）
    try:
        from linebot import square as square_mod
        info['square_check'] = square_mod.diagnose()
    except Exception as e:
        info['square_check'] = {'enabled': True, 'ok': False, 'error': repr(e)}
    # Geminiに実際に短い問い合わせをして、キー・モデル名が有効か確かめる
    try:
        reply = call_gemini('返答は必ず日本語で。', 'テスト。「OK」とだけ返してください。', 20)
        info['gemini_check'] = {'ok': reply is not None, 'reply': (reply or '')[:100]}
    except Exception as e:
        info['gemini_check'] = {'ok': False, 'error': str(e)}
    # LINEのAPIにトークンの有効性を問い合わせる（メッセージは送らない）
    try:
        res = requests.get(
            'https://api.line.me/v2/bot/info',
            headers={'Authorization': f'Bearer {token}'},
            timeout=15,
        )
        info['line_token_check'] = {'status': res.status_code, 'body': res.text[:300]}
    except Exception as e:
        info['line_token_check'] = {'error': str(e)}
    # 直近のプッシュ送信結果（原因調査用。成功もあわせて見えるようにして
    # 「直っている」と「そもそも何も送っていないだけ」を区別できるようにする）
    from linebot.supabase_client import get_state
    info['line_push_last_error'] = get_state('LINE_PUSH_LAST_ERROR')
    info['line_push_last_ok'] = get_state('LINE_PUSH_LAST_OK')
    return _respond(start_response, '200 OK', info)


def _handle_preview(environ, start_response):
    """レポートの中身をLINEに送らずに確認する（動作確認用）。POLL_SECRETで保護。"""
    if not _has_poll_secret(environ):
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'})
    qs = parse_qs(environ.get('QUERY_STRING', ''))
    kind = (qs.get('kind') or ['daily'])[0]
    try:
        if kind == 'parse':
            # 日付・時刻の読み取り結果だけを確認する（保存はしない）。?text=... に文面を入れる
            from linebot.tasks import extract_date_time
            body = repr(extract_date_time((qs.get('text') or [''])[0]))
        elif kind in ('plan', 'plan_tomorrow'):
            # user_id を渡さないので番号の記憶もされず、LINEにも何も送られない（純粋な下書き確認）
            from linebot import config as cfg
            from linebot.planning import build_plan_prompt
            from datetime import timedelta as _td
            date_iso = cfg.today_iso() if kind == 'plan' else cfg.iso_of_date(cfg.now_jst() + _td(days=1))
            body = build_plan_prompt(None, date_iso)[0] or '（候補になるタスクがありません）'
        elif kind == 'weekly':
            body = build_weekly_report(None)
        elif kind == 'square_detail':
            # Squareの出数・客数が取れているか確認する（保存もLINE送信もしない）。?date=YYYY-MM-DD
            from linebot import square as square_mod
            from linebot import config as cfg
            date_iso = (qs.get('date') or [cfg.today_iso()])[0]
            body = json.dumps(square_mod.sales_detail(date_iso), ensure_ascii=False)
        elif kind == 'finance':
            body = build_daily_finance_report()
        elif kind == 'finance_month':
            body = build_month_finance_report()
        elif kind == 'finance_reminder':
            body = build_finance_reminder()
        elif kind == 'weekly_actual':
            body = build_weekly_actual_report()
        else:
            body = build_daily_report(None)
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)})
    return _respond(start_response, '200 OK', {'kind': kind, 'text': body})


def _handle_preview_shift(environ, start_response):
    """シフト表の画像を読み取った結果だけを返す（カレンダーには一切書き込まない）。動作確認用。
    body: {"image": "data:image/png;base64,..."}
    """
    if not _has_poll_secret(environ):
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'}, cors=True)
    try:
        length = int(environ.get('CONTENT_LENGTH') or 0)
    except ValueError:
        length = 0
    raw = environ['wsgi.input'].read(length) if length else b'{}'
    try:
        data_url = (json.loads(raw.decode('utf-8')) or {}).get('image') or ''
    except Exception as e:
        return _respond(start_response, '400 Bad Request', {'error': f'bad json: {e}'}, cors=True)
    if ',' not in data_url:
        return _respond(start_response, '400 Bad Request', {'error': 'image missing'}, cors=True)

    import base64
    header, b64 = data_url.split(',', 1)
    mime = 'image/png' if 'png' in header else 'image/jpeg'
    try:
        image_bytes = base64.b64decode(b64)
    except Exception as e:
        return _respond(start_response, '400 Bad Request', {'error': f'base64: {e}'}, cors=True)

    from linebot import shift as shift_mod
    try:
        detected = shift_mod.looks_like_shift_table(image_bytes, mime)
        days = shift_mod.read_shift(image_bytes, mime)
        preview = shift_mod._format_pending(days) if days else ''
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    return _respond(start_response, '200 OK',
                    {'detected_as_shift': detected, 'days': days, 'preview': preview}, cors=True)


def _handle_setup_richmenu(environ, start_response):
    """ブラウザのCanvasで作った画像を受け取り、LINEのリッチメニューとして登録する（セットアップ時に1回だけ叩く）。"""
    if not _has_poll_secret(environ):
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'}, cors=True)
    try:
        length = int(environ.get('CONTENT_LENGTH') or 0)
    except ValueError:
        length = 0
    raw = environ['wsgi.input'].read(length) if length else b'{}'
    try:
        body = json.loads(raw.decode('utf-8'))
    except Exception as e:
        return _respond(start_response, '400 Bad Request', {'error': f'bad json: {e}'}, cors=True)
    try:
        result = setup_rich_menu(body.get('image'))
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': str(e)}, cors=True)
    return _respond(start_response, '200 OK', result, cors=True)


def _handle_preview_receipt(environ, start_response):
    """レシート画像（data URL または生base64）を渡すと、読み取り結果だけ返す。保存もLINE送信もしない。動作確認用。"""
    if not _has_poll_secret(environ):
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'}, cors=True)
    try:
        length = int(environ.get('CONTENT_LENGTH') or 0)
    except ValueError:
        length = 0
    raw = environ['wsgi.input'].read(length) if length else b'{}'
    try:
        body = json.loads(raw.decode('utf-8'))
    except Exception as e:
        return _respond(start_response, '400 Bad Request', {'error': f'bad json: {e}'}, cors=True)

    image = body.get('image') or ''
    mime = 'image/jpeg'
    if ',' in image and image.startswith('data:'):
        header, image = image.split(',', 1)
        mime = header[5:].split(';')[0] or mime
    try:
        import base64 as _b64
        image_bytes = _b64.b64decode(image)
    except Exception as e:
        return _respond(start_response, '400 Bad Request', {'error': f'bad image: {e}'}, cors=True)

    try:
        parsed = receipt_mod.read_receipt(image_bytes, mime)
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    return _respond(start_response, '200 OK', {'bytes': len(image_bytes), 'mime': mime, 'parsed': parsed}, cors=True)


def _has_mentor_token(environ):
    """MENTOR_APP_TOKEN が設定されている場合のみ、X-App-Token ヘッダの一致を求める。"""
    if not config.MENTOR_APP_TOKEN:
        return True
    return environ.get('HTTP_X_APP_TOKEN', '') == config.MENTOR_APP_TOKEN


def _handle_mentor(environ, start_response, kind):
    """思考トレースWebアプリ（study.html）用。kind は 'ingest' / 'profile' / 'chat'。"""
    if not _has_mentor_token(environ):
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'}, cors=True)
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'error': 'bad json'}, cors=True)
    from linebot import mentors as mentors_mod
    try:
        if kind == 'ingest':
            result = mentors_mod.ingest_step(
                body.get('source_id'), body.get('phase') or 'start',
                body.get('index') or 0, body.get('text'),
            )
        elif kind == 'profile':
            result = mentors_mod.rebuild_profile(body.get('mentor_id'))
        else:
            result = mentors_mod.chat(body.get('mentor_id'), body.get('mode') or 'spar', body.get('message') or '')
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    return _respond(start_response, '200 OK', result, cors=True)


def _handle_meeting_ingest(environ, start_response):
    """PCの議事録ツールから文字起こしを受け取り、議事録にして保存する。

    文字起こし本文は保存しない（Geminiに通すだけ）。残るのは議事録とアクションだけ。
    """
    if not config.MEETING_TOKEN:
        return _respond(start_response, '503 Service Unavailable',
                        {'error': 'MEETING_TOKEN が未設定です。Vercelの環境変数に追加してRedeployしてください。'},
                        cors=True)
    if environ.get('HTTP_X_APP_TOKEN', '') != config.MEETING_TOKEN:
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'}, cors=True)
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'error': 'bad json'}, cors=True)
    from linebot import meetings as meetings_mod
    try:
        result = meetings_mod.ingest(
            body.get('source_file'), body.get('transcript'),
            title=body.get('title') or '',
            meeting_date=body.get('meeting_date'),
            duration_sec=body.get('duration_sec'),
            minutes_md=body.get('minutes_md'),
            notify=bool(body.get('notify')),
        )
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    status = '200 OK' if result.get('ok') else '500 Internal Server Error'
    return _respond(start_response, status, result, cors=True)


def _handle_meeting_mentor_finish(environ, start_response):
    """議事録から作った思考トレースのソースを仕上げる（要約・逐語引用・プロファイル再生成）。
    重いのでメインの meeting_ingest から切り離し、PC側が続けて呼ぶ。
    """
    if not config.MEETING_TOKEN or environ.get('HTTP_X_APP_TOKEN', '') != config.MEETING_TOKEN:
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'}, cors=True)
    body = _read_json_body(environ)
    if not body or not body.get('source_id'):
        return _respond(start_response, '400 Bad Request', {'error': 'source_id がありません'}, cors=True)
    from linebot import meetings as meetings_mod
    try:
        out = meetings_mod.finish_mentor_source(body['source_id'], body.get('mentor_id'))
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    return _respond(start_response, '200 OK', out, cors=True)


def _handle_meeting_mentor_backfill(environ, start_response):
    """既存の議事録1本を、あとから #会議 メンターに取り込む。"""
    if not config.MEETING_TOKEN or environ.get('HTTP_X_APP_TOKEN', '') != config.MEETING_TOKEN:
        return _respond(start_response, '401 Unauthorized', {'error': 'unauthorized'}, cors=True)
    body = _read_json_body(environ)
    if not body or not body.get('meeting_id'):
        return _respond(start_response, '400 Bad Request', {'error': 'meeting_id がありません'}, cors=True)
    from linebot import meetings as meetings_mod
    try:
        out = meetings_mod.backfill_mentor(body['meeting_id'])
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    return _respond(start_response, '200 OK', out, cors=True)


def _handle_nippo_sales(environ, start_response):
    """日報アプリ（nippo.html）用。その日のSquare売上と会計ごとの明細を返す。"""
    if not config.NIPPO_TOKEN:
        return _respond(start_response, '503 Service Unavailable',
                        {'error': 'NIPPO_TOKEN が未設定です。Vercelの環境変数に追加してRedeployしてください。'},
                        cors=True)
    if environ.get('HTTP_X_APP_TOKEN', '') != config.NIPPO_TOKEN:
        return _respond(start_response, '401 Unauthorized', {'error': '合言葉が違います'}, cors=True)
    body = _read_json_body(environ)
    if not body or not body.get('date'):
        return _respond(start_response, '400 Bad Request', {'error': 'date がありません'}, cors=True)
    from linebot import nippo as nippo_mod
    try:
        result = nippo_mod.day_sales(body['date'])
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    status = '200 OK' if result.get('ok') else '502 Bad Gateway'
    return _respond(start_response, status, result, cors=True)


USEN_LOOK_HASH = 'b3748c05b4823c8eb1070adc70dd55d8fcf3b02082397c05f94d5cd4f59ddf9e'


def _handle_usen_look(environ, start_response):
    """一時的な調査用（QRオーダーの下調べ）。USENレジの管理画面の「形」だけを返す。数字はすべて # に伏せる。読むだけ。
    合言葉そのものは置かず、照合用の値だけを置いている。調べ終わったら、この入口ごと消す。"""
    import hashlib
    q = parse_qs(environ.get('QUERY_STRING', ''))
    t = (q.get('t') or [''])[0]
    if not hmac.compare_digest(hashlib.sha256(t.encode('utf-8')).hexdigest(), USEN_LOOK_HASH):
        return _respond(start_response, '404 Not Found', {'error': 'not found'})
    path = (q.get('path') or [''])[0]
    from linebot import usen
    if path and not usen.look_path_ok(path):
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'path'})
    if not usen.is_enabled():
        return _respond(start_response, '503 Service Unavailable', {'ok': False, 'error': 'USEN の設定がありません'})
    try:
        result = usen.look(path or None, (q.get('find') or [''])[0][:30] or None)
    except Exception as e:
        return _respond(start_response, '200 OK', {'ok': False, 'error': str(e)[:200]})
    return _respond(start_response, '200 OK', result)


def _handle_usen_probe(environ, start_response):
    """USENレジの管理画面にログインして、画面の構造（リンク・フォーム項目・表の見出し）だけを返す。
    伝票の取り込みを作るための調査用。売上や客の値は返さない。合言葉は六本木の NIPPO_TOKEN_USEN。"""
    if not _token_ok(environ, 'usen'):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    from linebot import usen
    if not usen.is_enabled():
        return _respond(start_response, '503 Service Unavailable',
                        {'ok': False, 'error': 'USEN_COMPANY_CODE / USEN_USER_ID / USEN_PASSWORD が未設定です'}, cors=True)
    body = _read_json_body(environ) or {}
    try:
        if body.get('tables'):
            result = usen.probe_tables()
        elif body.get('detail_date'):
            result = usen.probe_detail(body['detail_date'])
        elif body.get('search_date'):
            result = usen.probe_search(body['search_date'], body.get('find'), body.get('status'))
        else:
            result = usen.probe(body.get('path'), body.get('find'), body.get('method') or 'get', body.get('data'))
    except Exception as e:
        return _respond(start_response, '502 Bad Gateway', {'ok': False, 'error': str(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK', result, cors=True)


def _handle_nippo_usen_sales(environ, start_response):
    """日報アプリ（USENレジ店・六本木）用。その日のUSENレジの伝票（会計済み）と売上を返す。形は /api/nippo_sales と同じ。
    合言葉は六本木の NIPPO_TOKEN_USEN だけ（鰻の店の合言葉では読めない）。"""
    if not config.NIPPO_TOKEN_USEN:
        return _respond(start_response, '503 Service Unavailable', {'ok': False, 'error': 'NIPPO_TOKEN_USEN が未設定です'}, cors=True)
    if not _token_ok(environ, 'usen'):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    body = _read_json_body(environ)
    if not body or not body.get('date'):
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'date がありません'}, cors=True)
    from linebot import usen
    # 12/22：自動の読み込み（開いたままのiPad）は、4分以内にほかの端末が読んだ結果があればそれを返す（USENレジに何度も行かない）
    import time
    from linebot.supabase_client import get_state, set_state
    ck = f"usen:day:{body['date']}"
    if body.get('auto'):
        try:
            c = get_state(ck)
            if c and time.time() - (c.get('ts') or 0) < 240 and c.get('r'):
                return _respond(start_response, '200 OK', {**c['r'], 'cached': True}, cors=True)
        except Exception:
            pass
    try:
        result = usen.day_sales(body['date'])
        if result.get('ok'):
            try:
                set_state(ck, {'ts': time.time(), 'r': result})
            except Exception:
                pass
    except Exception as e:
        return _respond(start_response, '502 Bad Gateway', {'ok': False, 'error': str(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result, cors=True)


def _handle_nippo_usen_days(environ, start_response):
    """日報アプリ（六本木）の履歴「数字の一覧」用。その月の会計を日ごとにまとめて返す（時刻・金額・人数だけ。お客さんの名前や注文の中身は返さない）。
    合言葉は六本木の NIPPO_TOKEN_USEN だけ。"""
    if not config.NIPPO_TOKEN_USEN:
        return _respond(start_response, '503 Service Unavailable', {'ok': False, 'error': 'NIPPO_TOKEN_USEN が未設定です'}, cors=True)
    if not _token_ok(environ, 'usen'):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    body = _read_json_body(environ)
    if not body or not body.get('month'):
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'month がありません'}, cors=True)
    from linebot import usen
    try:
        result = usen.month_days(str(body['month']))
    except Exception as e:
        return _respond(start_response, '502 Bad Gateway', {'ok': False, 'error': str(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result, cors=True)


def _handle_usen_export(environ, start_response):
    """六本木のBot(アームズ)用。その月のレジの会計(金額・人数・注文の中身・男女・国)を日ごとに返す。
    アームズが「レジの記録と日報の両方を読んで答える」ために使う。合言葉は六本木の NIPPO_TOKEN_USEN だけ。"""
    if not config.NIPPO_TOKEN_USEN:
        return _respond(start_response, '503 Service Unavailable', {'ok': False, 'error': 'NIPPO_TOKEN_USEN が未設定です'})
    if not _token_ok(environ, 'usen'):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'})
    body = _read_json_body(environ)
    if not body or not body.get('month'):
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'month がありません'})
    from linebot import usen
    try:
        result = usen.export_month(str(body['month']))
    except Exception as e:
        return _respond(start_response, '502 Bad Gateway', {'ok': False, 'error': str(e)[:200]})
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result)


def _handle_usen_products(environ, start_response):
    """六本木のBot(アームズ)用。USENレジの「商品設定」の品の一覧(番号・品名・バーコード・分類)に、「メニューブック設定」の販売単価(値段)を足して返す。
    読むだけで、保存もしない。アームズのQRオーダーのお品書きに取り込むために使う。合言葉は六本木の NIPPO_TOKEN_USEN だけ。"""
    if not config.NIPPO_TOKEN_USEN:
        return _respond(start_response, '503 Service Unavailable', {'ok': False, 'error': 'NIPPO_TOKEN_USEN が未設定です'})
    if not _token_ok(environ, 'usen'):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'})
    from linebot import usen
    if not usen.is_enabled():
        return _respond(start_response, '503 Service Unavailable',
                        {'ok': False, 'error': 'USEN_COMPANY_CODE / USEN_USER_ID / USEN_PASSWORD が未設定です'})
    try:
        result = usen.products()
    except Exception as e:
        return _respond(start_response, '502 Bad Gateway', {'ok': False, 'error': str(e)[:200]})
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result)


def _store_token(store):
    """その店の日報アプリの合言葉。ハンバーグ日和（air）は NIPPO_TOKEN_AIR（未設定なら NIPPO_TOKEN）、
    六本木（usen）は NIPPO_TOKEN_USEN だけ（別会社なので、鰻の店の合言葉には戻さない）、ほかは NIPPO_TOKEN。"""
    if store == 'usen':
        return config.NIPPO_TOKEN_USEN
    if store == 'air' and config.NIPPO_TOKEN_AIR:
        return config.NIPPO_TOKEN_AIR
    return config.NIPPO_TOKEN


def _token_ok(environ, store):
    want = _store_token(store)
    return bool(want) and hmac.compare_digest(environ.get('HTTP_X_APP_TOKEN', '').strip(), want)


def _handle_nippo_air_sales(environ, start_response):
    """日報アプリ（Airレジ店）用。その日のAirレジの会計と売上を返す。形は /api/nippo_sales と同じ。"""
    if not _store_token('air'):
        return _respond(start_response, '503 Service Unavailable', {'ok': False, 'error': 'NIPPO_TOKEN_AIR が未設定です'}, cors=True)
    if not _token_ok(environ, 'air'):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    body = _read_json_body(environ)
    if not body or not body.get('date'):
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'date がありません'}, cors=True)
    from linebot import airregi_web
    try:
        result = airregi_web.day_sales(body['date'])
    except Exception as e:
        return _respond(start_response, '502 Bad Gateway', {'ok': False, 'error': str(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result, cors=True)


def _handle_airregi_probe(environ, start_response):
    """Airレジの管理画面にログインして、画面の構造だけを返す（会計の取り込みを作るための調査用）。
    売上や客の値は返さない（数字は # に伏せる）。合言葉は NIPPO_TOKEN。"""
    sent = environ.get('HTTP_X_APP_TOKEN', '').strip()
    if sent.lower().startswith('bearer '):
        sent = sent[7:].strip()
    if not config.NIPPO_TOKEN or sent != config.NIPPO_TOKEN:
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    from linebot import airregi_web
    if not airregi_web.is_enabled():
        return _respond(start_response, '503 Service Unavailable',
                        {'ok': False, 'error': 'AIRREGI_LOGIN_ID / AIRREGI_LOGIN_PASSWORD が未設定です'}, cors=True)
    body = _read_json_body(environ) or {}
    try:
        if body.get('cash_date'):
            result = airregi_web.probe_cash(body['cash_date'])
        elif body.get('menu'):
            result = airregi_web.menu_names()
        elif body.get('receipt_date'):
            result = airregi_web.probe_receipt(body['receipt_date'])
        elif body.get('api'):
            result = airregi_web.api_probe(body['api'], body.get('payload'))
        else:
            result = airregi_web.probe(body.get('path'), body.get('find'))
    except Exception as e:
        return _respond(start_response, '502 Bad Gateway', {'ok': False, 'error': str(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK', result, cors=True)


def _handle_nippo_sync(environ, start_response):
    """日報アプリ（nippo.html）の端末間同期。iPadとスマホで同じ日報を編集・送信できるようにする。
    合言葉は店ごと（ハンバーグ日和は NIPPO_TOKEN_AIR）。ほかの店の合言葉では、その店の日報は読めない。"""
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'error': 'JSONが読めません'}, cors=True)
    store = body.get('store') or ''
    if not _store_token(store):
        return _respond(start_response, '503 Service Unavailable',
                        {'error': 'NIPPO_TOKEN が未設定です。Vercelの環境変数に追加してRedeployしてください。'},
                        cors=True)
    if not _token_ok(environ, store):
        return _respond(start_response, '401 Unauthorized', {'error': '合言葉が違います'}, cors=True)
    from linebot import nippo_sync
    try:
        if store not in nippo_sync.STORES:
            return _respond(start_response, '400 Bad Request', {'ok': False, 'error': f'店舗 {store} はありません'}, cors=True)
        if body.get('op') == 'push':
            result = nippo_sync.push(body.get('reports'), body.get('shared'), store)
        else:
            result = nippo_sync.pull(body.get('since'), store)
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    status = '200 OK' if result.get('ok') else '502 Bad Gateway'
    return _respond(start_response, status, result, cors=True)


def _handle_nippo_tidy(environ, start_response):
    """日報アプリ：音声入力などの口語の文を、日報に載せる前にAIで読みやすく整える（linebot/nippo_tidy.py）。
    合言葉は日報の同期と同じ（店ごと）。"""
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'JSONが読めません'}, cors=True)
    store = body.get('store') or ''
    if not _token_ok(environ, store):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    # 六本木（別会社）は六本木のキーだけで整える。鰻の店のキーには戻さない
    key = config.GEMINI_API_KEY_USEN if store == 'usen' else config.GEMINI_API_KEY
    if not key:
        return _respond(start_response, '503 Service Unavailable',
                        {'ok': False, 'error': ('GEMINI_API_KEY_USEN' if store == 'usen' else 'GEMINI_API_KEY') + ' が未設定です'}, cors=True)
    from linebot import nippo_tidy
    try:
        result = nippo_tidy.tidy(body.get('texts'), api_key=key, style=body.get('style'))
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'ok': False, 'error': repr(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result, cors=True)


def _handle_nippo_week(environ, start_response):
    """日報アプリ：週報の「日報から（AIのまとめ）」「来週の伸びしろ」をAIで作る（linebot/nippo_week.py）。
    合言葉・AIのキーの選び方は、文を整える（/api/nippo_tidy）と同じ（店ごと）。"""
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'JSONが読めません'}, cors=True)
    store = body.get('store') or ''
    if not _token_ok(environ, store):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    key = config.GEMINI_API_KEY_USEN if store == 'usen' else config.GEMINI_API_KEY
    if not key:
        return _respond(start_response, '503 Service Unavailable',
                        {'ok': False, 'error': ('GEMINI_API_KEY_USEN' if store == 'usen' else 'GEMINI_API_KEY') + ' が未設定です'}, cors=True)
    from linebot import nippo_week
    try:
        result = nippo_week.week(body.get('numbers'), body.get('notes'), api_key=key)
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'ok': False, 'error': repr(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result, cors=True)


def _handle_nippo_fill(environ, start_response):
    """日報アプリ：伝票の「ひとことメモ」から、記録の項目（知ったきっかけ・どんなお客さん など）をAIで読み取る（linebot/nippo_fill.py）。
    合言葉は日報の同期と同じ（店ごと）。"""
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'JSONが読めません'}, cors=True)
    store = body.get('store') or ''
    if not _token_ok(environ, store):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    key = config.GEMINI_API_KEY_USEN if store == 'usen' else config.GEMINI_API_KEY
    if not key:
        return _respond(start_response, '503 Service Unavailable',
                        {'ok': False, 'error': ('GEMINI_API_KEY_USEN' if store == 'usen' else 'GEMINI_API_KEY') + ' が未設定です'}, cors=True)
    from linebot import nippo_fill
    try:
        result = nippo_fill.fill(body.get('memo'), body.get('opts'), api_key=key)
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'ok': False, 'error': repr(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result, cors=True)


def _handle_nippo_voice(environ, start_response):
    """日報アプリ：🎤で録音した声を、AIで文字にする（linebot/nippo_voice.py）。合言葉は日報の同期と同じ（店ごと）。"""
    try:
        if int(environ.get('CONTENT_LENGTH') or 0) > 4_400_000:
            return _respond(start_response, '413 Payload Too Large', {'ok': False, 'error': '録音が長すぎます（1分半まで）'}, cors=True)
    except ValueError:
        pass
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'JSONが読めません'}, cors=True)
    store = body.get('store') or ''
    if not _token_ok(environ, store):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    # 六本木（別会社）は六本木のキーだけを使う（日報の文を整えるときと同じ）
    key = config.GEMINI_API_KEY_USEN if store == 'usen' else config.GEMINI_API_KEY
    if not key:
        return _respond(start_response, '503 Service Unavailable',
                        {'ok': False, 'error': ('GEMINI_API_KEY_USEN' if store == 'usen' else 'GEMINI_API_KEY') + ' が未設定です'}, cors=True)
    from linebot import nippo_voice
    try:
        result = nippo_voice.transcribe(body.get('audio'), body.get('mime') or 'audio/wav', api_key=key, final=bool(body.get('final')))
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'ok': False, 'error': repr(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result, cors=True)


def _handle_nippo_rsv(environ, start_response):
    """日報アプリ：予約の画面（TimeTree など）の画像から、予約の一覧をAIで読み取る（linebot/nippo_rsv.py）。合言葉は日報の同期と同じ（店ごと）。"""
    try:
        if int(environ.get('CONTENT_LENGTH') or 0) > 4_400_000:
            return _respond(start_response, '413 Payload Too Large', {'ok': False, 'error': '画像が大きすぎます（枚数を減らしてください）'}, cors=True)
    except ValueError:
        pass
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'JSONが読めません'}, cors=True)
    store = body.get('store') or ''
    if not _token_ok(environ, store):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    key = config.GEMINI_API_KEY_USEN if store == 'usen' else config.GEMINI_API_KEY
    if not key:
        return _respond(start_response, '503 Service Unavailable',
                        {'ok': False, 'error': ('GEMINI_API_KEY_USEN' if store == 'usen' else 'GEMINI_API_KEY') + ' が未設定です'}, cors=True)
    from linebot import nippo_rsv
    try:
        result = nippo_rsv.read(body.get('images'), today=body.get('date') or '', srcs=body.get('srcs'), api_key=key)
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'ok': False, 'error': repr(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result, cors=True)


def _handle_nippo_timetree(environ, start_response):
    """日報アプリ（六本木）：TimeTree の予約カレンダーから、その日の予約を読む（linebot/timetree.py）。合言葉は日報の同期と同じ。"""
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'JSONが読めません'}, cors=True)
    store = body.get('store') or ''
    if not _token_ok(environ, store):
        return _respond(start_response, '401 Unauthorized', {'ok': False, 'error': '合言葉が違います'}, cors=True)
    if store != 'usen':
        return _respond(start_response, '400 Bad Request', {'ok': False, 'error': 'TimeTreeの取り込みは六本木だけです'}, cors=True)
    if not config.GEMINI_API_KEY_USEN:
        return _respond(start_response, '503 Service Unavailable', {'ok': False, 'error': 'GEMINI_API_KEY_USEN が未設定です'}, cors=True)
    from linebot import timetree
    try:
        result = timetree.read_day(body.get('date'), srcs=body.get('srcs'), api_key=config.GEMINI_API_KEY_USEN)
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'ok': False, 'error': repr(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK' if result.get('ok') else '502 Bad Gateway', result, cors=True)


def _handle_teiki_sync(environ, start_response):
    """定期報告アプリ（teiki.html）のスマホ・iPad同期。日報とは別の、自分で決めた合言葉で使う。
    Vercelの設定は不要。合言葉ごとに保存場所が分かれる（合言葉そのものは保存しない）。"""
    try:
        if int(environ.get('CONTENT_LENGTH') or 0) > 3_000_000:
            return _respond(start_response, '413 Payload Too Large', {'error': 'データが大きすぎます'}, cors=True)
    except ValueError:
        pass
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'error': 'JSONが読めません'}, cors=True)
    key = str(body.get('key') or '')
    if len(key) < 8:
        return _respond(start_response, '400 Bad Request', {'error': '合言葉は8文字以上にしてください'}, cors=True)
    from linebot import nippo_sync
    store = nippo_sync.teiki_store(key)
    try:
        if body.get('op') == 'push':
            reports = body.get('reports') or {}
            if not isinstance(reports, dict) or len(reports) > 500:
                return _respond(start_response, '400 Bad Request', {'error': '一度に送る量が多すぎます'}, cors=True)
            result = nippo_sync.push(reports, None, store)
        else:
            result = nippo_sync.pull(body.get('since'), store)
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    status = '200 OK' if result.get('ok') else '502 Bad Gateway'
    return _respond(start_response, status, result, cors=True)


def _handle_dash(environ, start_response):
    """毎朝のダッシュボード（dash.html）。今日の予定・売上・朝のメールのまとめを返す（見るだけ）。"""
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'error': 'JSONが読めません'}, cors=True)
    from linebot import dash
    try:
        ok, registered = dash.check_key(body.get('key'))
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    if not ok:
        return _respond(start_response, '401 Unauthorized', {'error': '合言葉が違います（8文字以上）'}, cors=True)
    today = body.get('date') or config.today_iso()
    if not config.parse_date(today):
        return _respond(start_response, '400 Bad Request', {'error': 'date の形が違います'}, cors=True)
    if body.get('ana') or body.get('fill'):
        # 店の数字（日・週・月）と、その注文の中身の続きを読む
        sid, start, end = str(body.get('ana') or body.get('fill')), body.get('start'), body.get('end')
        if not (config.parse_date(start) and config.parse_date(end)) or start > end:
            return _respond(start_response, '400 Bad Request', {'error': 'start / end の形が違います'}, cors=True)
        if (config.parse_date(end) - config.parse_date(start)).days > 62:
            return _respond(start_response, '400 Bad Request', {'error': '期間は2か月までです'}, cors=True)
        try:
            res = dash.fill(sid, start, end) if body.get('fill') else dash.store_range(sid, start, end)
        except Exception as e:
            return _respond(start_response, '502 Bad Gateway', {'ok': False, 'error': str(e)[:200]}, cors=True)
        return _respond(start_response, '200 OK' if res.get('ok') else '502 Bad Gateway', res, cors=True)
    try:
        result = dash.build(today, fresh=bool(body.get('fresh')))
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)}, cors=True)
    result['registered'] = registered
    return _respond(start_response, '200 OK', result, cors=True)


def _handle_due(environ, start_response):
    """お金の期日（kigen.html）。合言葉は定期報告・ダッシュボードと同じ。"""
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'error': 'JSONが読めません'}, cors=True)
    from linebot import dash, due
    op = str(body.get('op') or 'list')
    try:
        if op == 'vapid':
            return _respond(start_response, '200 OK', {'ok': True, 'key': due.public_key()}, cors=True)
        ok, registered = dash.check_key(body.get('key'))
        if not ok:
            return _respond(start_response, '401 Unauthorized', {'error': '合言葉が違います（8文字以上）'}, cors=True)
        res = {'ok': True, 'registered': registered}
        if op in ('save', 'done', 'undo', 'delete'):
            res['items'] = due.apply(op, body)
        elif op == 'subscribe':
            res['subs'] = due.subscribe(body.get('sub'), body.get('label'))
        elif op == 'unsubscribe':
            res['subs'] = due.unsubscribe(str(body.get('endpoint') or ''))
        elif op == 'import_tasks':
            # claude.aiのArtifact（現場タスク管理・誠さん タスク管理）から移すタスク。予定アプリが1回だけ取り込む
            from linebot.supabase_client import get_state
            name = 'makoto' if body.get('name') == 'makoto' else 'genba'
            v = get_state('teiki:import:' + name) or []
            res['tasks'] = v.get('tasks', []) if isinstance(v, dict) else v
            res['rules'] = v.get('rules', []) if isinstance(v, dict) else []
        elif op == 'bot_tasks':
            # LINEのタスクbotに送ったタスク（取り込み開始より後に作られたもの）で、since より後に変わったもの
            from urllib.parse import quote as _q
            from linebot.supabase_client import get_state, get_supabase
            cutoff = str(get_state('teiki:bot_cutoff') or '2026-11-29T00:00:00+00:00')
            since = str(body.get('since') or '')
            q = (f'created_at=gt.{_q(cutoff)}' + (f'&updated_at=gt.{_q(since)}' if since else '') +
                 '&select=id,title,due,due_time,estimate,priority,note,done,deleted,updated_at&order=updated_at.asc&limit=300')
            res['tasks'] = get_supabase('tasks', q)
        elif op == 'repay':
            # 資金報告を送ったとき：個人口座の返済にあたる出金を、返済シート（Googleスプレッドシート）に書く
            from linebot import repay
            ents = body.get('entries') or []
            if not isinstance(ents, list) or len(ents) > 50:
                raise ValueError('送る内容が多すぎます')
            try:
                res['repay'] = repay.sync(ents, str(body.get('date') or '') or None)
            except Exception as e:
                from linebot.supabase_client import set_state
                set_state('repay:last_error', {'at': config.now_iso(), 'error': repr(e)[:600]})
                return _respond(start_response, '502 Bad Gateway', {'error': str(e)[:200]}, cors=True)
        elif op == 'repay_info':
            from linebot import repay
            res['info'] = repay.info()
        elif op == 'bot_done':
            # 予定アプリで完了・やめた・元に戻したタスクを、botのタスクにも反映する
            from urllib.parse import quote as _q
            from linebot.supabase_client import patch_supabase
            done = bool(body.get('done'))
            now = config.now_iso()
            res['updated'] = bool(patch_supabase('tasks', f"id=eq.{_q(str(body.get('id') or ''))}",
                                                 {'done': done, 'completed_at': now if done else None, 'updated_at': now}))
        elif op == 'test':
            res['sent'] = due.push_all([{'title': 'テスト通知', 'body': '期日のお知らせはこのように届きます', 'tag': 'due-test'}])
        else:
            res['items'] = due.list_items()
        if op != 'test':
            res['subs'] = res.get('subs', due.sub_count())
    except ValueError as e:
        return _respond(start_response, '400 Bad Request', {'error': str(e)}, cors=True)
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)[:200]}, cors=True)
    return _respond(start_response, '200 OK', res, cors=True)


def _handle_shift_read(environ, start_response):
    """定期報告アプリ（予定タブ）からシフト表の写真を受け取り、日ごとの出勤者を返す。登録はアプリ側で確認してから。"""
    try:
        if int(environ.get('CONTENT_LENGTH') or 0) > 4_000_000:
            return _respond(start_response, '413 Payload Too Large', {'error': '写真が大きすぎます'}, cors=True)
    except ValueError:
        pass
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'error': 'JSONが読めません'}, cors=True)
    from linebot import dash, shift
    try:
        ok, _ = dash.check_key(body.get('key'))
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)[:200]}, cors=True)
    if not ok:
        return _respond(start_response, '401 Unauthorized', {'error': '合言葉が違います（8文字以上）'}, cors=True)
    import base64 as _b64
    mime = str(body.get('mime') or 'image/jpeg')
    if mime not in ('image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'):
        return _respond(start_response, '400 Bad Request', {'error': '写真の形式に対応していません'}, cors=True)
    try:
        img = _b64.b64decode(str(body.get('image') or ''), validate=False)
    except Exception:
        img = b''
    if not img:
        return _respond(start_response, '400 Bad Request', {'error': '写真が空です'}, cors=True)
    try:
        days = shift.read_shift(img, mime, names_only=True)
    except Exception as e:
        return _respond(start_response, '502 Bad Gateway', {'error': 'AIの読み取りでエラーが出ました：' + str(e)[:120]}, cors=True)
    if not days:
        return _respond(start_response, '422 Unprocessable Entity',
                        {'error': 'シフト表として読み取れませんでした。表全体が入るように、明るいところで撮り直してください。'}, cors=True)
    return _respond(start_response, '200 OK', {'ok': True, 'days': days}, cors=True)


def _handle_sns(environ, start_response):
    """SNSレポート（sns.html）。Instagram・GBPの数字を返す。合言葉は予定アプリ（ダッシュボード）と同じ。
    op: data（期間の数字を返す・既定）/ collect（今すぐ取り込む）/ probe（つながるか・何が取れるかの確認）"""
    body = _read_json_body(environ)
    if body is None:
        return _respond(start_response, '400 Bad Request', {'error': 'JSONが読めません'}, cors=True)
    from linebot import dash, sns
    try:
        ok, _ = dash.check_key(body.get('key'))
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': repr(e)[:200]}, cors=True)
    if not ok:
        return _respond(start_response, '401 Unauthorized', {'error': '合言葉が違います（予定アプリと同じ合言葉）'}, cors=True)
    op = str(body.get('op') or 'data')
    if op not in ('data', 'collect', 'probe'):
        return _respond(start_response, '400 Bad Request', {'error': 'op が違います'}, cors=True)
    start_d, end_d = config.parse_date(body.get('start')), config.parse_date(body.get('end'))
    if op != 'probe':
        if not (start_d and end_d) or start_d > end_d:
            return _respond(start_response, '400 Bad Request', {'error': 'start / end の形が違います'}, cors=True)
        # 画面は「比べる期間」の分も含めて送ってくるので、約18か月×2まで受ける
        if (end_d - start_d).days > 1100:
            return _respond(start_response, '400 Bad Request', {'error': '期間は約18か月までです'}, cors=True)
    try:
        if op == 'probe':
            res = sns.probe()
        else:
            if op == 'collect':
                sns.collect(force=True, budget=35)   # Vercel の60秒の中で、このあと数字も読むので短めに
            res = sns.data(config.iso_of_date(start_d), config.iso_of_date(end_d))
    except Exception as e:
        return _respond(start_response, '500 Internal Server Error', {'error': sns._scrub(repr(e))[:300]}, cors=True)
    return _respond(start_response, '200 OK', res, cors=True)


def app(environ, start_response):
    path = environ.get('PATH_INFO', '')
    method = environ.get('REQUEST_METHOD', 'GET')

    if path == '/api/nippo_sales':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_sales(environ, start_response)

    if path == '/api/nippo_usen_sales':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_usen_sales(environ, start_response)

    if path == '/api/usen_export' and method == 'POST':
        return _handle_usen_export(environ, start_response)

    if path == '/api/usen_products' and method == 'POST':
        return _handle_usen_products(environ, start_response)

    if path == '/api/nippo_week':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_week(environ, start_response)

    if path == '/api/nippo_usen_days':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_usen_days(environ, start_response)

    if path == '/api/nippo_air_sales':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_air_sales(environ, start_response)

    if path == '/api/airregi_probe':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_airregi_probe(environ, start_response)

    if path == '/api/usen_look' and method == 'GET':
        return _handle_usen_look(environ, start_response)

    if path == '/api/usen_probe':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_usen_probe(environ, start_response)

    if path == '/api/teiki_sync':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_teiki_sync(environ, start_response)

    if path == '/api/shift_read':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_shift_read(environ, start_response)
    if path == '/api/due':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_due(environ, start_response)
    if path == '/api/sns':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_sns(environ, start_response)

    if path == '/api/dash':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_dash(environ, start_response)

    if path == '/api/nippo_voice':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_voice(environ, start_response)

    if path == '/api/nippo_timetree':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_timetree(environ, start_response)

    if path == '/api/nippo_rsv':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_rsv(environ, start_response)

    if path == '/api/nippo_fill':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_fill(environ, start_response)

    if path == '/api/nippo_tidy':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_tidy(environ, start_response)

    if path == '/api/nippo_sync':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_nippo_sync(environ, start_response)

    if path == '/api/meeting_ingest':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_meeting_ingest(environ, start_response)

    if path == '/api/meeting_mentor_finish':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_meeting_mentor_finish(environ, start_response)

    if path == '/api/meeting_mentor_backfill':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_meeting_mentor_backfill(environ, start_response)

    if path in ('/api/mentor_ingest', '/api/mentor_profile', '/api/mentor_chat'):
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_mentor(environ, start_response, path.rsplit('_', 1)[1])

    if path == '/api/preview_receipt':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_preview_receipt(environ, start_response)

    if path == '/api/preview_shift':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_preview_shift(environ, start_response)
    if path == '/api/setup_richmenu':
        if method == 'OPTIONS':
            return _respond(start_response, '204 No Content', {}, cors=True)
        if method == 'POST':
            return _handle_setup_richmenu(environ, start_response)
    if path == '/api/health' and method == 'GET':
        return _handle_health(environ, start_response)
    if path == '/api/preview_report' and method == 'GET':
        return _handle_preview(environ, start_response)
    if path == '/api/webhook' and method == 'POST':
        return _handle_webhook(environ, start_response)
    # 毎朝のタスクリマインド（/api/cron_morning_reminder）と振り返りの催促（/api/cron_daily_log_prompt）、
    # 日報＋期限未設定タスクの棚卸し（/api/cron_agent_checkin）、財務の入力リマインド（/api/cron_finance_reminder）は
    # プッシュ通知の削減（LINEの月間無料通数を使い切ったため、2026-08-26）のため廃止。
    # 「明日やることを決める」「今日やることを渡す」だけに絞るため（planning.py を参照）。
    if path == '/api/cron_weekly_report' and method == 'GET':
        return _run_weekly_report(environ, start_response)
    if path == '/api/cron_finance_report' and method == 'GET':
        return _run_cron(environ, start_response, send_finance_report, 'send_finance_report')
    if path == '/api/cron_square_sync' and method == 'GET':
        from linebot.square import sync_daily
        return _run_cron(environ, start_response, sync_daily, 'square_sync')
    if path == '/api/cron_weekly_cf' and method == 'GET':
        from linebot.weekly_cf import send_weekly_cf
        return _run_cron(environ, start_response, send_weekly_cf, 'weekly_cf')
    if path == '/api/cron_poll' and method == 'GET':
        return _run_poll(environ, start_response)

    return _respond(start_response, '404 Not Found', {'error': 'not found'})
