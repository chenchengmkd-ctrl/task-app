"""USENレジの「商品設定」のCSVから、品の一覧(番号・品名・値段・バーコード・分類)を取り出す。見本は作り物の品。"""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from linebot import usen  # noqa: E402


@pytest.fixture(autouse=True)
def _menu_book_only_in_its_own_tests(request, monkeypatch):
    """値段をメニューブックから足す所は、名前に menu の付くテストでだけ動かす(ほかは、商品設定の読み取りだけを見る)。"""
    if 'menu' not in request.node.name:
        monkeypatch.setattr(usen, '_add_menu_prices', lambda s, out, t0: out.pop('_store_code', None))


CSV = ('商品コード,商品名,商品名カナ,商品カテゴリ①,商品カテゴリ②,販売価格,原価,バーコード,税区分\r\n'
       '0001,見本丼 上,ミホンドン,丼,,5800,1000,4900000000011,内税\r\n'
       '0002,"見本, ""特"" 丼",ミホン,丼,,"7,800",,0012,内税\r\n'
       '0003,見本茶,ミホンチャ,飲みもの,ソフト,,,,内税\r\n')


def test_reads_shift_jis_csv():
    out = usen.parse_products_csv(CSV.encode('cp932'))
    assert out['ok'] and out['headers'][:2] == ['商品コード', '商品名']
    assert out['items'][0] == {'code': '0001', 'name': '見本丼 上', 'price': 5800, 'barcode': '4900000000011', 'cat': '丼'}


def test_keeps_leading_zero_and_quoted_commas():
    it = usen.parse_products_csv(CSV.encode('cp932'))['items'][1]
    assert it['code'] == '0002' and it['barcode'] == '0012' and it['name'] == '見本, "特" 丼' and it['price'] == 7800


def test_empty_price_is_none_and_name_is_not_kana():
    it = usen.parse_products_csv(CSV.encode('cp932'))['items'][2]
    assert it['price'] is None and it['name'] == '見本茶' and it['barcode'] == ''


def test_utf8_bom():
    out = usen.parse_products_csv(('\ufeff' + CSV).encode('utf-8'))
    assert out['ok'] and out['headers'][0] == '商品コード' and len(out['items']) == 3


def test_header_only_is_ok_and_empty():
    out = usen.parse_products_csv(CSV.split('\r\n')[0].encode('cp932'))
    assert out['ok'] and out['items'] == []


def test_html_is_error():
    out = usen.parse_products_csv('<!DOCTYPE html><html><input name="company_code"></html>'.encode('utf-8'))
    assert not out['ok'] and out['items'] == []


def test_unknown_headers_returns_headers_without_items():
    out = usen.parse_products_csv('あ,い\r\n1,2\r\n'.encode('cp932'))
    assert not out['ok'] and out['headers'] == ['あ', 'い'] and out['items'] == []


def test_rows_without_name_are_skipped():
    out = usen.parse_products_csv('商品コード,商品名,価格\r\n1,,100\r\n2,見本,200\r\n'.encode('cp932'))
    assert [i['code'] for i in out['items']] == ['2']


def test_products_sends_only_download(monkeypatch):
    sent = []

    class Resp:
        def __init__(self, text='', content=b''):
            self.text, self.content, self.headers = text, content, {'Content-Type': 'text/csv'}

    class Sess:
        def get(self, url, **k):
            sent.append(('GET', url, None))
            return Resp('<form><input type="hidden" name="csrf_token_name" value="t"><input type="hidden" name="mode" value="">'
                        '<input type="hidden" name="surprise" value="1"><select name="search_store_code"><option value="7" selected></select>'
                        '<input type="radio" name="options_radios" value="upload" checked><input type="file" name="userfile"></form>')

        def post(self, url, data=None, **k):
            sent.append(('POST', url, list(data)))
            return Resp(content=CSV.encode('cp932'))

    monkeypatch.setattr(usen, '_session', lambda: Sess())
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert out['ok'] and len(out['items']) == 3
    assert [m for m, _, _ in sent] == ['GET', 'POST']
    assert sent[1][1].endswith('/commodity_master/C_commodity_master/commodity_list')
    # 送るのは、確かめてある項目と download だけ(画面の値の mode・upload・ファイル・知らない項目は送らない)
    assert sorted(sent[1][2]) == [('csrf_token_name', 't'), ('mode', 'download'), ('options_radios', 'download'), ('search_store_code', '7')]


def test_products_relogs_once_when_session_expired(monkeypatch):
    calls = {'drop': 0}

    class Resp:
        text, content, headers = '<input name="company_code">', b'<input name="company_code">', {}

    class Sess:
        def get(self, url, **k):
            return Resp()

    monkeypatch.setattr(usen, '_session', lambda: Sess())
    monkeypatch.setattr(usen, '_drop_session', lambda: calls.__setitem__('drop', calls['drop'] + 1))
    try:
        usen.products()
        assert False
    except RuntimeError:
        pass
    assert calls['drop'] == 2


