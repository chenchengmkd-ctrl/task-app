"""お店の数字への自由な質問に、その場で答える（「人件費率は？」「先週の客単価は？」「今月いちばん売れた日は？」など）。

決まったコマンド（「収支」「今月の収支」…）では、聞きたい切り口ごとに機能を作る必要があった。
ここでは、AIコーチ（agent.py）が質問から期間を決めて look_up_business_numbers ツールを呼ぶ →
その期間の数字をこちらで集計して表にする → AIがその表だけを根拠に質問へ答える、という流れにする。
割合（人件費率・原価率など）はAIに計算させると間違えることがあるので、こちらで計算してから渡す。

材料（どちらも birdmen_kv。読むだけで書き込みはしない）
  - 日次入力 birdmen:report:YYYY-MM-DD … 売上・費用（カテゴリ別。人件費はシフトから自動で入る）
  - Square明細 birdmen:sales:YYYY-MM-DD … 客数（会計数）・レジ売上・商品ごとの出数・鰻/ご飯の使用量
"""
from datetime import timedelta

from . import config
from . import finance as finance_mod
from .gemini_client import call_gemini

MAX_DAYS = 400          # 一度に集計する最大日数（それより長い期間は直近に寄せる）
DAILY_ROWS_MAX = 62     # この日数までは1日ずつの表も渡す（長い期間は月ごとの表だけ）
TOP_ITEMS = 15
WEEKDAY_JP = '月火水木金土日'

ANSWER_PERSONA = '\n'.join([
    'あなたは飲食店（屋台うなぎ）のオーナーの右腕で、お店の数字に詳しい経営アシスタントです。',
    'オーナーがLINEで聞いた質問に、渡された集計データだけを根拠に答えます。データに無い数字を推測で作ってはいけません。',
    '割合や平均は、集計データに計算済みの値があればそれをそのまま使ってください（自分で計算し直さない）。',
    'まず質問への答えを1行目に書き、そのあとに根拠の数字を2〜5行で添えてください。比較期間の数字があれば、増えたか減ったかも一言添えてください。',
    'データが無い・入力が途中の日がある場合は、そのことを短く断ってください（例：「12/2は売上が未入力のため除いています」）。',
    '数字が気になる点（人件費率が高い、客数が落ちている等）があれば、最後に1行だけ指摘してよいです。',
    '日本語で、LINEのトーク画面に収まる分量（250字程度まで）にしてください。',
    'LINEはMarkdown記法を表示できません。「**」「#」「1.」などの記法は使わず、箇条書きは行頭に「・」だけを使ってください。',
])


# ============ 期間 ============
def resolve_period(start_iso=None, end_iso=None):
    """AIが渡した期間を整える。未指定なら今月（1日〜今日）。逆順・長すぎ・未来は直す。→ (start, end) のISO日付"""
    today = config.parse_date(config.today_iso())
    start = config.parse_date(start_iso) if start_iso else None
    end = config.parse_date(end_iso) if end_iso else None
    if not start and not end:
        start, end = today.replace(day=1), today
    elif not start:
        start = end.replace(day=1)
    elif not end:
        end = today if start <= today else start
    if start > end:
        start, end = end, start
    if end > today:
        end = today
        start = min(start, end)
    if (end - start).days + 1 > MAX_DAYS:
        start = end - timedelta(days=MAX_DAYS - 1)
    return config.iso_of_date(start), config.iso_of_date(end)


def _dates(start_iso, end_iso):
    d, end = config.parse_date(start_iso), config.parse_date(end_iso)
    out = []
    while d <= end:
        out.append(config.iso_of_date(d))
        d += timedelta(days=1)
    return out


def _months(dates):
    return sorted({d[:7] for d in dates})


# ============ 集計 ============
def _load(dates):
    """期間内の {日付: 日次入力} と {日付: Square明細}。月ごとにまとめて読む（1日ずつ読むと遅いため）。"""
    reports, details = {}, {}
    wanted = set(dates)
    for m in _months(dates):
        for r in finance_mod._month_reports(m):
            if r.get('date') in wanted:
                reports[r['date']] = r
        for key, v in finance_mod.kv_list(f'sales:{m}'):
            d = key[len('sales:'):]
            if d in wanted and isinstance(v, dict):
                details[d] = v
    return reports, details


def _empty_total():
    return {'days': 0, 'revenue': 0, 'expense': 0, 'by_cat': {k: 0 for k in finance_mod.CATEGORY_LABEL},
            'customers': 0, 'register': 0, 'tails': 0.0, 'riceKg': 0.0, 'customer_days': 0}


