#!/usr/bin/env node
// Measures what one routing decision costs, against the committed dist/.
//
//   node scripts/bench-route.mjs           # cold runs in fresh processes, then warm
//   node scripts/bench-route.mjs --json    # same, machine-readable
//
// The corpus is the one the decision snapshot pins (src/decisions.snapshot.test.ts):
// 22 prompts x 4 profiles, rotated across plain, tool-required, vision,
// structured-output and many-tools shapes, so every number here is over the
// same 88 requests CI already holds fixed. Pricing is synthetic, derived from
// the model name exactly as the snapshot does; it changes which model wins,
// not how long it takes to decide.
//
// Three regimes, because they differ by several times and a single number
// hides which one it describes:
//   cold   — the first pass over the corpus in a fresh process (module already
//            loaded, but V8 has not compiled the decision path yet). Repeated
//            in COLD_RUNS separate child processes.
//   warm   — after WARMUP_DECISIONS untimed decisions; mean and percentiles
//            over WARM_PASSES timed passes of the corpus.
//   large  — a ~400 KB prompt, warm. Feature extraction is bounded by
//            promptTruncationChars, so this should not scale with length.
//
// Local CPU only: no network, no model call, nothing leaves the machine.

import { spawnSync } from "node:child_process";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { DEFAULT_MODEL_CAPABILITIES, DEFAULT_ROUTING_CONFIG, route } from "../dist/index.js";

const COLD_RUNS = 10;
const WARMUP_DECISIONS = 5_000;
const WARM_PASSES = 200;
const LARGE_ITERATIONS = 2_000;

function nameHash(model) {
  let hash = 0;
  for (let i = 0; i < model.length; i++) hash = (hash * 31 + model.charCodeAt(i)) >>> 0;
  return hash;
}
const PRICING = new Map(
  Object.keys(DEFAULT_MODEL_CAPABILITIES).map((model) => [
    model,
    {
      inputPrice: 0.1 + (nameHash(model) % 7) * 0.7,
      outputPrice: 0.4 + (nameHash(model) % 5) * 2.1,
    },
  ]),
);
PRICING.set("anthropic/claude-opus-4.7", { inputPrice: 5, outputPrice: 25 });
const NOW = new Date("2026-08-20T00:00:00Z");

const PROMPTS = [
  "What is the capital of France?",
  "hi",
  "Explain the difference between TCP and UDP in one paragraph.",
  "Write a Python function that checks if a string is a valid IPv4 address. Include edge cases.",
  "Prove that the sum of two odd integers is even, step by step.",
  "Refactor this React component to use hooks:\n```jsx\nclass Foo extends React.Component { render() { return <div/> } }\n```",
  "Cancel order B-42 and book the 9am flight to SFO.",
  "What's the weather in Tokyo, Paris, and New York?",
  "帮我总结这篇文章的要点，不超过三句话。",
  "设计一个分布式限流器，要求支持滑动窗口和多机房容灾，并给出伪代码。",
  "debug: TypeError: Cannot read properties of undefined (reading 'map') at UserList.render",
  "Summarize the following contract clause and list any obligations: " + "lorem ipsum ".repeat(400),
  "Which of the following is NOT a prime? (a) 17 (b) 21 (c) 23 (d) 29. Answer with the letter only.",
  "Solve for x: 3x^2 - 12x + 9 = 0. Show your work.",
  "Extract all email addresses and phone numbers from this text as JSON: contact bob@x.com or 555-1234",
  "rm -rf the old build directory, then rerun the release pipeline and paste the log tail",
  "Investigate why the checkout page p95 regressed after Tuesday's deploy. Check the CDN config, the API gateway logs, and the database slow query log.",
  "Write a haiku about autumn rain.",
  "Translate 'the quick brown fox jumps over the lazy dog' into German, French, and Japanese.",
  "Plan a 7-day itinerary for Kyoto in November with a daily budget of $150, must include one onsen day and avoid Mondays for museums.",
  "Design the architecture for a multi-tenant SaaS billing system: requirements, data model, service boundaries, failure modes, migration plan from the legacy monolith, and a rollout strategy with feature flags.",
  "Here is our full incident log, produce a postmortem timeline: " +
    "07:14 api-gw 502 spike; 07:16 pod restart loop; ".repeat(1200),
];
const SHAPES = [
  {},
  {
    hasTools: true,
    requiresTools: true,
    toolCount: 4,
    toolNames: ["cancel_order", "book_flight", "search_flights", "get_user"],
  },
  { hasVision: true },
  { requiresStructuredOutput: true },
  {
    hasTools: true,
    requiresTools: false,
    toolCount: 12,
    toolNames: ["read_file", "write_file", "run_shell", "search_code"],
  },
];
const PROFILES = [undefined, "eco", "auto", "premium"];

