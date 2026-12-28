#!/usr/bin/env bash
# Claude が作業を終えようとするたびに動く(.claude/settings.json の Stop)。CLAUDE.md を読んでいないチャットにも効く。
#   1. 「できました」と言う前の確認(tools/check.py)を回す。落ちたら終わらせず、結果を Claude に返す。
#   2. 確認が通っても、コードが変わっていたら、1回だけ「reviewer を呼んだか」を確かめさせる。
# 前回通った時から何も変わっていなければ、何もしない(質問に答えただけの時に待たせない)。
# 外(LINE・Supabase など)にはつながない。終了コード 2 が「まだ終わらせない」の合図で、標準エラーの文が Claude に届く。
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0
[ -f CLAUDE.md ] || exit 0

state="$(git rev-parse --git-dir)/claude-stop-check"
# いまのファイルの中身の指紋(コミットしたかどうかに関係なく、中身が同じなら同じ値)
idx="$(mktemp)" || exit 0
cp "$(git rev-parse --git-dir)/index" "$idx" 2>/dev/null
GIT_INDEX_FILE="$idx" git add -A >/dev/null 2>&1
fp="$(GIT_INDEX_FILE="$idx" git write-tree 2>/dev/null)"
rm -f "$idx"
[ -n "$fp" ] || exit 0
grep -qx "ok $fp" "$state" 2>/dev/null && exit 0

run_check() {
  python3 tools/check.py
}

if ! out="$(run_check 2>&1)"; then
  {
    echo "【自動チェック】確認が通っていないので、まだ終われません。直してから終えてください。"
    echo "直せない時・今回の変更と関係ない時は、何が通っていないかをそのまま依頼者に報告してください(CLAUDE.md)。"
    echo "通すためにテストを書き換えない・消さない・skip しない。"
    echo "----"
    echo "$out" | tail -40
  } >&2
  exit 2
fi

# 前に「終えてよい」となった時から、コード(.md 以外)が変わっていたら、reviewer を1回確かめさせる
seen="$(sed -n 's/^seen //p' "$state" 2>/dev/null | tail -1)"
git cat-file -e "$seen^{tree}" 2>/dev/null || seen="$(git merge-base HEAD origin/main 2>/dev/null || git rev-parse HEAD)"
code="$(git diff --name-only "$seen" "$fp" 2>/dev/null | grep -v '\.md$' | sort -u)"
if [ -n "$code" ] && ! grep -qx "asked $fp" "$state" 2>/dev/null; then
  echo "asked $fp" >> "$state"
  {
    echo "【自動チェック】確認は通りました。前に区切りがついた時から、次のファイルが変わっています:"
    echo "$code" | head -15 | sed 's/^/  /'
    echo "この変更について reviewer サブエージェント(.claude/agents/reviewer.md)をまだ呼んでいなければ、今呼んでください。"
    echo "「重大」「要修正」は直してから、もう一度呼びます。呼び終えているなら、判定を報告に書いて、そのまま終えてかまいません。"
    echo "main を取り込んだだけの時、依頼者に質問して返事を待つだけの時も、そのまま終えてかまいません。"
  } >&2
  exit 2
fi

echo "seen $fp" >> "$state"
echo "ok $fp" >> "$state"
tail -n 50 "$state" > "$state.tmp" 2>/dev/null && mv "$state.tmp" "$state"
exit 0
