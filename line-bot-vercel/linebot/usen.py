"""USENレジ（管理画面 u06.u-regi.com）から伝票を取り出す（2店舗目以降のUSENレジの店用）。

USENレジには外部向けのAPIがないため、オーナーの判断で、管理画面にログインして
「売上管理」→「伝票明細」を読み取る。ログイン情報は Vercel の環境変数にだけ置く:
  USEN_COMPANY_CODE … 企業コード
  USEN_USER_ID      … 担当者コード（この連携専用の担当者を作るのがおすすめ）
  USEN_PASSWORD     … パスワード
管理画面の作りが変わると読めなくなる。そのときは probe() で画面の構造を調べ直す。

products() は「メニューブック管理」→「商品設定」のCSV(ダウンロード)を読んで、品の一覧(番号・品名・バーコード・分類)を返す。
値段は商品設定には無いので、「メニューブック設定」のCSV(ダウンロード)の「販売単価」を、商品コードで合わせて足す。
読むだけで、アップロードはしない。結果は保存しない。六本木のBot(アームズ)のQRオーダーのお品書きに取り込むために使う。

probe() は画面の「構造」だけを返す（メニューのリンク、フォームの項目名、表の見出し、行数）。
売上や客の情報そのものは返さない。
"""
import re
import time
from html import unescape
from urllib.parse import urljoin

import requests

from . import config

BASE = 'https://u06.u-regi.com/'
UA = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'


def is_enabled():
    return bool(config.USEN_COMPANY_CODE and config.USEN_USER_ID and config.USEN_PASSWORD)


def _text(html):
    return re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', ' ', html or ''))).strip()


def login():
    """ログインしたセッションを返す。失敗したら RuntimeError。"""
    s = requests.Session()
    s.headers['User-Agent'] = UA
    r = s.get(BASE, timeout=20)
    m = re.search(r'name="csrf_token_name" value="([^"]*)"', r.text)
    if not m:
        raise RuntimeError('ログイン画面の形が変わっています（csrf_token_name が見つかりません）')
    r = s.post(urljoin(BASE, '/login/C_login/terminal_login'), timeout=20, data={
        'li_token': '', 'csrf_token_name': m.group(1),
        'company_code': config.USEN_COMPANY_CODE, 'user_id': config.USEN_USER_ID, 'password': config.USEN_PASSWORD,
    })
    if 'name="company_code"' in r.text and 'ログアウト' not in r.text:
        err = re.search(r'class="[^"]*(?:error|alert)[^"]*"[^>]*>(.*?)</', r.text, re.S)
        raise RuntimeError('ログインできませんでした' + (f'（{_text(err.group(1))[:80]}）' if err else '（企業コード・担当者コード・パスワードを確認してください）'))
    return s, r


def _links(html, base):
    out = []
    for href, label in re.findall(r'<a[^>]+href="([^"#][^"]*)"[^>]*>(.*?)</a>', html, re.S):
        t = _text(label)
        if t and not href.startswith('javascript'):
            out.append({'text': t[:40], 'href': urljoin(base, unescape(href))})
    return out


def _forms(html, base):
    forms = []
    for attrs, body in re.findall(r'<form([^>]*)>(.*?)</form>', html, re.S):
        action = re.search(r'action="([^"]*)"', attrs)
        method = re.search(r'method="([^"]*)"', attrs, re.I)
        fields = []
        for tag in re.findall(r'<(?:input|select|textarea)[^>]*>', body):
            name = re.search(r'name="([^"]+)"', tag)
            typ = re.search(r'type="([^"]+)"', tag)
            if name:
                fields.append({'name': name.group(1), 'type': (typ.group(1) if typ else tag[1:7]).lower()})
        forms.append({'action': urljoin(base, unescape(action.group(1))) if action else '', 'method': (method.group(1) if method else 'get').lower(),
                      'fields': fields[:60]})
    return forms


def _tables(html):
    out = []
    for t in re.findall(r'<table.*?</table>', html, re.S)[:5]:
        heads = [_text(h)[:30] for h in re.findall(r'<th[^>]*>(.*?)</th>', t, re.S)]
        rows = len(re.findall(r'<tr', t))
        out.append({'headers': heads[:20], 'rows': rows})
    return out


def probe(path=None, find=None, method='get', data=None):
    """ログインして、トップ（または path）の画面の構造を返す。売上・客の値は返さない。
    find を渡すと、その言葉の前後のHTML（画面の作り）を返す。数字はすべて # に伏せる。"""
    s, r = login()
    url = urljoin(BASE, path) if path else r.url
    if path:
        r = s.post(url, data=data or {}, timeout=30) if method == 'post' else s.get(url, timeout=30)
    html = r.text
    near = []
    if find:
        for m in re.finditer(re.escape(find), html):
            near.append(re.sub(r'\d', '#', html[max(0, m.start() - 300):m.end() + 300]))
            if len(near) >= 8:
                break
    links = _links(html, r.url)
    keep = re.compile(r'売上|伝票|帳票|汎用|検索|精算|日報|実績|CSV|csv', re.I)
    return {
        'ok': True,
        'url': r.url,
        'title': _text((re.search(r'<title>(.*?)</title>', html, re.S) or [None, ''])[1])[:60],
        'links': [l for l in links if keep.search(l['text']) or keep.search(l['href'])][:60],
        'all_link_count': len(links),
        'forms': _forms(html, r.url),
        'tables': _tables(html),
        'scripts': sorted(set(re.findall(r'src="([^"]+\.js)[^"]*"', html)))[:20],
        'ajax_urls': sorted(set(re.findall(r'''["'](/[A-Za-z0-9_/]+/C_[A-Za-z0-9_/]+)["']''', html)))[:60],
        'status': r.status_code,
        'near': near,
    }


def look_path_ok(path):
    """調査で開いてよい行き先か。USEN の中の「/言葉/言葉…」だけ(// で始まる別のホスト・改行・記号は通さない)。
    ログアウトや、消す・変える・登録する名前の行き先も通さない(読むだけにするため)。"""
    if not isinstance(path, str) or not re.fullmatch(r'(?:/[A-Za-z0-9_]+){1,6}/?', path):
        return False
    return not re.search(r'logout|delete|remove|update|regist|insert|save|edit|upload|import|send|exec', path, re.I)


def look(path=None, find=None):
    """一時的な調査用。画面の「形」（リンク・表の見出し・項目名・画面の行き先）だけを返す。数字はすべて # に伏せる。読むだけ（GET）。"""
    s, r = login()
    if path:
        r = s.get(urljoin(BASE, path), timeout=30)
    html = r.text
    mask = lambda t: re.sub(r'\d', '#', t)
    links, seen = [], set()
    for attrs, label in re.findall(r'<a([^>]*)>(.*?)</a>', html, re.S):
        t = _text(label)[:30]
        href = (re.search(r'href="([^"]*)"', attrs) or [None, ''])[1]
        oc = (re.search(r'onclick="([^"]*)"', attrs) or [None, ''])[1]
        key = (t, href, oc[:80])
        if t and key not in seen:
            seen.add(key)
            links.append({'text': mask(t), 'href': mask(unescape(href))[:120], 'onclick': mask(unescape(oc))[:120]})
    return {'ok': True, 'url': mask(r.url), 'status': r.status_code,
            'title': mask(_text((re.search(r'<title>(.*?)</title>', html, re.S) or [None, ''])[1])[:60]),
            'links': links[:250],
            'forms': [{'action': mask(f['action']), 'method': f['method'], 'fields': [{'name': mask(x['name']), 'type': x['type']} for x in f['fields']]}
                      for f in _forms(html, r.url)[:6]],
            'tables': [{'headers': [mask(h) for h in t['headers']], 'rows': t['rows']} for t in _tables(html)],
            'paths': sorted(set(mask(x) for x in re.findall(r'''["'](/?[A-Za-z0-9_]+/C_[A-Za-z0-9_]+(?:/[A-Za-z0-9_]+)?)["']''', html)))[:200],
            'near': [mask(html[max(0, m.start() - 300):m.end() + 300]) for m in re.finditer(re.escape(find), html)][:6] if find else []}


# ---------- テーブル状況（いま席にいるお客さん） ----------
# 管理画面のトップにある「テーブル状況」。USENの説明では「店舗でのレジ会計時に最新化」される（席に着いた瞬間ではない）
def _sel_value(html, id_re):
    """id が id_re に合う <select> の、選ばれている値（なければ最初の空でない値）。"""
    m = re.search(r'<select[^>]*id=["\'](%s)["\'][^>]*>(.*?)</select>' % id_re, html, re.S)
    if not m:
        return ''
    opts = [(t, (re.search(r'value="([^"]*)"', t) or [None, ''])[1]) for t in re.findall(r'<option([^>]*)>', m.group(2))]
    return unescape(next((v for a, v in opts if 'selected' in a), next((v for a, v in opts if v), '')))


