# SNSレポート（sns.html）セットアップ

Instagram と Googleビジネスプロフィール（GBP）の数字を毎日自動で集めて、iPad で見られるレポートにします。
今あるタスク管理アプリと同じ GitHub Pages・Supabase・Vercel を使います。**追加の費用はかかりません。**

- 画面：**https://chenchengmkd-ctrl.github.io/task-app/sns.html**
  （合言葉は予定アプリ（ダッシュボード）と同じです。同じiPadの予定アプリで入れてあれば、そのまま開けます）
- 連携前の見た目の確認：**https://chenchengmkd-ctrl.github.io/task-app/sns.html?demo=1**（架空の数字）

Supabase の作業は要りません（保存場所は今ある `bot_state` を使います）。
あなたの作業は **A（Instagram）と B（GBP）** です。片方だけでも動きます。

---

## A. Instagram（15分くらい）

### A-1. Instagramをプロアカウントにする
Instagramアプリ → プロフィール → 設定 → 「アカウントの種類とツール」→ **プロアカウントに切り替える**（ビジネス）。
すでにビジネスアカウントなら不要です。

### A-2. Meta のアプリを作ってトークンを出す
1. https://developers.facebook.com/apps を開き、**アプリを作成**
2. ユースケースで **「Instagramでメッセージやコンテンツを管理」** を選ぶ（ビジネスポートフォリオは無しで可）
3. 作ったアプリの左メニュー **ユースケース → カスタマイズ → 「Instagramログインによる API 設定」**
4. 「アクセス許可」で次の2つが入っていることを確認
   - `instagram_business_basic`
   - `instagram_business_manage_insights`
5. 「**アクセストークンを生成する**」の欄で、お店の Instagram アカウントを追加 → ログインして許可
   - 「Instagramテスター」として追加する画面が出たら、Instagramアプリの 設定 → ウェブサイトのアクセス許可 → アプリとウェブサイト → テスターへの招待 で**承認**
6. 出てきた長い文字列（**長期アクセストークン**、IGAA… で始まる）をコピー

> トークンの期限は60日ですが、こちらで毎週自動で延長します。連携が切れたときだけ、5 からやり直してください。

### A-3. Vercel に登録
1. https://vercel.com/dashboard → このプロジェクト → **Settings → Environment Variables**
2. Name: `IG_ACCESS_TOKEN` / Value: さっきのトークン → **Save**
3. **Deployments** → 一番上の「…」→ **Redeploy**

---

## B. Googleビジネスプロフィール（30分くらい＋Googleの審査待ち）

> ⚠️ **GBP の API は、Google に利用申請して承認されるまで使えません**（承認前は回数の上限が0）。
> 申請の条件：プロフィールがオーナー確認済みで、作ってから60日以上たっていること。審査は数日〜2週間ほどです。
> 承認前に設定だけ済ませておけば、承認された翌日から自動で取り込みが始まります。

### B-1. Google Cloud の準備
1. https://console.cloud.google.com で新しいプロジェクトを作る（名前は何でもよい。例：`sns-report`）
2. 「APIとサービス → ライブラリ」で次の3つを検索して、それぞれ **有効にする**
   - **My Business Account Management API**
   - **My Business Business Information API**
   - **Business Profile Performance API**
3. **利用申請**：https://developers.google.com/my-business/content/prereqs の「Request access to the API」のフォームから、
   B-1 のプロジェクト番号（ダッシュボードに出ている数字）を書いて申請する

### B-2. ログイン用の鍵（OAuth クライアント）を作る
1. 「APIとサービス → OAuth 同意画面」：ユーザーの種類 **外部**、アプリ名とメールを入れて保存
2. 同じ画面で **「アプリを公開」（本番環境）** を押す
   - **これを忘れると7日でログインが切れます。** 「未確認のアプリ」のままで大丈夫です（自分しか使わないため）
3. 「APIとサービス → 認証情報 → 認証情報を作成 → OAuth クライアント ID」
   - 種類：**ウェブ アプリケーション**
   - 承認済みのリダイレクト URI：`https://developers.google.com/oauthplayground`
