# Antigravity 上游版本相容性流程

ALT 對 Antigravity 上游版本採用明確 allowlist。版本較新、符合某個 semver 範圍，或唯讀稽核得到 `PASS`，都不會自動成為「已驗證支援版本」。唯一的正式清單是 [`compatibility/manifest.json`](compatibility/manifest.json)。

ALT 發行基底對齊清單中數值最高的 verified 版本，同版本修正使用 `-alt.N` 後綴。此政策僅調整發行識別，不改變下列稽核、受控套用／還原與明確加入支援清單的要求。2.23.1 的相容性驗證最初隨歷史 ALT 1.10.0 發布；新政策從 ALT 2.23.1 開始。

ALT 2.41.3 已完成 Antigravity `2.13.0`、`2.14.0`、`2.15.0`、`2.15.1`、`2.16.0`、`2.17.0`、`2.18.1`、`2.19.1`、`2.21.0`、`2.21.1`、`2.22.0`、`2.23.0`、`2.23.1`、`2.24.0`、`2.25.0`、`2.26.0`、`2.27.0`、`2.28.0`、`2.29.0`、`2.29.1`、`2.30.0`、`2.32.1`、`2.32.2`、`2.33.0`、`2.35.1`、`2.37.0`、`2.40.0`、`2.41.1` 與 `2.41.3` 的明確相容性驗證。2.16.0 起沿用非同步 WSL 選單重新套用流程，因此 2.16.0、2.17.0、2.18.1、2.19.1、2.21.0、2.21.1、2.22.0、2.23.0、2.23.1、2.24.0、2.25.0、2.26.0、2.27.0、2.28.0、2.29.0、2.29.1、2.30.0、2.32.1、2.32.2、2.33.0、2.35.1、2.37.0、2.40.0、2.41.1 與 2.41.3 使用獨立 profile 驗證兩個 `setApplicationMenu` 套用點。

## 三種判定

- **結構相容候選（candidate structurally compatible）**：唯讀稽核得到 `PASS`，目前檔案結構與 patch anchors 相符，但尚未完成真實安裝的 apply／verify／restore。
- **已驗證支援版本（verified supported version）**：唯讀稽核、synthetic tests 與受控真實 apply／restore 全部通過，並已明確加入 manifest。
- **不支援／阻擋變更（unsupported/blocking change）**：版本未列入 allowlist，或必要結構、anchor、unpacked 路徑、程序狀態與 archive 完整性任一項不安全。

## 上游更新 SOP

```text
官方 Antigravity 更新
→ 本機唯讀 audit
→ 比對 fingerprint 與所有 patch anchors
→ 有差異時人工／Codex review
→ synthetic tests
→ 確認 Antigravity 完全關閉
→ 受控真實 apply → 完整性驗證 → restore
→ 確認官方未中文化 archive 已精確還原
→ 明確將版本標為 verified
→ PR review → 人工 release
```

官方更新通常會覆蓋既有中文化。更新後應先保持官方版本，等該版本出現在 verified allowlist，再重新套用 ALT。

## 唯讀稽核

```powershell
npm ci
npm run audit:antigravity -- --install-dir "$env:LOCALAPPDATA\Programs\antigravity" --json .build\audit.json --fingerprint .build\fingerprint.json
```

Exit code：`0` = `PASS`、`2` = `REVIEW_REQUIRED`、`3` = `BLOCKED`。稽核只可在 OS 暫存目錄與指定輸出位置寫入資料，不得建立 `app.asar.bak` 或替換真實 `app.asar`。fingerprint 只保存版本、大小、SHA-256、成員存在狀態與 anchor 計數，不保存官方檔案內容。

## 安裝器安全邊界

Windows 安裝器在進入 mutation 前先執行同一套相容性 auditor。preflight 會唯讀確認安裝位置、archive 版本、明確 allowlist、結構／anchors、unpacked 路徑與程序狀態。只有 `PASS` 才可進行備份、暫存解包、patch、暫存重打包、驗證及原子替換。