def _table_status(s, top_html):
    """トップ画面と同じ手順で、テーブル状況のJSON（行の一覧）を取る。戻り値は (行の一覧, 送った項目名)。
    トップ画面は、会社コード → 店舗の一覧（別に取りに行く）→ 年・月・税の表示 を送って「作成」し、そのあと一覧を取りに行く。"""
    import datetime
    m = re.search(r'var\s+search_company_code_\d+_\d+\s*=\s*"([^"]*)"', top_html)
    company = m.group(1) if m else ''
    if not company:
        raise RuntimeError('会社コードが画面に見つかりません')
    lst = s.post(urljoin(BASE, '/tenpo_bunseki/C_tenpo_bunseki/ajax_get_store_list'), data={'search_company_code': company}, timeout=40).text
    stores = [v for v in re.findall(r'<option[^>]*value="([^"]*)"', lst) if v]
    if not stores:
        raise RuntimeError('店舗の一覧を取れませんでした')
    now = datetime.datetime.utcnow() + datetime.timedelta(hours=9)
    data = {'search_company_code': company, 'search_store_code': stores[0],
            'search_year': _sel_value(top_html, r'top_search_year_\d+_\d+') or str(now.year),
            'search_month': _sel_value(top_html, r'top_search_month_\d+_\d+') or str(now.month),
            'change_tax': _sel_value(top_html, r'change_tax')}
    r1 = s.post(urljoin(BASE, '/information/C_information/make_recent_table_status_data'), data=data, timeout=40)
    r2 = s.get(urljoin(BASE, '/information/C_information/get_recent_table_status_json_data'), timeout=40)
    try:
        rows = r2.json()
    except ValueError:
        raise RuntimeError(f'テーブル状況を読めませんでした（{r1.status_code}/{r2.status_code}）')
    return (rows if isinstance(rows, list) else []), sorted(k for k, v in data.items() if v) + [f'stores={len(stores)}']


def probe_tables():
    """テーブル状況の「形」だけを返す（数字は # に伏せる。顧客の名前は、あるかないかだけ）。"""
    s, r = login()
    rows, sent = _table_status(s, r.text)
    mask = lambda v: re.sub(r'\d', '#', str(v))[:40]
    from collections import Counter
    return {'ok': True, 'sent_keys': sent, 'count': len(rows), 'keys': sorted({k for x in rows if isinstance(x, dict) for k in x}),
            'vacancy': dict(Counter(str(x.get('vacancy')) for x in rows if isinstance(x, dict))),
            'rows_masked': [{k: (bool(v) if k == 'customer' else mask(v)) for k, v in x.items()} for x in rows if isinstance(x, dict)][:40],
            # 反映の遅れを見るため、卓・着席かどうか・人数・入店の時刻・最後に変わった時刻だけはそのまま返す（金額・お客さんの名前は返さない）
            'times': [{'table': x.get('table'), 'vacancy': x.get('vacancy'), 'ninzu': x.get('ninzu'), 'in': x.get('voucherDate'), 'last': x.get('last_time')}
                      for x in rows if isinstance(x, dict)][:40]}


# ---------- 伝票明細の検索 ----------
SLIP_LIST = '/slip_detail/C_slip_detail/store_table_list'


def _form_defaults(html):
    """伝票明細の検索フォームの、今入っている値（hidden・チェック済み・選択中）を集める。"""
    m = re.search(r'<form[^>]*>(.*?)</form>', html, re.S)
    body = m.group(1) if m else html
    data = []
    for tag in re.findall(r'<input[^>]*>', body):
        name = re.search(r'name="([^"]+)"', tag)
        if not name:
            continue
        typ = (re.search(r'type="([^"]+)"', tag) or [None, 'text'])[1].lower()
        val = unescape((re.search(r'value="([^"]*)"', tag) or [None, ''])[1])
        if typ in ('button', 'submit'):
            continue
        if typ in ('checkbox', 'radio') and 'checked' not in tag:
            continue
        data.append((name.group(1), val))
    for name, inner in re.findall(r'<select[^>]*name="([^"]+)"[^>]*>(.*?)</select>', body, re.S):
        opts = re.findall(r'<option([^>]*)value="([^"]*)"', inner)
        sel = next((v for a, v in opts if 'selected' in a), opts[0][1] if opts else '')
        data.append((name, unescape(sel)))
    return data


def _status_value(page, label):
    """検索フォームの「状況」で、その名前（未会計 など）の選択肢の値を返す。なければ None。"""
    m = re.search(r'<select[^>]*name="search_payment_status"[^>]*>(.*?)</select>', page, re.S)
    for val, text in re.findall(r'<option[^>]*value="([^"]*)"[^>]*>(.*?)</option>', m.group(1) if m else '', re.S):
        if _text(text) == label:
            return val
    return None


def search_slips(date_iso, status=None):
    """その日の伝票明細の検索結果ページ（HTML）を返す。status（未会計 など）を渡すと、その状況だけを検索する。"""
    s, _ = login()
    page = s.get(urljoin(BASE, SLIP_LIST), timeout=30).text
    ymd = date_iso.replace('-', '')
    skip = ('mode', 'search_sum_target_date_from', 'search_sum_target_date_to') + (('search_payment_status',) if status else ())
    data = [(k, v) for k, v in _form_defaults(page) if k not in skip]
    data += [('mode', 'search'), ('search_sum_target_date_from', ymd), ('search_sum_target_date_to', ymd)]
    if status:
        val = _status_value(page, status)
        if val is None:
            raise RuntimeError(f'状況「{status}」が検索フォームにありません')
        data.append(('search_payment_status', val))
    r = s.post(urljoin(BASE, SLIP_LIST), data=data, timeout=40)
    return r.text, data


def probe_search(date_iso, find=None, status=None):
    """検索結果の「形」だけを返す（見出し・行数・1行目の数字を伏せたもの）。find の前後のHTMLも、数字を伏せて返す。"""
    html, sent = search_slips(date_iso, status)
    near = [re.sub(r'\d', '#', html[max(0, m.start() - 400):m.end() + 400]) for m in re.finditer(re.escape(find), html)][:4] if find else []
    t = re.search(r'<table[^>]*id="slip-list"[^>]*>(.*?)</table>', html, re.S) or re.search(r'<table[^>]*>(.*?)</table>', html, re.S)
    body = t.group(1) if t else ''
    heads = [_text(h)[:20] for h in re.findall(r'<th[^>]*>(.*?)</th>', body, re.S)]
    rows = re.findall(r'<tr[^>]*>(.*?)</tr>', body, re.S)
    data_rows = [r for r in rows if '<td' in r]
    first = [re.sub(r'\d', '#', _text(c))[:60] for c in re.findall(r'<td[^>]*>(.*?)</td>', data_rows[0], re.S)] if data_rows else []
    return {'ok': True, 'sent_fields': [k for k, _ in sent], 'headers': heads, 'rows': len(data_rows), 'first_row_masked': first,
            'has_table': bool(t), 'empty_msg': '検索結果はありませんでした' in html, 'near': near,
            'rows_shape': [{'c0': re.sub(r'\d', '#', _text(cs[0])) if cs else '', 'c3': _text(cs[3]) if len(cs) > 3 else '',
                            'branch': (_DETAIL_ARGS.search(r).group(3) if _DETAIL_ARGS.search(r) else None),
                            'c0_html': re.sub(r'\d', '#', re.sub(r'\s+', ' ', re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)[0]))[:200] if cs else ''}
                           for r in data_rows for cs in [[c for c in re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)]]],
            'ajax_urls': sorted(set(re.findall(r'''["'](/?[A-Za-z0-9_]+/C_[A-Za-z0-9_]+/[A-Za-z0-9_]+)["']''', html)))[:60]}


# ---------- 日報アプリ向け：その日の会計の一覧 ----------
# 続けて呼ばれたときのために、ログインしたセッションを使い回す（毎回ログインしない）。
# 12/22：サーバーは呼ばれるたびに別の入れ物で動くことがあるので、ログインの合言葉（クッキー）を bot_state にも保存して、
# USENレジ側で切れる（ログイン画面に戻される）まで使い続ける。切れたときは、ログインから何分もったかを記録する（usen:sesslife）。
_SESSION = {'s': None, 'at': 0, 'top': '', 'ck': None}
SESS_KEY = 'usen:session'


def _top_min(html):
    """ログイン直後の画面から、テーブル状況に要る部分（会社コード・年・月・税の選択）だけを残す。"""
    parts = re.findall(r'var\s+search_company_code_\d+_\d+\s*=\s*"[^"]*"', html or '')
    for idre in (r'top_search_year_\d+_\d+', r'top_search_month_\d+_\d+', r'change_tax'):
        m = re.search(r'<select[^>]*id=["\'](%s)["\'][^>]*>.*?</select>' % idre, html or '', re.S)
        if m:
            parts.append(m.group(0))
    return '\n'.join(parts)


