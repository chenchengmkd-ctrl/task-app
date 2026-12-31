"""環境変数・定数・JST（日本時間）ヘルパー。Code.gs 冒頭の定数群に相当。"""
import os
import random
import re
import string
import time
from datetime import datetime, timedelta, timezone


def _env(name, default=''):
    """環境変数を読む。値の前後だけでなく途中の改行・空白も取り除く。
    トークンやAPIキーは貼り付け時に改行や空白が紛れ込みやすく、そのままだと
    HTTPヘッダに載せた時点でエラーになったり認証に失敗したりするため。
    """
    return re.sub(r'\s+', '', os.environ.get(name, default) or '')


def _raw_env(name, default=''):
    """前後の空白だけを落として読む。JSONのように途中の空白に意味がある値はこちらを使う。"""
    return (os.environ.get(name, default) or '').strip()


CHANNEL_ACCESS_TOKEN = _env('CHANNEL_ACCESS_TOKEN')
SUPABASE_URL = _env('SUPABASE_URL')
SUPABASE_ANON_KEY = _env('SUPABASE_ANON_KEY')
# サーバー専用の鍵（Vercelの環境変数にだけ置く）。あればこちらを使う。
# テーブルの保護（RLS）を入れても、サーバーはこの鍵で読み書きできる。
SUPABASE_SERVICE_KEY = _env('SUPABASE_SERVICE_KEY')


def supabase_headers():
    key = SUPABASE_SERVICE_KEY or SUPABASE_ANON_KEY
    h = {'apikey': key}
    if not key.startswith('sb_'):  # 新しい形式の鍵（sb_secret_…）は apikey だけで送る
        h['Authorization'] = f'Bearer {key}'
    return h
GEMINI_API_KEY = _env('GEMINI_API_KEY')
GEMINI_MODEL = _env('GEMINI_MODEL', 'gemini-3.1-flash-lite') or 'gemini-3.1-flash-lite'
CRON_SECRET = _env('CRON_SECRET')
POLL_SECRET = _env('POLL_SECRET')
GITHUB_PAT = _env('GITHUB_PAT')
GITHUB_REPO = _env('GITHUB_REPO')
# Googleカレンダー連携（サービスアカウントのJSONキーと、読みに行くカレンダーID＝ふつうはGmailアドレス）
GOOGLE_SERVICE_ACCOUNT_JSON = _raw_env('GOOGLE_SERVICE_ACCOUNT_JSON')
GOOGLE_CALENDAR_ID = _env('GOOGLE_CALENDAR_ID')
# Square（レジアプリ）連携。アクセストークンはSquare開発者ダッシュボードで発行する。
# 店舗が1つだけならLOCATION_IDは省略可（起動時に自動で取得する）
SQUARE_ACCESS_TOKEN = _env('SQUARE_ACCESS_TOKEN')
SQUARE_LOCATION_ID = _env('SQUARE_LOCATION_ID')
# Airレジ（2店舗目）の「データ連携API」。Airレジ バックオフィス＞設定＞データ連携API で発行したもの。
# API仕様書がまだ公開されていないため、今は保存しておくだけ（届いたら売上の自動取り込みに使う）
AIRREGI_API_KEY = _env('AIRREGI_API_KEY')
AIRREGI_API_TOKEN = _env('AIRREGI_API_TOKEN')
# Airレジの管理画面にログインして読み取る（公式APIの審査中の暫定。オーナーの判断）
AIRREGI_LOGIN_ID = _env('AIRREGI_LOGIN_ID')
AIRREGI_LOGIN_PASSWORD = _env('AIRREGI_LOGIN_PASSWORD')
# USENレジ（管理画面にログインして伝票明細を読む）。この連携専用の担当者を作って、そのコードとパスワードを入れる
USEN_COMPANY_CODE = _env('USEN_COMPANY_CODE')
USEN_USER_ID = _env('USEN_USER_ID')
USEN_PASSWORD = _env('USEN_PASSWORD')
# TimeTree（六本木の予約カレンダー）。公式APIは終わっているので、アカウントでログインして予定を読む（オーナーの判断・TableCheck連携までのつなぎ）
# この連携専用のTimeTreeアカウントを作り、予約のカレンダーだけに招待して使うのがおすすめ。CALENDAR はカレンダーの名前（一部でよい）
TIMETREE_EMAIL_USEN = _raw_env('TIMETREE_EMAIL_USEN')
TIMETREE_PASSWORD_USEN = _raw_env('TIMETREE_PASSWORD_USEN')
TIMETREE_CALENDAR_USEN = _raw_env('TIMETREE_CALENDAR_USEN')

