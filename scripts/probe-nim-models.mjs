const baseUrl = (process.env.NVIDIA_BASE_URL ?? "https://integrate.api.nvidia.com/v1").replace(/\/+$/, "");
const apiKey = process.env.NVIDIA_API_KEY;
const timeoutMs = Number(process.env.PROBE_TIMEOUT_MS ?? 15000);

if (!apiKey) {
  console.error("NVIDIA_API_KEY is required");
  process.exit(1);
}

const EXCLUDE = /(embed|embedding|guard|safety|pii|detector|clip|retriever|rerank|translat|moderation)/i;

const catalog = await fetch(`${baseUrl}/models`, {
  headers: { Authorization: `Bearer ${apiKey}` }
}).then((response) => response.json());

const candidates = (catalog.data ?? [])
  .map((model) => model.id)
  .filter((id) => !EXCLUDE.test(id));

const results = [];

for (const id of candidates) {
  const started = Date.now();
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: id,
        messages: [{ role: "user", content: "Reply with exactly: OK" }],
        max_tokens: 16,
        temperature: 0
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });

    const raw = await response.text();
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }

    const message = parsed?.choices?.[0]?.message ?? {};
    const hasContent = typeof message.content === "string" && message.content.trim().length > 0;
    const hasReasoning = typeof message.reasoning_content === "string" && message.reasoning_content.length > 0;

    results.push({
      id,
      status: response.status,
      chatOk: response.ok && (hasContent || hasReasoning),
      hasContent,
      hasReasoning,
      finishReason: parsed?.choices?.[0]?.finish_reason ?? null,
      error: parsed?.error ?? (response.ok ? null : raw.slice(0, 120)),
      ms: Date.now() - started
    });
  } catch (error) {
    results.push({
      id,
      status: 0,
      chatOk: false,
      hasContent: false,
      hasReasoning: false,
      finishReason: null,
      error: error instanceof Error ? error.message.slice(0, 120) : String(error),
      ms: Date.now() - started
    });
  }
}

console.log(
  JSON.stringify(
    {
      totalModels: catalog.data?.length ?? 0,
      probed: results.length,
      chatOk: results.filter((result) => result.chatOk).map((result) => result.id),
      failed: results.filter((result) => !result.chatOk),
      results
    },
    null,
    2
  )
);
