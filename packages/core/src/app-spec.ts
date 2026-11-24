import { z } from "zod";

export const sectionKindSchema = z.enum([
  "hero",
  "features",
  "pricing",
  "testimonials",
  "faq",
  "gallery",
  "cta",
  "contact",
  "header",
  "footer"
]);

export const themeSchema = z.object({
  style: z.enum(["modern", "minimal", "bold", "playful", "corporate"]).default("modern"),
  primary: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#6d5efc"),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#22c55e"),
  font: z.enum(["inter", "system", "serif", "mono"]).default("inter"),
  radius: z.enum(["none", "sm", "md", "lg", "xl"]).default("lg")
});

export const pageSchema = z.object({
  name: z.string().min(1).max(80),
  slug: z.string().min(1).max(80),
  headline: z.string().min(1).max(160),
  sections: z.array(sectionKindSchema).min(1)
});

export const fieldTypeSchema = z.enum([
  "string",
  "number",
  "boolean",
  "date",
  "email",
  "uuid",
  "text"
]);

export const entityFieldSchema = z.object({
  name: z.string().min(1).max(60),
  type: fieldTypeSchema,
  required: z.boolean().default(true)
});

export const entitySchema = z.object({
  name: z.string().min(1).max(60),
  description: z.string().max(240).default(""),
  fields: z.array(entityFieldSchema).min(1).max(20)
});

export const featureSchema = z.object({
  name: z.string().min(1).max(80),
  description: z.string().max(240).default("")
});

export const appKindSchema = z.enum(["website", "dashboard", "api"]);

export const appSpecSchema = z
  .object({
    name: z.string().min(1).max(80),
    kind: appKindSchema,
    summary: z.string().min(10).max(600),
    audience: z.string().min(1).max(120).default("general users"),
    theme: themeSchema,
    pages: z.array(pageSchema).min(0).max(12).default([]),
    entities: z.array(entitySchema).min(0).max(12).default([]),
    features: z.array(featureSchema).min(0).max(16).default([])
  })
  .superRefine((spec, ctx) => {
    if (spec.kind !== "api" && spec.pages.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["pages"],
        message: "Website and dashboard apps need at least one page."
      });
    }
    if (spec.kind === "api" && spec.entities.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["entities"],
        message: "API apps need at least one entity."
      });
    }
  });

export type SectionKind = z.infer<typeof sectionKindSchema>;
export type Theme = z.infer<typeof themeSchema>;
export type Page = z.infer<typeof pageSchema>;
export type EntityField = z.infer<typeof entityFieldSchema>;
export type Entity = z.infer<typeof entitySchema>;
export type Feature = z.infer<typeof featureSchema>;
export type AppKind = z.infer<typeof appKindSchema>;
export type AppSpec = z.infer<typeof appSpecSchema>;