def _save_session():
    try:
        from .supabase_client import set_state
        ck = requests.utils.dict_from_cookiejar(_SESSION['s'].cookies)
        if ck != _SESSION.get('ck'):
            set_state(SESS_KEY, {'cookies': ck, 'top': _SESSION['top'], 'at': _SESSION['at']})
            _SESSION['ck'] = ck
    except Exception as e:
        print('usen session save failed:', e)


def _session():
    import time
    if _SESSION['s'] is not None:
        return _SESSION['s']
    try:
        from .supabase_client import get_state
        st = get_state(SESS_KEY)
    except Exception:
        st = None
    if st and st.get('cookies'):
        s = requests.Session()
        s.headers['User-Agent'] = UA
        s.cookies.update(st['cookies'])
        _SESSION.update(s=s, top=st.get('top') or '', at=st.get('at') or 0, ck=st['cookies'])
        return s
    _SESSION['s'], r = login()
    _SESSION['top'] = _top_min(r.text)  # ログインした直後の画面（テーブル状況に要る会社コードがある。あとから開き直すとログイン画面に戻される）
    _SESSION['at'] = time.time()
    _SESSION['ck'] = None
    _save_session()
    return _SESSION['s']


def _drop_session():
    """USENレジ側でログインが切れていた。何分もったかを残して、次はログインし直す。"""
    import time
    at = _SESSION.get('at') or 0
    _SESSION.update(s=None, at=0, top='', ck=None)
    try:
        from .supabase_client import get_state, set_state
        set_state(SESS_KEY, None)
        if at:
            life = (get_state('usen:sesslife') or [])[-19:]
            life.append({'min': round((time.time() - at) / 60), 'at': time.strftime('%m-%d %H:%M', time.gmtime(time.time() + 9 * 3600))})
            set_state('usen:sesslife', life)
    except Exception as e:
        print('usen session drop failed:', e)


def _search(date_from, date_to):
    """伝票明細を期間で検索して、結果のHTMLを返す。セッションが切れていたらログインし直す。"""
    for attempt in range(2):
        s = _session()
        page = s.get(urljoin(BASE, SLIP_LIST), timeout=30).text
        if 'name="company_code"' in page:  # ログイン画面に戻された
            _drop_session()
            continue
        data = [(k, v) for k, v in _form_defaults(page) if k not in ('mode', 'search_sum_target_date_from', 'search_sum_target_date_to')]
        data += [('mode', 'search'), ('search_sum_target_date_from', date_from.replace('-', '')),
                 ('search_sum_target_date_to', date_to.replace('-', ''))]
        html = s.post(urljoin(BASE, SLIP_LIST), data=data, timeout=60).text
        if 'name="company_code"' in html:
            _drop_session()
            continue
        _save_session()  # USENレジがクッキーを新しくしていたら保存し直す
        return html
    raise RuntimeError('USENレジにログインできませんでした')


def _yen(text):
    m = re.search(r'金額\s*:?\s*[￥¥]?\s*([\d,]+)', text)
    return int(m.group(1).replace(',', '')) if m else 0


# 一覧の「現金:￥1,200 クレジット:￥0 電子マネー:￥0 ポイント:￥0 その他:￥0」の欄。六本木のQRコード決済はレジの「電子マネー › その他（QR）」なので「電子マネー」に入る。「その他」は掛売・商品券など
_PAY_KEYS = (('cash', '現金'), ('credit', 'クレジット'), ('emoney', '電子マネー'), ('point', 'ポイント'), ('other', 'その他'))


def _pays(text):
    out = {}
    for key, label in _PAY_KEYS:
        m = re.search(label + r'\s*:?\s*[￥¥]?\s*(-?[\d,]+)', text)
        out[key] = int(m.group(1).replace(',', '')) if m else 0
    return out


def parse_slips(html):
    """検索結果の表から、会計済みの伝票を [{id,time,total,table,guests,takeout,date,items}] にする。"""
    t = re.search(r'<table[^>]*id="slip-list"[^>]*>(.*?)</table>', html, re.S) or re.search(r'<table[^>]*>(.*?)</table>', html, re.S)
    out = []
    rows = []
    for row in re.findall(r'<tr[^>]*>(.*?)</tr>', t.group(1) if t else '', re.S):
        cells = [_text(c) for c in re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)]
        if len(cells) >= 7:
            rows.append((row, cells))
    # 赤黒訂正の元をたどるための表：伝票番号 → (元伝票の番号, 入店, 退店)。支払取消・赤伝票の行も入れる
    origin = {}
    for _, cells in rows:
        joined = ' '.join(cells)
        num = re.sub(r'\s+', '', re.sub(r'[(（].*', '', cells[0]))
        par = re.search(r'[(（]([^)）]*)[)）]', cells[0])
        out_t = re.search(r'退店\s*:?\s*\d{4}/\d{1,2}/\d{1,2}\s*(\d{1,2}:\d{2})', joined)
        in_t = re.search(r'入店\s*:?\s*\d{4}/\d{1,2}/\d{1,2}\s*(\d{1,2}:\d{2})', joined)
        origin[num] = (re.sub(r'\s+', '', par.group(1)) if par else '',
                       in_t.group(1).zfill(5) if in_t else '', out_t.group(1).zfill(5) if out_t else '')
    for row, cells in rows:
        joined = ' '.join(cells)
        # 数えるのは「会計済」と「黒伝票」。赤黒訂正（会計のやり直し）では、元の伝票が「支払取消」、
        # 打ち消しが「赤伝票」、正しい会計が「黒伝票」になる。USENの売上実績と同じく、黒伝票を売上に入れる。
        # 黒伝票をさらに取り消した「黒伝票取消」は売上に入れない（12/25 に 7,800円を二重に数えていた）
        status = cells[3]
        if not re.search(r'会計済|黒伝票', status) or re.search(r'取消|赤伝票', status):
            continue
        slip = re.sub(r'\s+', '', re.sub(r'[(（].*', '', cells[0]))  # 黒伝票は「番号 (元伝票の番号)」なので、括弧の前だけ
        args = _DETAIL_ARGS.search(row)
        # 分割会計：元の伝票（番号に「-」なし）に全部の注文と合計が入り、分けた分は「-1」「-2」…の伝票になる。
        # 二重に数えないよう、元の伝票だけを残す
        if '分割' in cells[3] and (re.search(r'-\d+$', slip) or (args and args.group(3) not in ('', '0'))):
            continue
        table = cells[2].split('/')[-1].strip() if '/' in cells[2] else cells[2].strip()
        out_t = re.search(r'退店\s*:?\s*\d{4}/\d{1,2}/\d{1,2}\s*(\d{1,2}:\d{2})', joined)
        in_t = re.search(r'入店\s*:?\s*\d{4}/\d{1,2}/\d{1,2}\s*(\d{1,2}:\d{2})', joined)
        day = re.search(r'営業日\s*:?\s*(\d{4})/(\d{1,2})/(\d{1,2})', joined)
        ppl = re.search(r'人数\s*:?\s*(\d+)', joined)
        t_in = in_t.group(1).zfill(5) if in_t else ''
        t_out = out_t.group(1).zfill(5) if out_t else ''
        # 黒伝票の入店・退店は「訂正した時刻」（翌朝など）になる。元の伝票（支払取消）の時刻に戻して、
        # 昼・夜や深夜の時間帯に正しく入るようにする。訂正をやり直すと「黒→黒」とつながるので、元までたどる
        if '黒伝票' in status:
            cur, seen = origin.get(slip, ('', '', ''))[0], {slip}
            while cur and cur not in seen and cur in origin:
                seen.add(cur)
                parent, o_in, o_out = origin[cur]
                if o_in:
                    t_in, t_out = o_in, o_out
                cur = parent
        tm = t_out or t_in
        out.append({
            'id': 'usen-' + slip,
            'time': tm.zfill(5),
            # 入店・退店の時刻（滞在時間の集計に使う）
            'in': t_in,
            'out': t_out,
            'total': _yen(joined),
            'table': table,
            'guests': int(ppl.group(1)) if ppl else 0,
            'takeout': bool(re.search(r'テイクアウト|持ち帰り', cells[2])),
            'pay': _pays(joined),  # 支払い方法ごとの金額（現金・クレジット・電子マネー・ポイント・その他）
            'date': f'{day.group(1)}-{int(day.group(2)):02d}-{int(day.group(3)):02d}' if day else '',
            'items': [],
            'args': list(args.groups()) if args else None,  # 詳細を開くための値（返す前に外す）
        })
    # 営業日の中の順番：深夜（0時〜5時）の会計は、その日の最後に並べる
    out.sort(key=lambda o: ('1' if o['time'] < '05:00' else '0') + o['time'])
    return out


