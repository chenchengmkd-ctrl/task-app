"""「できました」と言う前に回す確認。外(LINE・Supabase・レジ)にはつながない。ファイルも書き換えない(控えの __pycache__ も作らない)。

  python3 tools/check.py

1. Python … 構文エラーが無いか(全部の .py)
2. JavaScript … 全部の HTML の中の <script> と、単体の .js / .gs に構文エラーが無いか(node --check)。
   tools/nippo_v2/ の部品は断片なので、できあがった HTML の側で確かめる
3. 自動で作るファイル … tools/nippo_base.txt と tools/nippo_v2/ から作り直した結果が、置いてあるファイルと同じか
   (手で直してしまった・作り直し忘れた・作る道具が壊れた、を見つける)。
   「版」の日付(いちばん新しいコミットの日)だけは、コミットするたびに変わるので比べない
4. テスト … line-bot-vercel/tests/ があれば pytest を回す

見つけられるのは「書き方の間違い」と「作り直し忘れ」まで。書き方は正しいのに動きが違う(例: コメントの閉じ忘れで
後ろの処理が消える)ものは見つけられない。onclick="…" の中の書き方、<script> の一番外側の return、
<script> をまたいで同じ名前を2回決めた間違いも見つけられない。画面は、実際に開いて確かめる。
確かめるのは手元の Python。Vercel の版(line-bot-vercel/.python-version)より新しい書き方は通ってしまう。

1つでも落ちたら終了コード 1。KNOWN に書いた「分かっていて今は直していないもの」は、落とさずに「既知」と出す。
KNOWN に書いたものが通るようになったら、書きっぱなしを防ぐために落とす(KNOWN から消す)。
"""
import os
import py_compile
import re
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True  # 道具(tools/make_*.py)を読み込んでも、控えを作らない

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 分かっていて、今は直していないもの {確認の名前: 理由(日付つき)}
KNOWN = {
    'make:nippo-air.html': '2026-12-28: tools/make_store_apps.py が今のもと(tools/nippo_base.txt。12/28 当時は nippo.html)に追いついておらず、作り直せない。'
                           '合わない「置き換える場所」は3か所(下に出るのは最初の1か所だけ)。12/20 の時点ですでに止まっていた。'
                           '既知の間は、nippo-air.html を手で直しても、ここでは見つけられない',
}

SKIP_DIRS = {'.git', '__pycache__', 'node_modules', '.vercel'}
SCRIPT_RE = re.compile(r'<script\b([^>]*)>(.*?)</script>', re.S | re.I)
JS_SKIP = ('tools/nippo_v2/',)  # 部品は断片(単体では構文が閉じない)。できあがった HTML の側で確かめる
BUILD_RE = re.compile(r"(const V2_BUILD='[0-9a-f]+（)[^）']*(の版をもとに）';)")  # 「版」の日付


def rel(path):
    return os.path.relpath(path, ROOT).replace(os.sep, '/')


def walk(ext):
    for base, dirs, files in os.walk(ROOT):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for f in sorted(files):
            if f.endswith(ext):
                yield os.path.join(base, f)


def check_python():
    """→ [(名前, エラー文 or '')]"""
    out = []
    with tempfile.TemporaryDirectory() as tmp:
        for path in walk('.py'):
            try:
                py_compile.compile(path, cfile=os.path.join(tmp, 'x.pyc'), doraise=True)
                out.append((f'py:{rel(path)}', ''))
            except py_compile.PyCompileError as e:
                out.append((f'py:{rel(path)}', str(e.msg).strip()))
    return out


def node_check(code, tmp, label):
    path = os.path.join(tmp, 'check.js')
    with open(path, 'w', encoding='utf-8') as f:
        f.write(code)
    r = subprocess.run(['node', '--check', path], capture_output=True, text=True)
    if r.returncode == 0:
        return ''
    lines = [x for x in r.stderr.splitlines() if x.strip() and not x.startswith('Node.js')]
    m = re.search(r'check\.js:(\d+)', r.stderr)
    where = f'{label} の {m.group(1)} 行目あたり' if m else label
    return where + ': ' + (next((x for x in lines if 'Error' in x), lines[-1] if lines else '構文エラー'))


