# NVIDIA NIM adaptation

NVIDIA's hosted API catalog is OpenAI-compatible:

- Base URL: `https://integrate.api.nvidia.com/v1`
- Models: `GET /v1/models`
- Chat: `POST /v1/chat/completions`
- Auth: `Authorization: Bearer <key>`

Users can paste a key from build.nvidia.com or supply a self-hosted NIM base URL. The same client works for both.

## Automatic capability inference

The catalog contains many non-chat models: guardrails, PII detectors, embeddings, rerankers, speech, and translation. Those are filtered out of app-generation routing.

For remaining models:

- Parameter sizes are parsed from IDs such as `8b`, `30b`, `70b`.
- Names like `nano`, `mini`, `flash` bias toward small.
- `coder`, `code`, and `usdcode` bias toward code tasks.
- `reasoning`, `thinking`, and `qwq` bias toward planning.
- `vl` and `vision` enable vision routing.

This is a heuristic. Catalog membership alone is not proof that a model accepts chat requests: several listed models return `404 Function not found` or time out for a given account.

## Live verification

Apex probes the catalog with `scripts/probe-nim-models.mjs` and keeps a verified allowlist in `KNOWN_NVIDIA_CHAT_MODELS`. When Apex runs on the shared free key, only verified chat models are routed. `NVIDIA_CHAT_MODELS` can override the allowlist.

Role preferences for the free key are pinned in `APEX_FREE_ROLE_MODELS` after live testing:

- classifier/summarizer → `nvidia/nemotron-3.5-bolt-e4b`
- planner → `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`
- coder/repair → `nvidia/nemotron-3.5-lightning-30b-a3b`

## Small-model strategy

- Strict, short system prompts with the exact JSON shape and enum values included inline.
- Compact JSON schemas validated after generation.
- JSON mode only on first attempt, with fallback when unsupported.
- Schema errors become repair instructions.
- Deterministic blueprints do the actual file generation.