def _call(monkeypatch, token_env, sent):
    import app
    monkeypatch.setattr(app.config, 'NIPPO_TOKEN_USEN', token_env)
    monkeypatch.setattr(app.config, 'NIPPO_TOKEN', 'unagi')
    monkeypatch.setattr(usen, 'is_enabled', lambda: True)
    monkeypatch.setattr(usen, 'products', lambda: {'ok': True, 'headers': [], 'items': []})
    st = {}
    app._handle_usen_products({'HTTP_X_APP_TOKEN': sent}, lambda s, h: st.update(s=s, h=dict(h)))
    return st


def test_entry_token(monkeypatch):
    assert _call(monkeypatch, '', 'x')['s'].startswith('503')
    assert _call(monkeypatch, 'roppongi', '')['s'].startswith('401')
    assert _call(monkeypatch, 'roppongi', 'unagi')['s'].startswith('401')  # 鰻の店の合言葉では読めない
    ok = _call(monkeypatch, 'roppongi', 'roppongi')
    assert ok['s'].startswith('200') and not any(k.lower().startswith('access-control') for k in ok['h'])


def test_products_relogs_when_download_returns_login_page(monkeypatch):
    calls = {'drop': 0, 'save': 0, 'post': 0}

    class Resp:
        def __init__(self, content=b''):
            self.text, self.content, self.headers = '<form></form>', content, {}

    class Sess:
        def get(self, url, **k):
            return Resp()

        def post(self, url, data=None, **k):
            calls['post'] += 1
            return Resp(b'<html><input name="company_code"></html>' if calls['post'] == 1 else CSV.encode('cp932'))

    monkeypatch.setattr(usen, '_session', lambda: Sess())
    monkeypatch.setattr(usen, '_drop_session', lambda: calls.__setitem__('drop', calls['drop'] + 1))
    monkeypatch.setattr(usen, '_save_session', lambda: calls.__setitem__('save', calls['save'] + 1))
    out = usen.products()
    assert out['ok'] and len(out['items']) == 3 and calls == {'drop': 1, 'save': 1, 'post': 2}


def test_tab_separated():
    out = usen.parse_products_csv('商品コード\t商品名\t価格\r\n0001\t見本\t100\r\n'.encode('cp932'))
    assert out['ok'] and out['items'] == [{'code': '0001', 'name': '見本', 'price': 100, 'barcode': '', 'cat': ''}]


def test_tells_which_columns_were_used():
    out = usen.parse_products_csv(CSV.encode('cp932'))
    assert out['cols'] == {'code': '商品コード', 'name': '商品名', 'price': '販売価格', 'barcode': 'バーコード', 'cat': '商品カテゴリ①'}


def test_column_picking_avoids_lookalikes():
    out = usen.parse_products_csv('会社コード,店舗コード,メニューコード,セット商品名,商品名,特別価格,値引金額,価格(税抜),価格(税込)\r\n9,8,0007,セ,見本,50,10,100,110\r\n'.encode('cp932'))
    assert out['items'] == [{'code': '0007', 'name': '見本', 'price': 110, 'barcode': '', 'cat': ''}]
    assert out['cols']['price'] == '価格(税込)'


def test_odd_price_cells_do_not_break_the_whole_list():
    out = usen.parse_products_csv('商品名,価格\r\nあ,①\r\nい,²\r\nう,５８００\r\nえ,-5\r\nお,1200.0\r\n'.encode('utf-8'))
    assert [i['price'] for i in out['items']] == [None, None, 5800, None, 1200]


def test_html_starting_with_comment_or_meta_is_error():
    for h in ('<!-- x --><html></html>', '<meta charset="utf-8"><body>x</body>', 'x\n<body>商品名</body></html>'):
        assert not usen.parse_products_csv(h.encode('utf-8'))['ok'], h


def test_entry_other_failures(monkeypatch):
    import app
    monkeypatch.setattr(app.config, 'NIPPO_TOKEN_USEN', 'roppongi')
    env = {'HTTP_X_APP_TOKEN': 'roppongi'}
    st = {}
    monkeypatch.setattr(usen, 'is_enabled', lambda: False)
    app._handle_usen_products(env, lambda s, h: st.update(s=s))
    assert st['s'].startswith('503')
    monkeypatch.setattr(usen, 'is_enabled', lambda: True)
    monkeypatch.setattr(usen, 'products', lambda: {'ok': False, 'error': 'x', 'headers': ['あ'], 'items': []})
    app._handle_usen_products(env, lambda s, h: st.update(s=s))
    assert st['s'].startswith('502')

    def boom():
        raise RuntimeError('だめ')
    monkeypatch.setattr(usen, 'products', boom)
    app._handle_usen_products(env, lambda s, h: st.update(s=s))
    assert st['s'].startswith('502')


