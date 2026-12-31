"""USENレジの「商品設定」のCSVから、品の一覧(番号・品名・値段・バーコード・分類)を取り出す。見本は作り物の品。"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from linebot import usen  # noqa: E402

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
                        '<input type="radio" name="options_radios" value="upload" checked><input type="file" name="userfile"></form>')

        def post(self, url, data=None, **k):
            sent.append(('POST', url, dict(data)))
            return Resp(content=CSV.encode('cp932'))

    monkeypatch.setattr(usen, '_session', lambda: Sess())
    monkeypatch.setattr(usen, '_save_session', lambda: None)
    out = usen.products()
    assert out['ok'] and len(out['items']) == 3
    assert [m for m, _, _ in sent] == ['GET', 'POST']
    assert sent[1][1].endswith('/commodity_master/C_commodity_master/commodity_list')
    assert sent[1][2]['mode'] == 'download' and sent[1][2]['options_radios'] == 'download' and 'userfile' not in sent[1][2]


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
