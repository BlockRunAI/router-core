<div align="center">

<img src="assets/banner.png" alt="router-core — the smart LLM router shared by ClawRouter, Franklin, @blockrun/llm, blockrun-llm, ClawRouter-Hermes and dsh-clawrouter" width="820">

<h1>The smart LLM router underneath every BlockRun product</h1>

<p>A smart LLM router that <strong>fails closed</strong>: every model that <em>cannot</em> serve the request
is gone before anything is ranked, the decision is computed locally in under a millisecond,<br>
and it arrives with the reason attached — no inference call, no network, no second opinion to wait for.<br><br>
ClawRouter, Franklin, Hermes and dsh-clawrouter look like four different products.<br>
They reach the same decision on the same request, because they all run this package.<br><br>
<strong>One engine. No inference call. Same answer everywhere.</strong><br><br>
<em>Local, deterministic, and product-neutral — no wallet, no gateway, no network on the hot path.</em></p>

<br>

<img src="https://img.shields.io/badge/🧠_Smart_LLM_Router-cc2028?style=for-the-badge" alt="Smart LLM router">&nbsp;
<img src="https://img.shields.io/badge/⚡_Sub--millisecond-yellow?style=for-the-badge" alt="Sub-millisecond">&nbsp;
<img src="https://img.shields.io/badge/🧭_Constraint--First-black?style=for-the-badge" alt="Constraint first">&nbsp;
<img src="https://img.shields.io/badge/🔒_Zero_Network_Calls-blue?style=for-the-badge" alt="Zero network calls">&nbsp;
<img src="https://img.shields.io/badge/🔁_Deterministic-success?style=for-the-badge" alt="Deterministic">&nbsp;
<img src="https://img.shields.io/badge/🎯_Automatic_Model_Selection-purple?style=for-the-badge" alt="Automatic model selection">