4. 出てきた **クライアント ID** と **クライアント シークレット** を控える

### B-3. リフレッシュトークンを出す
1. https://developers.google.com/oauthplayground を開く
2. 右上の⚙ → **Use your own OAuth credentials** にチェック → B-2 の ID とシークレットを入れる
3. 左の欄の一番下「Input your own scopes」に `https://www.googleapis.com/auth/business.manage` と入れて **Authorize APIs**
4. **お店のオーナーの Google アカウント**でログインして許可（「未確認のアプリ」の警告は「詳細 → 移動」で進む）
5. **Exchange authorization code for tokens** を押し、出てきた **Refresh token** を控える

### B-4. Vercel に登録
Settings → Environment Variables に次の3つを追加 → Save → **Redeploy**

| Name | Value |
|---|---|
| `GBP_CLIENT_ID` | B-2 のクライアント ID |
| `GBP_CLIENT_SECRET` | B-2 のクライアント シークレット |
| `GBP_REFRESH_TOKEN` | B-3 のリフレッシュトークン |
| `GBP_LOCATION`（任意） | 店を絞りたいときだけ。未設定なら管理している店がすべて出ます |

> 秘密の値なので、このファイルやLINEには書かないでください。

---

## 確認

1. https://task-app-nine-liard.vercel.app/api/health を開き、`IG_ACCESS_TOKEN` / `GBP_REFRESH_TOKEN` の `set` が `true` になっていること
2. iPad で sns.html を開き、右上の **今すぐ取得** を押す
3. 数字が出ればOK。うまくいかないときは、画面いちばん下の「取れなかった項目・注意」に理由が出ます

その後は毎日10時ごろに自動で取り直し、過去の日別データも少しずつさかのぼって取り込みます（数日で終わります）。

---

## 使い方

- 上の **7日 / 28日 / 90日 / 今月 / 先月 / 期間を指定** で期間を変えると、すべての数字が同じ期間に揃います。各数字の下は「直前の同じ長さの期間」との比較です
- グラフを指でなぞると、その日の数字と、その日にした投稿が出ます
- **印刷・PDF**：iPad の印刷画面で、プレビューを2本指で広げると PDF になります（共有→「ファイルに保存」）
- **文章でコピー**：要点を文章にしてコピーします。LINE などにそのまま貼れます

---

## 何が日別で取れて、何が取れないか

API の仕様上の制限です。実際に取れなかった項目は、画面とレポートの「取れなかった項目・注意」にも自動で出ます。

| | 項目 | 日別 | 過去のデータ |
|---|---|---|---|
| Instagram | 投稿日・投稿の種類（リール／フィード／カルーセル） | ○ | 全部 |
| Instagram | アカウント全体の閲覧数・リーチ・反応（いいね・コメント・保存・シェア） | ○（1日ずつ問い合わせ） | API が持っている範囲まで（取れなくなった日を画面に表示） |
| Instagram | 投稿ごとの閲覧数・反応 | **×（合計だけ）** | 投稿ごとの「今までの合計」は取れる |
| Instagram | 投稿ごとの日別の伸び | △ | **過去は取れない**。連携した日から毎日控えるので、それ以降の伸びは出る（投稿から30日まで） |
| Instagram | フォロワー数の増減 | ○ | **直近30日まで**。以後は毎日控える |
| Instagram | ストーリーズ | ○ | **24時間で消えるため過去は取れない**。連携後は消える前に控える |
| GBP | 表示回数（マップ／検索 × スマホ／パソコン） | ○ | 約18か月 |
| GBP | ルート検索・電話・ウェブサイトのクリック・メニューのクリック・予約 | ○ | 約18か月 |
| GBP | 検索された言葉 | **×（月単位）** | 約18か月（月ごと） |
| GBP | 直近2〜3日 | △ | Google 側の集計が遅れるため少なめに出る。毎日取り直す |

> GBP の管理画面にある「検索数」は、API では「検索での表示回数（スマホ＋パソコン）」にあたります。