def _items_from_detail(html):
    """詳細ページの「商品名・単価・数量…」の表から [{name, qty}] を作る。取消の注文は外す。"""
    for t in re.findall(r'<table.*?</table>', html, re.S):
        heads = [_text(h) for h in re.findall(r'<th[^>]*>(.*?)</th>', t, re.S)]
        if '商品名' not in heads:
            continue
        ni, qi = heads.index('商品名'), (heads.index('数量') if '数量' in heads else None)
        si = next((i for i, h in enumerate(heads) if 'ステータス' in h), None)
        items = []
        for r in re.findall(r'<tr[^>]*>(.*?)</tr>', t, re.S):
            c = [_text(x) for x in re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)]
            if len(c) <= ni or not c[ni]:
                continue
            if si is not None and si < len(c) and re.search(r'取消|キャンセル', c[si]):
                continue
            q = re.sub(r'[^\d-]', '', c[qi]) if qi is not None and qi < len(c) else ''
            items.append({'name': c[ni], 'qty': int(q) if q.lstrip('-').isdigit() else 1})
        return items
    return None


def _sexes_from_detail(html):
    """詳細ページの「人数：3 (男性 1/女性 2/選択なし 0)」から (男性, 女性) の人数。無ければ None。"""
    m = re.search(r'男性\s*(\d+)\s*/\s*女性\s*(\d+)', _text(html))
    return (int(m.group(1)), int(m.group(2))) if m else None


def _countries_from_detail(html):
    """詳細ページの「種別・分類」の表の「国別集計」の行から国（「韓国人」→「韓国」）。日本は外す。"""
    out = []
    for t in re.findall(r'<table.*?</table>', html, re.S):
        if '国別集計' not in t:
            continue
        for r in re.findall(r'<tr[^>]*>(.*?)</tr>', t, re.S):
            c = [_text(x) for x in re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)]
            if len(c) >= 2 and '国別' in c[0] and c[1]:
                name = re.sub(r'人$', '', c[1].strip())
                if name and name != '日本' and name not in out:
                    out.append(name)
    return out


def _fill_items(date_iso, list_html, orders, limit=30):
    """会計ごとの注文の中身を詳細ページから取る。会計済みの伝票は変わらないので、一度取ったら保存して使い回す
    (赤伝・黒伝で直した会計は、新しい番号の黒伝票になるので、新しく読まれる)。
    戻り値は、まだ読めていない伝票の数(注文が0件で読めた伝票と、詳細を開けない伝票は数えない)。"""
    from .supabase_client import get_state, set_state
    key = f'usen:items3:{date_iso}'  # 3: 注文の中身に加えて、男女の人数・国も保存する {id: {'items': [...], 'male': n, 'female': n, 'countries': [...]}}
    cache = get_state(key) or {}
    missing = [o for o in orders if o['id'] not in cache and o.get('args')][:limit]  # 1回で開くのは最大30件（時間がかかりすぎないように。残りは次に押したときに取る）
    if missing:
        s, page = _session(), list_html
        for o in missing:
            try:
                d = _open_detail(s, page, o['args'])
            except requests.RequestException:
                break
            items = _items_from_detail(d)
            if items is None:  # 一覧に戻されたなど。次の呼び出しでやり直す
                page = _search(date_iso, date_iso)
                continue
            sx = _sexes_from_detail(d)
            cache[o['id']] = {'items': items, 'male': sx[0] if sx else None, 'female': sx[1] if sx else None,
                              'countries': _countries_from_detail(d)}
            if 'name="voucher_number"' in d and 'csrf_token_name' in d:
                page = d  # 次の詳細は、今開いたページのフォームから開く（合言葉が新しくなっている場合に備えて）
        set_state(key, cache)
    for o in orders:
        c = cache.get(o['id']) or {}
        o['items'] = c.get('items', [])
        if c.get('male') is not None:
            o['male'], o['female'] = c['male'], c['female']
        if c.get('countries'):
            o['countries'] = c['countries']
    return sum(1 for o in orders if o['id'] not in cache and o.get('args'))


INFO_TOP = '/information/C_information/information_list'  # ログインした直後の画面（テーブル状況に要る会社コードがある）


def _biz_today():
    """今の営業日（朝5時までは前の日）。"""
    import datetime
    now = datetime.datetime.utcnow() + datetime.timedelta(hours=9)
    if now.hour < 5:
        now -= datetime.timedelta(days=1)
    return now.strftime('%Y-%m-%d')


def seated_tables():
    """会計前の卓（テーブル状況で「空席」でない卓）を [{table, guests, in, cur}] で返す（cur はその時点の合計金額。注文の明細はUSENの管理画面に無い）。
    テーブル状況は店舗でレジを触ると最新になる（入店した時点で入る。お客さんの名前は返さない）。"""
    for attempt in range(2):
        s = _session()
        top = _SESSION.get('top') or ''
        try:
            rows, _ = _table_status(s, top)
        except Exception:
            if attempt:
                raise
            _drop_session()  # ログインし直して、もう一度
            continue
        _save_session()
        out = []
        for x in rows:
            if not isinstance(x, dict) or str(x.get('vacancy') or '').strip() == '空席':
                continue
            t = re.search(r'(\d{1,2}):(\d{2})', str(x.get('voucherDate') or ''))
            if not t:
                continue
            try:
                n = int(re.sub(r'\D', '', str(x.get('ninzu') or '')) or 0)
            except ValueError:
                n = 0
            m = re.search(r'[\d,]+', str(x.get('totalPrice') or ''))
            cur = int(m.group(0).replace(',', '')) if m and m.group(0).replace(',', '') else 0  # その時点の合計（会計前・注文の途中）
            out.append({'table': str(x.get('table') or '').strip(), 'guests': n, 'in': f'{int(t.group(1)):02d}:{t.group(2)}', 'cur': cur})
        return out
    raise RuntimeError('USENレジにログインできませんでした')


def day_sales(date_iso):
    """日報アプリ（nippo-usen.html）用。Squareの day_sales と同じ形で返す。"""
    if not is_enabled():
        return {'ok': False, 'error': 'USENレジのログイン情報が未設定です'}
    html = _search(date_iso, date_iso)
    orders = [o for o in parse_slips(html) if not o['date'] or o['date'] == date_iso]
    try:
        _fill_items(date_iso, html, orders)
    except Exception as e:  # 注文の中身が取れなくても、会計の一覧と売上は返す
        print('usen items failed:', e)
    for o in orders:
        o.pop('args', None)
    total = sum(o['total'] for o in orders)
    out = {'ok': True, 'date': date_iso, 'total': total, 'count': len(orders), 'orders': orders,
           'month_total': _month_before(date_iso) + total}
    # 今日の日報なら、会計前の卓も返す（12/19）。取れなくても売上は返す
    if date_iso == _biz_today():
        try:
            out['seated'] = seated_tables()
        except Exception as e:
            print('usen seated failed:', e)
    return out


def month_days(month):
    """日報アプリの履歴「数字の一覧」用。その月（'2026-12'）の会計を、日ごとに [[時刻, 金額, 人数, テイクアウトなら1], …] で返す。
    時刻は入店（無ければ退店）。USENレジへの検索は月まるごとで1回だけ。結果は保存して使い回す：
    今の月は30分、過ぎた月は月が終わったあとに読んだものをずっと使う（終わった月の数字は変わらないため）。"""
    import calendar
    import time
    from datetime import date
    from .supabase_client import get_state, set_state
    if not re.fullmatch(r'\d{4}-\d{2}', month or ''):
        return {'ok': False, 'error': 'month の形が違います'}
    if not is_enabled():
        return {'ok': False, 'error': 'USENレジのログイン情報が未設定です'}
    y, m = int(month[:4]), int(month[5:])
    today = date.fromisoformat(_biz_today())
    first = date(y, m, 1)
    last = date(y, m, calendar.monthrange(y, m)[1])
    if first > today:
        return {'ok': True, 'month': month, 'days': {}}
    closed = last < today  # もう終わった月
    end_ts = time.mktime(last.timetuple()) + 2 * 86400  # 月末の翌々日（深夜の会計が入り切ったあと）
    key = f'usen:monthdays3:{month}'  # 3: 伝票の番号・退店の時刻・注文の中身・男女も入れた形
    try:
        c = get_state(key)
        if isinstance(c, dict) and isinstance(c.get('days'), dict):
            age = time.time() - (c.get('ts') or 0)
            if (closed and (c.get('ts') or 0) > end_ts) or age < 1800:
                return {'ok': True, 'month': month, 'days': c['days'], 'menu': c.get('menu') or {}, 'sex': c.get('sex') or {}, 'cached': True}
    except Exception:
        pass
    days = group_days(parse_slips(_search(first.isoformat(), min(last, today).isoformat())))
    menu, sex = _month_items(month, days)
    try:
        set_state(key, {'ts': time.time(), 'days': days, 'menu': menu, 'sex': sex})
    except Exception:
        pass
    return {'ok': True, 'month': month, 'days': days, 'menu': menu, 'sex': sex}


