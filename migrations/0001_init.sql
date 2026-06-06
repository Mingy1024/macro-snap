-- 初始資料表。執行：npm run db:init:local（本地）/ npm run db:init:remote（雲端）

-- 使用者基本資料與每日目標（一人一列）
CREATE TABLE IF NOT EXISTS users (
  line_user_id          TEXT PRIMARY KEY,
  sex                   TEXT,     -- 'male' | 'female'
  age                   INTEGER,
  height_cm             REAL,
  weight_kg             REAL,
  activity_level        TEXT,     -- sedentary|light|moderate|active|very_active
  goal                  TEXT,     -- 'cut'(減脂) | 'bulk'(增肌) | 'maintain'(維持)
  daily_calorie_target  REAL,
  protein_target_g      REAL,
  carb_target_g         REAL,
  fat_target_g          REAL,
  created_at            TEXT DEFAULT (datetime('now')),
  updated_at            TEXT DEFAULT (datetime('now'))
);

-- 每餐紀錄（AI 分析結果）
CREATE TABLE IF NOT EXISTS meals (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  line_user_id  TEXT NOT NULL,
  eaten_on      TEXT NOT NULL,   -- YYYY-MM-DD（本地日期）
  description   TEXT,
  calories      REAL,
  protein_g     REAL,
  carb_g        REAL,
  fat_g         REAL,
  raw_json      TEXT,            -- AI 原始回傳，方便日後校正
  created_at    TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_meals_user_date ON meals (line_user_id, eaten_on);

-- 每日身體量測
CREATE TABLE IF NOT EXISTS measurements (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  line_user_id        TEXT NOT NULL,
  measured_on         TEXT NOT NULL,  -- YYYY-MM-DD（本地日期）
  weight_kg           REAL,
  body_fat_pct        REAL,
  skeletal_muscle_kg  REAL,
  created_at          TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_meas_user_date ON measurements (line_user_id, measured_on);

-- 提醒設定
CREATE TABLE IF NOT EXISTS reminders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  line_user_id  TEXT NOT NULL,
  label         TEXT,            -- 例如 '午餐'
  time_hhmm     TEXT NOT NULL,   -- 'HH:MM'（本地）
  last_sent_on  TEXT,            -- YYYY-MM-DD，避免同一天重複發送
  created_at    TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_rem_time ON reminders (time_hhmm);