const CORPUS = [];
for (const profile of PROFILES) {
  for (let i = 0; i < PROMPTS.length; i++) {
    CORPUS.push([
      PROMPTS[i],
      i % 3 === 0 ? "You are a helpful assistant." : undefined,
      256 + (i % 4) * 1024,
      {
        config: DEFAULT_ROUTING_CONFIG,
        modelPricing: PRICING,
        routingProfile: profile,
        now: NOW,
        ...SHAPES[i % SHAPES.length],
      },
    ]);
  }
}

// Keeps the optimizer from discarding a decision nobody reads.
let sink = 0;
function decide(args) {
  sink += route(...args).model.length;
}

function timedPass() {
  const perDecision = new Float64Array(CORPUS.length);
  for (let i = 0; i < CORPUS.length; i++) {
    const t0 = process.hrtime.bigint();
    decide(CORPUS[i]);
    perDecision[i] = Number(process.hrtime.bigint() - t0) / 1e6;
  }
  return perDecision;
}

function stats(samples) {
  const sorted = Float64Array.from(samples).sort();
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  return { n: sorted.length, mean, p50: at(0.5), p99: at(0.99), max: sorted[sorted.length - 1] };
}

if (process.argv.includes("--cold-child")) {
  const pass = timedPass();
  process.stdout.write(JSON.stringify({ first: pass[0], mean: stats(pass).mean, sink }));
  process.exit(0);
}

const self = fileURLToPath(import.meta.url);
const coldRuns = [];
for (let r = 0; r < COLD_RUNS; r++) {
  const child = spawnSync(process.execPath, [self, "--cold-child"], { encoding: "utf8" });
  if (child.status !== 0) throw new Error(`cold run ${r} failed:\n${child.stderr}`);
  coldRuns.push(JSON.parse(child.stdout));
}

for (let i = 0; i < WARMUP_DECISIONS; i++) decide(CORPUS[i % CORPUS.length]);
const warmSamples = [];
for (let p = 0; p < WARM_PASSES; p++) warmSamples.push(...timedPass());

const largePrompt = "Review this service log and list every distinct failure: " +
  "2026-08-20T07:14:03Z api-gw upstream=checkout status=502 latency_ms=30012 retry=3; ".repeat(4_800);
const largeArgs = [largePrompt, undefined, 1024, { ...CORPUS[0][3] }];
for (let i = 0; i < 200; i++) decide(largeArgs);
const largeSamples = [];
for (let i = 0; i < LARGE_ITERATIONS; i++) {
  const t0 = process.hrtime.bigint();
  decide(largeArgs);
  largeSamples.push(Number(process.hrtime.bigint() - t0) / 1e6);
}

const result = {
  environment: {
    node: process.version,
    platform: `${os.platform()} ${os.arch()}`,
    cpu: os.cpus()[0]?.model ?? "unknown",
    cores: os.cpus().length,
  },
  corpus: {
    decisions: CORPUS.length,
    largestPromptKB: Math.round(Math.max(...PROMPTS.map((p) => Buffer.byteLength(p))) / 1024),
  },
  cold: {
    runs: COLD_RUNS,
    firstDecisionMs: stats(coldRuns.map((r) => r.first)),
    firstPassMeanMs: stats(coldRuns.map((r) => r.mean)),
  },
  warm: { warmupDecisions: WARMUP_DECISIONS, passes: WARM_PASSES, ...stats(warmSamples) },
  large: { promptKB: Math.round(Buffer.byteLength(largePrompt) / 1024), ...stats(largeSamples) },
  sink,
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2));
} else {
  const ms = (x) => `${x.toFixed(3)} ms`;
  const { environment: e, cold, warm, large } = result;
  console.log(`${e.node} · ${e.platform} · ${e.cpu} (${e.cores} cores)`);
  console.log(`corpus: ${result.corpus.decisions} decisions, largest prompt ${result.corpus.largestPromptKB} KB\n`);
  console.log(`cold, first pass in a fresh process (${cold.runs} processes)`);
  console.log(`  mean per decision     median ${ms(cold.firstPassMeanMs.p50)}  (range ${ms(Math.min(...coldRuns.map((r) => r.mean)))}–${ms(cold.firstPassMeanMs.max)})`);
  console.log(`  very first decision   median ${ms(cold.firstDecisionMs.p50)}`);
  console.log(`warm (${warm.n} timed decisions after ${warm.warmupDecisions} untimed)`);
  console.log(`  mean ${ms(warm.mean)}  p50 ${ms(warm.p50)}  p99 ${ms(warm.p99)}`);
  console.log(`large prompt, warm (${large.promptKB} KB, ${large.n} decisions)`);
  console.log(`  mean ${ms(large.mean)}  p50 ${ms(large.p50)}  p99 ${ms(large.p99)}`);
}