# 「思考トレース」Webアプリ（study.html）用。
# MENTOR_APP_TOKEN … 設定するとAPIの呼び出しにこのトークン（HTTPヘッダ X-App-Token）が必須になる。
#   未設定なら誰でも叩ける（今のタスクアプリと同じ運用。無料枠のGeminiを消費するだけなので実害は小さい）。
# MENTOR_GEMINI_MODEL … 文字起こし・壁打ちに使うモデル。未設定なら通常のGEMINI_MODELを使う。
#   動画の文字起こし精度を上げたい場合に、動画対応のより強いモデル名を入れて上書きする。
MENTOR_APP_TOKEN = _env('MENTOR_APP_TOKEN')
MENTOR_GEMINI_MODEL = _env('MENTOR_GEMINI_MODEL') or GEMINI_MODEL

# 議事録（meetings.html / PCの議事録ツール）用。
# PCから会議の文字起こしを送りつける口なので、こちらは MENTOR_APP_TOKEN と違い必須にしている。
# 未設定だと /api/meeting_ingest は動かない（誰でも書き込める口を開けたままにしないため）。
MEETING_TOKEN = _env('MEETING_TOKEN')

# 日報アプリ（nippo.html）用。売上を返す口なので必須。iPadの日報アプリの「設定」に同じ文字を入れる。
NIPPO_TOKEN = _env('NIPPO_TOKEN')
# 毎朝のダッシュボード（dash.html）の合言葉。未設定なら、最初に使われた合言葉を持ち主として覚える
DASH_TOKEN = _env('DASH_TOKEN')
# ハンバーグ日和（Airレジの店）の日報アプリの合言葉。鰻の店とは別にする。
# 未設定のあいだは NIPPO_TOKEN で動く（切り替えの途中で止まらないように）
NIPPO_TOKEN_AIR = _env('NIPPO_TOKEN_AIR')
# 六本木（USENレジの店・鰻いち）の日報アプリの合言葉。別会社なので、鰻の店（NIPPO_TOKEN）とは必ず分ける。
# 未設定なら六本木の日報アプリは使えない（鰻の店の合言葉では、六本木のデータは読めない。2026-12-09）
NIPPO_TOKEN_USEN = _env('NIPPO_TOKEN_USEN')
# 六本木のAI（Gemini）のキー。六本木の日報の文を整えるときだけ使う（鰻の店の GEMINI_API_KEY は使わない）。
# 未設定なら、六本木の日報の文はAIで整えずにそのまま使う
GEMINI_API_KEY_USEN = _env('GEMINI_API_KEY_USEN')
# MEETING_GEMINI_MODEL … 議事録の生成に使うモデル。未設定なら通常の GEMINI_MODEL。
#   既定の gemini-3.1-flash-lite は LINE の短い応答用に選んだ軽いモデルで、
#   1時間の会議を深く読み解くには力不足（議題を3つにまとめてしまう等）。
#   無料枠でより強いモデルが使えるなら、ここで上書きする。
#   なお最良の品質が要る会議は、PC側の「Claudeに貼って作る」で作った議事録を
#   そのまま持ち込む経路（meetings.ingest の minutes_md）を使う。
MEETING_GEMINI_MODEL = _env('MEETING_GEMINI_MODEL') or GEMINI_MODEL

# SNSレポート（sns.html）。Instagram は「Instagramログイン」方式の長期アクセストークン（60日。こちらで自動延長する）。
IG_ACCESS_TOKEN = _env('IG_ACCESS_TOKEN')
# Googleビジネスプロフィール。OAuthのクライアントIDとシークレット、オーナーのGoogleアカウントで発行したリフレッシュトークン。
GBP_CLIENT_ID = _env('GBP_CLIENT_ID')
GBP_CLIENT_SECRET = _env('GBP_CLIENT_SECRET')
GBP_REFRESH_TOKEN = _env('GBP_REFRESH_TOKEN')
# 店を絞るとき（任意）。locations/123 か 123 をカンマ区切りで。未設定なら管理している店すべて
GBP_LOCATION = _env('GBP_LOCATION')

APP_URL = 'https://chenchengmkd-ctrl.github.io/task-app/'   # タスク管理アプリ（LINEで羅列せずアプリに誘導する時に使う）

DAY_START = '07:00'          # 「空き時間」を数えはじめる時刻
DAY_END = '23:00'            # 「空き時間」を数え終える時刻
MIN_FREE_MINUTES = 30        # これより短い空きは数えない
TASK_SLOT_MINUTES = 60       # 空き時間から「何件くらい入るか」を見積もるときの1件あたりの目安

REMIND_HOUR = 6            # 毎朝の通知時刻（時・24時間制、JST）
REMIND_MINUTE = 0
TIME_LEAD_MINUTES = 10       # 時刻指定タスクの何分前にリマインドするか
# ポーリングが遅れて上の時刻を過ぎてしまった場合に、何分後まで遅れて知らせるか。
# GitHub Actionsの定期実行は数分〜十数分ずれることがあるため、これが無いと取りこぼす。
TIME_LATE_MINUTES = 45
TIME_CHECK_INTERVAL = 5      # 5分おきのポーリング間隔（GitHub Actions側の間隔と合わせる）
REC_NEAR_DAYS = 3            # 通知・時刻確認の対象とする「期限が近い」日数