def check_js():
    if not shutil.which('node'):
        return [('js:node', 'node が見つからないので、JavaScript を確かめられません(Node.js を入れてください)')]
    out = []
    with tempfile.TemporaryDirectory() as tmp:
        for path in walk('.html'):
            text = open(path, encoding='utf-8').read()
            n = 0
            for m in SCRIPT_RE.finditer(text):
                attrs, body = m.group(1), m.group(2)
                if re.search(r'\bsrc\s*=', attrs, re.I) or not body.strip():
                    continue
                if re.search(r'type\s*=\s*["\']?(application/(ld\+)?json|text/template)', attrs, re.I):
                    continue
                n += 1
                # HTML の中での行番号に合わせる(エラーの行がそのまま探せるように)
                start = text[:m.start(2)].count('\n')
                out.append((f'js:{rel(path)}#{n}', node_check('\n' * start + body, tmp, rel(path))))
        for path in list(walk('.js')) + list(walk('.gs')):
            name = rel(path)
            if not name.startswith(JS_SKIP):
                out.append((f'js:{name}', node_check(open(path, encoding='utf-8').read(), tmp, name)))
    return out


def check_generated():
    """作り直した結果と、置いてあるファイルを比べる(ファイルは書き換えない)。"""
    sys.path.insert(0, os.path.join(ROOT, 'tools'))
    out = []

    def compare(name, build):
        try:
            made = build()
        except SystemExit as e:  # 道具の側が「置き換える場所が見つからない」で止まった
            out.append((f'make:{name}', '作り直せません: ' + str(e.code).strip().replace('\n', ' ')[:200]))
            return
        except Exception as e:
            out.append((f'make:{name}', f'作り直せません: {type(e).__name__}: {e}'))
            return
        have = open(os.path.join(ROOT, name), encoding='utf-8').read()
        same = BUILD_RE.sub(r'\1\2', made) == BUILD_RE.sub(r'\1\2', have)
        out.append((f'make:{name}', '' if same else
                    '作り直した結果と違います(手で直したか、作り直し忘れ)。tools/nippo_base.txt か tools/ を直して、道具を実行し直してください'))

    try:
        import make_store_apps
        import make_v2
    except BaseException as e:
        return [('make:tools', f'道具を読み込めません: {type(e).__name__}: {e}')]
    src = lambda: open(os.path.join(ROOT, 'tools', 'nippo_base.txt'), encoding='utf-8').read()
    compare('nippo-air.html', lambda: make_store_apps.make_air(src()))
    for target, name in make_v2.TARGETS.items():
        compare(name, lambda t=target: make_v2.build(t))
    return out


def check_tests():
    d = os.path.join(ROOT, 'line-bot-vercel', 'tests')
    if not os.path.isdir(d):
        return []
    r = subprocess.run([sys.executable, '-m', 'pytest', '-q', d], capture_output=True, text=True, cwd=os.path.join(ROOT, 'line-bot-vercel'))
    tail = (r.stdout.strip().splitlines() or [r.stderr.strip()[-200:]])[-1]
    return [('test:line-bot-vercel', '' if r.returncode == 0 else tail)]


def main():
    results = check_python() + check_js() + check_generated() + check_tests()
    failed, known, fixed = [], [], []
    for name, err in results:
        if name in KNOWN:
            (known if err else fixed).append((name, err))
        elif err:
            failed.append((name, err))
    seen = {n for n, _ in results}
    count = lambda p: sum(1 for n, e in results if n.startswith(p) and not e)
    print(f'Python {count("py:")} 件・JavaScript {count("js:")} 件・自動で作るファイル {count("make:")} 件が通りました'
          + ('・テストも通りました' if count('test:') else '(テストはまだありません)' if not any(n.startswith('test:') for n in seen) else ''))
    for name, err in known:
        print(f'既知(落とさない) {name}\n    {KNOWN[name]}\n    今の結果: {err}')
    for name, _ in fixed:
        failed.append((name, '通るようになりました。tools/check.py の KNOWN から消してください'))
    for name in sorted(set(KNOWN) - seen):
        failed.append((name, 'KNOWN にあるのに、確かめていません(名前が変わった?)'))
    for name, err in failed:
        print(f'NG {name}\n    {err}')
    print('結果: ' + (f'NG {len(failed)} 件' if failed else 'OK' + (f'(既知 {len(known)} 件)' if known else '')))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
