// 訊息路由：先判斷是不是「結構化指令」（用純程式處理、零 AI 用量），
// 只有自由問答與照片才送 Gemini。

import type { AIProvider } from "./ai/provider";
import * as db from "./db";
import { computeTargets } from "./nutrition";
import { type LineMessage, textMsg } from "./line";
import type { Env, MealTotals, UserProfile } from "./types";
import { getOffsetMinutes, localDateString } from "./util";

const HELP_TEXT = `📋 指令說明
• 傳「餐點照片」→ AI 估算熱量與營養並記錄
• 設定資料：身高170 體重70 年齡30 男 中度 減脂
   （活動：久坐/輕度/中度/高度/非常；目標：減脂/增肌/維持）
• 改目標：目標 增肌
• 記錄量測：體重70 體脂18 骨骼肌30（可只填其中一項）
• 查看今天：今天 / 今日進度
• 設定提醒：提醒 12:00 午餐
• 查看提醒：提醒清單
• 其他訊息會交給 AI 回答`;

// ---------- 對外入口 ----------

export async function handleTextMessage(
  env: Env,
  ai: AIProvider,
  userId: string,
  raw: string,
): Promise<LineMessage[]> {
  const text = raw.trim();

  if (/^(說明|help|指令|\?|？)$/i.test(text)) return [textMsg(HELP_TEXT)];

  // 設定基本資料（同時含身高與年齡時視為設定資料，避免與「體重70」量測混淆）
  if (/身高/.test(text) && /年齡|年龄/.test(text)) {
    return await handleProfile(env, userId, text);
  }

  // 只改目標
  const goalOnly = text.match(/^目標\s*(減脂|增肌|維持)/);
  if (goalOnly) return await handleGoalUpdate(env, userId, mapGoal(goalOnly[1]!)!);

  // 提醒清單
  if (/提醒/.test(text) && /(清單|列表|查看|查詢)/.test(text)) {
    return await handleListReminders(env, userId);
  }

  // 新增提醒
  if (/提醒/.test(text)) {
    const added = await handleAddReminder(env, userId, text);
    if (added) return added;
  }

  // 量測
  if (/體重|體脂|骨骼肌|肌肉/.test(text)) {
    const m = await handleMeasurement(env, userId, text);
    if (m) return m;
  }

  // 查看今天
  if (/今天|今日|還剩|剩|進度/.test(text)) {
    return [await buildTodaySummary(env, userId)];
  }

  // 其餘 → AI 自由問答
  return await handleChat(env, ai, userId, text);
}

export async function handleImageMessage(
  env: Env,
  ai: AIProvider,
  userId: string,
  imageBytes: ArrayBuffer,
  mimeType: string,
): Promise<LineMessage[]> {
  const meal = await ai.analyzeMeal(imageBytes, mimeType);
  const today = localDateString(getOffsetMinutes(env));
  await db.insertMeal(env.DB, userId, today, meal);

  const totals = await db.getMealTotals(env.DB, userId, today);
  const user = await db.getUser(env.DB, userId);

  const lines = [
    `🍽️ ${meal.description}`,
    `熱量 ${Math.round(meal.calories)} kcal｜蛋白 ${r(meal.protein_g)}g／碳水 ${r(meal.carb_g)}g／脂肪 ${r(meal.fat_g)}g`,
    `把握度：${zhConfidence(meal.confidence)}`,
    meal.notes ? `💡 ${meal.notes}` : "",
    "",
    todayLine(totals, user),
  ].filter(Boolean);

  return [textMsg(lines.join("\n"))];
}

// ---------- 各指令處理 ----------

