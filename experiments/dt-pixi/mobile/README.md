# Dragon Tide 2D スマホ描画比較

v3.484.1（a1bf9a4）の検証専用。GitHub Pages の master は変更しない。Git と Node.js が入った PC で、このブランチのチェックアウトを使う。

1. 信頼できる同じ Wi-Fi に PC とスマホを接続。PC で experiments/dt-pixi/mobile/start.cmd を開く。端末で node experiments/dt-pixi/mobile/serve.mjs --lan でも起動できる。
2. 表示された QR コードか URL をスマホの Safari / Chrome で開く。QR は Windows 版 npm に qrcode-terminal が同梱されている場合のみ表示。接続できない場合はゲスト Wi-Fi の端末隔離や VPN、PC のファイアウォール設定を確認。
3. 縦向きで 1 min を選んで開始。画面を閉じず完了まで待つ。JSON を保存し、5 min も同様に実行。機種名と2ファイルを検証担当へ渡す。エラー時も JSON に途中結果が残る。保存できなければテキストをコピーする。
4. PC で Ctrl+C を押しサーバーを終了。アクセス用 URL は起動ごとに変わる。共有しないこと。

サーバーは LAN 内の最初のプライベート IPv4 で、検証ファイルとゲームの HTML、追跡済み js・assets を読み取り専用で配信。結果を送信する API はない。URL はローカル HTTP で、既存の公開版と別のオリジン。ゲームの時計は tools/dt-harness.mjs から移植し、localStorage の消去は含めない。

火竜 seed 3 を 16ms × 63 歩ずつ自動進行。390×844 CSS px、DPR はゲーム側で最大2。表示は端末に合わせ縮小。毎回新しい iframe で Canvas → Pixi → Pixi → Canvas 各120歩。PixiJS 8.9.2 では地面と建物のタイルだけを WebGL で描き、各層を Canvas に戻す。画素読み出しは行わない。

JSON の interval は親画面の requestAnimationFrame コールバック間隔、submit は同期を強制しないゲームの1歩の実行時間。どちらも ms。初期描画を含む。match はステージ、画質、群れ、敵数、カメラ、層解像度などの時系列一致。false、途中中断、WebGL 非対応の場合は速度比較を保留。ユーザーエージェントとブラウザが開示する GPU 情報を含む。端末のリフレッシュレートや温度にも影響を受けるため、数値は同じ端末内で比較する。
