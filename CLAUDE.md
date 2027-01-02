# task-app の開発ルール

タスク管理・日報・予定・チラシ配りなどの画面(HTML。GitHub Pages で公開)と、LINE Bot(`line-bot-vercel/`。Vercel・Python)。

- **このリポジトリは公開**。main に入れた画面は、そのまま誰でも見られる所に出る。秘密の値・お客さんやスタッフの個人情報・売上の実データは、コードにもコメントにも見本にも書かない。
- 仕様書は、機能ごとの説明(`*_SETUP.md`、`line-bot/SETUP.md`、`line-bot-vercel/SETUP_*.md`、`tools/nippo_v2/SCHEMA.md`、各 `tools/*.py` の先頭の説明)。書かれていない決まりは、今のコードの動きを事実として扱い、依頼者に確かめる。

## 進め方(毎回この順番)

1. **仕様を先に確かめる** … 頼まれた内容を、上の説明と今のコードに照らす。新しい機能・決まりを変える変更のときは、コードを書く前に `spec-checker` サブエージェントを呼ぶ。矛盾やあいまいな点が出たら、勝手に決めずに依頼者に聞く。
2. **合格の条件を先に書く** … 「こうなったら合格」を箇条書きにしてから書き始める。Bot(Python)の判断の部分(計算・日付・絞り込み・誰に送るか)は、`line-bot-vercel/tests/` に pytest で先に書き、まず失敗するのを確かめる。バグ直しは、そのバグを再現するテストが先。
3. **実装する** … 通すためにテストを書き換えない・消さない・skip しない。
4. **別のAIに見てもらう** … `reviewer` サブエージェントを呼ぶ。「重大」「要修正」の指摘は直してから、もう一度呼ぶ。
5. **説明を合わせる** … 動きや決まり・データの形が変わったら、同じコミットで説明(`*_SETUP.md`・`SCHEMA.md` など)を直す。

## 「できました」と言う前に必ず回す

```
python3 tools/check.py
```

- Python と JavaScript(HTML の中の `<script>` を含む)の書き方の間違い、自動で作るファイルの作り直し忘れを見つける。`結果: OK` になるまで完了にしない。
- **これで分かるのは書き方の間違いまで**。書き方は正しいのに動きが違うもの(例: コメントの閉じ忘れで後ろの処理が消える)は通ってしまう。`onclick="…"` の中の間違いも見つからない。画面を変えたら、変えた画面を実際に開いて、変えた操作と、その前後の操作(保存→開き直す、など)を確かめる。開いて確かめられないときは「画面は未確認」と書く。
- 回していない確認を「確認した」と書かない。実際の LINE・Supabase・レジ(Square・Airレジ・USEN)で試していないことは「未確認」と書く。
- 分かっていて今は直さないものだけ、`tools/check.py` の `KNOWN` に理由と日付を書いて残してよい。直したら消す。
- 同じ確認は、GitHub に変更を送るたびに自動でも回る(`.github/workflows/check.yml`)。コミットに赤い × が付いたら、main に入れない。自動で回るからといって、手元で回すのを省かない。

## 自動で作るファイル(手で直さない)

| 作られるファイル | もと | 作り直し方 |
|---|---|---|
| `nippo.html`(屋台うなぎの本番。2027-01-02 から新しい画面) | `tools/nippo_base.txt` + `tools/nippo_v2/` | `python3 tools/make_v2.py yatai` |
| `nippo2.html`(試作) | `tools/nippo_base.txt` + `tools/nippo_v2/` | `python3 tools/make_v2.py` |
| `nippo-usen-next.html`(六本木の確認版) | 同上 | `python3 tools/make_v2.py roppongi-preview` |
| `nippo-next.html`(屋台うなぎの新しい画面の確認版。Square・白洲のまま) | 同上 | `python3 tools/make_v2.py yatai-preview` |
| `nippo-usen.html`(六本木の本番) | 同上 | `python3 tools/make_v2.py roppongi` |
| `nippo-air.html`(ハンバーグ日和) | `tools/nippo_base.txt` | `python3 tools/make_store_apps.py` |
| `flyer-data.js` | 地図データ | `tools/split_flyer_data.md` の手順。手で編集しない |

