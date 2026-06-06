// BMR / TDEE / 每日目標計算（不需 AI，純公式）

import type { UserProfile } from "./types";

export const ACTIVITY_FACTORS: Record<string, number> = {
  sedentary: 1.2, // 久坐
  light: 1.375, // 輕度活動
  moderate: 1.55, // 中度活動
  active: 1.725, // 高度活動
  very_active: 1.9, // 非常高度
};

// Mifflin-St Jeor 公式
export function calcBMR(sex: string, weightKg: number, heightCm: number, age: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === "female" ? base - 161 : base + 5;
}

export function calcTDEE(bmr: number, activity: string): number {
  return bmr * (ACTIVITY_FACTORS[activity] ?? 1.2);
}

export interface Targets {
  calories: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
}

// 依目標計算每日熱量與三大營養素。資料不齊回傳 null。
export function computeTargets(p: UserProfile): Targets | null {
  if (
    p.sex == null || p.age == null || p.height_cm == null ||
    p.weight_kg == null || p.activity_level == null || p.goal == null
  ) {
    return null;
  }
  const bmr = calcBMR(p.sex, p.weight_kg, p.height_cm, p.age);
  const tdee = calcTDEE(bmr, p.activity_level);
  const mult = p.goal === "cut" ? 0.8 : p.goal === "bulk" ? 1.1 : 1.0;
  const calories = Math.round(tdee * mult);

  // 蛋白質 2g/kg、脂肪佔 25% 熱量、其餘為碳水
  const protein_g = Math.round(p.weight_kg * 2.0);
  const fat_g = Math.round((calories * 0.25) / 9);
  const carb_g = Math.max(0, Math.round((calories - protein_g * 4 - fat_g * 9) / 4));

  return { calories, protein_g, carb_g, fat_g };
}
