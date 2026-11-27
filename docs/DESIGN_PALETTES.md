# Apex design palette catalog

Apex ships a curated palette catalog in `vendor/bolt/app/types/designPaletteCatalog.ts`. The catalog is local text, so it works offline and before the first model call. Every starter loads the same 11 semantic slots:

`primary`, `secondary`, `accent`, `background`, `surface`, `text`, `textSecondary`, `border`, `success`, `warning`, `error`.

The catalog currently contains 35 palettes across these families:

- Apex Nebula, Apex Daylight, Cyber Neon, Editorial Warm
- GitHub Primer
- shadcn/ui (Zinc, Slate, Stone)
- Radix Colors
- Tailwind CSS
- Geist / Vercel, Linear-inspired, Stripe-inspired, and tweakcn-inspired Apex adaptations
- Material 3
- Ant Design
- Mantine
- Chakra UI
- daisyUI
- HeroUI
- Fluent 2
- Carbon

## Why these sources

The catalog favors design systems whose color tokens are published in active GitHub repositories, because those palettes are already used in production apps and have clear licenses. Linear has no verified open-source token repository, and Vercel publishes Geist colors only in documentation, so those entries—plus Stripe and tweakcn—are explicitly marked as Apex adaptations. No third-party token repository or license is claimed for those adapted values. Geist fonts are OFL-1.1, but that license covers the font files, not the adapted palette values here.

| Family | Primary source | License |
| --- | --- | --- |
| GitHub Primer | [primer/primitives](https://github.com/primer/primitives) | MIT |
| shadcn/ui | [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | MIT |
| Radix Colors | [radix-ui/colors](https://github.com/radix-ui/colors) | MIT |
| Tailwind CSS | [tailwindlabs/tailwindcss](https://github.com/tailwindlabs/tailwindcss) | MIT |
| Geist / Vercel | [Geist colors documentation](https://vercel.com/geist/colors) | Apex adaptation |
| Material 3 | [material-foundation/material-color-utilities](https://github.com/material-foundation/material-color-utilities) | Apache-2.0 |
| Ant Design | [ant-design/ant-design](https://github.com/ant-design/ant-design) | MIT |
| Mantine | [mantinedev/mantine](https://github.com/mantinedev/mantine) | MIT |
| Chakra UI | [chakra-ui/chakra-ui](https://github.com/chakra-ui/chakra-ui) | MIT |
| daisyUI | [saadeghi/daisyui](https://github.com/saadeghi/daisyui) | MIT |
| HeroUI | [heroui-inc/heroui](https://github.com/heroui-inc/heroui) | MIT |
| Fluent 2 | [microsoft/fluentui](https://github.com/microsoft/fluentui) | MIT |
| Carbon | [carbon-design-system/carbon](https://github.com/carbon-design-system/carbon) | Apache-2.0 |
| tweakcn-inspired | [jnsahaj/tweakcn](https://github.com/jnsahaj/tweakcn) | Apache-2.0 / Apex adaptation |

Hex values are factual color coordinates rather than protected creative expression, but Apex still carries each source and license into the scheme metadata. When the assistant uses a curated palette, it is instructed to include a short attribution comment in the generated design tokens.

## User flow

1. Open the palette button in the chat composer.
2. **Palettes** — search by name, family, source, or mode and apply any curated preset.
3. **Ask me** — answer four short design questions. Apex maps them to a curated palette, finish, and typography style. This is the design pop-up questionnaire; it works without waiting for the model.
4. **Colors / Typography / Features** — fine-tune the final scheme.

When a new visual web app is requested and no palette has been chosen, the build prompt also asks the assistant to include design-direction questions in the existing `apex_ask_question` popup. The exact palette values for the offered choices are embedded in the system prompt so the generated CSS uses the selected tokens verbatim.

## Tests

`app/types/designPalettes.spec.ts` enforces unique IDs, complete valid hex roles, readable text contrast, source attribution, prompt catalog coverage, and all guided-question combinations.
