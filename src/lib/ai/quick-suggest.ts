import { groqModel, groqReasoningFields } from "@/lib/ai/groq-model";

const TIMEOUT = 8000;

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

function ollamaReachable(): boolean {
  const host = process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
  if (process.env.NODE_ENV === "production") {
    return !/localhost|127\.0\.0\.1/.test(host);
  }
  return true;
}

async function ollamaComplete(system: string, user: string): Promise<string> {
  if (!ollamaReachable()) throw new Error("ollama_skip");
  const host = process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
  const model = process.env.OLLAMA_MODEL ?? "llama3.2";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) headers.Authorization = `Bearer ${process.env.OLLAMA_API_KEY}`;
  const res = await fetch(`${host.replace(/\/$/, "")}/api/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      stream: false,
      think: false,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      options: { num_predict: 48, temperature: 0.4 },
    }),
  });
  if (!res.ok) throw new Error("ollama");
  const data = await res.json();
  const text = data.message?.content?.trim();
  if (!text) throw new Error("empty");
  return text;
}

async function groqComplete(system: string, user: string): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("no groq");
  const model = groqModel();
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      temperature: 0.4,
      ...groqReasoningFields(model, 48),
    }),
  });
  if (!res.ok) throw new Error("groq");
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("empty");
  return text;
}

async function geminiComplete(system: string, user: string): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("no gemini");
  const model = process.env.GEMINI_MODEL ?? "gemini-flash-latest";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${system}\n\nUser: ${user}` }] }],
      generationConfig: {
        maxOutputTokens: 48,
        temperature: 0.4,
      },
    }),
  });
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) throw new Error("empty");
  return text;
}

async function cheapComplete(system: string, user: string): Promise<string> {
  try {
    return await withTimeout(ollamaComplete(system, user), TIMEOUT);
  } catch {
    try {
      return await withTimeout(groqComplete(system, user), TIMEOUT);
    } catch {
      return withTimeout(geminiComplete(system, user), TIMEOUT);
    }
  }
}

export async function suggestCaption(context: string): Promise<string> {
  try {
    return (await cheapComplete("One short caption under 12 words. Output only caption.", context)).slice(0, 200);
  } catch {
    return context.slice(0, 80);
  }
}

export async function suggestAltText(context: string): Promise<string> {
  try {
    return (await cheapComplete("Concise alt text under 16 words. Output only alt text.", context)).slice(0, 200);
  } catch {
    return context.slice(0, 80);
  }
}

export async function suggestTags(context: string): Promise<string[]> {
  try {
    const raw = await cheapComplete(
      "3-5 comma-separated lowercase tags. Output only tags.",
      context,
    );
    return raw
      .split(/[,#]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 5);
  } catch {
    return [];
  }
}

/** Alt text and tags from the picture itself. Throws when no vision model answers. */
export async function describeImage(image: Buffer, type: "alt" | "tags"): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("no gemini");
  const model = process.env.GEMINI_MODEL ?? "gemini-flash-latest";
  const prompt =
    type === "alt"
      ? "Concise alt text for this image, under 16 words. Output only the alt text."
      : "3-5 comma-separated lowercase tags for this image. Output only the tags.";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: image.toString("base64") } }, { text: prompt }] }],
      generationConfig: { maxOutputTokens: 1024, temperature: 0.4 },
    }),
  });
  if (!res.ok) throw new Error(`gemini ${res.status}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) throw new Error("empty");
  return text;
}