def _add_day(total, report, detail):
    if report:
        rev, exp, _, by_cat = finance_mod._totals(report)
        total['days'] += 1
        total['revenue'] += rev
        total['expense'] += exp
        for k, v in by_cat.items():
            total['by_cat'][k] = total['by_cat'].get(k, 0) + v
    if detail:
        c = int(detail.get('customers') or 0)
        if c:
            total['customer_days'] += 1
        total['customers'] += c
        total['register'] += int(detail.get('total') or 0)
        usage = detail.get('usage') or {}
        total['tails'] += float(usage.get('tails') or 0)
        total['riceKg'] += float(usage.get('riceKg') or 0)


def summarize(dates, reports, details):
    total = _empty_total()
    for d in dates:
        _add_day(total, reports.get(d), details.get(d))
    return total


def _pct(a, b):
    return f'{a / b * 100:.1f}%' if b else '—（売上なし）'


def _summary_lines(t):
    rev, cat = t['revenue'], t['by_cat']
    labor, food = cat.get('labor', 0), cat.get('ingredient', 0)
    lines = [
        f'入力のある日数　{t["days"]}日（Square明細のある日 {t["customer_days"]}日）',
        f'売上　{rev:,}円',
        f'費用合計　{t["expense"]:,}円',
    ]
    for k, label in finance_mod.CATEGORY_LABEL.items():
        if cat.get(k):
            lines.append(f'　{label}　{cat[k]:,}円（売上比 {_pct(cat[k], rev)}）')
    lines += [
        f'損益　{rev - t["expense"]:+,}円（利益率 {_pct(rev - t["expense"], rev)}）',
        f'人件費率　{_pct(labor, rev)}',
        f'食材原価率（食材費÷売上）　{_pct(food, rev)}',
        f'FL比率（食材＋人件費÷売上）　{_pct(food + labor, rev)}',
    ]
    if t['customers']:
        lines += [
            f'客数（Squareの会計数＝組数）　{t["customers"]:,}組',
            f'レジ売上（Square）　{t["register"]:,}円',
            f'客単価（レジ売上÷客数）　{round(t["register"] / t["customers"]):,}円',
            f'1日平均の客数　{t["customers"] / t["customer_days"]:.1f}組',
        ]
    if t['days']:
        lines.append(f'1日平均の売上　{round(rev / t["days"]):,}円')
    if t['tails'] or t['riceKg']:
        lines.append(f'鰻の使用量（目安）　約{t["tails"]:.1f}尾 ／ ご飯 約{t["riceKg"]:.2f}kg')
    return lines


def _daily_rows(dates, reports, details):
    today = config.today_iso()
    rows = ['日付 | 売上 | 費用 | うち人件費 | うち食材 | 損益 | 人件費率 | 客数 | 客単価']
    for d in dates:
        r, s = reports.get(d), details.get(d)
        if not r and not s:
            continue
        wd = WEEKDAY_JP[config.parse_date(d).weekday()]
        label = f'{config.jp(d)}({wd})' + ('※今日・途中' if d == today else '')
        if r:
            rev, exp, _, cat = finance_mod._totals(r)
            money = f'{rev:,} | {exp:,} | {cat.get("labor", 0):,} | {cat.get("ingredient", 0):,} | {rev - exp:+,} | {_pct(cat.get("labor", 0), rev)}'
        else:
            money = '未入力 | - | - | - | - | -'
        c = int((s or {}).get('customers') or 0)
        per = f'{round(int(s.get("total") or 0) / c):,}' if c else '-'
        rows.append(f'{label} | {money} | {c or "-"} | {per}')
    return rows


def _monthly_rows(dates, reports, details):
    rows = ['月 | 売上 | 費用 | 人件費 | 人件費率 | 食材原価率 | 損益 | 客数']
    for m in _months(dates):
        md = [d for d in dates if d.startswith(m)]
        t = summarize(md, reports, details)
        labor, food = t['by_cat'].get('labor', 0), t['by_cat'].get('ingredient', 0)
        rows.append(f'{m}（{t["days"]}日分） | {t["revenue"]:,} | {t["expense"]:,} | {labor:,} | '
                    f'{_pct(labor, t["revenue"])} | {_pct(food, t["revenue"])} | {t["revenue"] - t["expense"]:+,} | {t["customers"]}')
    return rows


def _weekday_rows(dates, reports, details):
    """曜日ごとの平均（「何曜日が売れる？」用）。"""
    rows = ['曜日 | 日数 | 平均売上 | 平均客数']
    for i, wd in enumerate(WEEKDAY_JP):
        ds = [d for d in dates if config.parse_date(d).weekday() == i]
        t = summarize(ds, reports, details)
        if not t['days'] and not t['customer_days']:
            continue
        avg_rev = round(t['revenue'] / t['days']) if t['days'] else 0
        avg_c = t['customers'] / t['customer_days'] if t['customer_days'] else 0
        rows.append(f'{wd} | {max(t["days"], t["customer_days"])} | {avg_rev:,} | {avg_c:.1f}')
    return rows


