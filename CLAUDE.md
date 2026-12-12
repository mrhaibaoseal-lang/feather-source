# 給 Claude 的固定說明（所有 iOS 專案共用）

> 這個 repo 是 public。這裡只寫偏好和憑證「支援什麼功能」，不要放 `.p12`、密碼、裝置 UDID 或任何私密資料。
> 各 iOS 專案的 `CLAUDE.md` 應該指向這份檔案：
> https://github.com/mrhaibaoseal-lang/feather-source/blob/main/CLAUDE.md

## 使用者偏好
- 一律用**繁體中文**回覆。技術說明要精準，以同儕程度溝通。
- iOS App 一律做**原生 App**（SwiftUI），不要網頁版或 PWA。

## 編譯與安裝（不要建議其他方式）
- 電腦是 **Windows**，沒有 Mac，本機無法編譯 iOS。
- iOS 一律用 **GitHub Actions macOS runner** 打包**未簽名 IPA**。不用 EAS Build，也不上 App Store / TestFlight。不要建議 Sideloadly、AltStore 或付費開發者帳號。
- 使用者在手機上用 **Feather** 簽名安裝，憑證是 **FlareStore** 的。
- 發佈：workflow 頂層加 `permissions: contents: write`，最後一步呼叫本 repo 的 action：
  ```yaml
        - name: Publish to private Feather source
          uses: mrhaibaoseal-lang/feather-source@main
          with:
            ipa: 你的.ipa
            icon: 路徑/icon.png   # 可省略
  ```
  專案 repo 必須是 public（Worker 只掃 public repo，macOS Actions 分鐘數也只有 public 免費）。
- Feather 靠版本號判斷「有更新」：建議 build 號用 `${{ github.run_number }}`（例如 xcodebuild 參數 `CURRENT_PROJECT_VERSION=${{ github.run_number }}`）。

## 打包加速標準（新專案的 build workflow 一律照做）
- `concurrency`：`group: ${{ github.workflow }}-${{ github.ref }}`＋`cancel-in-progress: true`，新推送取消還在跑的舊編譯。
- `paths-ignore`：`**.md`、`docs/**`、`LICENSE` 只改文件時不觸發編譯。
- 頂層 `env` 設 `HOMEBREW_NO_AUTO_UPDATE`／`HOMEBREW_NO_INSTALL_CLEANUP`／`HOMEBREW_NO_ANALYTICS` 為 `"1"`，`brew install xcodegen` 才不會先更新整個 Homebrew。
- 每個 job 設 `timeout-minutes`（30–45），卡住不要燒到 6 小時。
- 重測試（UI 測試）只在合併到 main 或手動時跑；PR 只跑快的單元測試。
- 發佈一律用本 repo 的 action（內建重試：GitHub API 5xx 時等 5／15／45 秒再試，最多 4 次），不要自己寫 `gh release create`。
- 不做 DerivedData 快取：發佈用的是乾淨 Release 建置，快取命中率低又可能帶進舊產物。

## Bundle ID 規則（避免 App 互相覆蓋）
- **每個 App 的 Bundle ID 必須獨一無二。** iOS 以 Bundle ID 判斷是不是同一個 App，同 ID 的 App 後裝會直接取代先裝的（2026-12-09 起床與 UFC 就是這樣互蓋）。
- Widget／擴充功能的 ID 必須是「App ID + 後綴」，例如 `<App ID>.widget`，不然簽名或安裝會失敗。
- **新專案不要複製範本後沿用舊 ID**，也不要用憑證的 ID `app.calcite3909.scorpio3556`（起床 App 已佔用）。新專案用 `com.mrhaibaoseal.<專案名>`。
- 建立或複製專案時，先對照下表確認沒撞名，並把新 ID 加進表內：

| App | Repo | Bundle ID |
|---|---|---|
| 起床 | wake-up | `app.calcite3909.scorpio3556` |
| UFC FightCard | ufc | `app.calcite3909.scorpio3556.ufc` |
| 練壯 | workout | `com.mrhaibaoseal.workout` |
| ImbrokeAF | pocket-guardian | `com.mrhaibaoseal.pocketguardian`（Expo，在 `app.json`） |
| 打工薪水帳 | shift-pay-app | `com.mrhaibaoseal.shiftpay` |
| LazyTodo | lazy-todo-ios | `com.mrhai.lazytodo` |
| Octagon Cards | octagon-cards | `com.mrhai.octagoncards` |

