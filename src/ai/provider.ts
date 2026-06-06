// AI 供應商抽象介面。
// 目前實作為 Gemini（見 gemini.ts）；日後要換 Claude / 本地模型，
// 只要再寫一個實作這個介面的類別、在 index.ts 換掉 new GeminiProvider 即可，
// 其餘程式都不用動。

import type { MealAnalysis } from "../types";

export interface ChatTurn {
  role: "user" | "model";
  text: string;
}

export interface AIProvider {
  // 分析一張餐點照片，回傳結構化營養素
  analyzeMeal(
    imageBytes: ArrayBuffer,
    mimeType: string,
    extraInstruction?: string,
  ): Promise<MealAnalysis>;

  // 自由問答（單輪或多輪）
  chat(history: ChatTurn[], systemPrompt: string): Promise<string>;
}