def test_price_column_is_a_price_not_a_tax_flag():
    out = usen.parse_products_csv('商品コード,商品名,販売価格,税込フラグ\r\n1,見本,1000,1\r\n'.encode('cp932'))
    assert out['cols']['price'] == '販売価格' and out['items'][0]['price'] == 1000
    out = usen.parse_products_csv('商品名,税込設定,単価(税抜)\r\n見本,1,900\r\n'.encode('cp932'))
    assert out['cols']['price'] == '単価(税抜)' and out['items'][0]['price'] == 900  # 税抜しか無ければ、それを使う(cols で分かる)
    out = usen.parse_products_csv('商品名,税込フラグ\r\n見本,1\r\n'.encode('cp932'))
    assert out['cols']['price'] == '' and out['items'][0]['price'] is None


def test_price_column_more_shapes():
    pick = lambda head: usen.parse_products_csv((head + '\r\n' + ','.join(['1'] * (head.count(',') + 1)) + '\r\n').encode('cp932'))['cols']['price']
    assert pick('商品名,販売価格(税抜),参考価格') == '販売価格(税抜)'  # 税抜しか無いとき、ほかの「価格」の列に逃げない
    assert pick('商品名,単価(税抜),価格変更') == '単価(税抜)'
    assert pick('商品名,価格(税込),価格(税抜)') == '価格(税込)'
    assert pick('商品名,税抜価格,税込価格') == '税込価格'
    assert pick('商品名,税抜単価,税込単価') == '税込単価'
    assert pick('商品名,税別価格,税込価格フラグ') == '税別価格'
    assert pick('商品名,表示価格') == '表示価格'
    assert pick('商品名,セット価格,価格') == '価格'


def test_price_column_shapes_from_review():
    pick = lambda head: usen.parse_products_csv((head + '\r\n' + ','.join(['1'] * (head.count(',') + 1)) + '\r\n').encode('utf-8'))['cols']['price']
    assert pick('商品名,価格表示,価格') == '価格'  # 値段でない列を選ばない
    assert pick('商品名,価格表示') == ''
    assert pick('商品名,レシート表示価格,価格') == '価格'
    assert pick('商品名,価格変更日,価格') == '価格'
    assert pick('商品名,税抜価格,価格(税込)') == '価格(税込)'  # 税込の列があれば税込
    assert pick('商品名,売価(税抜),単価(税込)') == '単価(税込)'
    assert pick('商品名,価格(税抜),店内価格(税込)') == '店内価格(税込)'
    assert pick('商品名,販売価格(税抜),販売価格（税込）') == '販売価格（税込）'
    assert pick('商品名,税抜販売価格,販売価格') == '販売価格'
    assert pick('商品名,原価,仕入価格,特別価格,値引単価') == ''


class _R:
    def __init__(self, text='', content=b''):
        self.text, self.content, self.headers = text, content, {}


def _store_sess(options, posts, gets):
    class Sess:
        def get(self, url, **k):
            gets.append(1)
            return _R('<form><input type="hidden" name="csrf_token_name" value="t%d"><select name="search_store_code">%s</select></form>' % (len(gets), options))

        def post(self, url, data=None, **k):
            posts.append(sorted(data))
            return _R(content=('商品コード,商品名,想定販売単価\r\n' + ('0001,見本,100\r\n' if dict(data).get('search_store_code') == '22' else '')).encode('cp932'))
    return Sess()


def test_products_picks_the_only_store_when_first_download_is_header_only(monkeypatch):
    posts, gets = [], []
    monkeypatch.setattr(usen, '_session', lambda: _store_sess('<option value="">選択</option><option value="22">A</option>', posts, gets))
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    # 2回目は、開き直した画面の新しい値(t2)で送る。送るのは読む項目だけ
    assert posts == [[('csrf_token_name', 't1'), ('mode', 'download'), ('options_radios', 'download'), ('search_store_code', '')],
                     [('csrf_token_name', 't2'), ('mode', 'download'), ('options_radios', 'download'), ('search_store_code', '22')]]
    assert out['ok'] and out['items'][0]['name'] == '見本' and out['cols']['price'] == '想定販売単価'


def test_products_looks_through_stores_and_takes_the_only_one_with_items(monkeypatch):
    # 2027-01-01: 本番で、選ばれていた店は見出しだけだった(店は3つ)。品のある店が1つだけなら、その店のものを返し、店の名前も返す
    posts, gets = [], []
    monkeypatch.setattr(usen, '_session', lambda: _store_sess('<option value="11" selected>A店</option><option value="22">B店</option><option value="33">C店</option>', posts, gets))
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert [dict(p)['search_store_code'] for p in posts] == ['11', '22', '33'] and len(gets) == 3
    assert all(sorted(k for k, _ in p) == ['csrf_token_name', 'mode', 'options_radios', 'search_store_code'] and dict(p)['mode'] == 'download' for p in posts)
    assert out['ok'] and out['store'] == 'B店' and out['items'][0]['name'] == '見本'