- 已上線的 App **不要隨便改 ID**：改了 Feather 會當成新 App，舊 App 的資料不沿用（UserDefaults、檔案都在舊 App 裡）。必要時先告知使用者。
- 雖然描述檔是固定 App ID（非 `*`），實測 Feather 重簽時可以用不同 Bundle ID，多個 App 可以並存（2026-12-09 實測）。

## FlareStore 憑證能力（2026-10-31 建立的 Ad Hoc 描述檔，到期日 2027-10-30）
來源：使用者提供的 `.mobileprovision` 裡的 Entitlements。換憑證後要重新確認。

**描述檔類型**：Ad Hoc，App ID 是單一固定 ID（不是萬用字元 `*`），只登記了使用者自己的一台 iPhone。

**App Groups（App 與小工具 / 擴充功能共用資料）**：支援，但**只有這 5 個固定 ID**，不能自訂：
- `group.81c139ae9a27a7f8.1` ～ `group.81c139ae9a27a7f8.5`

做法：entitlements 寫 `group.81c139ae9a27a7f8.1`，程式在執行時用
`FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:)` 逐一測試這 5 個，取第一個可用的。
不同 App 可能共用同一個 group，所以存資料時 key 要加 App 專屬前綴，避免互相覆蓋。

**支援**：
- 推播通知（`aps-environment` = production）、限時通知（time-sensitive）、通訊通知
- Keychain 共用（`NA8294U793.*`）
- iCloud 鍵值儲存（`ubiquity-kvstore-identifier`）、iCloud 文件容器（`ubiquity-container-identifiers`，萬用）
- HealthKit（含背景傳送、健康紀錄）、HomeKit、Siri、Game Center、Sign in with Apple、WeatherKit
- NFC 讀取（NDEF / TAG / PACE）、Wallet 票券（`pass-type-identifiers`）
- Network Extension（VPN、內容過濾、DNS proxy 等）、Hotspot 設定、Wi-Fi 資訊、Wi-Fi Aware、Multipath
- Associated Domains（`*`）、自動填入密碼提供者、使用者字型
- 增加記憶體上限、擴充虛擬定址、多工相機存取、App Attest、ClassKit

**不支援 / 沒有**：
- **CloudKit**：描述檔沒有 `com.apple.developer.icloud-services`，不能用 CloudKit / SwiftData 的 iCloud 同步。
- Apple Pay（`in-app-payments` 是空陣列）。
- 除錯（`get-task-allow` = false）。

## 推播：一律用 Bark（2026-12-12 起）

FlareStore 憑證雖有 `aps-environment`，但送推播要開發者帳號的 APNs 金鑰，我們沒有，所以 App 不做自己的遠端推播，改借 Bark App。
- 金鑰只存在 **lazytodo-muse Worker** 的密鑰 `BARK_KEY`和加密金鑰 `BARK_ENC_KEY`（一律加密，少一個就不推），任何 repo、程式碼、聊天、log 都不能出現。
- 推播中心在 lazy-todo-ios repo 的 `muse-bridge/src/push.js`：白名單、頻率限制、去重都在那裡。用法見 lazy-todo-ios 的 `HANDOFF.md`「Bark 推播」。
- **新版本通知**：這個 repo 的 Worker 每 5 分鐘看一次各 App 最新 Release，新的就推「XX 可以更新了」（點了開 Feather）。用本 repo 發佈 action 的 App 自動都有，不用設定。
- **App 自己的通知**（有 Cloudflare Worker 的 App）：在那個 Worker 的 `wrangler.toml` 加 Service Binding，呼叫 `env.PUSH.notify({ app, title, body, open })`：
  ```toml
  [[services]]
  binding = "PUSH"
  service = "lazytodo-muse"
  entrypoint = "PushHub"
  ```
  `app` 用 App 的短名（例如 `imbroke`、`shiftpay`、`ufc`），各自有頻率額度。通知長相固定：大標題＝App 名字、頭像＝App 圖示（從這個 Worker 通報的 Release 圖示學來）、`title` 是副標題、每個 App 一個分組。`open` 要點開自己 App 的 URL scheme，先把 App（名字、scheme）加進 push.js 的 `PUSH_APPS`（或 lazytodo-muse 的變數 `PUSH_EXTRA_SCHEMES`）。
- 跟 Claude／Muse 聊天時，要使用者打開 App 確認或匯入，優先用金魚腦連接器的 `lazytodo_push` 推到手機（Feather、金魚腦收件匣／今天、薪水帳待確認、記帳待確認），聊天裡的 https 連結（`lazytodo_open_link`）當備用。
- 要在手機上準時響、不靠網路的提醒（鬧鐘、到期），還是用 iPhone 本機通知（UNUserNotificationCenter），不要用 Bark。
