import { GROQ_DEFAULT_PLAN_MODEL } from "@/lib/ai/director/providers";

/**
 * Single source of truth for the cheap-tier Groq model, shared by prompt-enhance
 * and quick-suggest. Defaults to the same model the video planner already uses
 * (director/providers.ts), so a Groq retirement is one env var away from fixed
 * instead of a multi-file patch.
 */
export function groqModel(): string {
  return process.env.GROQ_MODEL || GROQ_DEFAULT_PLAN_MODEL;
}

/**
 * gpt-oss models spend tokens on hidden reasoning before the visible answer, and
 * those reasoning tokens count against max_tokens — a tiny budget tuned for a
 * classic chat model comes back empty on a reasoning model. Give reasoning
 * models low effort and extra headroom; leave non-reasoning models untouched.
 */
export function groqReasoningFields(model: string, visibleTokens: number) {
  const isReasoning = model.startsWith("openai/gpt-oss");
  return {
    max_tokens: isReasoning ? visibleTokens + 300 : visibleTokens,
    ...(isReasoning ? { reasoning_effort: "low" as const } : {}),
  };
}
