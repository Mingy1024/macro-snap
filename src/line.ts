// LINE Messaging API 串接（全部用 fetch + Web Crypto，Workers 原生，不需 Node SDK）

export type LineMessage = { type: "text"; text: string };

export function textMsg(text: string): LineMessage {
  return { type: "text", text };
}

// 驗證 LINE webhook 的 x-line-signature（HMAC-SHA256 → base64）
export async function verifyLineSignature(
  channelSecret: string,
  body: string,
  signature: string | null,
): Promise<boolean> {
  if (!signature) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(channelSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return timingSafeEqual(expected, signature);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// 回覆訊息（使用 replyToken，免費且不計入推播額度）
export async function replyMessage(
  accessToken: string,
  replyToken: string,
  messages: LineMessage[],
): Promise<void> {
  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ replyToken, messages }),
  });
  if (!res.ok) {
    console.error("LINE reply 失敗:", res.status, await res.text());
  }
}

// 主動推播（用於定時提醒，會計入免費推播額度）
export async function pushMessage(
  accessToken: string,
  to: string,
  messages: LineMessage[],
): Promise<void> {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ to, messages }),
  });
  if (!res.ok) {
    console.error("LINE push 失敗:", res.status, await res.text());
  }
}

// 取得使用者上傳的圖片內容（二進位）
export async function getMessageContent(
  accessToken: string,
  messageId: string,
): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  const res = await fetch(
    `https://api-data.line.me/v2/bot/message/${messageId}/content`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) {
    throw new Error(`取得圖片失敗: ${res.status} ${await res.text()}`);
  }
  const contentType = res.headers.get("content-type") ?? "image/jpeg";
  const bytes = await res.arrayBuffer();
  return { bytes, contentType };
}
