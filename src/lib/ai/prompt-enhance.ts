import { getCachedEnhancement, setCachedEnhancement } from "@/lib/ai/prompt-cache";
import { isComplexPrompt, shouldSkipEnhancement } from "@/lib/ai/prompt-heuristics";
import { verifyIntent } from "@/lib/ai/prompt-intent";
import type { CharacterMotion } from "@/lib/ai/character-motion";
import type { CameraMotion } from "@/lib/ai/video-provider";
import {
  enrichVideoPromptLocal,
  needsVideoPromptEnrichment,
  VIDEO_ENHANCE_SYSTEM,
} from "@/lib/ai/video-prompt";
import { groqModel, groqReasoningFields } from "@/lib/ai/groq-model";

export type PromptSource =
  | "ollama"
  | "groq"
  | "gemini"
  | "passthrough"
  | "skip"
  | "cache"
  | "local";

export type EnhanceKind = "image" | "video";

const IMAGE_SYSTEM = `Rewrite into one vivid image prompt, max 40 words. Visual details only. No brands, trademarks, or meta text. Output only the prompt.`;

const VIDEO_SYSTEM = VIDEO_ENHANCE_SYSTEM;

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

function extractOllamaText(data: unknown): string {
  const root = data as {
    message?: { content?: string; thinking?: string };
    response?: string;
  };
  const content = root.message?.content?.trim();
  if (content) return content;
  if (root.response?.trim()) return root.response.trim();
  return "";
}

function ollamaReachable(): boolean {
  const host = process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
  if (process.env.NODE_ENV === "production") {
    return !/localhost|127\.0\.0\.1/.test(host);
  }
  return true;
}

function aiMockNoNetwork(): boolean {
  return process.env.AI_MOCK === "true" || process.env.NODE_ENV === "test";
}

async function ollamaEnhance(userPrompt: string, system: string): Promise<string> {
  if (aiMockNoNetwork() || !ollamaReachable()) throw new Error("ollama_skip");
  const host = process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
  const model = process.env.OLLAMA_MODEL ?? "llama3.2";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) headers.Authorization = `Bearer ${process.env.OLLAMA_API_KEY}`;
  const videoish = system === VIDEO_SYSTEM;
  const body: Record<string, unknown> = {
    model,
    stream: false,
    think: false,
    messages: [
      { role: "system", content: system },
      { role: "user", content: userPrompt },
    ],
    options: { num_predict: videoish ? 120 : 80, temperature: videoish ? 0.55 : 0.6 },
  };
  const res = await fetch(`${host.replace(/\/$/, "")}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`ollama ${res.status}`);
  const data = await res.json();
  const text = extractOllamaText(data);
  if (!text) throw new Error("ollama empty");
  return text.slice(0, 500);
}

async function groqEnhance(userPrompt: string, system: string): Promise<string> {
  if (aiMockNoNetwork()) throw new Error("groq_mock_skip");
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("no groq key");
  const model = groqModel();
  const visibleTokens = system === VIDEO_SYSTEM ? 110 : 64;
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.5,
      ...groqReasoningFields(model, visibleTokens),
    }),
  });
  if (!res.ok) throw new Error(`groq ${res.status}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("groq empty");
  return text.slice(0, 500);
}

