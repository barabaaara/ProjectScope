# ProjectScope

Backlog・Redmineの課題から、**どの作業が遅れているか、納期までに何時間足りないか**を確認するための個人用プロジェクト管理・分析ツールです。普段のチケット管理はそのままに、進捗の確認、要員配置の試算、週次報告用のExcel出力をブラウザの1画面で行えます。

> **初版の検証用ビルド**　[ProjectScope.html](./dist/ProjectScope.html) を保存してブラウザで開いてください。配布に必要なのはこの1ファイルです。
> [検証記録](./src/tests/RESULTS.md) に実測値と未確認事項をまとめています。実サービスとの接続は未検証です。

## ドキュメント

| 資料 | 確認できること |
|---|---|
| [01_要件定義書.md](./docs/01_要件定義書.md) | 利用場面、初版の機能範囲、指標の定義、受入条件 |
| [02_技術選定書.md](./docs/02_技術選定書.md) | 単一HTMLを選んだ理由、技術の比較、採用条件と検証計画 |
| [03_設計書.md](./docs/03_設計書.md) | 画面操作、データ形式、API連携、計算手順、ガントとExcelの描画、試験例 |

## 初版の機能

| 利用場面 | ProjectScopeでの操作 |
|---|---|
| 朝会で遅れを確認する | ダッシュボードで期限超過・着手遅延を絞り込み、ガントチャートのイナズマ線から該当チケットを右側のパネルで開く |
| 計画変更の影響を調べる | 当初計画・改訂計画・最新の登録内容を比較し、追加作業、期限の延期、工数の増減を確認する |
| 納期に間に合うか判断する | 残工数と担当者ごとの稼働可能時間を比べ、増員・作業移管・納期変更による完了予測日の変化を試算する |
| 週次報告を作成する | 進捗率、工数、EVM（出来高管理）の指標と根拠を確認し、同じ基準日・計画版の結果をExcelに出力する |

### イナズマ線と完了予測の読み方

たとえば、10営業日の作業で6日目の終了時点に進捗率が30％なら、イナズマ線の折れ点は3日目の位置に付きます。作業が均等に進む計画に対し、**現時点で3営業日分の遅れ**があることを示します。実際に納期を何日超えるかは、残工数と今後の稼働可能時間から別に算出します。

## 使い方

1. Windows 11のMicrosoft EdgeまたはGoogle Chromeで `ProjectScope.html` を開きます。利用PCにNode.jsやWebサーバーを用意する必要はありません。
2. 初期画面にCSVをドラッグ＆ドロップし、取得画面でBacklogまたはRedmineを選びます。「取込」から先にサービスを選ぶこともできます。接続条件を満たす現場では「API 接続」から直接取得できます。
3. 取込件数、列と状態の対応、不足項目を確認します。合意済みの計画がある場合は、比較用の当初計画として登録します。
4. 基準日や担当者を選び、左のナビゲーションでダッシュボード・ガントチャート・チケット一覧を切り替えます。画面が狭いときは左上のメニューから開きます。手動で補正した進捗率や残工数は元の値と区別します。
5. 継続利用する場合は案件ごとのJSONを保存し、次回はそのファイルを開いてから最新の課題を取り込みます。報告用にはExcelを出力します。

### 架空のデータで試す

[Backlog 形式の例](./src/tests/fixtures/backlog.csv) を取り込み、反映前に観測日を **2026-12-08** に設定します。ガントで30%、60%、80%と進捗不明の違いを確認できます。観測日の初期値は案件の現地日付です。過去日の実績を見るには、その日の観測が必要です。

- 「計画・設定」で納期と担当者の稼働条件を登録します。初期設定は日本時間、土日休み、祝日未登録、進捗は登録値、未入力の残工数は予定工数と進捗率から推定です。要員試算は作業を均等に分担できると仮定します。
- 当初計画・改訂計画は明示的に登録します。最新取込の独立作業全件が対象です。明細の絞り込みで分析の母数は変わりません。
- 同じ案件を更新する場合、サービス・接続先・案件識別子を前回と合わせてください。別案件のデータを読み込む場合は、特に Redmine の同番号に注意し、異なる識別子を指定してください。
- API 接続は HTTPS のベース URL を指定し、案件を選択します。版・種別の絞り込みには数値 ID を使います。ダイアログを閉じるとキーは破棄されます。

### 入出力と制約