archive 不會原地修改。替換期間保留原始 archive；替換或 post-replacement 驗證失敗時，必須自動 rollback 並以 SHA-256 確認原始 archive 已回到正式路徑。synthetic E2E 的 log override 只接受系統暫存目錄內含 `antigravity-alt-installer-` 的測試路徑，正常使用者記錄仍位於 `%LOCALAPPDATA%\Antigravity-ZH-Hant-TW-ALT\`。

## Windows GPU 啟動相容性：歷史狀態與疑難排解

先前曾在 Windows 11 25H2 / Build 26200.x 的受影響測試機觀察到 Antigravity 關閉後無法再次啟動，症狀集中在 GPU / renderer 啟動路徑；未套用 ALT 的官方英文版也曾能重現。因此這項問題未被歸因於中文化 patch 本身。

2026-09-30，在原本可重現問題的同一測試環境、Antigravity 2.18.1 上，以完全正常的啟動方式連續執行 10 次「啟動 → 完整載入 → Quit → 再啟動」，結果 **10/10 PASS**，未再重現。基於這項實機 regression evidence，ALT 自此不再把 Build 26200.x 視為需要安裝後主動警告的 active known issue，Windows installer 也不再顯示該 GPU advisory。

這只是「目前已驗證環境中無法重現」的判定，不代表已驗證所有 Windows / GPU 組合，也不代表上游已正式宣告普遍性根因修正。若未來重新出現相同症狀，應先以正常版本更新、系統重新啟動與官方診斷為主；需要隔離 GPU 加速因素時，可暫時以 `--disable-gpu` 啟動同一個官方 `Antigravity.exe`。如需桌面捷徑，可手動建立 **`Antigravity 安全模式（停用 GPU）`**，只加入該參數，且不要修改正常 Antigravity 捷徑。

`--disable-gpu-sandbox` 與 `--no-sandbox` 會降低 sandbox 隔離，不再屬於 ALT 建議的一般疑難排解方式。

## Antigravity 2.18.1

2.18.1 的啟動 overlay 改為純圖示，不再含有載入文字。獨立的 `v2-mainline-logo-overlay` profile 驗證圖示與 WebContentsView 結構、舊載入文字及 div 均不存在；引擎保留此檔案原貌。2.16.0 與 2.17.0 仍沿用原有 profile，未放寬舊版本 anchor。

## Antigravity 2.19.1

2.19.1 在 `tray.js` 中新增了 `onClick` 參數（`createTray(actions, onClick)`）與動態 WSL distro 選單插入，並延續 2.18.1 的純圖示載入畫面及 2.16.0 起的非同步 WSL 選單雙套用點。獨立的 `v2-mainline-tray-onclick` profile 驗證 tray 雙參數簽名、Agent 數量標籤與各項 anchors；中文化引擎支援動態函式宣告注入，完整相容 2.19.1。

## Antigravity 2.21.0

2026-10-08 完成本機 Windows 2.21.0 的唯讀稽核與受控套用／還原驗證。選單、系統匣、純圖示載入畫面與 IDE 安裝精靈的成員指紋均與 2.19.1 相同，沿用 `v2-mainline-tray-onclick`。新版 preload 的原生 API 仍保留，中文化採附加注入；還原後官方 archive SHA-256 完全相符，官方 unpacked 檔案未變動。

編輯器、終端機、除錯輸出、候選選單、輸入區與可編輯區域的保護規則維持原有邊界，並以核心保護區域／runtime 測試驗證。此 Windows 驗證不包含新版遠端 UI 的實際 DOM 檢閱、啟動視覺驗收或 macOS 實機測試；若上游 UI 改變 class naming，仍須重新檢查受保護區域。

## Antigravity 2.21.1

2026-10-08 完成本機 Windows 2.21.1 的唯讀稽核及受控套用／還原驗證。所有中文化注入目標的成員指紋與 2.21.0 相同，沿用原有 `v2-mainline-tray-onclick`，未放寬 anchors 或變更受保護區域規則。還原後官方 archive SHA-256 完全相符，293 個官方 unpacked 檔案未變動。2.21.1 接續納入尚未發布的 ALT 1.7.0；視覺、遠端 UI DOM 與 macOS 實機驗證限制同上。

## Antigravity 2.22.0

2026-10-11 完成本機 Windows 2.22.0 唯讀稽核及受控套用／精確還原驗證，納入 ALT 1.8.0。五個中文化注入目標的成員指紋與 2.21.1 相同，沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.23.0

2026-10-13 完成本機 Windows 2.23.0 唯讀稽核及受控套用／精確還原驗證，納入 ALT 1.9.0。五個中文化注入目標與 2.22.0 指紋相同，沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.23.1

2026-10-15 完成本機 Windows 2.23.1 唯讀稽核及受控套用／精確還原驗證，納入 ALT 1.10.0。五個中文化注入目標與 2.23.0 指紋相同，沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.24.0

2026-10-19 完成本機 Windows 2.24.0 唯讀稽核及受控套用／精確還原驗證，納入 ALT 2.24.0。五個中文化注入目標與 2.23.1 指紋相同，沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.25.0

2026-10-22 完成本機 Windows 2.25.0 唯讀稽核及受控套用／精確還原驗證，納入 ALT 2.25.0。五個中文化注入目標與 2.24.0 指紋相同，沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.26.0

2026-10-24 完成本機 Windows 2.26.0 唯讀稽核及受控套用／精確還原驗證，納入 ALT 2.26.0。preload 與選單成員指紋相較 2.25.0 改變；已檢閱原生 API、Debug Console 選單整合及兩個選單套用點，沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。Tray、純圖示 overlay 與 wizard preload 指紋相同。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.27.0

2026-10-28 完成本機 Windows 2.27.0 唯讀稽核及受控套用／精確還原驗證，納入 ALT 2.27.0。preload 成員指紋相較 2.26.0 改變，已檢閱原生 API，包括 webview 開啟新分頁事件；選單、Tray、純圖示 overlay 與 wizard preload 指紋相同。沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.28.0

2026-10-29 完成本機 Windows 2.28.0 唯讀稽核及受控套用／精確還原驗證，納入 ALT 2.28.0。preload 成員指紋相較 2.27.0 改變，已檢閱原生 API，包括 script-jail、webview 安全狀態訂閱與 favicon 更新事件；選單、Tray、純圖示 overlay 與 wizard preload 指紋相同。沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.29.0

2026-11-04 完成本機 Windows 2.29.0 唯讀稽核及受控套用／精確還原驗證，納入 ALT 2.29.0。已檢閱新版 preload 的 WebContentsView API、選單的兩個套用點，以及仍採純圖示的啟動畫面。Tray 與 wizard preload 指紋相同。沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.29.1

2026-11-10 完成本機 Windows 2.29.1 唯讀稽核及受控套用／精確還原驗證，納入 ALT 2.29.1。五個中文化注入目標與 2.29.0 指紋相同。沿用 `v2-mainline-tray-onclick`，未放寬 anchors、selector 或受保護區域規則。官方 archive 還原 SHA-256 完全相符，347 個官方 unpacked 檔案未變動。核心保護區域與 runtime 測試驗證既有邊界；新版遠端 UI 實際 DOM、啟動視覺與 macOS 實機驗證仍未涵蓋。

## Antigravity 2.30.0

2026-11-10 完成本機 Windows 2.30.0 稽核及受控套用／精確還原驗證。已檢閱新版 preload 原生 API 與縮放選單，兩個選單注入點符合既有 profile。Tray、圖示 overlay 與 wizard preload 指紋與 2.29.1 相同。原生 preload 完整保留，受保護區域沿用既有規則。官方封存檔精確還原，347 個 unpacked 檔案指紋相符。啟動畫面、遠端 UI 實際 DOM 與 macOS 實機驗證尚未涵蓋。

## Antigravity 2.32.1

2026-11-15 完成本機 Windows 2.32.1 稽核及受控套用／精確還原驗證。已檢閱新版 preload 的 SSH、麥克風及 WebMCP 原生 API。選單、Tray、圖示 overlay 與 wizard preload 指紋與 2.30.0 相同，兩個選單注入點符合既有 profile。原生 preload 完整保留，受保護區域沿用既有規則。官方封存檔精確還原，347 個 unpacked 檔案指紋相符。啟動畫面、遠端 UI 實際 DOM 與 macOS 實機驗證尚未涵蓋。

## Antigravity 2.32.2

2026-11-18 完成本機 Windows 2.32.2 稽核及受控套用／精確還原驗證。五個中文化注入目標與 2.32.1 指紋完全相同，兩個選單注入點符合既有 `v2-mainline-tray-onclick` profile。未變更 anchors、selector 或受保護區域規則。官方封存檔精確還原，347 個 unpacked 檔案指紋相符。核心保護區域與 runtime 測試驗證既有邊界；啟動畫面、遠端 UI 實際 DOM 與 macOS 實機驗證尚未涵蓋。

## Antigravity 2.33.0

2026-11-19 完成本機 Windows 2.33.0 稽核及受控套用／精確還原驗證。新版原生 preload 含 `agyComputerPreview` API，套用時完整保留。選單、系統匣、圖示 overlay 與 IDE 安裝精靈 preload 指紋與 2.32.2 相同。沿用既有 profile、兩個選單套用點及受保護區域規則。官方封存檔精確還原，377 個 unpacked 檔案指紋相符。核心測試涵蓋既有保護規則，遠端 UI 實際 DOM、啟動視覺及 macOS 實機驗證未涵蓋。

## Antigravity 2.35.1

2026-11-25 完成本機 Windows 2.35.1 稽核及受控套用／精確還原驗證。原生 preload 與選單指紋已變更，確認新版縮放快捷鍵配置仍在首次套用選單前執行，兩個選單套用點符合既有 profile。系統匣、圖示 overlay 與 IDE 安裝精靈 preload 的指紋與 2.33.0 相同。原生 preload 完整保留，沿用既有受保護區域規則。官方封存檔精確還原，377 個 unpacked 檔案指紋相符。核心測試涵蓋既有保護規則，遠端 UI 實際 DOM、啟動視覺及 macOS 實機驗證未涵蓋。

## Antigravity 2.37.0

2026-12-02 完成本機 Windows 2.37.0 稽核及受控套用／精確還原驗證。啟動畫面的標誌保留，另新增可選的視窗控制按鈕。新版獨立 profile 驗證控制按鈕容器與套用點，並完整保留官方啟動畫面。原生 preload 已變更，ALT 套用後保留原始內容。選單、系統匣與 IDE 安裝精靈 preload 的指紋與 2.35.1 相同。377 個 unpacked 檔案指紋相符。遠端 UI 實際 DOM、啟動視覺及 macOS 實機驗證未涵蓋。

## Antigravity 2.40.0

2026-12-14 完成 Windows 2.40.0 唯讀稽核及實機套用與精確還原。新版系統匣在建立與更新選單時共用 Agent 計數函式，ALT 只翻譯該函式的回傳文字。獨立相容性設定檢查啟動畫面和共用視窗控制模組，保留兩者的官方內容。377 個 unpacked 檔案指紋相符。

## Antigravity 2.41.1

2026-12-17 完成 Windows 2.41.1 唯讀稽核、實機套用及精確還原。系統匣與共用視窗控制模組指紋已變更，仍符合既有相容性設定。兩個選單套用點正常，兩個 preload 與啟動畫面的官方指紋和 2.40.0 相同。377 個 unpacked 檔案的指紋一致。

## Antigravity 2.41.3

Windows 2.41.3 已通過唯讀稽核、實機套用及精確還原。系統匣、選單、兩個 preload、啟動畫面與共用視窗控制模組的官方指紋均與 2.41.1 相同，沿用既有相容性設定。377 個 unpacked 檔案的指紋一致。