async function geminiEnhance(userPrompt: string, system: string): Promise<string> {
  if (aiMockNoNetwork()) throw new Error("gemini_mock_skip");
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("no gemini key");
  const model = process.env.GEMINI_MODEL ?? "gemini-flash-latest";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${system}\n\nUser: ${userPrompt}` }] }],
      generationConfig: {
        maxOutputTokens: system === VIDEO_SYSTEM ? 110 : 64,
        temperature: 0.5,
      },
    }),
  });
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) throw new Error("gemini empty");
  return text.slice(0, 500);
}

/** Keep image vs video enhancements from colliding in the shared prompt cache. */
export function enhanceCacheStyle(
  style: string | undefined,
  kind: EnhanceKind,
  motion?: CameraMotion,
  characterMotion?: CharacterMotion,
): string {
  if (kind === "video") {
    return `video:${style ?? ""}:${motion ?? ""}:${characterMotion ?? ""}`;
  }
  return style ?? "";
}

export type EnhanceResult = {
  prompt: string;
  source: PromptSource;
  preserved?: string[];
  added?: string[];
  rejectedReason?: string;
};

export type EnhanceOptions = {
  style?: string;
  force?: boolean;
  kind?: EnhanceKind;
  /** Selected studio camera motion — local enrich uses this instead of inventing a push-in. */
  motion?: CameraMotion;
  /** Selected subject / character motion preset (idle / walk / emote). */
  characterMotion?: CharacterMotion;
};

export type EnhanceDeps = {
  ollama?: (p: string) => Promise<string>;
  groq?: (p: string) => Promise<string>;
  gemini?: (p: string) => Promise<string>;
  cacheGet?: typeof getCachedEnhancement;
  cacheSet?: typeof setCachedEnhancement;
};

export async function enhancePrompt(
  userPrompt: string,
  options?: EnhanceOptions,
  deps?: EnhanceDeps,
): Promise<EnhanceResult> {
  const trimmed = userPrompt.trim();
  const kind: EnhanceKind = options?.kind ?? "image";
  const motion = kind === "video" ? options?.motion : undefined;
  const characterMotion = kind === "video" ? options?.characterMotion : undefined;
  const style = enhanceCacheStyle(options?.style, kind, motion, characterMotion);
  const system = kind === "video" ? VIDEO_SYSTEM : IMAGE_SYSTEM;
  const enrichOpts = { motion, characterMotion };

  const cacheGet = deps?.cacheGet ?? getCachedEnhancement;
  const cacheSet = deps?.cacheSet ?? setCachedEnhancement;

  // Video: skip LLM only when the prompt already has motion/camera/lighting structure.
  // Image: keep the existing length/detail heuristic.
  if (!options?.force && shouldSkipEnhancement(trimmed)) {
    if (kind === "video" && (needsVideoPromptEnrichment(trimmed) || characterMotion)) {
      const prompt = enrichVideoPromptLocal(trimmed, enrichOpts);
      const intent = verifyIntent(trimmed, prompt);
      const result: EnhanceResult = {
        prompt,
        source: prompt === trimmed ? "skip" : "local",
        preserved: intent.preserved,
        added: intent.added,
      };
      await cacheSet(trimmed, style, result.prompt, result.source);
      return result;
    }
    if (kind === "video") {
      const intent = verifyIntent(trimmed, trimmed);
      return { prompt: trimmed, source: "skip", preserved: intent.preserved, added: intent.added };
    }
    return { prompt: trimmed, source: "skip" };
  }

  const cached = await cacheGet(trimmed, style);
  if (cached) {
    if (kind === "video") {
      const intent = verifyIntent(trimmed, cached.prompt);
      if (intent.ok) {
        return {
          ...cached,
          source: "cache",
          preserved: intent.preserved,
          added: intent.added,
        };
      }
    } else {
      return { ...cached, source: "cache" };
    }
  }

  const timeout = Number.parseInt(process.env.AI_ENHANCE_TIMEOUT_MS ?? "12000", 10);
  const ollamaFn = deps?.ollama ?? ((p: string) => ollamaEnhance(p, system));
  const groqFn = deps?.groq ?? ((p: string) => groqEnhance(p, system));
  const geminiFn = deps?.gemini ?? ((p: string) => geminiEnhance(p, system));
  const complex = isComplexPrompt(trimmed);

  let result: EnhanceResult | null = null;

  try {
    const prompt = await withTimeout(ollamaFn(trimmed), timeout);
    result = { prompt, source: "ollama" };
  } catch {
    /* next */
  }

  if (!result) {
    try {
      const prompt = await withTimeout(groqFn(trimmed), timeout);
      result = { prompt, source: "groq" };
    } catch {
      /* next */
    }
  }

  if (!result && complex) {
    try {
      const prompt = await withTimeout(geminiFn(trimmed), timeout);
      result = { prompt, source: "gemini" };
    } catch {
      /* passthrough */
    }
  }

  if (!result) {
    if (kind === "video" && (needsVideoPromptEnrichment(trimmed) || characterMotion)) {
      const prompt = enrichVideoPromptLocal(trimmed, enrichOpts);
      const intent = verifyIntent(trimmed, prompt);
      result = {
        prompt,
        source: "local",
        preserved: intent.preserved,
        added: intent.added,
      };
    } else if (kind === "video") {
      const intent = verifyIntent(trimmed, trimmed);
      result = {
        prompt: trimmed,
        source: "passthrough",
        preserved: intent.preserved,
        added: intent.added,
      };
    } else {
      result = { prompt: trimmed, source: "passthrough" };
    }
  } else if (kind === "video") {
    const initialIntent = verifyIntent(trimmed, result.prompt);
    if (!initialIntent.ok) {
      const fallbackPrompt = enrichVideoPromptLocal(trimmed, enrichOpts);
      const fallbackIntent = verifyIntent(trimmed, fallbackPrompt);
      const rejectedReason =
        initialIntent.missing.length > 0
          ? `Discarded rewrite missing: ${initialIntent.missing.join(", ")}`
          : "Discarded rewrite that altered original intent";
      result = {
        prompt: fallbackPrompt,
        source: "local",
        preserved: fallbackIntent.preserved,
        added: fallbackIntent.added,
        rejectedReason,
      };
    } else {
      const finalPrompt =
        needsVideoPromptEnrichment(result.prompt) || motion || characterMotion
          ? enrichVideoPromptLocal(result.prompt, enrichOpts)
          : result.prompt;
      const finalIntent = verifyIntent(trimmed, finalPrompt);
      result = {
        ...result,
        prompt: finalPrompt,
        preserved: finalIntent.preserved,
        added: finalIntent.added,
      };
    }
  }

  await cacheSet(trimmed, style, result.prompt, result.source);
  return result;
}

/** Same cascade as enhancePrompt, with a motion/camera-focused system prompt. */
export function enhanceVideoPrompt(
  userPrompt: string,
  options?: Omit<EnhanceOptions, "kind">,
  deps?: EnhanceDeps,
): Promise<EnhanceResult> {
  return enhancePrompt(userPrompt, { ...options, kind: "video" }, deps);
}

/** Gemini only when cheap tiers failed and prompt is complex, or explicit fallback. */
export function shouldUseGeminiFallback(complex: boolean, cheapFailed: boolean): boolean {
  return complex && cheapFailed;
}