async function handleProfile(env: Env, userId: string, text: string): Promise<LineMessage[]> {
  const existing = (await db.getUser(env.DB, userId)) ?? emptyProfile(userId);

  const height = numAfter(text, /身高/);
  const weight = numAfter(text, /體重/);
  const age = numAfter(text, /年齡|年龄/);
  const sex = /男/.test(text) ? "male" : /女/.test(text) ? "female" : existing.sex;
  const activity = mapActivity(text) ?? existing.activity_level;
  const goalMatch = text.match(/減脂|增肌|維持/);
  const goal = goalMatch ? mapGoal(goalMatch[0]) : existing.goal;

  const profile: UserProfile = {
    ...existing,
    height_cm: height ?? existing.height_cm,
    weight_kg: weight ?? existing.weight_kg,
    age: age != null ? Math.round(age) : existing.age,
    sex,
    activity_level: activity,
    goal,
  };

  const targets = computeTargets(profile);
  if (targets) {
    profile.daily_calorie_target = targets.calories;
    profile.protein_target_g = targets.protein_g;
    profile.carb_target_g = targets.carb_g;
    profile.fat_target_g = targets.fat_g;
  }
  await db.upsertUser(env.DB, profile);

  if (!targets) {
    return [textMsg("已記錄部分資料，但還缺欄位，無法算每日目標。\n請補齊：身高、體重、年齡、性別、活動量、目標。")];
  }
  return [
    textMsg(
      `✅ 已設定每日目標（${zhGoal(profile.goal)}）\n` +
        `熱量 ${targets.calories} kcal\n` +
        `蛋白 ${targets.protein_g}g／碳水 ${targets.carb_g}g／脂肪 ${targets.fat_g}g`,
    ),
  ];
}

async function handleGoalUpdate(env: Env, userId: string, goal: string): Promise<LineMessage[]> {
  const user = await db.getUser(env.DB, userId);
  if (!user) return [textMsg("還沒有你的基本資料，請先設定，例如：\n身高170 體重70 年齡30 男 中度 減脂")];
  user.goal = goal;
  const targets = computeTargets(user);
  if (targets) {
    user.daily_calorie_target = targets.calories;
    user.protein_target_g = targets.protein_g;
    user.carb_target_g = targets.carb_g;
    user.fat_target_g = targets.fat_g;
  }
  await db.upsertUser(env.DB, user);
  return targets
    ? [textMsg(`✅ 目標已改為 ${zhGoal(goal)}\n熱量 ${targets.calories} kcal｜蛋白 ${targets.protein_g}g／碳水 ${targets.carb_g}g／脂肪 ${targets.fat_g}g`)]
    : [textMsg("目標已更新，但基本資料不齊，無法算每日熱量。")];
}

async function handleMeasurement(env: Env, userId: string, text: string): Promise<LineMessage[] | null> {
  const weight = numAfter(text, /體重/);
  const bf = numAfter(text, /體脂/);
  const sm = numAfter(text, /骨骼肌|肌肉/);
  if (weight == null && bf == null && sm == null) return null;

  const today = localDateString(getOffsetMinutes(env));
  await db.insertMeasurement(env.DB, userId, today, {
    weight_kg: weight ?? null,
    body_fat_pct: bf ?? null,
    skeletal_muscle_kg: sm ?? null,
  });

  const parts: string[] = [];
  if (weight != null) parts.push(`體重 ${weight}kg`);
  if (bf != null) parts.push(`體脂 ${bf}%`);
  if (sm != null) parts.push(`骨骼肌 ${sm}kg`);
  return [textMsg(`📏 已記錄（${today}）：${parts.join("、")}`)];
}

async function handleAddReminder(env: Env, userId: string, text: string): Promise<LineMessage[] | null> {
  const t = text.match(/([01]?\d|2[0-3])[:：]([0-5]\d)/);
  if (!t) return null;
  const hhmm = `${t[1]!.padStart(2, "0")}:${t[2]}`;
  const labelMatch = text.match(/早餐|午餐|晚餐|宵夜|點心/);
  const label = labelMatch ? labelMatch[0] : null;
  await db.addReminder(env.DB, userId, label, hhmm);
  return [textMsg(`⏰ 已設定提醒：${hhmm}${label ? `（${label}）` : ""}`)];
}