def _top_items(dates, details):
    items = {}
    for d in dates:
        for it in (details.get(d) or {}).get('items') or []:
            cur = items.setdefault(it.get('name') or '（名称なし）', {'qty': 0, 'amount': 0})
            cur['qty'] += int(it.get('qty') or 0)
            cur['amount'] += int(it.get('amount') or 0)
    ranked = sorted(items.items(), key=lambda x: -x[1]['amount'])[:TOP_ITEMS]
    return [f'{name}　{v["qty"]}個　{v["amount"]:,}円' for name, v in ranked]


def _budget_lines(start_iso, end_iso, total):
    """期間がちょうど1か月の中に収まっていれば、その月の予算との比較を付ける。"""
    if start_iso[:7] != end_iso[:7]:
        return []
    b = finance_mod._budget_for(start_iso[:7])
    if not b:
        return []
    lines = [f'【{int(start_iso[5:7])}月の予算（月全体）】',
             f'売上目標　{b["revenue"]:,}円（この期間の達成率 {_pct(total["revenue"], b["revenue"])}）',
             f'費用予算　{b["expenseTotal"]:,}円（この期間の消化率 {_pct(total["expense"], b["expenseTotal"])}）']
    labor_budget = int((b.get('expenses') or {}).get('labor') or 0)
    if labor_budget and b['revenue']:
        lines.append(f'予算上の人件費率　{_pct(labor_budget, b["revenue"])}')
    return lines


def build_data_text(start_iso, end_iso):
    """AIに渡す集計データ（今回の期間＋同じ長さの直前の期間）。"""
    dates = _dates(start_iso, end_iso)
    n = len(dates)
    prev_end = config.parse_date(start_iso) - timedelta(days=1)
    prev_start = prev_end - timedelta(days=n - 1)
    prev_dates = _dates(config.iso_of_date(prev_start), config.iso_of_date(prev_end))

    reports, details = _load(prev_dates + dates)
    cur, prev = summarize(dates, reports, details), summarize(prev_dates, reports, details)

    out = [f'今日は {config.today_iso()} です。',
           '金額はすべて税込。売上は財務アプリの値（現金売上＋入金）、客数・客単価・出数はSquareの値。人件費はシフトから計算した日給の合計。',
           '',
           f'【集計期間】{start_iso} 〜 {end_iso}（{n}日間）']
    out += _summary_lines(cur)
    out += _budget_lines(start_iso, end_iso, cur)
    out += ['', f'【比較用：直前の同じ長さの期間】{_period_label(prev_dates)}']
    out += _summary_lines(prev) if (prev['days'] or prev['customers']) else ['データなし']
    if len(_months(dates)) > 1:
        out += ['', '【月ごと】'] + _monthly_rows(dates, reports, details)
    if n <= DAILY_ROWS_MAX:
        out += ['', '【1日ごと】（入力も明細も無い日は省略）'] + _daily_rows(dates, reports, details)
    if n >= 14:
        out += ['', '【曜日ごとの平均】'] + _weekday_rows(dates, reports, details)
    items = _top_items(dates, details)
    if items:
        out += ['', f'【よく売れた商品（金額順・上位{TOP_ITEMS}）】'] + items
    return '\n'.join(out), cur


def _period_label(prev_dates):
    return f'{prev_dates[0]} 〜 {prev_dates[-1]}' if prev_dates else ''


# ============ 回答 ============
def answer(question, start_iso=None, end_iso=None):
    """質問に答える文章を返す（LINEにそのまま送る）。"""
    start_iso, end_iso = resolve_period(start_iso, end_iso)
    try:
        data_text, cur = build_data_text(start_iso, end_iso)
    except Exception as e:
        print('business_qa data error:', e)
        return '⚠️ お店の数字を読み込めませんでした。少し時間をおいてもう一度聞いてください。'

    period = f'{config.jp(start_iso)}〜{config.jp(end_iso)}'
    if not cur['days'] and not cur['customers']:
        return f'📊 {period} は、売上・費用の入力もSquareの明細もまだありません。\n{finance_mod.APP_URL}'

    prompt = f'{data_text}\n\n【オーナーの質問】\n{question}'
    text = call_gemini(ANSWER_PERSONA, prompt, 900, retries=1)
    if text:
        return f'📊 {period}\n{text.strip()}'
    # AIが使えない時も、計算した数字そのものは返す（聞いたのに何も分からない、を避ける）
    return '\n'.join([f'📊 {period} の数字（AIが混み合っているため、集計結果だけお送りします）', '']
                     + _summary_lines(cur))
