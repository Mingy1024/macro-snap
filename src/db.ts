// D1 資料庫存取層

import type { MealAnalysis, MealTotals, UserProfile } from "./types";

export async function getUser(db: D1Database, userId: string): Promise<UserProfile | null> {
  return await db
    .prepare("SELECT * FROM users WHERE line_user_id = ?")
    .bind(userId)
    .first<UserProfile>();
}

export async function upsertUser(db: D1Database, p: UserProfile): Promise<void> {
  await db
    .prepare(
      `INSERT INTO users (
         line_user_id, sex, age, height_cm, weight_kg, activity_level, goal,
         daily_calorie_target, protein_target_g, carb_target_g, fat_target_g, updated_at
       ) VALUES (?,?,?,?,?,?,?,?,?,?,?, datetime('now'))
       ON CONFLICT(line_user_id) DO UPDATE SET
         sex=excluded.sex, age=excluded.age, height_cm=excluded.height_cm,
         weight_kg=excluded.weight_kg, activity_level=excluded.activity_level, goal=excluded.goal,
         daily_calorie_target=excluded.daily_calorie_target, protein_target_g=excluded.protein_target_g,
         carb_target_g=excluded.carb_target_g, fat_target_g=excluded.fat_target_g,
         updated_at=datetime('now')`,
    )
    .bind(
      p.line_user_id, p.sex, p.age, p.height_cm, p.weight_kg, p.activity_level, p.goal,
      p.daily_calorie_target, p.protein_target_g, p.carb_target_g, p.fat_target_g,
    )
    .run();
}

export async function insertMeal(
  db: D1Database,
  userId: string,
  eatenOn: string,
  meal: MealAnalysis,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO meals (line_user_id, eaten_on, description, calories, protein_g, carb_g, fat_g, raw_json)
       VALUES (?,?,?,?,?,?,?,?)`,
    )
    .bind(
      userId, eatenOn, meal.description, meal.calories, meal.protein_g, meal.carb_g, meal.fat_g,
      JSON.stringify(meal),
    )
    .run();
}

export async function getMealTotals(
  db: D1Database,
  userId: string,
  eatenOn: string,
): Promise<MealTotals> {
  const row = await db
    .prepare(
      `SELECT
         COALESCE(SUM(calories),0)  AS calories,
         COALESCE(SUM(protein_g),0) AS protein_g,
         COALESCE(SUM(carb_g),0)    AS carb_g,
         COALESCE(SUM(fat_g),0)     AS fat_g,
         COUNT(*)                   AS count
       FROM meals WHERE line_user_id = ? AND eaten_on = ?`,
    )
    .bind(userId, eatenOn)
    .first<MealTotals>();
  return row ?? { calories: 0, protein_g: 0, carb_g: 0, fat_g: 0, count: 0 };
}

export async function insertMeasurement(
  db: D1Database,
  userId: string,
  measuredOn: string,
  m: { weight_kg: number | null; body_fat_pct: number | null; skeletal_muscle_kg: number | null },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO measurements (line_user_id, measured_on, weight_kg, body_fat_pct, skeletal_muscle_kg)
       VALUES (?,?,?,?,?)`,
    )
    .bind(userId, measuredOn, m.weight_kg, m.body_fat_pct, m.skeletal_muscle_kg)
    .run();
}

export async function addReminder(
  db: D1Database,
  userId: string,
  label: string | null,
  timeHHMM: string,
): Promise<void> {
  await db
    .prepare("INSERT INTO reminders (line_user_id, label, time_hhmm) VALUES (?,?,?)")
    .bind(userId, label, timeHHMM)
    .run();
}

export async function listReminders(
  db: D1Database,
  userId: string,
): Promise<{ id: number; label: string | null; time_hhmm: string }[]> {
  const res = await db
    .prepare("SELECT id, label, time_hhmm FROM reminders WHERE line_user_id = ? ORDER BY time_hhmm")
    .bind(userId)
    .all<{ id: number; label: string | null; time_hhmm: string }>();
  return res.results;
}

// 取出「該發送」的提醒：今天還沒發過、且設定時間已到（<= 現在）
export async function getDueReminders(
  db: D1Database,
  nowHHMM: string,
  today: string,
): Promise<{ id: number; line_user_id: string; label: string | null; time_hhmm: string }[]> {
  const res = await db
    .prepare(
      `SELECT id, line_user_id, label, time_hhmm FROM reminders
       WHERE time_hhmm <= ? AND (last_sent_on IS NULL OR last_sent_on != ?)`,
    )
    .bind(nowHHMM, today)
    .all<{ id: number; line_user_id: string; label: string | null; time_hhmm: string }>();
  return res.results;
}

export async function markReminderSent(
  db: D1Database,
  reminderId: number,
  today: string,
): Promise<void> {
  await db
    .prepare("UPDATE reminders SET last_sent_on = ? WHERE id = ?")
    .bind(today, reminderId)
    .run();
}