- 直すのは「もと」(`tools/nippo_base.txt`・`tools/nippo_v2/` の部品・`tools/make_*.py`)。`tools/nippo_base.txt` は 2027-01-02 まで本番だった屋台うなぎの前の画面で、公開される所で開けないように `.txt` にしてある。`nippo.html` はもう手で直さない。「もと」を直したら、上の表の版を全部作り直して、同じコミットに入れる。`tools/make_v2.py` は `tools/make_store_apps.py` の部品も使うので、そちらを直した時も同じ。
- 作り直すと、ファイルの中の「版」の日付(いちばん新しいコミットの日)だけが変わることがある。`tools/check.py` はそこを比べないので、日付だけのために作り直さなくてよい。
- `tools/nippo_base.txt` の文面や書き方を変えると、道具が「置き換える場所が見つからない」で止まることがある。そのときは道具の側を合わせる。止まったまま進めない。
- **未決(2026-12-28)**: `tools/make_store_apps.py` が今は止まる。今のもと(`tools/nippo_base.txt`。当時は `nippo.html`)と合わない「置き換える場所」が3か所あり、12/20 の時点ですでに止まっていた。`nippo-air.html` がいつの `nippo.html` から作られた版かは分かっていない。直すか、ハンバーグ日和の版をどうするかは依頼者に聞く。
- `nippo-usen-old.html` は前の版の控え。直さない。
- 屋台うなぎの新しい画面(`yatai-preview`。2027-01-02〜)は、六本木と同じ部品に Square・白洲の名前のまま・時間帯を分けない形を重ねる(`make_v2.py` の `yatai_register`・`yatai`)。USENレジだけの部品(テスト伝票・会計前の卓)と六本木のお知らせは入れない。2027-01-02 に本番(`nippo.html`。`make_v2.py yatai`)もこの画面にした(保存場所は今までの `nippo_`、同期・白洲への送信あり)。白洲の日報の読み取り(line-kintai-vercel `kintai/daily_report.py`)は、前の形と新しい短い形の両方を読む。確認版 `nippo-next.html` は残してある。

## 守ること

- 店ごと・版ごとに、端末の中の保存場所(`localStorage` の名前の頭)を分けてある: 屋台うなぎ `nippo_`、試作 `nippov2_`、六本木の本番 `nippousen_`、六本木の確認版 `nippousenx_`、屋台うなぎの新しい画面の確認版 `nippoyx_`、ハンバーグ日和 `nippoair_`。混ぜない。保存するデータの形を変えるときは、前の形で保存した端末でも開けるようにし、`tools/nippo_v2/SCHEMA.md` を直す。
- 試作・確認版は、同期と LINE への送信をしない(`V2_TEST`)。例外は試作(`nippo2.html`)の卓のQRの受付だけで、unaichi-bot の `/api/checkins`・`/api/checkin_slip` には実際につながり、受付と伝票の結びつけが保存される。本番の版に試作用の設定を持ち込まない。逆も同じ。
- Bot の秘密の値は Vercel の環境変数だけ。`line-bot-vercel/.env.example` にあるのは名前の一部で、全部は `line-bot-vercel/linebot/config.py` などコードの側を見る。画面(HTML)に秘密の値を書かない。
- 時刻は日本時間。`line-bot-vercel/vercel.json` の定期実行は UTC で書く。5分おきの確認は GitHub Actions(`.github/workflows/line-bot-poll.yml`)が呼ぶ。
- LINE の送信数を使うのは push だけ。返信で済むものは返信にする。
- 頼まれていない所は直さない。ついでの整理・書き直しはしない。大きい HTML は、頼まれた所だけを直す。
- main に入れる前に、`tools/check.py` と `reviewer` を済ませる。
