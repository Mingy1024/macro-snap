// Gemini 實作（直接打 REST API，Workers 原生、無需 SDK）。
// 免費方案：https://aistudio.google.com/ 取得 API Key。

import type { MealAnalysis } from "../types";
import type { AIProvider, ChatTurn } from "./provider";

const MODEL = "gemini-2.5-flash"; // 免費、支援影像；若不可用可改 "gemini-2.0-flash"

function endpoint(model: string, apiKey: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
}

// 把 ArrayBuffer 轉 base64（分塊避免大圖造成堆疊溢位）
function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// 餐點分析的回傳結構（Gemini 的 responseSchema，OpenAPI 子集）
const MEAL_SCHEMA = {
  type: "object",
  properties: {
    description: { type: "string" },
    calories: { type: "number" },
    protein_g: { type: "number" },
    carb_g: { type: "number" },
    fat_g: { type: "number" },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    notes: { type: "string" },
  },
  required: ["description", "calories", "protein_g", "carb_g", "fat_g", "confidence", "notes"],
};

const MEAL_PROMPT = `你是專業營養師。請分析這張餐點照片，估算整份餐點的營養素。
注意事項：
- 多為台灣外食，請依常見份量合理估計（無法精確秤重）。
- description 用繁體中文簡述食物內容與估計份量。
- calories 為大卡，protein_g/carb_g/fat_g 為克。
- confidence 反映你對估計的把握（份量越不確定越低）。
- notes 用繁體中文給一句簡短建議（例如蛋白質是否足夠、可否減少精緻澱粉）。`;

export class GeminiProvider implements AIProvider {
  constructor(private apiKey: string) {}

  async analyzeMeal(
    imageBytes: ArrayBuffer,
    mimeType: string,
    extraInstruction?: string,
  ): Promise<MealAnalysis> {
    const body = {
      contents: [
        {
          role: "user",
          parts: [
            { text: extraInstruction ? `${MEAL_PROMPT}\n使用者補充：${extraInstruction}` : MEAL_PROMPT },
            { inline_data: { mime_type: mimeType, data: arrayBufferToBase64(imageBytes) } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: MEAL_SCHEMA,
      },
    };

    const text = await this.callGemini(body);
    const parsed = JSON.parse(text) as MealAnalysis;
    return parsed;
  }

  async chat(history: ChatTurn[], systemPrompt: string): Promise<string> {
    const body = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: history.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    };
    return await this.callGemini(body);
  }

  private async callGemini(body: unknown): Promise<string> {
    const res = await fetch(endpoint(MODEL, this.apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`Gemini API 錯誤: ${res.status} ${await res.text()}`);
    }
    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("Gemini 回傳格式異常");
    return text;
  }
}