def _month_items(month, days):
    """その月の、もう読んである注文の中身（usen:items3:日付。日報アプリでその日を開いたときと、見回り dash.backfill_step が過ぎた日を読んだときに保存されたもの）を日ごとにまとめる。
    USENレジには行かない。返すのは ({日付: {商品名: 数}}, {日付: [男性, 女性]})。その日の会計に入っている伝票の分だけ数える。"""
    from .supabase_client import get_supabase
    menu, sex = {}, {}
    try:
        rows = get_supabase('bot_state', f'key=like.usen:items3:{month}-*&select=key,value')
    except Exception:
        rows = []
    for row in rows or []:
        d = str(row.get('key') or '')[-10:]
        cache = row.get('value') or {}
        if not isinstance(cache, dict) or d not in days:
            continue
        ids = {x[4] for x in days[d] if len(x) > 4}
        m, male, female = {}, 0, 0
        for sid, c in cache.items():
            if sid not in ids or not isinstance(c, dict):
                continue
            for it in c.get('items') or []:
                n = str(it.get('name') or '').strip()
                if n:
                    m[n] = m.get(n, 0) + int(it.get('qty') or 1)
            male += int(c.get('male') or 0)
            female += int(c.get('female') or 0)
        if m:
            menu[d] = m
        if male or female:
            sex[d] = [male, female]
    return menu, sex


# ---------- 品の一覧(商品設定のCSV) ----------
PRODUCT_PAGE = '/commodity_master/C_commodity_master/commodity_up_down'
PRODUCT_LIST = '/commodity_master/C_commodity_master/commodity_list'


def _col(headers, wants, avoid=()):
    """見出しの中から、wants の言葉を含む列の番号を返す(wants の順に優先。avoid の言葉を含む列は外す)。無ければ None。"""
    for w in wants:
        for i, h in enumerate(headers):
            if w in h and not any(a in h for a in avoid):
                return i
    return None


_PRICE_WORDS = ('販売価格', '売価', '単価', '価格')  # 前のものほど優先
_PRICE_AVOID = ('原価', '仕入', 'テイクアウト', '持ち帰', '持帰', '特別', '値引', '割引', '会員', 'セット', '区分', 'フラグ', '設定', '対象',
                'レシート', '印字', 'キッチン')


def _price_col(headers):
    """値段の列の番号(無ければ None)。
    1. 見出しから税の言葉(税込・税抜・税別)・かっこ・空白を取った名前が、「価格」「売価」「単価」で終わる列だけを候補にする
       (「価格表示」「価格変更日」「税込フラグ」のような、値段でない列を選ばない)。
    2. 候補の中で、言葉の優先(販売価格 > 売価 > 単価 > 価格)がいちばん高い名前を選ぶ。同じなら左の列。
    3. 同じ名前の列が税込・税抜で並んでいたら税込。選んだ列が税抜で、ほかに税込の候補があれば、その税込の列にする。"""
    cands = []
    for i, h in enumerate(headers):
        if any(a in h for a in _PRICE_AVOID):
            continue
        base = re.sub(r'税込み?|税抜き?|税別|[\s()（）\[\]［］【】・:：/／_\-]', '', h)
        rank = next((n for n, w in enumerate(_PRICE_WORDS) if base.endswith(w)), None)
        if rank is None:
            continue
        tax = 0 if '税込' in h else (2 if re.search('税抜|税別', h) else 1)  # 小さいほど優先
        cands.append((rank, i, base, tax))
    if not cands:
        return None
    rank, i, base, tax = min(cands)
    same = min((c for c in cands if c[2] == base), key=lambda c: (c[3], c[1]))
    if same[3] == 2:
        inc = [c for c in cands if c[3] == 0]
        if inc:
            same = min(inc)
    return same[1]


_ZEN = str.maketrans('０１２３４５６７８９，．－', '0123456789,.-')


def parse_products_csv(raw):
    """商品設定のCSV(bytes)を [{code, name, price, barcode, cat}] にする。見出し(headers)と、どの見出しをどれに使ったか(cols)も返す。
    code・barcode は文字のまま(頭の 0 を落とさない)。値段が空・数字でないときは None。品名の無い行は外す。
    CSVでない(ログイン画面などのHTML)・品名の列が見つからないときは ok=False。
    実際のCSVの見出しは未確認なので、見出しは言葉の当てはめで探す。取り違えに気づけるよう、cols を必ず返す。"""
    import csv
    import io
    text = None
    for enc in ('utf-8-sig', 'cp932'):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = raw.decode('cp932', errors='replace')
    if re.match(r'\s*<', text) or 'name="company_code"' in text[:20000] or '</html>' in text[-2000:].lower():
        return {'ok': False, 'error': 'CSVではなく画面が返りました(ログインが切れたか、商品設定を開く権限がありません)', 'headers': [], 'cols': {}, 'items': []}
    first = text.split('\n', 1)[0]
    delim = '\t' if first.count('\t') > first.count(',') else ','
    try:
        rows = [r for r in csv.reader(io.StringIO(text), delimiter=delim) if any(c.strip() for c in r)]
    except csv.Error:
        return {'ok': False, 'error': 'CSVとして読めませんでした', 'headers': [], 'cols': {}, 'items': []}
    if not rows:
        return {'ok': False, 'error': 'CSVが空でした', 'headers': [], 'cols': {}, 'items': []}
    headers = [h.strip()[:40] for h in rows[0]]
    ni = _col(headers, ('商品名', '品名', 'メニュー名'), avoid=('カナ', 'かな', 'ｶﾅ', '略', '英', 'レシート', '印字', 'キッチン', 'セット', 'カテゴリ', '分類'))
    if ni is None:
        return {'ok': False, 'error': 'CSVに品名の列が見つかりません', 'headers': headers, 'cols': {}, 'items': []}
    ci = _col(headers, ('商品コード', '商品CD', '商品ＣＤ', '商品番号', 'メニューコード'),
              avoid=('カテゴリ', 'バーコード', 'JAN', 'ＪＡＮ', '税', '店舗', '企業', '会社', '部門', '分類'))
    pi = _price_col(headers)
    bi = _col(headers, ('バーコード', 'スキャンコード', 'JAN', 'ＪＡＮ'))  # 「スキャンコード」は 2027-01-01 に本番の見出しで確認
    di = headers.index('削除') if '削除' in headers else None  # 消した品の印(同上)。中身の形は未確認なので、印らしい値だけを見る
    gi = _col(headers, ('カテゴリ', '分類', '部門'), avoid=('コード', 'CD', 'ＣＤ'))
    cols = {k: (headers[i] if i is not None else '') for k, i in (('code', ci), ('name', ni), ('price', pi), ('barcode', bi), ('cat', gi))}

    def cell(r, i):
        return re.sub(r'\s+', ' ', r[i]).strip() if i is not None and i < len(r) else ''

    items, deleted = [], 0
    for r in rows[1:]:
        name = cell(r, ni)[:60]
        if not name:
            continue
        if cell(r, di).lower() in ('1', '削除', '削除済', '済', '○', 'true', 'on', 'y', 'yes'):
            deleted += 1
            continue
        digits = re.sub(r'[,\s円¥￥]', '', cell(r, pi).translate(_ZEN)).split('.')[0]
        items.append({'code': cell(r, ci)[:40], 'name': name, 'price': int(digits) if re.fullmatch(r'[0-9]{1,9}', digits) else None,
                      'barcode': cell(r, bi)[:40], 'cat': cell(r, gi)[:30]})
    return {'ok': True, 'headers': headers, 'cols': cols, 'items': items, 'rows': len(rows) - 1, 'deleted': deleted}


# CSVのダウンロードで送る項目。2026-12-30 に管理画面の形を調べて確かめた名前だけを送る(画面に他の項目が増えても送らない)。
#   画面: /commodity_master/C_commodity_master/commodity_up_down(フォームは1つ。項目は li_token・csrf_token_name・mode・commodity_code・
#   info_msg・search_store_code・options_radios(download / upload)・userfile)。「ダウンロード」のボタンは
#   sendData('/commodity_master/C_commodity_master/commodity_list', 'download', '')。この画面に company_code という項目は無い。
PRODUCT_FIELDS = ('li_token', 'csrf_token_name', 'commodity_code', 'info_msg', 'search_store_code')


