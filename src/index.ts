// Cloudflare Workers 入口：LINE webhook（HTTP）+ 定時提醒（Cron）

import { Hono } from "hono";
import { GeminiProvider } from "./ai/gemini";
import type { AIProvider } from "./ai/provider";
import * as db from "./db";
import {
  getMessageContent,
  type LineMessage,
  pushMessage,
  replyMessage,
  textMsg,
  verifyLineSignature,
} from "./line";
import { handleImageMessage, handleTextMessage } from "./router";
import type { Env } from "./types";
import { getOffsetMinutes, localDateString, localHHMM } from "./util";

// 精簡的 LINE webhook 事件型別
interface LineEvent {
  type: string;
  replyToken?: string;
  source?: { userId?: string };
  message?: { type: string; id: string; text?: string };
}

const app = new Hono<{ Bindings: Env }>();

app.get("/", (c) => c.text("calorie-line-bot is running ✅"));

app.post("/webhook", async (c) => {
  const signature = c.req.header("x-line-signature") ?? null;
  const body = await c.req.text(); // 注意：簽章必須用「原始字串」驗證

  if (!(await verifyLineSignature(c.env.LINE_CHANNEL_SECRET, body, signature))) {
    return c.text("bad signature", 401);
  }

  const payload = JSON.parse(body) as { events?: LineEvent[] };
  const ai = new GeminiProvider(c.env.GEMINI_API_KEY);

  // 背景處理事件，立刻回 200 給 LINE（避免 webhook 逾時）
  for (const event of payload.events ?? []) {
    c.executionCtx.waitUntil(handleEvent(c.env, ai, event));
  }
  return c.text("ok");
});

async function handleEvent(env: Env, ai: AIProvider, event: LineEvent): Promise<void> {
  if (event.type !== "message" || !event.message || !event.replyToken) return;
  const userId = event.source?.userId;
  if (!userId) return;

  let messages: LineMessage[];
  try {
    if (event.message.type === "text") {
      messages = await handleTextMessage(env, ai, userId, event.message.text ?? "");
    } else if (event.message.type === "image") {
      const { bytes, contentType } = await getMessageContent(
        env.LINE_CHANNEL_ACCESS_TOKEN,
        event.message.id,
      );
      messages = await handleImageMessage(env, ai, userId, bytes, contentType);
    } else {
      messages = [textMsg("目前支援文字與餐點照片喔！輸入「說明」看用法。")];
    }
  } catch (err) {
    console.error("處理事件失敗:", err);
    messages = [textMsg("處理時發生錯誤，請稍後再試 🙏")];
  }

  await replyMessage(env.LINE_CHANNEL_ACCESS_TOKEN, event.replyToken, messages);
}

// Cron：每 15 分鐘檢查一次到時間的提醒並推播
async function scheduled(_controller: ScheduledController, env: Env): Promise<void> {
  const offset = getOffsetMinutes(env);
  const today = localDateString(offset);
  const now = localHHMM(offset);

  const due = await db.getDueReminders(env.DB, now, today);
  for (const r of due) {
    const label = r.label ? `（${r.label}）` : "";
    await pushMessage(env.LINE_CHANNEL_ACCESS_TOKEN, r.line_user_id, [
      textMsg(`⏰ 該記錄${label}囉！拍張照片傳給我吧 📸`),
    ]);
    await db.markReminderSent(env.DB, r.id, today);
  }
}

export default {
  fetch: app.fetch,
  scheduled,
};