async function handleListReminders(env: Env, userId: string): Promise<LineMessage[]> {
  const rows = await db.listReminders(env.DB, userId);
  if (rows.length === 0) return [textMsg("目前沒有提醒。設定方式：提醒 12:00 午餐")];
  const body = rows.map((r) => `• ${r.time_hhmm}${r.label ? `（${r.label}）` : ""}`).join("\n");
  return [textMsg(`⏰ 你的提醒：\n${body}`)];
}

async function handleChat(env: Env, ai: AIProvider, userId: string, text: string): Promise<LineMessage[]> {
  const user = await db.getUser(env.DB, userId);
  const today = localDateString(getOffsetMinutes(env));
  const totals = await db.getMealTotals(env.DB, userId, today);

  const context = user?.daily_calorie_target
    ? `使用者每日目標：熱量 ${user.daily_calorie_target}kcal、蛋白 ${user.protein_target_g}g、碳水 ${user.carb_target_g}g、脂肪 ${user.fat_target_g}g、目標 ${zhGoal(user.goal)}。今天已攝取 ${Math.round(totals.calories)}kcal（${totals.count} 餐）。`
    : "使用者尚未設定每日目標。";

  const system = `你是親切、專業的增肌減脂教練，用繁體中文簡短回答（盡量 3 句內）。${context}`;
  const answer = await ai.chat([{ role: "user", text }], system);
  return [textMsg(answer)];
}

// ---------- 共用：今日摘要 ----------

export async function buildTodaySummary(env: Env, userId: string): Promise<LineMessage> {
  const today = localDateString(getOffsetMinutes(env));
  const totals = await db.getMealTotals(env.DB, userId, today);
  const user = await db.getUser(env.DB, userId);
  return textMsg(`📊 今日（${today}）\n${todayLine(totals, user)}`);
}

function todayLine(totals: MealTotals, user: UserProfile | null): string {
  const cal = Math.round(totals.calories);
  if (user?.daily_calorie_target) {
    const remain = Math.round(user.daily_calorie_target - totals.calories);
    return (
      `已攝取 ${cal} / ${Math.round(user.daily_calorie_target)} kcal（剩 ${remain}）\n` +
      `蛋白 ${r(totals.protein_g)}/${r(user.protein_target_g ?? 0)}g｜碳水 ${r(totals.carb_g)}/${r(user.carb_target_g ?? 0)}g｜脂肪 ${r(totals.fat_g)}/${r(user.fat_target_g ?? 0)}g`
    );
  }
  return `已攝取 ${cal} kcal（共 ${totals.count} 餐）\n（設定基本資料後可顯示每日目標與剩餘量）`;
}

// ---------- 小工具 ----------

function numAfter(text: string, label: RegExp): number | null {
  const re = new RegExp(`${label.source}\\s*([0-9]+(?:\\.[0-9]+)?)`);
  const m = text.match(re);
  return m ? Number(m[1]) : null;
}

function mapActivity(text: string): string | null {
  if (/久坐|沒運動|不運動/.test(text)) return "sedentary";
  if (/非常/.test(text)) return "very_active";
  if (/輕度|輕/.test(text)) return "light";
  if (/中度|中等/.test(text)) return "moderate";
  if (/高度|高/.test(text)) return "active";
  return null;
}

function mapGoal(zh: string): string | null {
  if (zh === "減脂") return "cut";
  if (zh === "增肌") return "bulk";
  if (zh === "維持") return "maintain";
  return null;
}

function zhGoal(goal: string | null): string {
  return goal === "cut" ? "減脂" : goal === "bulk" ? "增肌" : goal === "maintain" ? "維持" : "未設定";
}

function zhConfidence(c: string): string {
  return c === "high" ? "高" : c === "medium" ? "中" : "低";
}

function r(n: number): number {
  return Math.round(n);
}

function emptyProfile(userId: string): UserProfile {
  return {
    line_user_id: userId,
    sex: null, age: null, height_cm: null, weight_kg: null,
    activity_level: null, goal: null,
    daily_calorie_target: null, protein_target_g: null, carb_target_g: null, fat_target_g: null,
  };
}