def _product_stores(page):
    """商品設定の画面の店の項目。戻り値は (ブラウザが送るはずの店の値, 空でない選択肢の値の一覧)。
    送る値は、selected の付いた選択肢(value の前後どちらに書いてあっても読む。_form_defaults は前の形しか読めない)、
    無ければ先頭の選択肢。選ぶ形でなく隠し項目のときは、その値(選択肢は無し)。"""
    m = re.search(r'<select[^>]*name="search_store_code"[^>]*>(.*?)</select>', page, re.S)
    if not m:
        return dict(_form_defaults(page)).get('search_store_code', ''), []
    now, first, stores = None, None, []
    for tag in re.findall(r'<option[^>]*>', m.group(1)):
        v = re.search(r'value="([^"]*)"', tag)
        v = unescape(v.group(1)) if v else ''
        first = v if first is None else first
        if v and v not in stores:
            stores.append(v)
        if now is None and re.search(r'\sselected(?=[\s=>/])', re.sub(r'"[^"]*"', '""', tag)):
            now = v
    return (now if now is not None else first or ''), stores


def _product_download(s, store=None):
    """商品設定の画面を開き直して(毎回、新しい画面の値を使う)、CSVをダウンロードする。戻り値は (画面, 返事)。ログイン画面に戻されたら (None, None)。
    店は、store を渡せばそれ、無ければ画面で選ばれている店を送る。"""
    page = s.get(urljoin(BASE, PRODUCT_PAGE), timeout=8).text
    if 'name="company_code"' in page:
        return None, None
    data = [(k, v) for k, v in _form_defaults(page) if k in PRODUCT_FIELDS and k != 'search_store_code']
    data.append(('search_store_code', store or _product_stores(page)[0]))  # 店を渡されなければ、ブラウザが送るのと同じ値
    data += [('mode', 'download'), ('options_radios', 'download')]
    r = s.post(urljoin(BASE, PRODUCT_LIST), data=data, timeout=10)
    if b'name="company_code"' in r.content[:20000]:
        return None, None
    return page, r


def _product_store_names(page):
    """店の選択肢の {値: 画面に出ている名前}。"""
    m = re.search(r'<select[^>]*name="search_store_code"[^>]*>(.*?)</select>', page, re.S)
    out = {}
    for tag, text in re.findall(r'(<option[^>]*>)([^<]*)', m.group(1) if m else ''):
        v = re.search(r'value="([^"]*)"', tag)
        if v and v.group(1):
            out.setdefault(unescape(v.group(1)), re.sub(r'\s+', ' ', unescape(text)).strip()[:30])
    return out


# 値段は「商品設定」のCSVには無く(想定販売単価は空)、「メニューブック設定」のCSVの「販売単価」にある(2027-01-01 に管理画面の形を調べた)。
#   画面: /menu_master/C_menu_master/menu_up_down(項目は li_token・csrf_token_name・mode・popup_id・h_search_store_code・search_store_code・
#   options_radios・ope_id(新規/編集。既定は新規で、その値で送ると品の行の無いCSVが返った)・menu_code(メニューブック。店を選ぶと ajax_get_menu_code_list が選択肢を返す)・userfile)。
#   「ダウンロード」のボタンは sendData('menu_master/C_menu_master/menu_download','download')。CSVの項目は55個(中身の見出しは未確認)。
MENU_PAGE = '/menu_master/C_menu_master/menu_up_down'
MENU_CODES = '/menu_master/C_menu_master/ajax_get_menu_code_list'
MENU_DOWNLOAD = '/menu_master/C_menu_master/menu_download'


def _mask_cell(c):
    """欄の中身を、形だけにする: 数字は #、記号はそのまま、ほかの文字は続けて x 1つ。空は「空」。"""
    out = re.sub(r'x+', 'x', ''.join('#' if ch.isdigit() else ch if ch in ',.-¥￥\\%:/' else 'x' for ch in c.strip()))
    return out[:14] or '空'


def parse_menu_prices(raw):
    """メニューブックのCSV(bytes)から {商品コード: 販売単価} を作る。戻り値は (その辞書, 見出し, 使った見出しの説明)。読めなければ ({}, 見出し, 理由)。
    値段の列は、見出しが「販売単価」(「想定」の付かないもの)。同じ商品コードが何度も出たら最初の値段。
    見出しの代わりに返すのは、CSVの形: 区切りの行、見出しらしい行、品の行2つぶんの形(_mask_cell。数字は #、文字は x に置き換え、桁数と記号だけ残す。品名・値段そのものは入れない)。"""
    import csv
    import io
    text = None
    for enc in ('utf-8-sig', 'cp932'):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None or re.match(r'\s*<', text) or 'name="company_code"' in text[:20000]:
        return {}, [], 'CSVではない返事'
    first = text.split('\n', 1)[0]
    try:
        rows = [r for r in csv.reader(io.StringIO(text), delimiter='\t' if first.count('\t') > first.count(',') else ',') if any(c.strip() for c in r)]
    except csv.Error:
        return {}, [], 'CSVとして読めない'
    if not rows:
        return {}, [], '空'
    # このCSVは、[メニューブック基本情報] のような区切りの行で、いくつかの表に分かれている(本番で確認)。
    # 見出しの行(商品コードと販売単価の両方がある行)を探し、次の区切りの行までを品の行として読む。
    def cols(cells):
        ci = _col(cells, ('商品コード', '商品CD', '商品ＣＤ'), avoid=('カテゴリ', '元', 'サブ', 'セット', '親'))
        cands = [i for i, h in enumerate(cells) if '販売単価' in h and '想定' not in h]
        pi = next((i for i in cands if '税込' in cells[i]), cands[0] if cands else None)
        return (ci, pi) if ci is not None and pi is not None else None

    prices, shape, used, cur, after_mark, sample, hlen = {}, [], '', None, True, 0, 0
    for r in rows:
        cells = [c.strip()[:40] for c in r]
        full = [c for c in cells if c]  # 区切りの行は、中身のある欄が1つだけで、それが [..] の形(品名や分類名に括弧があっても区切りと取らない)
        mark = full[0] if len(full) == 1 and re.fullmatch(r'[\[［][^\[\]［］]{1,30}[\]］]', full[0]) else None
        if mark:
            cur, after_mark = None, True
            shape.append(mark)
            continue
        hit = cols(cells)
        if hit and not any(re.fullmatch(r'[0-9０-９,.]+', c) for c in cells):
            cur, after_mark, hlen = hit, False, len(cells)
            used = used or f'{cells[hit[1]]}(商品コードの列: {cells[hit[0]]})'
            shape.append('見出し=' + '・'.join(c for c in cells if c)[:300])
            continue
        if after_mark:  # 区切りのすぐ後の行(その表の見出しのはず)。数字のある行は中身かもしれないので出さない
            after_mark = False
            if not any(re.search(r'[0-9０-９]', c) for c in cells):
                shape.append('見出し=' + '・'.join(c for c in cells if c)[:300])
        if cur is None:
            continue
        ci, pi = cur
        code = cells[ci] if ci < len(cells) else ''
        # 値段として読むのは「(¥ か \\)数字(カンマ区切り可)(.小数)(円)」の形だけ。マイナス・%・日付・品名の中の数字は読まない
        m = re.fullmatch(r'[¥￥\\\\]?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{1,9})(?:\.[0-9]+)?\s*円?', (r[pi] if pi < len(r) else '').translate(_ZEN).strip())
        digits = m.group(1).replace(',', '') if m else ''
        if sample < 2:  # 品の行の形(数字は # 、文字は x に置き換えたもの。中身は出さない)。値段が読めないときに、どの欄がずれているかを見るため
            sample += 1
            shape.append(f'行の形(見出し{hlen}欄・行{len(cells)}欄)=' + f'商品コードの欄={_mask_cell(code)}・販売単価の欄={_mask_cell(cells[pi] if pi < len(cells) else "")}・全部=' + '|'.join(_mask_cell(c) for c in cells)[:400])
        if code and re.fullmatch(r'[0-9]{1,9}', digits) and code not in prices:
            prices[code] = int(digits)
    if not used:
        return {}, shape[:12], '商品コードと販売単価のある見出しの行が見つからない'
    return prices, shape[:14], used


def _menu_edit_value(page):
    """メニューブックの画面の「新規/編集」(ope_id)のうち、「編集」の値。見つからなければ ''。
    「新規」(画面の既定)の値で送ったら、品の行の無いCSVが返った(本番で確認)。ひな形が返ったと見て、今の中身を読むために「編集」で送る(編集で中身が返るかは未確認)。"""
    for m in re.finditer(r'<input\b[^>]*\bname="ope_id"[^>]*>', page):
        label = re.sub(r'<[^>]+>', '', page[m.end():].split('</label>', 1)[0])
        v = re.search(r'\bvalue="([^"]*)"', m.group(0))
        if '編集' in label and v and v.group(1):
            return unescape(v.group(1))
    return ''


