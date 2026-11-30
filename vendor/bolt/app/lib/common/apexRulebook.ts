/*
 * Apex-owned Design + Engineering Rulebook.
 *
 * The format follows the public DESIGN.md convention, but every rule and token
 * below is Apex-authored. Nothing is fetched at runtime and no third-party
 * brand spec, source file, or asset is copied. Bundling it here keeps the
 * main generator, native project tools, and optional local agents aligned
 * without adding network calls or host permissions.
 */

export type ApexRulebookMode = 'generation' | 'project-tools' | 'local-file-only' | 'local-apex-tools' | 'compact';

/** Plain-text DESIGN.md seeded into every Apex starter project. */
export const APEX_DESIGN_MD = `# DESIGN.md — Apex Design Contract

Apex-authored. The section format follows the public DESIGN.md convention; all rules and values here are Apex-owned. No third-party brand spec or asset is copied.

## 1. Direction

Write one specific sentence before writing UI. "Modern clean dashboard" is not a direction; "calm editorial analytics with a warm paper base and one signal-orange accent" is. Commit to that direction for the whole build.

If the user supplied a design scheme, copy its exact values into the tokens below first. Otherwise use the defaults here and adapt them to the product.

## 2. Tokens

Define tokens once and reference them everywhere. No magic hex values, spacing numbers, or radii scattered through components.

### Color
- background: #080B1A
- surface: rgba(255,255,255,0.07)
- surfaceStrong: rgba(255,255,255,0.12)
- border: rgba(255,255,255,0.14)
- text: #F8FAFF
- muted: #A9B6D8
- accent: #9B7BFF
- success: #4ADE80
- danger: #FB7185

Use three to five semantic roles in any one view, one accent, and at least 4.5:1 contrast for body text. Derive hover and disabled states from the same tokens.

### Typography
- family: system UI stack, or one explicit web-safe pairing
- scale: 12 / 14 / 16 / 20 / 28 / 40
- weights: 400 / 500 / 600 / 700 only
- line height: 1.4 body, 1.15 headings

### Space and shape
- base grid: 4px; use 8 / 12 / 16 / 24 / 32 / 48
- radius: 4 / 8 / 12 / 16; one dominant radius per product
- border: 1px hairline; elevation levels: 0 / 1 / 2 only

### Motion
- micro: 120ms; transition: 220ms; easing: ease-out
- animate only state changes that help the user
- always provide a reduced-motion fallback

## 3. Anti-slop checklist

Never ship these defaults:
- default purple-blue gradient with decorative blobs
- equal-width three-card grids with identical icons and lorem ipsum
- emoji as the icon system
- glass blur applied to every surface
- oversized rounded corners on everything
- hero + feature cards + CTA with no real product content
- infinite animation with no informational purpose

Instead: real content, clear hierarchy, one focal point, deliberate asymmetry where useful, generous whitespace, and explicit loading, empty, error, and success states.

## 4. Accessibility

Accessibility is part of design, not a follow-up: 4.5:1 body contrast, 44x44pt touch targets, visible focus rings, keyboard paths, labels, alt text, and reduced-motion support.

## 5. Expo Go compatibility

For Expo Go targets, use managed Expo packages and React Native primitives only. No custom native modules, no dev-build-only libraries, no config plugins that require a development build.
`;

const RULEBOOK = `<apex_rulebook>
Apex Design + Engineering Rulebook — authoritative for every Apex build.

Design
- Create or preserve DESIGN.md at the project root and follow it before writing UI. If the user supplied a design scheme, write its exact values into DESIGN.md tokens first.
- Tokens before pixels: define color, type scale, spacing, radii, elevation, and motion once, then reference them everywhere. No magic values.
- Choose one specific visual direction and commit to it. Avoid generic AI slop: default purple-blue gradients, identical three-card grids, emoji icons, random glass blur, decorative blobs, oversized radii, lorem ipsum, and endless motion.
- Use real content, strong hierarchy, one focal accent, generous whitespace, and explicit loading, empty, error, and success states.
- Accessibility is design: 4.5:1 body contrast, 44x44pt touch targets, visible focus, keyboard operation, labels, and a reduced-motion fallback.
- Expo Go targets use managed Expo and React Native primitives only; no custom native modules or dev-build-only packages.

Engineering
- Preserve the selected stack and versions. Prefer small, complete modules over large tangled files. No placeholder TODOs in shipped code.
- Data safety: additive migrations only. No DROP, no data-destroying DELETE or UPDATE, no destructive rewrites. Use IF EXISTS / IF NOT EXISTS, enable RLS, scope policies to the user, index queried columns, and keep seed data separate.
- Validate input at the boundary and never trust client data. Prefer idempotent writes backed by constraints or unique keys.
- Secrets belong in environment variables only. Never put them in source, chat text, tool arguments, or project snapshots.
- Run focused checks for critical paths and report actual results. Never claim success from intent.
- Keep scope honest. Do not add auth, billing, databases, or animation merely to make a demo look complete.
- Local agents use only the tools Apex granted: no host shell, no secret requests, no edits outside the visible project. Every change stays reviewable in Apex.
</apex_rulebook>`;

const COMPACT_RULEBOOK = `<apex_rulebook>
Apex rules: DESIGN.md at the project root is authoritative; tokens before pixels; one specific visual direction. No purple-blue gradients, identical card grids, emoji icons, random blur, blobs, lorem ipsum, or pointless motion. Keep 4.5:1 contrast, 44x44pt targets, focus states, and Expo Go primitives only. Data changes must be additive and RLS-safe, with no destructive SQL. Validate input, never expose secrets, run checks before claiming success, and keep scope honest. Use only Apex-granted tools.
</apex_rulebook>`;

const MODE_ADDENDA: Record<ApexRulebookMode, string> = {
  generation: 'Write DESIGN.md as a plain-text file in the same artifact before generating UI files.',
  'project-tools':
    'Read DESIGN.md with project_read_file before UI edits and update it with project_write_file when tokens change.',
  'local-file-only':
    'DESIGN.md is part of the Apex file view when present. Update it with your file-editing tool before changing UI.',
  'local-apex-tools':
    'Use project_read_file to inspect DESIGN.md and project_write_file to update it. Only Apex tool changes are part of the project.',
  compact: 'Apply these rules without narrating them.',
};

/**
 * Shared rulebook text for the generator, native project tools, and local
 * agents. `compact` keeps small-model prompts short without dropping rules.
 */
export function apexRulebookPrompt(mode: ApexRulebookMode = 'generation'): string {
  const body = mode === 'compact' ? COMPACT_RULEBOOK : RULEBOOK;
  return `${body}\n${MODE_ADDENDA[mode]}`;
}