def test_products_does_not_choose_between_two_stores_with_items(monkeypatch):
    posts = []

    class Sess:
        def get(self, url, **k):
            return _R('<form><select name="search_store_code"><option value="">選択</option><option value="11">A店</option><option value="22">B店</option></select></form>')

        def post(self, url, data=None, **k):
            posts.append(dict(data)['search_store_code'])
            return _R(content=('商品名,価格\r\n' + ('見本,100\r\n' if posts[-1] else '')).encode('cp932'))
    monkeypatch.setattr(usen, '_session', lambda: Sess())
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert posts == ['', '11', '22'] and not out['ok'] and '2つ以上' in out['error'] and 'A店=1' in out['error'] and 'B店=1' in out['error'] and out['items'] == []


def test_products_relogs_when_session_dies_between_stores(monkeypatch):
    n = {'get': 0, 'drop': 0}

    class Sess:
        def get(self, url, **k):
            n['get'] += 1
            return _R('<input name="company_code">' if n['get'] == 2 else '<form><select name="search_store_code"><option value="11" selected>A</option><option value="22">B</option></select></form>')

        def post(self, url, data=None, **k):
            return _R(content=('商品名,価格\r\n' + ('見本,100\r\n' if dict(data)['search_store_code'] == '22' else '')).encode('cp932'))
    monkeypatch.setattr(usen, '_session', lambda: Sess())
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    monkeypatch.setattr(usen, '_drop_session', lambda: n.__setitem__('drop', n['drop'] + 1))
    out = usen.products()
    assert out['ok'] and out['store'] == 'B' and n['drop'] == 1


def test_products_does_not_switch_away_from_a_selected_store(monkeypatch):
    posts, gets = [], []
    monkeypatch.setattr(usen, '_session', lambda: _store_sess('<option value="11" selected>A</option>', posts, gets))
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert len(posts) == 1 and not out['ok'] and '品の行がありません' in out['error'] and 'A=0' in out['error'] and out['headers'] == ['商品コード', '商品名', '想定販売単価']


def test_selected_store_is_read_wherever_selected_is_written():
    f = lambda o: usen._product_stores('<form><select name="search_store_code">' + o + '</select></form>')
    assert f('<option value="">選択</option><option value="11">A</option><option value="22" selected>B</option>') == ('22', ['11', '22'])
    assert f('<option value="">選択</option><option selected="selected" value="11">A</option><option value="22">B</option>') == ('11', ['11', '22'])
    assert f('<option value="" selected>選択</option><option value="11">A</option>') == ('', ['11'])
    assert f('') == ('', []) and usen._product_stores('<form></form>') == ('', [])


def test_products_sends_the_store_selected_on_screen(monkeypatch):
    posts, gets = [], []
    monkeypatch.setattr(usen, '_session', lambda: _store_sess('<option value="">選択</option><option value="11">A</option><option value="22" selected>B</option>', posts, gets))
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert len(posts) == 1 and ('search_store_code', '22') in posts[0] and out['ok'] and len(out['items']) == 1


def test_store_value_like_a_browser():
    f = lambda o: usen._product_stores('<form><select name="search_store_code">' + o + '</select></form>')
    assert f('<option value="11">A</option><option value="22">B</option>') == ('11', ['11', '22'])  # selected が無ければ先頭
    assert f('<option value="11" class="x selected">A</option><option value="22" selected="selected">B</option>') == ('22', ['11', '22'])
    assert usen._product_stores('<form><input type="hidden" name="search_store_code" value="77"></form>') == ('77', [])


def test_products_sends_hidden_store(monkeypatch):
    posts = []

    class Sess:
        def get(self, url, **k):
            return _R('<form><input type="hidden" name="search_store_code" value="22"></form>')

        def post(self, url, data=None, **k):
            posts.append(sorted(data))
            return _R(content='商品名,価格\r\n見本,100\r\n'.encode('cp932'))
    monkeypatch.setattr(usen, '_session', lambda: Sess())
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    assert usen.products()['ok'] and posts == [[('mode', 'download'), ('options_radios', 'download'), ('search_store_code', '22')]]


def _stores_sess(options, with_items, bad=()):
    class Sess:
        def get(self, url, **k):
            return _R('<form><select name="search_store_code">' + options + '</select></form>')

        def post(self, url, data=None, **k):
            v = dict(data)['search_store_code']
            return _R(content=b'<html>x</html>' if v in bad else ('商品名,価格\r\n' + ('見本,100\r\n' if v in with_items else '')).encode('cp932'))
    return Sess()


def test_store_without_a_name_is_not_called_the_selected_one(monkeypatch):
    monkeypatch.setattr(usen, '_session', lambda: _stores_sess('<option value="11" selected>A店</option><option value="22"></option>', {'22'}))
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert out['ok'] and out['store'] == '名前の無い店2'


