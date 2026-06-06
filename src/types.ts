// 共用型別

// Cloudflare Workers 的環境繫結（D1 + 機密）
export interface Env {
  DB: D1Database;
  LINE_CHANNEL_SECRET: string;
  LINE_CHANNEL_ACCESS_TOKEN: string;
  GEMINI_API_KEY: string;
  TZ_OFFSET_MINUTES?: string;
}

// AI 分析一張餐點照片後回傳的結構
export interface MealAnalysis {
  description: string; // 食物內容描述
  calories: number; // 大卡
  protein_g: number; // 蛋白質（克）
  carb_g: number; // 碳水（克）
  fat_g: number; // 脂肪（克）
  confidence: "low" | "medium" | "high"; // AI 對估計的把握
  notes: string; // 給使用者的簡短建議/備註
}

// 使用者資料（對應 users 資料表）
export interface UserProfile {
  line_user_id: string;
  sex: string | null;
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity_level: string | null;
  goal: string | null;
  daily_calorie_target: number | null;
  protein_target_g: number | null;
  carb_target_g: number | null;
  fat_target_g: number | null;
}

// 某日餐點加總
export interface MealTotals {
  calories: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
  count: number;
}
