# MacroSnap — 增肌/減脂熱量控管 LINE 機器人

個人用的 LINE 機器人：傳餐點照片 → AI（Gemini）估算熱量與營養素並記錄；計算 BMR/TDEE 設定每日目標；記錄體重/體脂/骨骼肌；定時提醒。

完全免費技術棧：**Cloudflare Workers + D1 + Cron Triggers + LINE Messaging API + Google Gemini 免費方案**。

> 設計重點：結構化指令（記錄體重、查詢、設定提醒）用純程式處理＝**零 AI 用量**；只有照片分析與自由問答才呼叫 Gemini，省免費額度。

## 專案結構

```
src/
  index.ts        # 入口：webhook + cron
  line.ts         # LINE API（簽章驗證、回覆、推播、取圖）
  router.ts       # 訊息路由：指令 vs AI
  nutrition.ts    # BMR/TDEE/每日目標
  db.ts           # D1 存取
  util.ts         # 本地時區日期/時間
  types.ts        # 共用型別
  ai/
    provider.ts   # AI 抽象介面（可抽換）
    gemini.ts     # Gemini 實作
migrations/
  0001_init.sql   # 資料表
```

## 安裝與設定步驟

### 0. 安裝套件
```bash
npm install
```

### 1. 申請金鑰
- **LINE**：到 [LINE Developers](https://developers.line.biz/) 建立 Provider → Messaging API channel，取得 **Channel secret** 與 **Channel access token**。
- **Gemini**：到 [Google AI Studio](https://aistudio.google.com/) 申請免費 **API Key**。

### 2. 設定本地機密
複製範例檔並填入金鑰：
```bash
cp .dev.vars.example .dev.vars
# 編輯 .dev.vars，填 LINE_CHANNEL_SECRET / LINE_CHANNEL_ACCESS_TOKEN / GEMINI_API_KEY
```

### 3. 建立 D1 資料庫
```bash
npx wrangler d1 create macrosnap_db
```
把輸出的 `database_id` 貼到 `wrangler.jsonc` 的 `d1_databases[0].database_id`，然後建表：
```bash
npm run db:init:local    # 本地開發用
npm run db:init:remote   # 部署到雲端後再執行一次
```

### 4. 本地開發
```bash
npm run dev
```
LINE 需要公開網址，用通道工具把本機 8787 對外（擇一）：
```bash
npx cloudflared tunnel --url http://localhost:8787
# 或 ngrok http 8787
```
把得到的網址 + `/webhook` 填到 LINE channel 的 **Webhook URL**，按 **Verify** 應顯示成功。

### 5. 部署到 Cloudflare（正式）
```bash
npm run deploy
```
設定正式環境機密（會提示輸入值）：
```bash
npx wrangler secret put LINE_CHANNEL_SECRET
npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
npx wrangler secret put GEMINI_API_KEY
```
把部署後的 `https://<your-worker>.workers.dev/webhook` 設為 LINE 的 Webhook URL。

> 提醒：部署後記得也對雲端 D1 執行 `npm run db:init:remote`。

## 使用方式（在 LINE 對話中）

| 你輸入/操作 | 機器人做的事 |
|---|---|
| 傳餐點照片 | AI 估算熱量/營養並記錄，回報今日進度 |
| `身高170 體重70 年齡30 男 中度 減脂` | 計算並設定每日熱量與營養目標 |
| `目標 增肌` | 改變目標並重算 |
| `體重70 體脂18 骨骼肌30` | 記錄身體量測（可只填一項） |
| `今天` | 顯示今日攝取與剩餘 |
| `提醒 12:00 午餐` | 設定每日提醒 |
| `提醒清單` | 列出提醒 |
| 其他訊息 | 交給 AI 教練回答 |

輸入「說明」可看完整指令。

## 注意事項
- Gemini 免費方案有速率限制，個人用足夠；用量見 Google AI Studio。
- 免費方案可能以你的資料改進模型；若在意隱私，可改用本地模型或付費方案（AI 層已抽象化，換實作即可）。
- AI 對外食份量為估計值，有誤差。