def test_does_not_pick_when_some_store_was_not_read(monkeypatch):
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    opts = ''.join(f'<option value="{i}"{" selected" if i == 1 else ""}>S{i}</option>' for i in range(1, 8))
    monkeypatch.setattr(usen, '_session', lambda: _stores_sess(opts, {'3', '7'}))  # 数が多くて読み切れない
    out = usen.products()
    assert not out['ok'] and '読めていない店' in out['error'] and out['items'] == []
    monkeypatch.setattr(usen, '_session', lambda: _stores_sess('<option value="1" selected>A</option><option value="2">B</option><option value="3">C</option>', {'2'}, bad={'3'}))
    out = usen.products()
    assert not out['ok'] and '読めていない店' in out['error'] and 'C=読めず' in out['error']
    clock = iter([0, 100, 100, 100, 100])  # 時間切れ
    monkeypatch.setattr(usen.time, 'time', lambda: next(clock))
    monkeypatch.setattr(usen, '_session', lambda: _stores_sess('<option value="1" selected>A</option><option value="2">B</option>', {'2'}))
    out = usen.products()
    assert not out['ok'] and '読んでいない' in out['error']


def test_scan_code_and_deleted_rows():
    out = usen.parse_products_csv('商品コード,商品名,スキャンコード,削除\r\n1,あ,4900000000001,\r\n2,い,,1\r\n3,う,,0\r\n'.encode('cp932'))
    assert out['cols']['barcode'] == 'スキャンコード' and out['deleted'] == 1
    assert [(i['name'], i['barcode']) for i in out['items']] == [('あ', '4900000000001'), ('う', '')]


MENU_CSV = '店舗コード,メニューブック名,商品コード,商品名,想定販売単価,販売単価,内税・外税\r\n1,A,0001,見本,,5800,1\r\n1,A,0002,見本2,,"1,200",1\r\n1,A,0001,見本,,9999,1\r\n1,A,0003,値段なし,,,1\r\n'


def test_menu_prices_use_hanbai_tanka_not_soutei():
    prices, heads, used = usen.parse_menu_prices(MENU_CSV.encode('cp932'))
    assert prices == {'0001': 5800, '0002': 1200} and used.startswith('販売単価') and '商品コード' in heads[0]
    assert usen.parse_menu_prices(b'<html></html>')[0] == {} and usen.parse_menu_prices('商品名,販売単価\r\nあ,1\r\n'.encode('cp932'))[0] == {}


def _menu_sess(posts, books='<option value="7">ランチ</option>', menu_csv=MENU_CSV, fail=False):
    class Sess:
        def get(self, url, **k):
            if 'menu_up_down' in url:
                return _R('<form><input type="hidden" name="csrf_token_name" value="m"><label><input type="radio" name="ope_id" disabled value="1" checked><span></span> 新規 </label><label><input type="radio" name="ope_id" disabled value="2"><span></span> 編集 </label>'
                          '<input type="radio" name="options_radios" value="upload" checked><input type="file" name="userfile"></form>')
            return _R('<form><input type="hidden" name="csrf_token_name" value="t"><select name="search_store_code"><option value="22" selected>B店</option></select></form>')

        def post(self, url, data=None, **k):
            posts.append((url.rsplit('/', 1)[1], sorted(data)))
            if fail and 'menu' in url:
                raise RuntimeError('だめ')
            if 'ajax_get_menu_code_list' in url:
                return _R(books)
            if 'menu_download' in url:
                return _R(content=menu_csv.encode('cp932'))
            return _R(content='商品コード,商品名,想定販売単価\r\n0001,見本,\r\n0002,見本2,\r\n0009,メニューに無い,\r\n'.encode('cp932'))
    return Sess()


def test_products_fills_prices_from_menu_book(monkeypatch):
    posts = []
    monkeypatch.setattr(usen, '_session', lambda: _menu_sess(posts))
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert [(i['code'], i['price']) for i in out['items']] == [('0001', 5800), ('0002', 1200), ('0009', None)]
    assert out['cols']['price'] == 'メニューブックの販売単価' and '2品に値段' in out['price_from'] and '_store_code' not in out
    assert any(h.startswith('｜値段の読み取り') for h in out['headers']) and any(h.startswith('見出し=') and '販売単価' in h for h in out['headers'])
    # メニューブックへ送るのは、読むための項目だけ(画面の upload・ファイルは送らない)
    dl = dict([p for p in posts if p[0] == 'menu_download'][0][1])
    assert dl == {'csrf_token_name': 'm', 'mode': 'download', 'popup_id': '', 'h_search_store_code': '22', 'search_store_code': '22',
                  'options_radios': 'download', 'menu_code': '7', 'ope_id': '2'}
    assert dict([p for p in posts if p[0] == 'ajax_get_menu_code_list'][0][1]) == {'csrf_token_name': 'm', 'store_code': '22'}


def test_products_still_returns_items_when_menu_book_fails(monkeypatch):
    for kw in ({'fail': True}, {'books': ''}, {'menu_csv': '<html>'}):
        posts = []
        monkeypatch.setattr(usen, '_session', lambda: _menu_sess(posts, **kw))
        monkeypatch.setattr(usen, '_save_session', lambda: None)
        out = usen.products()
        assert out['ok'] and len(out['items']) == 3 and all(i['price'] is None for i in out['items']) and out['price_from'], kw