[![CI](https://img.shields.io/github/actions/workflow/status/BlockRunAI/router-core/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/BlockRunAI/router-core/actions)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://typescriptlang.org)
[![Node](https://img.shields.io/badge/Node-%E2%89%A520.19-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=flat-square)](LICENSE)
[![Router](https://img.shields.io/badge/Router_Core-V3.5-cc2028?style=flat-square)](#how-the-smart-llm-router-decides)

[Report](https://blockrun.ai/signal/router-v3-4-constraint-first-auto-routing) · [Live model health](https://blockrun.ai/observatory) · [Model pricing](https://blockrun.ai/models) · [BlockRun](https://blockrun.ai)

</div>

> **`@blockrun/router-core`** is a **smart LLM router** — an automatic model selector that decides which model should answer a request. It classifies the request across 15 local dimensions, removes every model that *cannot* satisfy the request contract, ranks only the survivors on task fit, cost, speed and reliability, and returns the winner plus an ordered fallback chain — in about 0.05 ms once warm ([measured](#quick-start)), with no inference call and no network access.
>
> It is deliberately product-neutral. There is no wallet, no gateway client, no proxy server, no agent loop, no payment handling, no telemetry transport, and no quality-benchmark runner in this repository. Those live in the products. This is the part they share.
>
> The claim here is **not** "this picks better models than you would." [Our own benchmark declines to make that claim](#the-benchmark) — the interval on the quality gain crosses zero, and it says so. The claim is narrower and checkable: the pick never violates the request contract, it costs nothing to compute, it is identical every time across six packages and two languages, and it comes with the reason attached.

---

## Why this repository exists

A smart LLM router is only worth having if every product asks it the same question. Routing logic that lives inside a product gets shaped by that product. Four different products with four copies of "pick a model" is four different answers to the same question, four sets of stale model tables, and four places to fix a routing bug.

So the engine was extracted. Every product that routes a request now routes it here, and a fix lands once.

The **constraint-first** ordering is the design commitment worth naming: hard requirements decide *who may compete*, scoring decides *who wins*. A model that cannot call tools, cannot read an image, or cannot hold the conversation is dropped **before** anything is scored — because being cheap or fast never compensates for failing the contract.

---

## What is left when routing itself is free

Model selection is being commoditized — several gateways now route at no markup, and "we will pick a good model for you" is on its way to table stakes. That is fine. It was never the durable part.

Four properties are, and each one is a design constraint in this repository rather than a slogan:

| Property | What it rules out | Where it is enforced |
|---|---|---|
| **Fails closed** | A cheap model winning a request it cannot physically serve — no tools, no vision, no context room | Hard filters run *before* scoring; the only fail-open is a request no listed model can serve at all, and it is visible in the decision ([stage 2](#2--apply-hard-eligibility)) |
| **No inference on the hot path** | Paying a model, a vendor or a round trip to decide which model to pay | Deterministic feature extraction only: ~0.05 ms warm, $0.00, zero network calls |
| **One decision everywhere** | Six products quietly disagreeing about the same request | Single engine, plus a line-by-line Python port held to cross-language parity |
| **Auditable by construction** | "The router picked it" as the whole explanation | `tier`, `taskType`, `confidence`, per-candidate `candidateScores` and a `reasoning` string on every decision, and an 88-request snapshot that fails CI when any of them move |

A routing service that is free but opaque, remote and non-reproducible is not the same product as this one, and the difference shows up on the day a request fails rather than on the pricing page.

---

## Who runs this engine

The banner above is the shape of it; the mechanism differs per package, and that difference is what decides how an upgrade propagates.

| Product | How it reaches Router Core | Where to look |
|---|---|---|
| [**ClawRouter**](https://github.com/BlockRunAI/ClawRouter) | Direct dependency. `src/router/index.ts` is a single `export * from "@blockrun/router-core"` — the product keeps its public router surface, the logic is all here. | `@blockrun/clawrouter` |
| [**Franklin**](https://github.com/BlockRunAI/Franklin) | Direct dependency. Imports `route()` and `DEFAULT_ROUTING_CONFIG`, then layers its own learned Elo weights on top of the shared decision. | `@blockrun/franklin` |
| [**blockrun-llm-ts**](https://github.com/BlockRunAI/blockrun-llm-ts) | Direct dependency. `src/router-adapter.ts` wires this engine to `smartChat()` and the `blockrun/auto` · `blockrun/eco` · `blockrun/premium` aliases. | `@blockrun/llm` |
| [**blockrun-llm**](https://github.com/BlockRunAI/blockrun-llm) | **Line-by-line Python port** under `blockrun_llm/router_core/`, pinned to an upstream commit of this repo. A `_js.py` shim reproduces JavaScript `toFixed`, `Date.parse` and ASCII regex semantics so an identical request routes identically in both languages. | `blockrun-llm` (PyPI) |
| [**ClawRouter-Hermes**](https://github.com/BlockRunAI/ClawRouter-Hermes) | Indirect. The plugin supervises a local `@blockrun/clawrouter` proxy, so every Hermes request is routed by this engine one process away. | `hermes-plugin-clawrouter` |
| [**dsh-clawrouter**](https://github.com/BlockRunAI/dsh-clawrouter) | Indirect. Built on `@blockrun/llm`, which carries Router Core with it. | `dsh-clawrouter` (npm) |

> The Go SDK ([blockrun-llm-go](https://github.com/BlockRunAI/blockrun-llm-go)) implements the same four-tier profile contract independently. It is **not** a port of this package, and its decisions are not guaranteed to match.

---

## Install

This package is **not published to npm**. Consumers install it straight from a commit tarball, which pins the routing engine to an exact, auditable revision:

```jsonc
// package.json
{
  "dependencies": {
    "@blockrun/router-core": "https://codeload.github.com/BlockRunAI/router-core/tar.gz/<commit-sha>"
  }
}
```

A tarball install runs no build step, so `dist/` is **committed to this repository** and CI fails the build when it drifts from source. Upgrading a consumer means bumping one SHA — and because the SHA is in the lockfile, a routing change can never arrive unnoticed.

Node ≥ 20.19. Zero runtime dependencies.

---

## Quick start

```ts
import { DEFAULT_ROUTING_CONFIG, route } from "@blockrun/router-core";

const decision = route(prompt, systemPrompt, maxOutputTokens, {
  config: DEFAULT_ROUTING_CONFIG,
  modelPricing,          // Map<modelId, { inputPrice, outputPrice }> per 1M tokens
  hasTools: true,        // tools are attached to this request
  requiresTools: true,   // ...and this turn actually has to use them
});

decision.model;       // the model that should serve the request
decision.candidates;  // ordered fallback chain — walk it on a 5xx or timeout
decision.reasoning;   // human-readable explanation of the pick
```

Real output from the bundled defaults (`node` on the committed `dist/`):

```jsonc
// route("What is the capital of France?", undefined, 256, { ... })
{
  "model": "google/gemini-3.5-flash-lite",
  "tier": "SIMPLE",
  "taskType": "chat",
  "profile": "auto",
  "confidence": 0.77,
  "candidates": ["google/gemini-3.5-flash-lite", "google/gemini-3-flash-preview", "deepseek/deepseek-chat", "…"],
  "reasoning": "score=-0.10 | short (8 tokens), simple (what is, capital of) | v3 task=chat agentRisk=standard … candidates=8"
}

// route("Prove that the sum of two odd integers is even, step by step.", undefined, 4096, { ... })
{
  "model": "google/gemini-3.6-flash",
  "tier": "REASONING",
  "taskType": "reasoning",
  "confidence": 0.97,
  "candidates": ["google/gemini-3.6-flash", "deepseek/deepseek-v4-pro", "deepseek/deepseek-reasoner", "…"]
}

// route("Cancel order B-42 and book the 9am flight to SFO.", undefined, 256, { ..., hasTools: true, requiresTools: true })
{
  "model": "anthropic/claude-sonnet-5",
  "tier": "SIMPLE",
  "taskType": "tool_agent",
  "profile": "agentic",
  "candidates": ["anthropic/claude-sonnet-5", "openai/gpt-4o-mini", "openai/gpt-5.6-luna", "…"],
  "reasoning": "score=-0.08 | short (13 tokens) | agentic (tools) | v3 task=tool_agent agentRisk=standard … candidates=29"
}
```

**Measured cost of a decision**: `node scripts/bench-route.mjs` on the committed `dist/`, Node 22.14.0, Apple M3 (8 cores), macOS, 2026-12-07. The corpus is the 88 requests the decision snapshot pins, with prompts up to 56 KB.

| Regime | Per decision |
|---|---|
| Warm (17,600 timed after 5,000 untimed) | mean **0.049 ms**, p50 0.043 ms, p99 0.14 ms |
| Warm, one 389 KB prompt | mean 0.15 ms, p99 0.24 ms |
| First pass over the corpus in a fresh process | mean 0.65 ms |
| First decision in a process (once) | ~37 ms, mostly compiling and caching the keyword matchers |

Feature extraction stops at a fixed scan limit (`promptTruncationChars`), so a 389 KB prompt costs about three times a typical one, not a hundred. Three consecutive runs agreed to within about 3%. The machine was shared with other work at the time (load average about 19), so a quiet machine may be a little faster. No process leaves the machine.

---

## How the smart LLM router decides

Four stages, all local, all deterministic for identical inputs, config, model metadata and time.

### 1 · Read deterministic request signals

A 15-dimension weighted scorer maps the request onto a capability tier, and a task classifier labels the *shape* of the work.

```
tokenCount · codePresence · reasoningMarkers · technicalTerms · creativeMarkers
simpleIndicators · multiStepPatterns · questionComplexity · imperativeVerbs
constraintCount · outputFormat · referenceComplexity · negationComplexity
domainSpecificity · agenticTask
```

Alongside the tier, the router derives task shape and risk from the prompt, the visible tool names and tool count, requested output size, and language: `chat`, `extraction`, `code_edit`, `code_agent`, `tool_agent`, `tool_agent_parallel`, `debug`, `reasoning`, `reasoning_mcq`, `reasoning_math`, `long_context`, `vision`.

This is not an LLM classifier on the hot path. Every feature is local, bounded, testable, and available *before* inference.

### 2 · Apply hard eligibility

Candidates that cannot satisfy the request are removed before anything is scored:

- no tool-calling support for a tool-required request
- no vision support for image input
- insufficient context window for the conversation
- insufficient max-output capacity for the requested length
- incompatible structured-output path
- reported dead by the host (`unavailableModels`)

**Capability errors never enter the preference stage.** This is what "constraint-first" means, and it is why the router fails closed rather than optimistically cheap.

Two deliberate edges, so they are not mistaken for bugs:

- **Absence from the catalog listing is not a filter.** The gateway keeps serving hidden and aliased ids, so a configured model that is missing from `GET /api/v1/models` stays routable; only an explicit `available: false` row or a host-observed failure removes it. A model with no capability entry passes eligibility, and a model with no price ranks as the most expensive candidate rather than being dropped.
- **When nothing survives, nothing is invented.** If every candidate fails a hard filter, the configured chain still competes (scored as incapable) instead of returning an empty decision; if every rung of a tier is in `unavailableModels`, the tier keeps its original chain so the outage stays visible to the host that reported it. In both cases the host sees a model it knows is wrong and can stop, rather than a substitute it never configured.

### 3 · Rank the survivors

Six bounded factors, per profile. Auto's defaults:

| Component | Auto weight | Role |
|---|---:|---|
| Task quality | 0.47 | Prefer models validated for the detected work |
| Capability | 0.20 | Preserve the request contract after hard filtering |
| Estimated cost | 0.18 | Reward efficient qualified candidates |
| Speed | 0.07 | Improve ordinary interactive latency |
| Reliability | 0.03 | Prefer stable candidates |
| Curated order | 0.05 | Retain a small, explainable prior |

Eco raises the cost weight; Premium raises quality and reliability. High-stakes and latency-sensitive requests shift the balance **without** changing eligibility. An `affinityFloorGap` stops a candidate materially below the best task affinity from winning on price alone.

### 4 · Keep the recovery path

Everything that survived filtering stays, in rank order, as `decision.candidates`. Hosts walk that chain on a timeout or 5xx. The winner is chosen once — there is no mid-task model drift and no auxiliary routing request.

### Tiers and profiles

Four capability tiers — `SIMPLE`, `MEDIUM`, `COMPLEX`, `REASONING` — crossed with four routing profiles:

| Profile | Intent |
|---|---|
| `eco` | Cheapest capable model; the first stop is the free tier, so simple requests can cost $0.00 |
| `auto` | Default. Best balance of cost and quality |
| `premium` | Quality-critical work |
| `agentic` | Auto-selected when the turn actually needs tools; prefers models that keep going instead of stopping to ask |

Every decision is explainable: `tier`, `taskType`, `confidence`, ranked `candidates`, per-candidate `candidateScores` (quality / cost / speed / reliability) and a `reasoning` string.

---

## The benchmark

Two independent evidence streams feed this repository, and they answer different questions. Neither is here to argue that this router picks better models — read them as the measurements that keep the four properties above honest.

### Does the routing policy pick better? — the agent checkpoint

Routing quality is measured on **full agent sessions**, not prompt labels, because the only question that matters is whether the selected model *completes the task*. Three public benchmark families, run through one host framework with their own validators:

| Source family | Share of strict cohort | What it measures |
|---|---:|---|
| [τ-bench](https://github.com/sierra-research/tau-bench) family | 55% | Stateful tool use under domain policies |
| [BrowseComp](https://openai.com/index/browsecomp/) | 25% | Multi-hop web research ending in an exact answer |
| [Terminal-Bench](https://www.tbench.ai/benchmarks) | 20% | End-to-end terminal and repository work |

Three arms per task triple — previous rules router, this constraint-first router, and fixed flagship — sharing a frozen model catalog, pricing snapshot, tool surface and scorer.

**Three-arm agent checkpoint** — experiment `EVO-B5E8-3ARM-300-001`, 100 valid task triples, closed 2026-08-05 by ledger entry `EVO-B5E8-3ARM-BROWSE-V24-001-001`. This is **not** the V3.4 release result; that one is [below](#the-v34-release-gate--a-fixture-corpus). Verified task success was **49%** for the previous rules router, **57%** for this router (+8 points) and **67%** for the fixed flagship. Normalized cost per *successful* task fell **6.4%** ($0.1406 → $0.1315). Against pinning the flagship on every task, the router used **8.9%** of the normalized token cost while giving up 10 points of success.

And the limits, because a benchmark that only publishes wins is not evidence: the paired 95% interval on the quality gain (103 old/new pairs) is **−1.9 to +15.5 points** and crosses zero; the router is *not* statistically proven better across the production distribution; it trails the flagship by 10 points (95% interval −19 to −1); p95 session latency regressed from 464 s to 706 s. The run did not pass its release gates, and its scorecard records `releaseEligible: false`. Its task pool included held-out tasks, so it cannot be reproduced from the public corpus.

📄 **Full method, figures and the four failure classes: [A Constraint-First Model Router for AI Agents](https://blockrun.ai/signal/router-v3-4-constraint-first-auto-routing)** — the report's URL says v3-4, but every number in it is from this three-arm checkpoint.

### The V3.4 release gate — a fixture corpus

V3.4 was released on a different and smaller experiment (2026-07-22, artifact `benchmark-router-v3.4-locale-guard-2026-07-22`): a 62-task fixture corpus spanning structured output, code, reasoning, long context, risk, international, tool-agent and vision tasks, run three times in randomized order for 186 paired outcomes against the previous policy.

| Metric | Point | 95% bootstrap interval | Gate |
|---|---:|---:|---|
| Task success difference | +3.23 points | +0.54 to +6.45 | pass |
| Estimated decision-cost ratio | 59.84% | 53.74% to 66.46% | favorable |
| p95 latency ratio | 0.965x | 0.879x to 1.000x | pass |

It is a fixture-corpus result, not a universal production claim.

### Reproducing a result

Neither run above can be rerun from this repository, which has no quality-benchmark runner. The public, reproducible benchmark is **[RouterBench](https://github.com/BlockRunAI/RouterBench)** (Agent-text v3 corpus): pinned public tasks, adapters, validators and scoring code, with cost per successful task as the headline metric. Its public results start with the first measured run on that corpus, and each will carry its run id.

### How fast and reliable is each model? — the live performance run

`model-profiles.generated.json` carries speed and reliability observations refreshed from BlockRun's gateway benchmark and published live at **[blockrun.ai/observatory](https://blockrun.ai/observatory)**:

```jsonc
"google/gemini-3.5-flash": {
  "measuredAt": "2026-08-29T16:51:33Z",
  "latencyMs": 5320.6,
  "p95LatencyMs": 5429.8,
  "outputTokensPerSecond": 226.21,
  "errorRate": 0,
  "samples": 3
}
```

Two rules govern this file, and both are load-bearing:

1. **These are weak priors, never task-quality labels.** They inform the `speed` and `reliability` terms only. A model is not "better" because it is fast.
2. **Historical numbers are never presented as a current provider SLA.** Hosts are expected to inject fresher observations (see below); the committed snapshot exists so the engine is safe and useful when a catalog is temporarily unavailable.

The repository ships 87 live performance profiles (three samples per model), 9 auditable historical seeds, 99 function-calling probe results, and a built-in snapshot of the 91 text models in the public catalog (2026-12-13 sync). Eleven newly listed models passed a real structured tool-call probe and are admitted as availability fallbacks for tool-required turns. DeepSeek V4 Flash Vision Experimental did not return a valid tool call and remains fail-closed. GPT-6.1 Sol and DeepSeek V4.1 Flash also passed a structured tool-call probe in the subsequent capability refresh. Gemini 4 Carbon, added 2026-11-11 ahead of its gateway listing, returned its own next tool call through a two-round tool history on both the streaming and non-streaming gateway paths, so it is admitted as a tool fallback too. Kimi K3.1 Pro, which replaced Kimi K3 in every chain and affinity band on 2026-11-23, passed the live profile probe (three completions, no errors, a well-formed tool call); its reasoningMath affinity is measured on K3.1 Pro (paired against K3 on 50 MGSM rows on 2026-11-23: 41/50 vs 44/50 at a 512-token budget, every gap a truncation, 46/50 each when the truncated rows were rerun at 2,048 tokens), and it moves from 0.9 to 0.88. Its other affinity values are still carried over from K3, not measured on K3.1 Pro. On 2026-11-24 Gemini 3.6 Flash replaced Gemini 3.5 Flash, and GPT-5.4 Mini replaced o4-mini, in every chain and affinity band, when the gateways began redirecting the retired ids to them; 3.6 Flash's affinity values are carried over from 3.5 Flash (which Google had been answering with 3.6 since October), not measured on 3.6. On 2026-12-01 Gemini 3.5 Flash-Lite replaces Gemini 2.5 Flash, and Gemini 3.8 Flash replaces Gemini 2.5 Pro, the same way; 3.5 Flash-Lite's extraction and chat affinity is carried over from 2.5 Flash. On 2026-12-11, when OpenAI shuts down o3, GPT-5 Mini and GPT-5 Nano, GPT-5.4 Mini replaces o3 (whose two rungs sat directly behind it and are dropped) and GPT-5.6 Luna replaces GPT-5 Mini, including as the agentic MEDIUM primary; Luna's terminal, tool-agent and web-research affinity is carried over from GPT-5 Mini, a reasoning model, not measured on Luna, which runs without reasoning. On 2026-11-27 a generation refresh moved every fallback rung, and every primary without calibration behind it, to the same family's newer model at the same or a lower price: Opus 5.5 replaces Opus 5, 4.8 and 4.7 (Opus 5 stays as the in-family hot swap), Sonnet 5.5 replaces Sonnet 4.6, Grok 4.7 replaces Grok 4.5, GPT-6.2 Sol replaces GPT-5.5 and GPT-5.4, and GPT-6 Luna replaces GPT-5.4 Nano. Opus 5.5 also replaces Claude Fable 5 as the premium COMPLEX primary; Fable 5.2 is served on Base only, so no chain names it. None of these ids is retired at the gateway. The hand-set priors that named them (Sonnet 4.6's reasoning, code-edit, vision and extraction values, GLM 5.2's, and Grok 4.5's reasoning value) are carried to the successor, not measured; the measured values (BFCL parallel, GPQA, MGSM, BrowseComp, tau2, Terminal-Bench) stay with the model that was measured, and the primaries those measurements back (Sonnet 5, GPT-4o Mini, Gemini 3.1 Pro) do not move. A paired calibration the same day tested both measured primaries against their same-price-or-cheaper successors on the same pinned rows. Sonnet 5.5 beat Sonnet 5 on GPQA Diamond (28/60 vs 19/60 at 512 tokens, discordant 12 vs 3), tied it on MGSM (45/50 vs 46/50) and BFCL (48/60 vs 46/60), and was not worse on a reduced 12-task tau2 slice (9/9 vs 7/9 on the 9 tasks both finished); it now carries those measured values, but Sonnet 5 stays primary because its Terminal-Bench and BrowseComp evidence could not be rerun. GPT-6 Luna, the only cheaper tool-verified OpenAI chat model, was worse than GPT-4o Mini on BFCL (41/60 vs 49/60; parallel rows 18/30 vs 26/30) and ahead on the tau2 slice (6/8 vs 4/8), so GPT-4o Mini stays the agentic SIMPLE primary. The same day's probe gave GPT-6.2 Sol and Astra, Gemini 4 Argon, Hydrogen, Neon and Carbon, Claude Fable 5.2, GPT-5.6 Luna Pro, Nemotron 3.5 Bolt and Laguna XS 2.1 a well-formed tool call; the paid ones that every host can reach join the verified tool fallbacks, where GPT-6.2 Sol and Astra replace GPT-6 Sol, GPT-6.1 Sol and GPT-6 Astra. A funded re-probe on 2026-11-28 gave Mistral Large 4, Qwen 3.8 Max, Hunyuan 4 Preview and the newly listed GPT-6.1 Terra a well-formed tool call, and Qwen 3.8 Flash, which returned an invalid tool call on 2026-10-03, returned a well-formed one twice; all five can now serve tool-required turns, but none sits in a chain or the verified tool fallbacks. Laguna S 2.1 answered 500 after payment twice on Base, so it stays fail-closed. GPT-6.3 Astra, listed 2026-12-11, took GPT-6.2 Astra's rung in the verified tool fallbacks on a hand-written capability override; the funded gateway probe on 2026-12-13 returned three completions with no errors and a well-formed tool call, so the override is gone and its tool support now rests on a probe row like every other model's. A model with no probe evidence can serve plain chat but never a tool-required turn.

Passing the function-call probe does **not** promote a model to primary. New tool-capable models are appended after the configured and trajectory-benchmarked candidate chains with neutral task affinity; they can recover an unavailable route immediately (cheapest first outside Premium), while primary promotion still requires an end-to-end agent evaluation.

---

## One catalog for chat, image, video and music

`parseModelCatalog()` normalizes the same public gateway catalog for every
consumer. A new model ID is discovered from its categories and valid prices;
there is no model-ID allowlist or product-specific picker order in Core.
GPT-6.1 Sol, image generators, video generators and music generators all appear
in one result, grouped by `chat`, `image`, `video` and `music`.

```ts
import {
  parseModelCatalog, toRoutingCatalog, route, DEFAULT_ROUTING_CONFIG,
} from "@blockrun/router-core";

// The host selects the gateway (Base or Solana), performs I/O and keeps its
// last successful catalog on refresh errors. Core never fetches or caches it.
const response = await fetch("https://blockrun.ai/api/v1/models");
if (!response.ok) throw new Error(`Catalog unavailable: ${response.status}`);
const catalog = parseModelCatalog(await response.json());

catalog.chat;   // GPT-6.2 Sol and the other currently available chat models
catalog.image; // GPT Image, Nano Banana, Grok Imagine, CogView, Seedream, ...
catalog.video; // Seedance, Grok Imagine Video, Sora (where available), ...
catalog.music; // MiniMax Music and subsequent music listings

// Optional adapter: only chat entries enter the LLM router.
const routing = toRoutingCatalog(catalog);
const decision = route(prompt, undefined, 4096, { config: DEFAULT_ROUTING_CONFIG, ...routing });
// route() keeps a tier's configured chain when every rung is unavailable.
// Hidden IDs absent from the listing are still served, so check only the
// gateway's explicit unavailable list, not catalog.chat membership.
if (catalog.unavailable.includes(decision.model)) {
  throw new Error("Every configured model for this request is unavailable");
}
```

- `models` is the deduplicated full list; the four category arrays preserve
  gateway order. A model can belong to more than one category. Products own
  display names, grouping, preferred order and default selections.
- Hidden/unavailable entries and rows with invalid per-kind prices are omitted.
  IDs explicitly marked `available: false` are listed in `catalog.unavailable`
  (the gateway substitutes another model for them rather than returning 4xx).
  Speech and sound-effect rows are outside the four kinds and omitted.
  Last duplicate wins, including a final retirement. Malformed envelopes throw;
  an explicit `data: []` produces an empty catalog. Hosts decide how to handle
  an empty or stale response and keep Base/Solana caches separate.
- Prices retain gateway units (chat per 1M tokens; media per image/second/track).
  The parser carries base prices and known cache, surcharge and duration fields;
  it is not a billing quote engine or a media parameter schema. It does not add
  margins, infer image sizes, or assume reference-image support.
- The routing adapter uses live context/output limits and vision categories.
  Tool support comes from the bundled verified table or explicit host evidence
  via `verifiedCapabilities`; a newly listed model is not automatically declared
  tool-capable; host evidence is merged over the bundled table per ID. Missing
  capacities fall back to verified limits, then zero.
- `unavailableModels` contains only explicitly unavailable IDs. A configured ID
  that is merely absent from `/v1/models` stays routable: the gateway serves
  hidden IDs, so listing absence is never treated as an outage.
- Discovering a model makes it available to a picker. It does not promote it to
  an Auto primary or add media generation to the LLM router. Existing routing
  chains, scoring and decision snapshots are unchanged.

---

## Feeding the router live data

The engine never makes a network call. Everything current is **injected** by the host, which keeps routing on the hot path while still tracking a catalog that moves faster than this package releases.

```ts
const decision = route(prompt, systemPrompt, maxOutputTokens, {
  config: DEFAULT_ROUTING_CONFIG,
  modelPricing,          // required — current prices from your catalog
  modelCapabilities,     // optional — overrides the built-in 97-model snapshot
  modelPerformance,      // optional — fresh speed/reliability, e.g. the Observatory feed
  routingProfile: "auto",
  hasTools, toolCount, toolNames, requiresTools,
  hasVision,
  requiresStructuredOutput,
  unavailableModels,     // optional — models the host observed dead at the gateway (400/410)
  now,                   // optional — override time for promotion-window tests
});
```

Wiring the live health feed to `modelPerformance` is the intended production setup:

```ts
import { LIVE_MODEL_PROFILES } from "@blockrun/router-core";

// The same feed the Observatory renders: per-model p50/p95/p99, uptime and
// error rate over a 24h window.
const { timestamp, models } = await fetch("https://blockrun.ai/api/v1/health/models").then((r) =>
  r.json(),
);

const modelPerformance = Object.fromEntries(
  models
    // `synthetic: true` means "no real traffic, showing a default" — those rows
    // carry zero latency and would poison the speed term. Skip them entirely
    // and let the committed prior stand in.
    .filter((m) => !m.synthetic && m.callCount24h > 0)
    .map((m) => [
      m.model,
      {
        measuredAt: timestamp,
        latencyMs: m.latency.avg,
        p95LatencyMs: m.latency.p95,
        // This feed measures latency, not throughput. `outputTokensPerSecond`
        // is required and feeds half the speed term, so carry the committed
        // prior forward rather than sending a 0 that reads as "slowest model".
        outputTokensPerSecond: LIVE_MODEL_PROFILES[m.model]?.outputTokensPerSecond ?? 100,
        errorRate: m.errorRate24h,
        samples: m.callCount24h,
      },
    ]),
);
```

Freshness is priced in: observations decay on a **30-day half-life** and are down-weighted below ten samples, so three quick probes can nudge a ranking but cannot overturn a curated order on a transient provider tail.

Omitted entries fall back to a weak historical prior rather than disqualifying a model — the router degrades, it does not fail.

---

## API

| Export | Purpose |
|---|---|
| `route(prompt, systemPrompt, maxOutputTokens, options)` | The entry point. Returns a `RoutingDecision`. |
| `parseModelCatalog(payload)` | Pure normalization of the public chat/image/video/music catalog. |
| `toRoutingCatalog(catalog, options?)` | Chat-only pricing/capability/availability adapter for `route()`. |
| `MODEL_KINDS` | The four supported catalog kinds. |
| `DEFAULT_ROUTING_CONFIG` | Router Core V3.5 config: tiers, profiles, weights, promotions. |
| `DEFAULT_MODEL_CAPABILITIES` | Built-in capability snapshot (context, max output, tools, vision). |
| `LIVE_MODEL_PROFILES` / `HISTORICAL_MODEL_PROFILES` | Performance priors. |
| `PortfolioStrategy` / `RulesStrategy` | V3 portfolio scorer and the stable V2 rules selector. |
| `getStrategy` / `registerStrategy` | Swap in your own `RouterStrategy`. |
| `classifyByRules` | Tier classification on its own. |
| `inferToolRequirement` | Whether a turn actually needs the attached tools. |
| `getFallbackChain` / `getFallbackChainFiltered` | Ordered recovery chains. |
| `applyUnavailableModels` | Drop host-declared-dead models from a tier map, promoting surviving rungs. |
| `filterByToolCalling` / `filterByVision` / `filterByExcludeList` / `filterCandidatesByCapacity` | The hard filters, individually. |
| `calculateModelCost` | Cost estimate for a model and token count. |

### Escape hatches

- **One-line rollback.** `config.strategy = "rules"` reverts to the V2 tier selector without a code change.
- **Shadow evaluation.** `config.shadow = { strategy: "rules", sampleRate: 0.1 }` tells the host to recompute a comparison decision locally (`getStrategy(config.shadow.strategy).route(...)`) without changing the model that serves the request. Core's `route()` does not read this field; the sampling and the emission belong to the host. The host emits decision metadata only — it never persists prompt content and never makes a second call.
- **Promotions.** Time-windowed `tierOverrides` that apply themselves inside their date range and are ignored outside it, so a launch promo needs no release.
- **Dead-rung kill-switch.** `options.unavailableModels` hard-removes models the host has observed dead at the gateway (a 400/404/410 on a direct call, a provider EOL) from every chain before selection — never restored by an eligibility fail-open. Effective on the next request, no core release or consumer repin required; the committed chains then catch up in their own time.
- **Custom strategies.** Implement `RouterStrategy`, `registerStrategy(yours)`, point `config.strategy` at it.

---

## Development

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm test            # vitest — 213 tests across 12 files
npm run build       # tsup → dist/
npm run check       # all three, and what CI runs

# Catalog refresh (needs network; the probe needs a funded Base wallet)
npm i --no-save @blockrun/llm
BLOCKRUN_WALLET_KEY=0x… npm run probe:profiles   # → src/model-profiles.generated.json + scripts/probe-tools.json
npm run sync:capabilities                        # → src/model-capabilities.ts from GET /api/v1/models
UPDATE_DECISION_SNAPSHOT=1 npm test              # then review the snapshot diff
```

These two scripts update the committed capability and performance snapshots. Runtime catalogs enter through the pure `parseModelCatalog` API described above. `probe:profiles` pays for real, uncached completions (three samples plus one function-calling request per model, ≈$1 for the whole catalog) and writes the speed/reliability priors; `sync:capabilities` rebuilds the built-in capability snapshot from the public model list, taking `supportsTools` **only** from that probe. Hidden gateway ids are never written — the router should only name a model a user can see on [blockrun.ai/models](https://blockrun.ai/models).

Three rules keep consumers safe:

1. **`dist/` is committed and must match source.** Tarball installs run no build step, so a source edit without a rebuild would silently ship a stale artifact to every pinned consumer. CI runs `git diff --exit-code -- dist`.
2. **Routing changes need test coverage.** The decision path is the product for six downstream packages; `portfolio.test.ts`, `selector.test.ts`, `strategy.test.ts`, `tool-intent.test.ts` and `hardening.test.ts` (malformed-input and multilingual regressions) are the contract. Sources and tests live under `src/`, and tests are typechecked with the library.
3. **Refactors must not move a decision.** `decisions.snapshot.test.ts` routes a frozen 88-request corpus (22 prompts × 4 profiles, mixed tool/vision/structured-output shapes) and compares full decisions byte-for-byte against `decisions.snapshot.json`. A behavior-preserving change leaves it green untouched; a deliberate routing change regenerates it with `UPDATE_DECISION_SNAPSHOT=1 npm test`, and the fixture diff in review shows exactly which requests moved.

When the routing logic changes, the [Python port](https://github.com/BlockRunAI/blockrun-llm) has to follow — it is pinned to an upstream commit and its tests assert cross-language parity.

---

## From the BlockRun ecosystem

<table>
<tr>
<td width="50%">

### 🧭 router-core

**The smart LLM router underneath all of it**

You're here. Classify, filter, rank — locally, deterministically, in under a millisecond.

`"@blockrun/router-core": "https://codeload.github.com/BlockRunAI/router-core/tar.gz/<sha>"`

</td>
<td width="50%">

### 🦞 [ClawRouter](https://github.com/BlockRunAI/ClawRouter)

**The LLM router built for autonomous agents**

Wallet signatures instead of API keys, USDC per request instead of credit cards. This engine, wrapped in a proxy an agent can actually use.

`curl -fsSL https://blockrun.ai/ClawRouter-update | bash`

</td>
</tr>
<tr>
<td width="50%">

### 💵 [Franklin](https://github.com/BlockRunAI/Franklin)

**The AI agent with a wallet**

Spends USDC autonomously to get real work done. Routes with this engine, then personalizes with learned Elo weights.

`npm install -g @blockrun/franklin`

</td>
<td width="50%">

### 📦 [SDKs](https://github.com/BlockRunAI/blockrun-llm-ts)

**TypeScript · Python**

`smartChat()` / `smart_chat()` — one-line routed chat. The Python SDK carries a line-by-line port of this engine.

`npm install @blockrun/llm` · `pip install blockrun-llm`

</td>
</tr>
<tr>
<td width="50%">

### 🏛️ [ClawRouter-Hermes](https://github.com/BlockRunAI/ClawRouter-Hermes)

**ClawRouter for NousResearch Hermes**

Supervises the ClawRouter proxy for `hermes-agent`, with native Hermes ergonomics.

`pip install hermes-plugin-clawrouter`

</td>
<td width="50%">

### 🛡️ [dsh-clawrouter](https://github.com/BlockRunAI/dsh-clawrouter)

**A second brain for DeepSeek Harness**

A stronger model reviews the dangerous command before it runs. Built on the TypeScript SDK.

`dsh plugin --profile web add dsh-clawrouter`

</td>
</tr>
</table>

---

## More resources

| Resource | What it covers |
|---|---|
| [Constraint-first router report](https://blockrun.ai/signal/router-v3-4-constraint-first-auto-routing) | The three-arm agent checkpoint (`EVO-B5E8-3ARM-300-001`): method, figures, statistics and limits. Not the V3.4 release result |
| [RouterBench](https://github.com/BlockRunAI/RouterBench) | The public, reproducible router benchmark: cost per successful task on pinned agent tasks |
| [Observatory](https://blockrun.ai/observatory) | Live model latency, p95, uptime and error rate |
| [Model pricing](https://blockrun.ai/models) | Current catalog and prices |
| [Routing profiles](https://github.com/BlockRunAI/ClawRouter/blob/main/docs/routing-profiles.md) | Eco / Auto / Premium in product terms |
| [Smart LLM router: the 15-dimension classifier](https://github.com/BlockRunAI/ClawRouter/blob/main/docs/smart-llm-router-14-dimension-classifier.md) | How the scorer reads a request |
| [BlockRun docs](https://blockrun.ai/docs) | Gateway, payments, everything else |

---

## FAQ

**Routing is going free. Why does this still matter?**
Because the price of the decision was never the hard part. What is hard is a decision that cannot violate the request contract, costs nothing to compute, reproduces exactly, and can be read back afterwards. See [what is left when routing itself is free](#what-is-left-when-routing-itself-is-free).

**What makes it a *smart* LLM router?**
It chooses the model per request instead of pinning one. Every turn is classified across 15 local dimensions, every model that cannot satisfy the request contract is removed, and the survivors are ranked on task fit, cost, speed and reliability. "Smart" here means *automatic model selection with an auditable reason* — not a second LLM guessing on the hot path.

**Smart routing without a second model call — how?**
The classifier is deterministic feature extraction, not inference. That is what keeps a warm smart routing decision at ~0.05 ms and $0.00, so routing is never the expensive part of the request.

**Can I use this without BlockRun?**
Yes. It is MIT-licensed and has no BlockRun dependency — you supply `modelPricing` and, optionally, `modelCapabilities`. The default config happens to be tuned against BlockRun's catalog; replace it and the engine routes across yours.

**Does it call an LLM to decide?**
No. There is no classifier model, no network access, and no I/O on the decision path. A warm decision costs ~0.05 ms; the first one in a process costs ~37 ms while it compiles its keyword matchers ([measured](#quick-start)).

**Is it deterministic?**
Yes, for identical inputs, configuration, model metadata and time. `options.now` exists so time-windowed promotions are testable.

**Why isn't it on npm?**
Commit-tarball installs pin the routing engine to an exact revision in the consumer's lockfile. Six packages depend on this decision path; a routing change should never arrive as a silent patch bump.

**Why is `dist/` in the repository?**
Because a tarball install runs no build step. CI verifies it matches source on every push.

---

<div align="center">

**MIT licensed** · Built by [BlockRun](https://blockrun.ai)

[Telegram](https://t.me/blockrunAI) · [Issues](https://github.com/BlockRunAI/router-core/issues) · [blockrun.ai](https://blockrun.ai)

</div>
