// 時間/日期工具（以本地時區計算「今天」與「現在幾點」）

import type { Env } from "./types";

export function getOffsetMinutes(env: Pick<Env, "TZ_OFFSET_MINUTES">): number {
  const n = Number(env.TZ_OFFSET_MINUTES);
  return Number.isFinite(n) ? n : 480; // 預設 UTC+8（台灣）
}

// 把 UTC 時間平移成本地時間，再用 ISO 字串取出「本地的牆上時鐘」數值
function localNow(offsetMinutes: number): Date {
  return new Date(Date.now() + offsetMinutes * 60_000);
}

export function localDateString(offsetMinutes: number): string {
  return localNow(offsetMinutes).toISOString().slice(0, 10); // YYYY-MM-DD
}

export function localHHMM(offsetMinutes: number): string {
  return localNow(offsetMinutes).toISOString().slice(11, 16); // HH:MM
}