- **CSV・JSON**　CSVはUTF-8とCP932に対応します。取込、集計、案件の保存・復元、Excel生成はオフラインで行えます。履歴がない期間の実績は推測で補いません。
- **API**　連携は参照専用です。利用権限や接続先のCORS設定によりローカルHTMLから通信できない場合は、CSV取込を利用します。
- **Excel**　標準の4シートは「進捗サマリ」「ガントチャート」「タスク一覧」「遅延一覧」です。イナズマ線は出力時点の固定表示です。並べ替えにはタスク一覧を使い、進捗変更後は再出力します。

## 開発者向け情報

開発時は機能ごとにファイルを分割し、配布時にライブラリと表示資材を単一HTMLにまとめます。BacklogとRedmineの項目差は取込時に変換し、画面とExcelで同じ集計結果と進捗位置を使います。

| 領域 | 採用技術 |
|---|---|
| 画面・集計 | HTML、CSS、JavaScript、JSDoc |
| 画面デザイン | アプリ全体に [Microsoft Fluent 2](https://fluent2.microsoft.design/) の Web ライトテーマと Fluent System Icons を採用しています。ビルド時に `@fluentui/tokens` の値と `src/ui/icons.js` で指定した SVG を HTML に埋め込みます。 |
| データ取得・保存 | File API、TextDecoder、Papa Parse、Fetch API、JSON |
| 分析グラフ・ガント | Apache ECharts、HTML／CSS、SVG |
| Excel出力 | ExcelJS、Canvas |
| ビルド・検証 | Node.js、npm、esbuild、TypeScriptによる型検査、Node.js標準テスト、Playwright |

### ビルド・テスト

Windows では Node.js 22.19 以上と npm を用意し、[bat フォルダ](./bat/) の **[build-and-test.bat](./bat/build-and-test.bat)** をダブルクリックしてください。型検査と単体テストに合格すると、`dist/ProjectScope.html` を生成します。

| バッチファイル | 実行内容 |
|---|---|
| [build-and-test.bat](./bat/build-and-test.bat) | 型検査 → 単体テスト → ビルド |
| [build.bat](./bat/build.bat) | ビルドのみ |
| [test.bat](./bat/test.bat) | 型検査と単体テストのみ |
| [test-all.bat](./bat/test-all.bat) | 一括実行に加え、ブラウザ操作、画面レイアウト、模擬 API、性能計測、印刷用 Excel の生成まで確認 |

初回と `src/package-lock.json` の変更時に `npm ci` で依存パッケージを自動取得します。`test-all.bat` には Microsoft Edge が必要です。Playwright 用 Chrome は自動で準備します。初回のダウンロードにはインターネット接続が必要です。Windows 版 Excel での追加確認は下記の手動手順に含めています。

成功時は `[OK]`、失敗時は `[ERROR]` と表示します。失敗した時点で処理を止め、終了コード 1 を返します。コマンドラインでキー入力待ちを省く場合は `.\bat\build-and-test.bat --no-pause` のように実行してください。

#### 手動で実行する場合（Windows PowerShell）

```powershell
Set-Location src
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
```

出力先は `dist/ProjectScope.html` です。ブラウザ試験には Edge と Playwright 用 Chrome for Testing を使います。

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\artifacts\browsers"
node node_modules/playwright/cli.js install chromium --no-shell
npm.cmd run browser
npm.cmd run layout-test
npm.cmd run api-test
npm.cmd run bench
npm.cmd run print-test
# Windows 版 Excel がある環境での追加確認
.\tests\verify-excel.ps1
```

試験用ブック・画面キャプチャ等は `src/artifacts/` に生成します。API 試験は模擬応答を使用します。

### 実環境で追加確認する項目

- [ ] 単一HTMLを直接開き、Edge・Chromeの両方で日本語CSVの取込からExcel出力までオフラインで完結できること
- [ ] Backlog・Redmineそれぞれで、完了済みを含む複数ページの課題を取得し、通信中断時にも前回のデータを保持できること
- [ ] Windows版Excelで、画面外の行や改ページを含めてイナズマ線が各課題の行・日付と一致すること

検証条件と期待値は[設計書](./docs/03_設計書.md)の第10章にまとめています。

## 業務データの取り扱い

元サービスへの書き戻しは行わず、APIキーは接続中のメモリ内だけで扱います。案件JSONは平文で、チケットの内容や個人メモを含む場合があります。

**APIキー、実案件のCSV・JSON、出力したExcelはGitにコミットしないでください。** 業務データは現場で許可された場所に保管し、動作確認や不具合報告には架空のデータを使用してください。
