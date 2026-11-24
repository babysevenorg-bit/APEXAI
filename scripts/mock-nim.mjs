import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_NIM_PORT ?? 4010);

const MODELS = [
  { id: "meta/llama-3.2-1b-instruct", object: "model", owned_by: "meta" },
  { id: "meta/llama-3.1-8b-instruct", object: "model", owned_by: "meta" },
  { id: "nvidia/nemotron-3.5-lightning-30b-a3b", object: "model", owned_by: "nvidia" },
  { id: "qwen/qwen2.5-coder-32b-instruct", object: "model", owned_by: "qwen" },
  { id: "nvidia/llama-3.3-nemotron-super-49b-v1", object: "model", owned_by: "nvidia" },
  { id: "nvidia/llama-3.1-nemoguard-8b-content-safety", object: "model", owned_by: "nvidia" },
  { id: "nvidia/embed-qa-4", object: "model", owned_by: "nvidia" }
];

const WEBSITE_SPEC = {
  name: "AI Coding School",
  kind: "website",
  summary: "A project-based school that teaches builders how to ship real software with AI-assisted workflows.",
  audience: "aspiring developers and indie founders",
  theme: { style: "modern", primary: "#6d5efc", accent: "#22c55e", font: "inter", radius: "lg" },
  pages: [
    {
      name: "Home",
      slug: "home",
      headline: "Learn to build real software with AI",
      sections: ["header", "hero", "features", "pricing", "testimonials", "faq", "cta", "footer"]
    }
  ],
  entities: [],
  features: [
    { name: "Project-first curriculum", description: "Every lesson ends with a shipped project." },
    { name: "AI pair programming", description: "Learn to direct models, review output, and fix real bugs." },
    { name: "Portfolio building", description: "Graduate with work you can show to employers or customers." }
  ]
};

const DASHBOARD_SPEC = {
  name: "Fleet Delivery Dashboard",
  kind: "dashboard",
  summary: "An internal operations dashboard for dispatchers managing drivers, vehicles, and delivery jobs.",
  audience: "delivery operations teams",
  theme: { style: "corporate", primary: "#2563eb", accent: "#f59e0b", font: "inter", radius: "md" },
  pages: [
    {
      name: "Overview",
      slug: "overview",
      headline: "Delivery operations at a glance",
      sections: ["header", "hero", "features", "footer"]
    }
  ],
  entities: [
    {
      name: "Driver",
      description: "A courier who can be assigned to delivery jobs.",
      fields: [
        { name: "name", type: "string", required: true },
        { name: "email", type: "email", required: true },
        { name: "phone", type: "string", required: false },
        { name: "active", type: "boolean", required: true }
      ]
    },
    {
      name: "Vehicle",
      description: "A van or truck available for deliveries.",
      fields: [
        { name: "label", type: "string", required: true },
        { name: "capacityKg", type: "number", required: true },
        { name: "lastService", type: "date", required: false }
      ]
    },
    {
      name: "Job",
      description: "A delivery that needs to be assigned and completed.",
      fields: [
        { name: "customer", type: "string", required: true },
        { name: "address", type: "text", required: true },
        { name: "dueAt", type: "date", required: true },
        { name: "completed", type: "boolean", required: true }
      ]
    }
  ],
  features: [
    { name: "Live job status", description: "See pending, active, and completed deliveries." },
    { name: "Fleet availability", description: "Track which drivers and vehicles are ready." }
  ]
};

const API_SPEC = {
  name: "Book Club API",
  kind: "api",
  summary: "A small FastAPI service for managing books, members, meetings, and reviews for a book club.",
  audience: "book club organizers",
  theme: { style: "minimal", primary: "#7c3aed", accent: "#10b981", font: "system", radius: "sm" },
  pages: [],
  entities: [
    {
      name: "Book",
      description: "A book selected by the club.",
      fields: [
        { name: "title", type: "string", required: true },
        { name: "author", type: "string", required: true },
        { name: "isbn", type: "string", required: false }
      ]
    },
    {
      name: "Member",
      description: "A person who belongs to the club.",
      fields: [
        { name: "name", type: "string", required: true },
        { name: "email", type: "email", required: true },
        { name: "joinedAt", type: "date", required: false }
      ]
    },
    {
      name: "Meeting",
      description: "A scheduled club discussion.",
      fields: [
        { name: "bookId", type: "uuid", required: true },
        { name: "startsAt", type: "date", required: true },
        { name: "location", type: "string", required: false }
      ]
    },
    {
      name: "Review",
      description: "A member's rating and notes for a book.",
      fields: [
        { name: "bookId", type: "uuid", required: true },
        { name: "memberId", type: "uuid", required: true },
        { name: "rating", type: "number", required: true },
        { name: "notes", type: "text", required: false }
      ]
    }
  ],
  features: [
    { name: "CRUD endpoints", description: "Create, list, fetch, and delete records for every entity." },
    { name: "Health check", description: "A simple /health endpoint for monitoring." }
  ]
};

function selectSpec(payload) {
  const messages = payload.messages ?? [];
  const userMessage = [...messages].reverse().find((message) => message.role === "user");
  const content = String(userMessage?.content ?? "");
  const ideaMatch = content.match(/user idea:\s*(.+)/i);
  const idea = (ideaMatch ? ideaMatch[1] : content).toLowerCase();

  if (idea.includes("dashboard") || idea.includes("drivers")) return DASHBOARD_SPEC;
  if (idea.includes("api") || idea.includes("fastapi") || idea.includes("book club")) return API_SPEC;
  return WEBSITE_SPEC;
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", `http://localhost:${PORT}`);

  response.setHeader("Content-Type", "application/json");

  if (url.pathname === "/v1/models") {
    response.end(JSON.stringify({ object: "list", data: MODELS }));
    return;
  }

  if (url.pathname === "/v1/chat/completions" && request.method === "POST") {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", () => {
      const payload = JSON.parse(body || "{}");
      const spec = selectSpec(payload);
      console.log("chat completion request", payload.model, "->", spec.kind);
      response.end(
        JSON.stringify({
          id: "mock-nim-response",
          model: payload.model,
          choices: [{ message: { role: "assistant", content: JSON.stringify(spec) } }],
          usage: { prompt_tokens: 420, completion_tokens: 280, total_tokens: 700 }
        })
      );
    });
    return;
  }

  response.statusCode = 404;
  response.end(JSON.stringify({ error: "Not found" }));
});

server.listen(PORT, () => {
  console.log(`Mock NVIDIA NIM API listening on http://localhost:${PORT}/v1`);
});