def test_menu_prices_after_switching_to_the_store_with_items(monkeypatch):
    # 本番の道: 選ばれていた店は見出しだけ → ほかの店を読む → その店のメニューブックから値段を足す
    posts = []

    class Sess:
        def get(self, url, **k):
            if 'menu_up_down' in url:
                return _R('<form><input type="hidden" name="csrf_token_name" value="m"><label><input type="radio" name="ope_id" value="2">編集</label></form>')
            return _R('<form><select name="search_store_code"><option value="11" selected>A店</option><option value="22">B店</option></select></form>')

        def post(self, url, data=None, **k):
            d = dict(data)
            posts.append((url.rsplit('/', 1)[1], d))
            if 'ajax_get_menu_code_list' in url:
                return _R('<option value="7">a</option><option value="8">b</option>')
            if 'menu_download' in url:
                return _R(content=('商品コード,販売単価\r\n0001,%s\r\n' % (5800 if d['menu_code'] == '7' else 6500)).encode('cp932'))
            return _R(content=('商品コード,商品名\r\n' + ('0001,見本\r\n' if d['search_store_code'] == '22' else '')).encode('cp932'))
    monkeypatch.setattr(usen, '_session', lambda: Sess())
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert out['ok'] and out['store'] == 'B店' and out['items'][0]['price'] == 5800 and '_store_code' not in out
    assert all(d.get('store_code', d.get('search_store_code')) == '22' for u, d in posts if 'menu' in u)
    assert '違う品が1件' in out['price_from']


def test_menu_internal_store_code_never_leaks(monkeypatch):
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    monkeypatch.setattr(usen, '_session', lambda: _stores_sess('<option value="1" selected>A</option>', set(), bad={'1'}))
    assert '_store_code' not in usen.products()
    monkeypatch.setattr(usen, '_session', lambda: _stores_sess('<option value="1" selected>A</option><option value="2">B</option>', set()))
    out = usen.products()
    assert not out['ok'] and '_store_code' not in out


def test_menu_login_lost_or_out_of_time_keeps_the_items(monkeypatch):
    monkeypatch.setattr(usen, '_save_session', lambda: None)

    class Sess:
        def get(self, url, **k):
            return _R('<input name="company_code">') if 'menu_up_down' in url else _R('<form><select name="search_store_code"><option value="22" selected>B</option></select></form>')

        def post(self, url, data=None, **k):
            return _R(content='商品コード,商品名\r\n0001,見本\r\n'.encode('cp932'))
    monkeypatch.setattr(usen, '_session', lambda: Sess())
    out = usen.products()
    assert out['ok'] and len(out['items']) == 1 and 'ログインが切れた' in out['price_from']
    clock = iter([0] + [100] * 20)
    monkeypatch.setattr(usen.time, 'time', lambda: next(clock))
    out = usen.products()
    assert out['ok'] and len(out['items']) == 1 and '時間切れ' in out['price_from']


def test_menu_prices_from_a_csv_split_into_sections():
    # 本番の形: [..] の区切りの行で表が分かれていて、品の表は後ろにある
    raw = (',[メニューブック基本情報]\r\nメニューブックコード,メニューブック名\r\n3,見本の冊\r\n'
           ',[カテゴリ情報]\r\nカテゴリコード,カテゴリ名\r\n11,見本の分類\r\n'
           ',[商品情報]\r\nカテゴリコード,商品コード,商品名,想定販売単価,販売単価\r\n11,00000000145,見本,,5800\r\n11,00000000146,見本2,100,"1,200"\r\n'
           ',[サブメニュー情報]\r\nサブメニューコード,名前\r\n00000000145,9999\r\n').encode('cp932')
    prices, shape, used = usen.parse_menu_prices(raw)
    assert prices == {'00000000145': 5800, '00000000146': 1200} and used.startswith('販売単価')
    assert shape[0] == '[メニューブック基本情報]' and '[商品情報]' in shape and not any('見本の冊' in x or '5800' in x for x in shape)
    none = usen.parse_menu_prices(',[メニューブック基本情報]\r\nメニューブックコード,メニューブック名\r\n3,見本の冊\r\n'.encode('cp932'))
    assert none[0] == {} and none[1] == ['[メニューブック基本情報]', '見出し=メニューブックコード・メニューブック名'] and '見つからない' in none[2]


def test_menu_prices_item_with_brackets_is_not_a_section_mark():
    raw = 'カテゴリ,商品コード,商品名,販売単価\r\n【昼】,001,見本,100\r\n[昼],002,【限定】見本【大】,200\r\n,003,[見本],300\r\n'.encode('cp932')
    prices, shape, _ = usen.parse_menu_prices(raw)
    assert prices == {'001': 100, '002': 200, '003': 300} and len([x for x in shape if not x.startswith('行の形')]) == 1 and not any('限定' in x or '見本' in x for x in shape)


def test_menu_prices_reads_yen_marks_and_shows_only_the_shape_of_rows():
    raw = '商品コード,商品名,販売単価\r\n001,見本,￥5800\r\n002,見本2,\\1200.00\r\n003,見本3,\r\n'.encode('cp932')
    prices, shape, _ = usen.parse_menu_prices(raw)
    assert prices == {'001': 5800, '002': 1200}
    assert shape[1] == '行の形(見出し3欄・行3欄)=商品コードの欄=###・販売単価の欄=￥####・全部=###|x|￥####' and len([x for x in shape if x.startswith('行の形')]) == 2 and not any('見本' in x for x in shape[1:])