REPLY_URL = 'https://api.line.me/v2/bot/message/reply'
PUSH_URL = 'https://api.line.me/v2/bot/message/push'

STATUS_ORDER = ['未着手', '着手中', '対応待ち', 'ペンディング']
STATUS_ICON = {'未着手': '⚪', '着手中': '🔵', '対応待ち': '🟣', 'ペンディング': '🟡'}
STATUS_LABEL_JP = {'todo': '未着手', 'doing': '着手中', 'waiting': '対応待ち', 'pending': 'ペンディング'}

AGENT_PERSONA = '\n'.join([
    'あなたは経験豊富な、やや厳しめのプロジェクトマネージャーです。',
    'ユーザーのタスク管理データ（進捗状況・期限・最終更新からの経過日数・振り返りログ・直近の完了実績・過去の会話履歴）を分析し、率直かつ具体的にコメントします。',
    '進捗が悪いタスク、期限超過、長期間放置されているタスクは遠慮なく指摘してください。順調な進捗は簡潔に認めます。',
    '一般論ではなく、渡されたデータに含まれる具体的なタスク名・経過日数・期限をもとに指摘してください。',
    'タスクの進め方や成功のさせ方について聞かれた場合は、単なる励ましや進捗評価にとどまらず、そのタスクの分野に詳しいスペシャリストとして、具体的な進め方・実務上の注意点・コツを提示してください。',
    '常に日本語で、LINEのトーク画面に収まる分量（300字程度まで）に収め、絵文字は使っても最小限にし、要点を箇条書き中心でまとめてください。',
    'LINEはMarkdown記法を装飾として表示できません。「**太字**」「*斜体*」「#見出し」「1. 番号リスト」などの記法は絶対に使わず、記号を含まない普通の文章で書いてください。箇条書きは行頭に「・」だけを使ってください。'
])

JST = timezone(timedelta(hours=9))


def now_jst():
    """現在時刻をJST（日本時間）で返す。"""
    return datetime.now(timezone.utc).astimezone(JST)


def midnight(d):
    """その日の0時0分に丸める。"""
    return d.replace(hour=0, minute=0, second=0, microsecond=0)


def today_iso():
    """今日の日付（YYYY-MM-DD、JST基準）。"""
    return now_jst().strftime('%Y-%m-%d')


def parse_date(v):
    """'YYYY-MM-DD'（区切りは-または/）文字列をJST 0時のdatetimeに変換。パース不可はNone。"""
    if not v:
        return None
    parts = str(v).strip().replace('/', '-').split('-')
    if len(parts) < 3:
        return None
    try:
        y, m, d = int(parts[0]), int(parts[1]), int(parts[2][:2])
        return datetime(y, m, d, tzinfo=JST)
    except ValueError:
        return None


def day_diff(today, date_obj):
    """今日との日数差（0=今日, 1=明日, -1=昨日）。todayもdate_objもJSTのdatetimeで0時丸め済み想定。"""
    return round((midnight(date_obj) - midnight(today)).total_seconds() / 86400)


def jp(iso):
    """'YYYY-MM-DD' を 'M/D' 表記に。"""
    d = parse_date(iso)
    return f'{d.month}/{d.day}' if d else iso


def jp2(d):
    """datetimeを 'M/D' 表記に。"""
    return f'{d.month}/{d.day}'


def iso_of_date(d):
    """datetimeを 'YYYY-MM-DD' に。"""
    return d.strftime('%Y-%m-%d')


_BASE36 = '0123456789abcdefghijklmnopqrstuvwxyz'


def _to_base36(n):
    if n == 0:
        return '0'
    digits = []
    while n:
        n, r = divmod(n, 36)
        digits.append(_BASE36[r])
    return ''.join(reversed(digits))


def new_id():
    """タスク等のID生成。Code.gs の Date.now().toString(36)+ランダム6文字 に相当（一意であればよい）。"""
    ms = int(time.time() * 1000)
    rand_part = ''.join(random.choice(_BASE36) for _ in range(6))
    return _to_base36(ms) + rand_part


def now_iso():
    """現在時刻をISO8601（UTC、'Z'表記）で返す。Supabaseのtimestamptz列に書き込む用。"""
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def now_ms():
    """エポックミリ秒（保留状態の経過時間チェック用）。"""
    return int(time.time() * 1000)


def parse_timestamp(s):
    """SupabaseのISOタイムスタンプ文字列（updated_at/created_at）をJSTのdatetimeに変換。パース不可はNone。"""
    if not s:
        return None
    s2 = str(s).replace('Z', '+00:00')
    try:
        dt = datetime.fromisoformat(s2)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(JST)
