import type { ChatRequest, ChatResponse, ModelProfile } from "@apex/core";
import { z } from "zod";
import type { NvidiaClient } from "./nvidia-client";

export class AdaptiveJsonError extends Error {
  readonly attempts: number;
  readonly lastContent?: string;

  constructor(message: string, attempts: number, lastContent?: string) {
    super(message);
    this.name = "AdaptiveJsonError";
    this.attempts = attempts;
    this.lastContent = lastContent;
  }
}

export function extractJson(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = Math.min(...[...cleaned.matchAll(/[{[]/g)].map((match) => match.index ?? Infinity));
    const end = Math.max(...[...cleaned.matchAll(/[}\]]/g)].map((match) => match.index ?? -1));
    if (!Number.isFinite(start) || end < start) {
      throw new AdaptiveJsonError("No JSON object or array found in model response.", 1, text);
    }
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

export interface GenerateJsonOptions<T> {
  client: NvidiaClient;
  model: ModelProfile;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  system: string;
  prompt: string;
  temperature?: number;
  maxAttempts?: number;
  maxTokens?: number;
}

export async function generateJson<T>(options: GenerateJsonOptions<T>): Promise<T> {
  const { client, model, schema, system, temperature = 0.15, maxAttempts = 3 } = options;
  let workingPrompt = options.prompt;
  let lastContent = "";

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const useJsonMode = model.capabilities.jsonMode && attempt === 1;
    const request: ChatRequest = {
      model: model.id,
      messages: [
        { role: "system", content: system },
        { role: "user", content: workingPrompt }
      ],
      temperature: attempt > 1 ? 0 : temperature,
      maxTokens: options.maxTokens ?? 4096,
      ...(useJsonMode ? { responseFormat: { type: "json_object" as const } } : {})
    };

    let response: ChatResponse;
    try {
      response = await client.chat(request);
    } catch (error) {
      if (useJsonMode && error instanceof Error && /400|422|unsupported/i.test(error.message)) {
        continue;
      }
      throw error;
    }

    lastContent = response.content;
    try {
      const parsed = schema.safeParse(extractJson(response.content));
      if (parsed.success) return parsed.data;
      workingPrompt = `${options.prompt}\n\nYour previous output did not match the schema. Errors:\n${JSON.stringify(
        parsed.error.issues.slice(0, 8),
        null,
        2
      )}\n\nReturn corrected JSON only.`;
    } catch (error) {
      workingPrompt = `${options.prompt}\n\nYour previous output was not valid JSON. Error: ${
        error instanceof Error ? error.message : String(error)
      }\n\nReturn JSON only, with no markdown.`;
    }
  }

  throw new AdaptiveJsonError(
    `Model ${model.id} could not produce schema-valid JSON after ${maxAttempts} attempts.`,
    maxAttempts,
    lastContent
  );
}
