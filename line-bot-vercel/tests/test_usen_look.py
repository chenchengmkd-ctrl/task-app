"""一時的な調査用の入口(/api/usen_look)。行き先の絞り込みと、数字の伏せ方。"""
import json

from linebot import usen


def test_path_ok_only_inside_usen():
    assert usen.look_path_ok('/item/C_item/list')
    assert usen.look_path_ok('/menu/')
    for bad in ('//evil/x', '//localhost/a', '/a\n', '/a/../b', '/a?b=1', 'http://x/', '', '/', None, '/a b', '/a.b'):
        assert not usen.look_path_ok(bad), bad


def test_path_ok_refuses_writes_and_logout():
    for bad in ('/login/C_login/logout', '/item/C_item/delete', '/item/C_item/update_item', '/x/C_x/regist', '/x/C_x/Save'):
        assert not usen.look_path_ok(bad), bad


def test_look_masks_every_digit(monkeypatch):
    class R:
        url = 'https://u06.u-regi.com/item/C_item/list/123'
        status_code = 200
        text = ('<title>店舗 4567</title><a href="/item/C_item/detail/890?c=12" onclick="go(345)">商品 67</a>'
                '<form action="/item/C_item/search/11"><input name="code_22" type="text" value="999"></form>'
                '<table><th>商品コード 3</th><tr><td>8888</td></tr></table><script>var u="/item/C_item/open7"</script>')

    class Sess:
        def get(self, *a, **k):
            return R()

    monkeypatch.setattr(usen, 'login', lambda: (Sess(), R()))
    out = usen.look('/item/C_item/list', '商品')
    assert out['ok'] and out['links'] and out['forms'] and out['paths'] and out['near']
    out.pop('status')
    assert [t.pop('rows') for t in out['tables']] == [1]
    left = [ch for ch in json.dumps(out, ensure_ascii=False) if ch.isdigit()]
    assert not left, left


def test_wrong_token_is_404_and_never_logs_in(monkeypatch):
    import app
    called = []
    monkeypatch.setattr(usen, 'login', lambda: called.append(1))
    for qs in ('', 't=', 't=abc', 'path=/a'):
        st = {}
        app._handle_usen_look({'QUERY_STRING': qs}, lambda s, h: st.update(s=s))
        assert st['s'].startswith('404')
    assert not called