def _add_menu_prices(s, out, t0):
    """品の一覧(out)の、値段が空か 0 の品に、メニューブックの販売単価を入れる。読むだけ。失敗しても品の一覧はそのまま返す。
    送るのは、選択肢の取得に store_code、ダウンロードに mode=download・popup_id・店の値・options_radios=download・menu_code・ope_id(「編集」の値。今の中身を読むため。送り先はダウンロードだけ)と
    画面のトークンだけ。メニューブックは4冊まで。品との合わせ方(商品コードかスキャンコードか、頭の0を除くか)は、全部の品で1つに決める。合わせ方によって同じ品がメニューブックの別の品に合うときは、値段を1つも入れない。同じ品が何冊にもあって値段が違うときは、先に読んだ冊の値段を入れ、違いのあった数を知らせる。
    どう読んだか・読めなかった理由は out['price_from'] に入れ、メニューブックのCSVの形(区切り・見出しの行・品の行2つぶんの形。parse_menu_prices の説明)を out['headers'] の後ろに足す(呼ぶ側の画面で見えるように)。"""
    store = out.pop('_store_code', '')
    note, heads = '', []
    try:
        if not store:
            raise RuntimeError('店が決まっていない')
        if time.time() - t0 > 30:
            raise RuntimeError('時間切れ')
        page = s.get(urljoin(BASE, MENU_PAGE), timeout=8).text
        if 'name="company_code"' in page:
            raise RuntimeError('ログインが切れた')
        base = dict(_form_defaults(page))
        tok = [(k, base[k]) for k in ('li_token', 'csrf_token_name') if k in base]
        edit = _menu_edit_value(page)
        if not edit:
            raise RuntimeError('画面に「編集」の選択が見つからない')
        lst = s.post(urljoin(BASE, MENU_CODES), data=tok + [('store_code', store)], timeout=8).text
        books = [(unescape(v), re.sub(r'\s+', ' ', unescape(t)).strip()[:20]) for v, t in re.findall(r'<option[^>]*value="([^"]*)"[^>]*>([^<]*)', lst) if v]
        if not books:
            raise RuntimeError('メニューブックの選択肢が無い')
        prices, used, names, differ = {}, '', [], 0
        if len(books) > 4:
            names.append(f'(全{len(books)}冊のうち4冊だけ)')
        for code, name in books[:4]:
            if time.time() - t0 > 38:
                names.append('(時間切れで残りは読まず)')
                break
            data = tok + [('mode', 'download'), ('popup_id', ''), ('h_search_store_code', store), ('search_store_code', store),
                          ('options_radios', 'download'), ('menu_code', code)]
            data.append(('ope_id', edit))
            r = s.post(urljoin(BASE, MENU_DOWNLOAD), data=data, timeout=10)
            got, h, why = parse_menu_prices(r.content)
            heads = heads or h
            names.append(f'{name}={len(got)}品' if got else f'{name}=読めず({why})')
            used = used or (why if got else '')
            for k, v in got.items():
                if not v:  # 販売単価 0(オープン価格など)は、値段なしのまま
                    continue
                differ += k in prices and prices[k] != v
                prices.setdefault(k, v)
        # 番号の合わせ方は、全部の品で1つに決める(品ごとに変えると、別の品の値段が付くおそれがある)。
        # 候補は「商品コードが同じ文字」「スキャンコードが同じ文字」。どちらも1品も合わないときだけ「商品コードの頭の0を取った形」「スキャンコードの頭の0を取った形」。
        # いちばん多くの品が合うものを使う(同じ数なら、先に書いた方)。頭の0を取ると2つの値段がぶつかる番号は、合わせない。
        loose, clash = {}, set()
        for k, v in prices.items():
            z = k.lstrip('0')
            if z and loose.setdefault(z, v) != v:
                clash.add(z)
        for z in clash:
            del loose[z]
        ways = (('商品コード', 'code', prices, False), ('スキャンコード', 'barcode', prices, False),
                ('商品コード(頭の0を除く)', 'code', loose, True), ('スキャンコード(頭の0を除く)', 'barcode', loose, True))

        def found(it, way):  # 合ったメニューブックの番号(その合わせ方での形)。合わなければ None
            key = it.get(way[1]) or ''
            if way[3] and (way[1], key.lstrip('0')) in dup:  # 商品設定の側で、頭の0を除くと別の品と同じ番号になる品は合わせない
                return None
            k = key.lstrip('0') if way[3] else key
            return k if key and k in way[2] else None  # 比べる2つの合わせ方は、どちらも同じ文字か、どちらも頭の0を除いた形

        def look(it, way):
            key = it.get(way[1]) or ''
            return way[2][key.lstrip('0') if way[3] else key] if found(it, way) is not None else None

        # 値段の 0 は「入れていない」と見る(本番の商品設定は、想定販売単価が空でなく 0 だった。2027-01-01)
        for it in out['items']:
            it['price'] = it.get('price') or None
        todo = [it for it in out['items'] if it['price'] is None]
        dup = set()
        for f in ('code', 'barcode'):
            seen = {}
            for it in out['items']:
                k = it.get(f) or ''
                if k.lstrip('0') and seen.setdefault(k.lstrip('0'), k) != k:
                    dup.add((f, k.lstrip('0')))
        # 同じ文字で合う品が1つでもあれば、同じ文字の合わせ方だけを使う。頭の0を除く合わせ方は、同じ文字では1品も合わないときだけ
        if any(look(it, w) is not None for it in todo for w in ways[:2]):
            ways = ways[:2]
        else:
            ways = ways[2:]
        counts = [sum(look(it, w) is not None for it in todo) for w in ways]
        way = ways[counts.index(max(counts))] if counts and max(counts) else None
        # 同じ品が、合わせ方によってメニューブックの別の品に合うなら、どれが正しいか決められない。1品でもあれば、値段は1つも入れない
        mixed = sum(len({v for v in (found(it, w) for w in ways) if v is not None}) > 1 for it in todo)  # 値段でなく、合った先の番号で比べる(別の品が同じ値段のことがある)
        filled = 0
        for it in todo if way and not mixed else []:
            hit = look(it, way)
            if hit is not None:
                it['price'] = hit
                filled += 1
        first = out['items'][0] if out['items'] else {}
        note = (f"メニューブック[{'、'.join(names)}] → {filled}品に値段(番号の合わせ方: {'値段の空いた品が無い' if not todo else f'合わせ方によって合う先の違う品が{mixed}件あるので、入れない' if mixed else way[0] if way else 'どれでも合わず'})"
                + (f'。冊によって値段の違う品が{int(differ)}件(先に読んだ冊の値段)' if differ else '')
                + (f'。頭の0を除くとぶつかる番号が{len(clash) + len(dup)}件(合わせない)' if (clash or dup) and todo and len(ways) == 2 and ways[0][3] else '')
                + f"。品の番号の形: 商品コード={_mask_cell(first.get('code') or '')}・スキャンコード={_mask_cell(first.get('barcode') or '')}。{used}")
        if filled:
            out['cols']['price'] = 'メニューブックの販売単価'
    except Exception as e:  # 値段が取れなくても、品名と番号は返す
        note = f'メニューブックから値段を読めず: {type(e).__name__} {str(e)[:60]}'
    out['price_from'] = note[:300]
    out['headers'] = list(out.get('headers') or []) + ['｜値段の読み取り：' + note[:300]] + (['｜メニューブックの形：'] + heads[:14] if heads else [])


