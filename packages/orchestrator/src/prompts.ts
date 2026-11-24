import type { ModelProfile } from "@apex/core";

const SPEC_SHAPE = `Return JSON with exactly these keys and value shapes:
{
  "name": string,
  "kind": "website" | "dashboard" | "api",
  "summary": string,
  "audience": string,
  "theme": {
    "style": "modern" | "minimal" | "bold" | "playful" | "corporate",
    "primary": "#RRGGBB",
    "accent": "#RRGGBB",
    "font": "inter" | "system" | "serif" | "mono",
    "radius": "none" | "sm" | "md" | "lg" | "xl"
  },
  "pages": [
    {
      "name": string,
      "slug": string,
      "headline": string,
      "sections": Array<"hero" | "features" | "pricing" | "testimonials" | "faq" | "gallery" | "cta" | "contact" | "header" | "footer">
    }
  ],
  "entities": [
    {
      "name": string,
      "description": string,
      "fields": Array<{
        "name": string,
        "type": "string" | "number" | "boolean" | "date" | "email" | "uuid" | "text",
        "required": boolean
      }>
    }
  ],
  "features": Array<{ "name": string, "description": string }>
}`;

const BASE_SYSTEM = [
  "You are the specification stage of an AI app builder.",
  "Convert the user's idea into a precise typed application specification.",
  "Choose exactly one kind: website, dashboard, or api.",
  "Use only short slugs without spaces for page slugs.",
  "For websites, include 1-6 pages with 1-6 sections each.",
  "For dashboards, include entities that represent the data being managed.",
  "For APIs, include entities with realistic fields.",
  SPEC_SHAPE,
  "HARD RULES: 'kind' not 'productType'. Page 'sections' must be an array of strings from the enum above, never objects.",
  "Website and dashboard need at least one page. API needs at least one entity.",
  "Do not include code, markdown, explanations, or extra keys."
].join("\n");

const STRICT_SYSTEM = [
  BASE_SYSTEM,
  "Return a single minified JSON object.",
  "Every color must be a 6-digit hex string beginning with #.",
  "If information is missing, invent sensible defaults instead of asking questions."
].join("\n");

const RICH_SYSTEM = [
  BASE_SYSTEM,
  "Prefer a focused MVP over an overly large product.",
  "Make the design style and content specific to the user's audience.",
  "Return only schema-valid JSON."
].join("\n");

export function specSystemPrompt(model: ModelProfile): string {
  return model.tier === "small" || model.tier === "unknown" ? STRICT_SYSTEM : RICH_SYSTEM;
}

export function specUserPrompt(prompt: string, model: ModelProfile): string {
  return [
    `User idea: ${prompt}`,
    "",
    model.tier === "small"
      ? "Keep every string short. Use at most 2 pages and 4 sections per page."
      : "Create a complete but compact MVP specification.",
    "Copy the exact key names from the system shape above.",
    "Generate the JSON now."
  ].join("\n");
}