def test_menu_prices_do_not_take_other_numbers_as_a_price():
    bad = ['-500', '－３００', '△200', '10%', '1.5割', '"5,800(税込6,380)"', '2026/12/31', '12:00', '100～200', '見本2段', '1234567890', '"58,00"']
    raw = ('商品コード,商品名,販売単価\r\n' + ''.join(f'{i:03d},見本,{v}\r\n' for i, v in enumerate(bad))
           + '900,見本,"5,800"\r\n901,見本,5800円\r\n902,見本,５８００\r\n903,見本,"1,234,567"\r\n').encode('cp932')
    assert usen.parse_menu_prices(raw)[0] == {'900': 5800, '901': 5800, '902': 5800, '903': 1234567}
    assert usen._mask_cell('見本2段 100円引き') == 'x#x###x' and usen._mask_cell('  ') == '空'


def test_menu_download_uses_edit_not_new(monkeypatch):
    # 画面の既定は「新規」(=品の無いひな形が返る)。「編集」の値で送る。「編集」が画面に無ければ、送らずにあきらめる
    assert usen._menu_edit_value('<label><input name="ope_id" value="1" checked>新規</label><label><input name="ope_id" value="2">編集</label>') == '2'
    assert usen._menu_edit_value('<label><input name="ope_id" value="1" checked>新規</label>') == ''
    posts = []
    sess = _menu_sess(posts)
    get = sess.get
    type(sess).get = lambda self, url, **k: _R('<form></form>') if 'menu_up_down' in url else get(url, **k)
    monkeypatch.setattr(usen, '_session', lambda: sess)
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert out['ok'] and '編集' in out['price_from'] and not [p for p in posts if 'menu' in p[0]]


def test_menu_prices_match_codes_with_different_zero_padding(monkeypatch):
    posts = []
    sess = _menu_sess(posts, menu_csv='商品コード,販売単価\r\n00000000001,5800\r\n00000000777,300\r\n00000000000,1\r\n')
    post = sess.post
    prod = '商品コード,商品名,スキャンコード\r\n0001,見本,\r\n55,見本2,777\r\n0009,メニューに無い,\r\n,番号なし,\r\n'.encode('cp932')
    type(sess).post = lambda self, url, data=None, **k: post(url, data=data, **k) if 'menu' in url else _R(content=prod)
    monkeypatch.setattr(usen, '_session', lambda: sess)
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    # 合わせ方は1つだけ: 商品コード(頭の0を除く)で1品。スキャンコードで合うはずの2品目には付けない(混ぜない)
    assert [i['price'] for i in out['items']] == [5800, None, None, None]
    assert '1品に値段(番号の合わせ方: 商品コード(頭の0を除く))' in out['price_from'] and '商品コード=####' in out['price_from']


def _menu_match(monkeypatch, menu_csv, prod_csv):
    sess = _menu_sess([], menu_csv=menu_csv)
    post = sess.post
    type(sess).post = lambda self, url, data=None, **k: post(url, data=data, **k) if 'menu' in url else _R(content=prod_csv.encode('cp932'))
    monkeypatch.setattr(usen, '_session', lambda: sess)
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    return [i['price'] for i in out['items']], out['price_from']


def test_menu_match_uses_scan_code_when_product_code_is_another_series(monkeypatch):
    # 商品コードは別の短い連番、スキャンコードがメニューブックの番号。商品コードの頭の0を取った形で入れ違いにしない
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n00000000001,100\r\n00000000002,200\r\n00000000003,300\r\n',
                            '商品コード,商品名,スキャンコード\r\n2,見本A,00000000001\r\n0001,見本B,00000000002\r\n9,見本C,00000000003\r\n')
    assert got == [100, 200, 300] and '番号の合わせ方: スキャンコード)' in note


def test_menu_match_skips_numbers_that_clash_without_leading_zeros(monkeypatch):
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n012,1\r\n12,2\r\n034,5\r\n',
                            '商品コード,商品名\r\n0012,見本\r\n34,見本2\r\n')
    assert got == [None, 5] and 'ぶつかる番号が1件' in note
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n7,1\r\n', '商品コード,商品名\r\n8,見本\r\n0,見本2\r\n')
    assert got == [None, None] and 'どれでも合わず' in note


def test_menu_match_fills_nothing_when_ways_disagree(monkeypatch):
    # スキャンコードの無い品が混じり、商品コード(頭の0を除く)の方が多く合うが、スキャンコードとは違う値段になる → 入れない
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n00000000001,100\r\n00000000002,200\r\n00000000003,300\r\n00000000004,400\r\n',
                            '商品コード,商品名,スキャンコード\r\n2,見本A,00000000001\r\n1,見本B,00000000002\r\n4,見本C,\r\n3,見本D,\r\n')
    assert got == [100, 200, None, None] and '番号の合わせ方: スキャンコード)' in note  # 同じ文字で合うスキャンコードだけを使う
    # 同じ文字では合わず、頭の0を除くと商品コードとスキャンコードで違う値段になる → 入れない
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n001,100\r\n002,200\r\n',
                            '商品コード,商品名,スキャンコード\r\n2,見本A,1\r\n1,見本B,2\r\n')
    assert got == [None, None] and '合う先の違う品が2件あるので、入れない' in note