def _products():
    """商品設定のCSVをダウンロードして、品の一覧を返す(商品設定へ送るのは PRODUCT_FIELDS と mode=download だけ)。品が取れたら、値段をメニューブックから足す。
    セッションは日報アプリ向けの読み込みと同じものを使い回す。切れていたら1回だけログインし直す。
    画面で選ばれている店では見出しだけが返ることがある(2027-01-01 に本番で確認。店の選択肢は3つ)。そのときは、ほかの店を順に読む(4つまで・30秒まで)。
    品のある店がちょうど1つなら、その店の一覧を返し、店の名前(store)も返す(呼ぶ側の画面に出して、人が確かめる)。
    品のある店が無い・2つ以上ある・読めていない店が残ったときは選ばず、ok=False と、店ごとの行数を返す。"""
    t0 = time.time()
    for attempt in range(2):
        s = _session()
        page, r = _product_download(s)
        if page is None:
            _drop_session()
            continue
        out = parse_products_csv(r.content)
        out['content_type'] = str(r.headers.get('Content-Type') or '')[:60]
        now, stores = _product_stores(page)
        names = _product_store_names(page)
        label = lambda v: (names.get(v) or (f'名前の無い店{stores.index(v) + 1}' if v in stores else '画面で決まっている店')) if v else '店を選ばない'
        out['store'] = label(now) if now else ''
        out['_store_code'] = now
        if not out['ok'] or out['items']:
            if out['ok']:
                _add_menu_prices(s, out, t0)
            _save_session()
            return out
        # 読めていない店が1つでも残ったら(数が多い・時間切れ・CSVでない返事)、「品のある店は1つだけ」と言えないので選ばない
        tried, found, relog, unsure = [(label(now), out.get('rows', 0))], [], False, False
        for store in [v for v in stores if v != now]:
            if len(tried) > 4 or time.time() - t0 > 30:
                unsure = True
                tried.append(('ほかの店', '読んでいない'))
                break
            page2, r2 = _product_download(s, store)
            if page2 is None:  # 読み直しの途中でログインが切れた
                relog = True
                break
            o2 = parse_products_csv(r2.content)
            tried.append((label(store), o2.get('rows', 0) if o2['ok'] else '読めず'))
            if not o2['ok']:
                unsure = True
            elif o2['items']:
                o2['content_type'] = out['content_type']
                o2['store'] = label(store)
                o2['_store_code'] = store
                found.append(o2)
        if relog:
            _drop_session()
            continue
        if len(found) == 1 and not unsure:
            _add_menu_prices(s, found[0], t0)
            _save_session()
            return found[0]
        _save_session()
        out['ok'] = False
        why = ('品のある店が2つ以上ありました。どの店のものかを選べないので、取り込みませんでした' if len(found) > 1
               else '読めていない店が残ったので、取り込みませんでした' if found or unsure else 'レジから届いたCSVに、品の行がありませんでした')
        out['error'] = why + '(店ごとの品の行数: ' + '、'.join(f'{n[:12]}={c}' for n, c in tried) + ')'
        return out
    raise RuntimeError('USENレジにログインできませんでした')


def products():
    """商品設定のCSV(品名・番号・分類)と、メニューブックのCSV(値段)を読んで、品の一覧を返す。読むだけ。
    USENへ送るのは、ダウンロードのための項目だけ(商品設定: PRODUCT_FIELDS と mode=download。メニューブック: _add_menu_prices の説明)。ファイルは送らない。"""
    out = _products()
    out.pop('_store_code', None)  # 中だけで使う値は返さない
    return out


def export_month(month):
    """六本木のBot(アームズ)がレジの記録を調べるための入口用。その月の会計を、日ごとに
    [{id, time, total, guests, takeout, male, female, countries, items}, …] で返す(お客さんの名前は無い)。
    会計の一覧は month_days(保存を使い回す)、注文の中身・男女・国は日報アプリと見回り(dash.backfill_step)が貯めた usen:items3 から足す。USENレジを新しく開くのは month_days の中だけ。"""
    from urllib.parse import quote
    from .supabase_client import get_supabase
    r = month_days(month)
    if not r.get('ok'):
        return r
    rows = get_supabase('bot_state', f'key=like.{quote("usen:items3:" + month + "-")}*&select=key,value') or []
    detail = {x['key'].rsplit(':', 1)[1]: x.get('value') or {} for x in rows if isinstance(x, dict) and x.get('key')}
    days = {}
    for d, slips in (r.get('days') or {}).items():
        dd, out = detail.get(d) or {}, []
        for sl in slips:
            tm, total, guests, takeout = (list(sl) + ['', 0, 0, 0])[:4]
            oid = sl[4] if len(sl) > 4 else ''
            c = dd.get(oid) or {}
            out.append({'id': oid, 'time': tm, 'total': total, 'guests': guests, 'takeout': bool(takeout),
                        'male': c.get('male'), 'female': c.get('female'),
                        'countries': c.get('countries') or [], 'items': c.get('items') or [], 'detail': oid in dd})
        days[d] = out
    return {'ok': True, 'month': month, 'days': days}


def group_days(orders):
    """parse_slips の結果を、営業日ごとの [[入店の時刻, 金額, 人数, テイクアウトなら1, 伝票の番号, 退店の時刻], …] にまとめる（番号は、日報で直した時間・まとめた組と突き合わせるため。退店は滞在時間用）。"""
    days = {}
    for o in orders:
        if not o.get('date'):
            continue
        days.setdefault(o['date'], []).append([o.get('in') or o.get('time') or '', int(o.get('total') or 0), int(o.get('guests') or 0), 1 if o.get('takeout') else 0, o.get('id') or '', o.get('out') or ''])
    return days


def _month_before(date_iso):
    """その月の1日から前日までの合計。日中は変わらないので、日付ごとに保存して使い回す。"""
    from datetime import date, timedelta
    from .supabase_client import get_state, set_state
    d = date.fromisoformat(date_iso)
    if d.day == 1:
        return 0
    key = f'usen:month_before3:{date_iso}'  # 3: 黒伝票（会計のやり直し）も数えるようにしたあとの値
    cached = get_state(key)
    if isinstance(cached, dict) and 'total' in cached:
        return int(cached['total'])
    first, prev = d.replace(day=1).isoformat(), (d - timedelta(days=1)).isoformat()
    total = sum(o['total'] for o in parse_slips(_search(first, prev)))
    set_state(key, {'total': total})
    return total


# ---------- 伝票の詳細（注文の中身） ----------
_DETAIL_ARGS = re.compile(r"postdata\('/slip_detail/C_slip_detail/open_detail'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'\s*,\s*'([^']*)'")


def _open_detail(s, list_html, args):
    """伝票明細の一覧ページのフォームを使って、1件の詳細ページを開く。args=(店舗コード,伝票番号,枝番,営業日)"""
    data = [(k, v) for k, v in _form_defaults(list_html)
            if k not in ('my_store_code', 'voucher_number', 'voucher_branch_number', 'sum_target_date')]  # mode は画面のまま送る（元のボタンと同じ）
    data += [('my_store_code', args[0]), ('voucher_number', args[1]), ('voucher_branch_number', args[2]), ('sum_target_date', args[3])]
    return s.post(urljoin(BASE, '/slip_detail/C_slip_detail/open_detail'), data=data, timeout=40).text


def _preview(s, list_html, i=0):
    """伝票プレビュー（レシートの形）を取る。一覧の各行の slip-preview-icon-cell に付いている data-* をそのまま送る。"""
    cells = re.findall(r'<td[^>]*class="[^"]*slip-preview-icon-cell[^"]*"([^>]*)>', list_html)
    if len(cells) <= i:
        return None, []
    data = {k.replace('-', '_'): unescape(v) for k, v in re.findall(r'data-([a-z0-9_-]+)="([^"]*)"', cells[i])}
    csrf = re.search(r'name="csrf_token_name" value="([^"]*)"', list_html)
    if csrf:
        data['csrf_token_name'] = csrf.group(1)
    r = s.post(urljoin(BASE, '/electronic_journal/C_electronic_journal/get_preview_content'), data=data, timeout=40,
               headers={'X-Requested-With': 'XMLHttpRequest'})
    return r.text, sorted(data)


def probe_detail(date_iso):
    """1件目の伝票の詳細ページの「形」を返す（表の見出し・行数・数字を伏せた最初の数行）。"""
    s = _session()
    html = _search(date_iso, date_iso)
    args = _DETAIL_ARGS.findall(html)
    if not args:
        return {'ok': False, 'error': '詳細を開くリンクが見つかりません'}
    d = _open_detail(s, html, args[0])
    tables = []
    for t in re.findall(r'<table.*?</table>', d, re.S)[:6]:
        heads = [_text(h)[:20] for h in re.findall(r'<th[^>]*>(.*?)</th>', t, re.S)]
        rows = [r for r in re.findall(r'<tr[^>]*>(.*?)</tr>', t, re.S) if '<td' in r]
        sample = [[re.sub(r'\d', '#', _text(c))[:30] for c in re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)] for r in rows[:4]]
        tables.append({'headers': heads[:20], 'rows': len(rows), 'sample_masked': sample})
    return {'ok': True, 'title': _text((re.search(r'<title>(.*?)</title>', d, re.S) or [None, ''])[1])[:40],
            'arg_shape': [re.sub(r'\d', '#', a) for a in args[0]], 'tables': tables,
            'labels': sorted(set(re.findall(r'(商品名|メニュー名|品名|数量|単価|金額|小計|オーダー|注文)', d))),
            'breadcrumb': _text((re.search(r'<ul class="breadcrumbs">(.*?)</ul>', d, re.S) or [None, ''])[1]),
            'main_text_masked': re.sub(r'\d', '#', _text((re.search(r'<div class="wrap[^"]*">(.*)', d, re.S) or [None, d])[1]))[:1500],
            'forms': [f['action'] for f in _forms(d, BASE)],
            **_probe_preview(s, html)}


def _probe_preview(s, html):
    pv, keys = _preview(s, html)
    if pv is None:
        return {'preview': None}
    return {'preview_keys': keys, 'preview_len': len(pv),
            'preview_text_masked': re.sub(r'\d', '#', _text(pv))[:1500]}
