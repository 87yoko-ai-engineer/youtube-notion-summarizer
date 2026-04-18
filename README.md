# YouTube要約 → Notion保存 Chrome拡張機能

YouTubeの動画ページにワンクリックで「要約→Notion」ボタンを追加し、字幕をAIが要約してNotionのデータベースに自動保存するChrome拡張機能。

## スクリーンショット

**YouTubeページのボタン**
![YouTubeページのボタン](screenshots/screenshot-button.png)

**Notion DBへの保存結果**
![Notion DBへの保存結果](screenshots/screenshot-notion.png)

**Chrome拡張機能**
![Chrome拡張機能](screenshots/screenshot-extension.png)

## 機能

- YouTubeの動画ページに「要約→Notion」ボタンを表示
- 動画の字幕を自動取得（手動字幕 → 自動生成字幕の順で優先）
- Claude API（claude-haiku-4-5）で日本語の箇条書き要約を生成
- Notion DBにタイトル・URL・要約・視聴日・サムネイルを自動保存

## 使用技術

| 要素 | 内容 |
|------|------|
| Chrome拡張機能 | Manifest V3 / JavaScript |
| AI要約 | Anthropic Claude API（claude-haiku-4-5） |
| データ保存 | Notion API |
| 字幕取得 | YouTube字幕XML（YouTube Data API不使用） |

## セットアップ

### 1. 事前準備

**Claude APIキーの取得**
- [Anthropic Console](https://console.anthropic.com/settings/keys) でAPIキーを発行

**Notion の準備**
1. [Notion Integrations](https://www.notion.so/my-integrations) でIntegrationを作成しTokenをメモ
2. Notion上に以下の列を持つDBを作成

| プロパティ名 | 種類 |
|-------------|------|
| タイトル | タイトル |
| URL | URL |
| 要約 | テキスト |
| 視聴日 | 日付 |
| サムネイル | ファイルとメディア |

3. DBにIntegrationを接続（DB右上「…」→「接続先」）
4. DBのURLから32文字のデータベースIDをメモ

### 2. 拡張機能のインストール

1. このリポジトリをクローンまたはZIPダウンロード
2. Chromeで `chrome://extensions` を開く
3. 「デベロッパーモード」をON
4. 「パッケージ化されていない拡張機能を読み込む」でフォルダを選択

### 3. 設定

1. 拡張機能アイコンを右クリック →「オプション」
2. Claude APIキー・Notion Token・データベースIDを入力して保存

## 使い方

1. YouTubeで動画を開く
2. いいね・共有ボタンの横に表示される「要約→Notion」をクリック
3. 処理完了後「✅ 保存完了！」と表示される
4. NotionのDBに要約が追加される

## 開発の経緯

当初はGemini API（無料枠）で実装を試みたが、日本リージョンでの無料枠制限により全モデルで`limit: 0`となったため、Claude APIに切り替えて完成。