def test_menu_match_skips_product_numbers_that_clash_without_leading_zeros(monkeypatch):
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n0012,500\r\n0034,5\r\n', '商品コード,商品名\r\n012,見本\r\n12,見本2\r\n34,見本3\r\n')
    assert got == [None, None, 5] and 'ぶつかる番号が1件' in note
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n1,5\r\n', '商品コード,商品名,想定販売単価\r\n1,見本,100\r\n')
    assert got == [100] and '値段の空いた品が無い' in note


def test_menu_match_disagreement_is_judged_by_the_matched_number_not_the_price(monkeypatch):
    # 商品コードとスキャンコードが別の品に合うが、その2品がたまたま同じ値段 → それでも入れない
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n1,500\r\n2,500\r\n3,300\r\n4,400\r\n',
                            '商品コード,商品名,スキャンコード\r\n2,見本A,1\r\n1,見本B,2\r\n4,見本C,\r\n3,見本D,\r\n')
    assert got == [None, None, None, None] and '合う先の違う品が2件あるので、入れない' in note
    # 商品コードとスキャンコードが同じ品に合うなら、食い違いではない
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n1,500\r\n2,600\r\n', '商品コード,商品名,スキャンコード\r\n1,見本A,1\r\n2,見本B,\r\n')
    assert got == [500, 600]
    # 商品設定の側のぶつかりで1品も合わないときも、理由が出る
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n0012,500\r\n', '商品コード,商品名\r\n012,見本\r\n12,見本2\r\n')
    assert got == [None, None] and 'ぶつかる番号が1件' in note


def test_menu_match_same_text_numbers_differing_only_by_zeros_are_different_items(monkeypatch):
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n012,100\r\n12,200\r\n3,300\r\n', '商品コード,商品名,スキャンコード\r\n012,見本A,12\r\n3,見本B,\r\n')
    assert got == [None, None] and '合う先の違う品が1件あるので、入れない' in note
    got, note = _menu_match(monkeypatch, '商品コード,販売単価\r\n012,1\r\n12,2\r\n', '商品コード,商品名,想定販売単価\r\n1,見本,100\r\n')
    assert 'ぶつかる' not in note


def test_menu_prices_fill_items_whose_register_price_is_zero(monkeypatch):
    # 本番の形: 商品設定の想定販売単価は空でなく 0、番号はどちらも11桁、スキャンコードは空。メニューブックは区切り・見出し・線の行の後に品の行
    menu = (',[メニューブック基本情報]\r\nメニューブックコード,メニューブック名,有効開始日,有効終了日\r\n00000001,見本の冊,2026/01/01,2099/12/31\r\n'
            '親カテゴリコード,商品コード,商品名,内税・外税,想定販売単価,想定仕入価格,販売単価,商品カテゴリコード①\r\n'
            '見本-------------------------\r\n'
            '00000011,00000000145,見本,10,0,0.000,5800,00000011\r\n00000011,00000000146,見本2,10,0,0.000,0,00000011\r\n')
    prod = ('商品コード,商品名,想定販売単価,スキャンコード\r\n00000000145,見本,0,\r\n00000000146,見本2,0,\r\n'
            '00000000147,見本3,0,\r\n00000000148,見本4,900,\r\n')
    got, note = _menu_match(monkeypatch, menu, prod)
    assert got == [5800, None, None, 900] and '1品に値段(番号の合わせ方: 商品コード)' in note


def test_menu_zero_price_items_still_guard_the_matching(monkeypatch):
    # メニューブックで 0 円の品も、番号の照合には残す。捨てると、別の品の 500 が付く
    for menu, prod in (('001,0\r\n1,500', '001,見本,'), ('012,0\r\n12,500', '0012,見本,'),
                       ('001,0\r\n002,500', '001,見本,002'), ('001,0\r\n002,500', '1,見本,2')):
        got, _ = _menu_match(monkeypatch, '商品コード,販売単価\r\n' + menu + '\r\n', '商品コード,商品名,スキャンコード\r\n' + prod + '\r\n')
        assert got == [None], (menu, prod)


def test_menu_failure_does_not_leave_zero_prices(monkeypatch):
    got, note = _menu_match(monkeypatch, '<html>', '商品コード,商品名,想定販売単価\r\n1,見本,0\r\n2,見本2,300\r\n')
    assert got == [None, 300]
    monkeypatch.setattr(usen, '_menu_edit_value', lambda page: '')
    got, note = _menu_match(monkeypatch, '', '商品コード,商品名,想定販売単価\r\n1,見本,0\r\n')
    assert got == [None] and '読めず' in note
