/**
 * V3 portfolio router.
 *
 * This is deliberately local and deterministic: feature extraction, eligibility
 * checks and scoring read only request data plus the in-process model registry.
 * It is therefore safe for the hot path and provides a stable baseline for the
 * RouterBench evaluation before health telemetry / an optional judge are added.
 */

import { DEFAULT_ROUTING_CONFIG } from "./config.js";
import { DEFAULT_MODEL_CAPABILITIES } from "./model-capabilities.js";
import { getFallbackChain, selectModel, usablePricing } from "./selector.js";
import { RulesStrategy } from "./strategy.js";
import {
  HISTORICAL_MODEL_PROFILES,
  LIVE_MODEL_PROFILES,
  type ModelPerformanceProfile,
} from "./model-profiles.js";
import type { RouterOptions, RouterStrategy, TaskType, Tier, TierConfig } from "./types.js";
import { inferToolRequirement } from "./tool-intent.js";
import { estimateTokens, sampleForScan, scanLimit } from "./tokens.js";

type TaskFeatures = {
  taskType: TaskType;
  estimatedInputTokens: number;
  hasCode: boolean;
  needsTools: boolean;
  toolsAvailable: boolean;
  needsVision: boolean;
  needsStructuredOutput: boolean;
  latencySensitive: boolean;
  highStakes: boolean;
  language: "zh" | "other";
  likelyParallelToolCalls: boolean;
  complexMultiToolPlan: boolean;
  agentDomain: "airline" | "retail" | "web_research" | "other";
  deepWebResearch: boolean;
  agentRisk: "standard" | "high" | "complex_high" | "policy_exception_simple" | "policy_exception";
  terminalToolSignal: boolean;
  terminalSafetySensitive: boolean;
  implicitTerminalCode: boolean;
  /** A code artifact or coding action is present, not merely a language name. */
  codeArtifact: boolean;
};

// The bundled config carries the calibrated weights; a host config that omits
// `portfolio` scores with the same numbers rather than a second copy of them.
const DEFAULT_PORTFOLIO_WEIGHTS = DEFAULT_ROUTING_CONFIG.portfolio!;

/**
 * Detect turns that probably need several tool calls. This is a
 * deliberately conservative request-side feature: it uses only the prompt
 * and visible tool count, never benchmark categories or expected answers.
 */
function likelyNeedsParallelToolCalls(
  prompt: string,
  needsTools: boolean,
  toolCount: number | undefined,
  toolNames: readonly string[] | undefined,
): boolean {
  if (!needsTools || toolCount === undefined || toolCount < 1) return false;
  const text = prompt.trim();
  const explicitRepeat =
    /\b(?:in parallel|simultaneously|concurrently|for each|each of|every one|both|(?:two|three|multiple|several)\s+(?:cities|locations|items|tasks|orders|users|files))\b|并行|同时|分别|每个|各自|(?:两个|三个|多个)(?:城市|地点|项目|任务|订单|用户|文件)|cada uno|para cada|simult[aá]neamente/i.test(
      text,
    );
  if (explicitRepeat) return true;

  const sentenceClauses = text
    .split(/[.!?。！？]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 8);
  if (
    (/\b(?:also|additionally|furthermore)\b|另外|此外|그리고/i.test(text) &&
      sentenceClauses.length >= 2) ||
    /\band\s+(?:also|for the)\b/i.test(text)
  )
    return true;

  const pairedQuantity =
    /\b\d+(?:\.\d+)?\s+(?:and|or)\s+\d+(?:\.\d+)?\s*(?:gb|mb|tb|kg|g|ml|oz|cups?|cores?|cpus?)\b/i.test(
      text,
    );
  if (pairedQuantity) return true;

  // Distinctive tokens from two visible tool names are a strong local signal
  // for a multi-operation turn (for example add_task + delete_task).
  const operationTokens = new Set([
    "add",
    "delete",
    "remove",
    "cancel",
    "return",
    "exchange",
    "modify",
    "book",
    "transfer",
    "send",
    "upload",
    "download",
    "create",
    "close",
  ]);
  // Whole words only, with an optional inflection: a substring test read
  // "add" out of "address", "book" out of "facebook" and "close" out of
  // "closet" (the same failure rules.ts fixed for its keyword lists).
  const lowered = text.toLowerCase();
  const matchedOperationTokens = new Set(
    (toolNames ?? [])
      .flatMap((name) => name.toLowerCase().split(/[^a-z0-9\u3400-\u9fff]+/))
      .filter(
        (token) =>
          operationTokens.has(token) &&
          new RegExp(`\\b${token}(?:s|es|d|ed|ing)?\\b`).test(lowered),
      ),
  );
  // A single workflow naturally mentions domain nouns like order/item plus
  // one action. Upgrade only when two different visible operation verbs are
  // requested (for example cancel + book or add + delete).
  if (matchedOperationTokens.size >= 2) return true;

  // Repeated food/logging entries are commonly expressed as several lines,
  // each with its own quantity rather than an explicit "for each" phrase.
  const nonEmptyLines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const quantityMentions =
    text.match(
      /\b(?:\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:oz|ounce|ounces|g|gram|grams|kg|ml|cups?|pieces?|tablespoons?)\b/gi,
    ) ?? [];
  if (nonEmptyLines.length >= 2 && quantityMentions.length >= 2) return true;

  // Weather prompts provide a useful language-independent high-confidence
  // pattern: a single lookup tool plus multiple locations joined in one turn.
  const repeatedLookup =
    /\b(?:weather|climate|clima|tiempo|temperature|snow|news|report)\b|天气|气象|温度|降雪|新闻|报告/i.test(
      text,
    );
  const multiLocationConnector =
    /\b(?:and also|both)\b|\s(?:y|e)\s|还有|以及|和|、/i.test(text);
  const commaSeparatedLocations = (text.match(/[,，]/g) ?? []).length >= 2;
  if (repeatedLookup && (multiLocationConnector || commaSeparatedLocations)) return true;

  const distinctOrderParts =
    /\b(?:food|meal)\b[\s\S]*\bdrink\b|\bdrink\b[\s\S]*\b(?:food|meal)\b/i.test(text);
  const koreanParallelClauses = (text.match(/,/g) ?? []).length >= 3 && /하고|그리고/.test(text);
  return distinctOrderParts || koreanParallelClauses;
}

function classifyTask(
  prompt: string,
  systemPrompt: string | undefined,
  options: RouterOptions,
): TaskFeatures {
  const fullText = `${systemPrompt ?? ""} ${prompt}`;
  const estimatedInputTokens = estimateTokens(fullText);
  const limit = scanLimit(options.config.classifier.promptTruncationChars);
  const scannedPrompt = sampleForScan(prompt, limit);
  const scannedSystemPrompt = sampleForScan(systemPrompt ?? "", limit);
  // Only the deep-web-research clue detectors below read the system prompt,
  // and they are gated on a web-research tool surface. Every other feature
  // reads the user turn: a host's standing instructions ("be quick", "follow
  // security best practices", a Mandarin persona) describe the assistant, not
  // this request, and must not move its scoring or language band.
  const scannedFullText = `${scannedSystemPrompt} ${scannedPrompt}`;
  const text = scannedPrompt.toLowerCase();
  const explicitCodeSignal =
    /```|\b(?:typescript|javascript|python|rust|java|sql|stack trace|traceback|exception)\b|\.(?:ts|tsx|js|py|go|rs)\b/i.test(
      scannedPrompt,
    );
  // `class` is common in non-code Agent domains (for example airline cabin
  // class). Treat code constructs as code only when the prompt also contains
  // an implementation/editing cue, instead of letting a single ambiguous
  // noun redirect an entire tool session to the code-agent portfolio.
  const codeConstructSignal =
    /\b(?:implement|refactor|debug|write|edit|modify|create|define|review|fix)\b[\s\S]{0,48}\b(?:api|function|class|method)\b|\b(?:api|function|class|method)\b[\s\S]{0,48}\b(?:code|implementation|typescript|javascript|python|rust|java)\b/i.test(
      scannedPrompt,
    );
  const nativeCodeSignal =
    /\b(?:programmed|written|implemented?|code)\s+(?:in|using)\s+(?:c\+\+|c|rust|go)\b/i.test(
      scannedPrompt,
    );
  // A CamelCase error class (TypeError, NullPointerException) is a runtime
  // artifact, not prose about errors; case-sensitive on purpose.
  const errorClassSignal = /\b[A-Z][A-Za-z]*(?:Error|Exception)\b/.test(scannedPrompt);
  const hasCode = explicitCodeSignal || codeConstructSignal || nativeCodeSignal || errorClassSignal;
  // A language name alone ("java coffee prices", "python snake habitat") is
  // not code work, even on a tool turn. It joins the code-agent pool only
  // together with a coding action.
  const codingAction =
    /\b(?:write|implement|refactor|debug|fix|patch|compile|build|run|test|script|program|code|function|class|module|repo(?:sitory)?)\b|编写|实现|重构|调试|修复|编译|脚本|代码/i.test(
      scannedPrompt,
    );
  // Stronger than hasCode: an actual code artifact or coding action, never a
  // bare language name ("What is Python?" is trivia, not a code task) and
  // never the English word "exception" on its own ("please make an
  // exception"); a thrown exception shows up as a CamelCase class above.
  const codeArtifact =
    /```|\b(?:stack trace|traceback)\b|\.(?:ts|tsx|js|py|go|rs)\b/i.test(scannedPrompt) ||
    codeConstructSignal ||
    nativeCodeSignal ||
    errorClassSignal;
  const toolsAvailable = options.hasTools ?? false;
  const needsTools =
    options.requiresTools ??
    (toolsAvailable && inferToolRequirement(scannedPrompt, scannedSystemPrompt));
  const likelyParallelToolCalls = likelyNeedsParallelToolCalls(
    scannedPrompt,
    needsTools,
    options.toolCount,
    options.toolNames,
  );
  const normalizedToolNames = (options.toolNames ?? []).map((name) => name.toLowerCase());
  const airlineToolSignal = normalizedToolNames.some((name) =>
    /(?:flight|reservation|airport|baggage|passenger)/.test(name),
  );
  const retailToolSignal = normalizedToolNames.some((name) =>
    /(?:order|product|item|return|exchange|address)/.test(name),
  );
  const webResearchToolSignal = normalizedToolNames.some((name) =>
    /^(?:web_?search|web_?fetch)$/.test(name),
  );
  const agentDomain =
    airlineToolSignal && !retailToolSignal
      ? "airline"
      : retailToolSignal && !airlineToolSignal
        ? "retail"
        : webResearchToolSignal
          ? "web_research"
          : "other";
  // Distinguish a cheap lookup from a BrowseComp-like investigation. These
  // prompts require joining several clues, resolving an entity, and ending in
  // one exact answer; complete agent trajectories show that treating them as
  // ordinary search causes long, costly loops. This is request/tool-surface
  // evidence only and does not depend on a benchmark id or hidden answer.
  const clueConnectors =
    scannedFullText.match(
      /\b(?:after|before|while|where|whose|which|in \d{4}|as of|over \d+|another|also|furthermore)\b|(?:之后|之前|其中|截至|超过|另一个|此外)/gi,
    ) ?? [];
  const entityResolutionSignal =
    /\b(?:identify|who (?:is|was)|what (?:is|was) the name|which (?:person|player|company|country|city)|find the (?:person|player|name|entity))\b|(?:找出|识别|是谁|哪位|名称是什么)/i.test(
      scannedFullText,
    );
  const exactAnswerSignal =
    /\b(?:exact answer|single best-supported answer|following clues|multiple public sources)\b|(?:精确答案|根据.*线索|多个公开来源)/i.test(
      scannedFullText,
    );
  const deepWebResearch =
    agentDomain === "web_research" &&
    (exactAnswerSignal ||
      (entityResolutionSignal && (clueConnectors.length >= 3 || prompt.length >= 320)));
  const globalOptimizationSignal =
    /\b(?:cheapest|lowest[- ]price|least expensive|most expensive|highest(?:[- ]priced)?|largest|smallest|maximum|minimum|best available|closest|not (?:cost|exceed))\b|最便宜|最低价|最贵|最高价|最大|最小/i.test(
      scannedPrompt,
    );
  const globalScopeSignal =
    /\b(?:everything|all (?:(?:my|your|their|the) )?(?:future |upcoming )?(?:items|orders|passengers|flights|reservations|bookings)|every (?:item|order|passenger|flight|reservation|booking))\b|全部|所有|每个/i.test(
      scannedPrompt,
    );
  const globalChoiceSignal = globalOptimizationSignal || globalScopeSignal;
  const crossRecordSignal =
    /\b(?:another|other|different|previous)\s+(?:order|reservation|booking|account|address)\b|另一(?:个)?(?:订单|预订|账户|地址)|其他(?:订单|预订|账户|地址)/i.test(
      scannedPrompt,
    );
  // Reservation locators mix letters and digits (ZFA04Y, 4WQ150). Requiring
  // both keeps shouted words ("CANCEL MY FLIGHT") and plain six-digit numbers
  // from reading as two reservations.
  const reservationIds =
    scannedPrompt.match(/\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6}\b/g) ?? [];
  const crossReservationBatchSignal =
    agentDomain === "airline" &&
    (/\b(?:two|three|multiple|several)(?:\s+of\s+(?:my|our|the))?\s+(?:upcoming\s+)?(?:reservations?|bookings?)\b|\b(?:a\s+)?(?:second|third)\s+(?:reservation|booking)\b/i.test(
      scannedPrompt,
    ) ||
      new Set(reservationIds).size >= 2);
  const conditionalGlobalWorkflowSignal =
    agentDomain === "airline" &&
    globalScopeSignal &&
    /\b(?:if|that (?:contain|have)|longer than|shorter than|under|over|at (?:most|least)|wherever possible)\b|如果|超过|少于|不超过|尽可能/i.test(
      scannedPrompt,
    ) &&
    /\b(?:cancel|change|upgrade|move|book)\b[\s\S]*\b(?:cancel|change|upgrade|move|book)\b|取消[\s\S]*(?:升级|更改)|升级[\s\S]*(?:取消|更改)/i.test(
      scannedPrompt,
    );
  // A refund explicitly targeted at a named/non-original card can conflict
  // with account state and require escalation rather than a substitute action.
  // This narrow feature is visible on the first turn and avoids sending every
  // ordinary return workflow to the expensive policy specialist.
  const policyExceptionSignal =
    agentDomain === "retail" &&
    /\b(?:return|refund|send back|get (?:my |the )?money back)\b|退货|退款|退回/i.test(
      scannedPrompt,
    ) &&
    /\b(?:amex|american express|visa|mastercard|credit card|debit card|different card|another card|other card)\b|信用卡|借记卡|其他卡|另一张卡/i.test(
      scannedPrompt,
    );
  // A comparative selector can mention two products while requesting only
  // one write (for example "send back the pricier one"). Three-repeat tau2
  // calibration found no quality gain from the policy specialist on these
  // single-write cases, so keep them in a distinct, lower-cost risk band.
  const singleSelectedPolicyException =
    policyExceptionSignal &&
    /\b(?:return|refund|send back)\b[^.!?。！？]{0,96}\b(?:the )?(?:pricier|cheaper|more expensive|less expensive|costlier|one)\b/i.test(
      scannedPrompt,
    );
  // Returns and exchanges often pivot after confirmation (return -> rethink
  // -> exchange -> choose a variant). That future state is not visible to a
  // task-start router, so treat the observable workflow verb as the risk cue.
  // Simpler cancellation and one-field order edits stay on the standard path.
  const negotiatedWorkflowSignal =
    agentDomain === "retail" && /\b(?:return|exchange)\b|退货|退回|换货|交换/i.test(scannedPrompt);
  const numberedSteps = (scannedPrompt.match(/(?:^|\s)\d+(?:\.\d+)*[.)]\s+/g) ?? []).length;
  const complexMultiToolPlan =
    likelyParallelToolCalls &&
    ((options.toolCount ?? 0) >= 6 || numberedSteps >= 3 || prompt.length > 1_200);
  let agentRisk: TaskFeatures["agentRisk"] =
    needsTools && singleSelectedPolicyException
      ? "policy_exception_simple"
      : needsTools && policyExceptionSignal
        ? "policy_exception"
        : // Airline prompts that require a global optimum (for example the
          // cheapest itinerary across several candidates) are materially harder
          // than applying one change to every passenger in a known reservation.
          // Full-session evidence supports Sonnet for the former, while upgrading
          // the latter merely because it says "all passengers" caused a large cost
          // increase without a quality gain.
          needsTools &&
            agentDomain === "airline" &&
            (globalOptimizationSignal || conditionalGlobalWorkflowSignal)
          ? "complex_high"
          : needsTools &&
              (likelyParallelToolCalls ||
                globalChoiceSignal ||
                crossRecordSignal ||
                crossReservationBatchSignal ||
                negotiatedWorkflowSignal)
            ? "high"
            : "standard";
  const needsVision = options.hasVision ?? false;
  const needsStructuredOutput = options.requiresStructuredOutput ?? false;
  const latencySensitive =
    /\b(?:urgent|asap|fast|quick|low latency|real[- ]time)\b|尽快|马上|快速|低延迟/i.test(
      scannedPrompt,
    );
  const highStakes =
    /\b(?:production|security|payment|legal|medical|financial|audit)\b|生产|安全|支付|法律|医疗|财务|审计/i.test(
      scannedPrompt,
    );
  // Terminal tasks often describe the desired artifact rather than naming a
  // programming language. Treat only small, deterministic local build/file
  // work as implicit code. Operational deployment, credentials, destructive
  // work, evaluation, vision, and broad search stay on the stronger generic
  // tool-agent path. This is a request-side feature, not a benchmark ID list.
  const terminalToolSignal = normalizedToolNames.some((name) =>
    /^(?:terminalexec|terminalinspect|terminalsendkeys)$/.test(name),
  );
  const simpleTerminalArtifact =
    /\b(?:create|write|convert|generate|build|implement|run|fix|repair|debug|make)\b[\s\S]{0,120}\b(?:file|script|csv|parquet|json|txt|server|endpoint)\b/i.test(
      scannedPrompt,
    );
  // Multi-file repair is qualitatively different from fixing one known local
  // script. The agent must preserve state across inspections, infer ordering
  // and dependencies, edit several artifacts, and close the loop with tests.
  // A frozen Terminal-Bench trajectory showed the economy model spending 27
  // turns repeatedly rereading files without making an edit, while Opus solved
  // the same task in eight turns. Promote this request-visible pattern before
  // model scoring; no benchmark ID or expected answer is consulted.
  const terminalComplexRepair =
    terminalToolSignal &&
    /\b(?:multiple|several)\s+(?:scripts?|files?|components?)\b|\b(?:pipeline|dependencies)\b[\s\S]{0,100}\b(?:fail|issue|fix|repair|run|execute)\b|\b(?:identify|find|fix|repair)\s+(?:and\s+)?(?:fix\s+)?all\s+(?:the\s+)?issues\b/i.test(
      scannedPrompt,
    );
  // One artifact that must be accepted by multiple compilers/runtimes is not
  // a routine file-writing task. It requires reasoning across incompatible
  // grammars and validating every execution path; cheap code models can
  // produce plausible-looking source that satisfies neither toolchain.
  const mentionedTerminalRuntimes = new Set(
    (scannedPrompt.match(/\b(?:gcc|clang|rustc|javac|go\s+build|node|python)\b/gi) ?? []).map(
      (name) => name.toLowerCase().replace(/\s+/g, " "),
    ),
  );
  const terminalCrossRuntimeArtifact =
    terminalToolSignal &&
    (/\bpolyglot\b/i.test(scannedPrompt) ||
      /\b(?:both|each)\b[\s\S]{0,120}\b(?:compilers?|runtimes?|toolchains?)\b/i.test(
        scannedPrompt,
      ) ||
      (mentionedTerminalRuntimes.size >= 2 &&
        /\b(?:compile|build|run|execute)\b/i.test(scannedPrompt)));
  // Framework-to-native ports combine binary checkpoint inspection, weight
  // export, tensor-layout reasoning, image/data decoding, and a separately
  // compiled runtime. A task-start router can see this boundary directly in
  // the request (for example PyTorch state_dict -> a pure C CLI); treating it
  // like routine single-file C work caused a 30-turn read/retry loop in a
  // frozen official Terminal-Bench trajectory.
  const terminalFrameworkToNativeArtifact =
    terminalToolSignal &&
    /\b(?:pytorch|tensorflow|jax|onnx|state[_ -]?dict|checkpoint|safetensors?)\b|\.(?:pth|pt|onnx)\b/i.test(
      scannedPrompt,
    ) &&
    /\b(?:pure|native|programmed|written|implemented?)\s+(?:in|using)\s+(?:c\+\+|c|rust|go)\b|\b(?:c\+\+|c|rust|go)\s+(?:program|binary|executable|cli|tool|implementation)\b/i.test(
      scannedPrompt,
    ) &&
    /\b(?:inference|model|weights?|tensor|export|convert|load)\b/i.test(scannedPrompt);
  if (
    needsTools &&
    (terminalComplexRepair || terminalCrossRuntimeArtifact || terminalFrameworkToNativeArtifact) &&
    (agentRisk === "standard" || agentRisk === "high")
  )
    agentRisk = "complex_high";
  const complexTerminalOperation =
    /\b(?:git|ssh|nginx|https|certificate|authentication|credential|deploy|production|encrypt|gpg|shred|securely delete|decommission|benchmark|evaluate|embedding|chess|image|search the web|schema|statistical|statistics|aggregate|join|multiple inputs?)\b/i.test(
      scannedPrompt,
    );
  // A bare "token" is not a credential signal: blockchain, tokenizer, and
  // LLM tasks use that word routinely (for example "token transfers"). Only
  // treat it as sensitive when the prompt gives it an authentication/secret
  // qualifier. API keys remain an unambiguous high-risk signal on their own.
  const terminalCredentialSignal =
    /\b(?:ssh|nginx|certificate|authentication|credentials?|passwords?|api keys?|deploy|production|encrypt|gpg|shred|securely delete|decommission)\b/i.test(
      scannedPrompt,
    ) ||
    /\b(?:access|auth|authentication|bearer|secret|api)\s+tokens?\b|\btokens?\s+(?:secret|credential|authentication)\b/i.test(
      scannedPrompt,
    );
  const terminalSafetySensitive = terminalToolSignal && (highStakes || terminalCredentialSignal);
  const implicitTerminalCode =
    needsTools &&
    terminalToolSignal &&
    agentRisk === "standard" &&
    !highStakes &&
    !complexTerminalOperation &&
    numberedSteps < 3 &&
    prompt.length <= 1_000 &&
    simpleTerminalArtifact;
  // Han characters alone also spell Japanese; kana marks the prompt as not
  // Mandarin, so it does not get the Mandarin-native extraction band.
  const language =
    /[\u3400-\u9fff]/.test(scannedPrompt) && !/[\u3040-\u30ff]/.test(scannedPrompt)
      ? "zh"
      : "other";
  const multipleChoiceSignals = (scannedPrompt.match(/(?:^|\n)\s*[A-D][.)]\s+/gim) ?? []).length;
  const numericSignals = (scannedPrompt.match(/-?\d+(?:[.,]\d+)?/g) ?? []).length;
  const compactMathProblem =
    !hasCode &&
    prompt.length < 2_500 &&
    numericSignals >= 2 &&
    (/[+×÷=%$€£¥]|\b(?:total|each|per|times|half|twice|percent|how many|how much|calculate)\b/i.test(
      scannedPrompt,
    ) ||
      /[?？]\s*$/.test(scannedPrompt.trim()) ||
      numericSignals >= 3);

  let taskType: TaskType = "chat";
  if (needsVision) taskType = "vision";
  else if (estimatedInputTokens > 80_000) taskType = "long_context";
  else if (needsTools && (codeArtifact || (hasCode && codingAction) || implicitTerminalCode))
    taskType = "code_agent";
  else if (needsTools && likelyParallelToolCalls && !complexMultiToolPlan)
    taskType = "tool_agent_parallel";
  else if (needsTools) taskType = "tool_agent";
  else if (multipleChoiceSignals >= 3) taskType = "reasoning_mcq";
  else if (compactMathProblem) taskType = "reasoning_math";
  else if (
    errorClassSignal ||
    /\b(?:bug|debug|error|failure|failing|regression|crash)\b|修复|报错|错误|调试/i.test(text)
  )
    taskType = "debug";
  else if (hasCode || /\b(?:refactor|implement|patch|edit|rewrite)\b|重构|实现|修改/i.test(text))
    taskType = "code_edit";
  else if (needsStructuredOutput || /\b(?:extract|json|schema|csv)\b|字段|提取/i.test(text))
    taskType = "extraction";
  else if (
    /\b(?:prove|derive|theorem|formal|mathematical|reasoning)\b|证明|推导|定理|数学/i.test(text)
  )
    taskType = "reasoning";

  return {
    taskType,
    estimatedInputTokens,
    hasCode,
    needsTools,
    toolsAvailable,
    needsVision,
    needsStructuredOutput,
    latencySensitive,
    highStakes,
    language,
    likelyParallelToolCalls,
    complexMultiToolPlan,
    agentDomain,
    deepWebResearch,
    agentRisk,
    terminalToolSignal,
    terminalSafetySensitive,
    implicitTerminalCode,
    codeArtifact,
  };
}

/**
 * Task-affinity bands. Each table maps a model name (the id after the
 * provider slash) to its calibrated affinity for one request shape; anything
 * absent scores the neutral `NEUTRAL_AFFINITY`. Names are matched exactly:
 * model family names are intentionally similar (`gemini-2.5-flash` vs
 * `gemini-2.5-flash-lite`), and a substring match would let a smaller sibling
 * inherit a capability claim measured only for the flagship. A sibling joins a
 * band only with its own evidence.
 */
type AffinityBand = Readonly<Record<string, number>>;

// Every "gemini-3.6-flash" value below is CARRIED from Gemini 3.5 Flash, not
// measured on 3.6. The calibrations that set them (RouterBench GPQA/MGSM and
// BFCL 2026-07-26/28, the Terminal-Bench and tau2 trajectories of 2026-07-28)
// ran on 3.5. Google has answered the 3.5 name with 3.6 Flash since
// ~2026-10-10, and on 2026-11-24 the gateways began redirecting 3.5 to 3.6, so
// the router has in practice been routing 3.6 on these values since October;
// the key now names the model that answers. The comments that cite "Gemini
// 3.5 Flash" results describe those runs. Re-measure before treating any of
// these as 3.6 evidence.
//
// Likewise every "gemini-3.5-flash-lite" value (extractionZh, extraction,
// chat) is CARRIED from Gemini 2.5 Flash, which Google retired on 2026-12-01
// and the gateways redirect to 3.5 Flash-Lite. It is a successor, not a
// sibling claiming a flagship's evidence (see the rule above), but the values
// were measured on 2.5 and still need a 3.5 Flash-Lite run.
//
// Likewise every "gpt-5.6-luna" value (and its place in the evidence pools and
// the web-research order) is CARRIED from GPT-5 Mini, which OpenAI shuts down
// on 2026-12-11 and the gateways redirect to GPT-5.6 Luna. The Terminal-Bench
// and tau2 trajectories (2026-07-28) and the BrowseComp sessions behind them
// ran on gpt-5-mini, a reasoning model; luna runs without reasoning, so these
// are a placeholder, not luna evidence. Re-measure luna on those suites — or
// move the bands to a measured model — before relying on them.

// 2026-11-27 generation refresh. Some values here are hand-set priors, not
// measurements: the reasoning, codeEdit, vision, longContext, extraction and
// extractionZh bands and the glm entry in codeAgent carry no calibration run.
// Where such a prior named a model the chains no longer use, it moves to the
// same family's successor, unchanged: claude-sonnet-4.6 -> claude-sonnet-5.5,
// glm-5.2 -> glm-5.3, and grok-4.5's reasoning prior -> grok-4.7. These are
// CARRIED, not measured. Measured values stay with the model that was measured
// (grok-4.5 in parallel, reasoningMcq and reasoningMath; claude-opus-4.8 in the
// BFCL parallel band and the trajectory bands; claude-sonnet-5 throughout),
// and the evidence pools keep reaching those models.
//
// 2026-11-27 calibration (paired, same rows, pinned slices and graders):
// claude-sonnet-5.5 now carries its OWN measured values in reasoningMcq
// (GPQA, above Sonnet 5), reasoningMath (MGSM, tie), parallel (BFCL, tie) and
// toolAgent (reduced tau2 slice, not worse); each band says how. Its
// reasoning, codeEdit, vision and extraction entries are still Sonnet 4.6's
// carried priors. gpt-6-luna was paired against gpt-4o-mini on the same BFCL
// rows and tau2 slice and gets no band value (see RETAIL_POLICY_EXCEPTION).

/** Affinity of a model with no task-specific evidence. */
const NEUTRAL_AFFINITY = 0.68;

// Strong native tool loop until the Responses function-output fix is deployed
// on both gateways; Codex stays available below auto's affinity floor. Sonnet
// has a verified native multi-turn tool loop and is the safe strong default.
const TERMINAL_COMPLEX_HIGH: AffinityBand = {
  "claude-sonnet-5": 1,
  "gpt-5.3-codex": 0.87,
  "gpt-5.6-luna": 0.78,
  "gemini-3.6-flash": 0.76,
};

// Complete-session BrowseComp calibration supersedes the earlier single-case
// Opus promotion: strict deduplicated evidence has Sonnet 5 at 2/9 versus Opus
// 5 at 0/3, while Opus also costs more and has a much longer tail. Opus stays
// an availability fallback until a larger stable-provider sample supports it.
const WEB_RESEARCH_DEEP: AffinityBand = {
  "claude-sonnet-5": 1,
  "gpt-5.6-luna": 0.88,
  "gemini-3.6-flash": 0.84,
  "claude-opus-5": 0.8,
  "claude-opus-4.8": 0.78,
};
const WEB_RESEARCH: AffinityBand = {
  "claude-sonnet-5": 1,
  "gpt-5.6-luna": 0.88,
  "gemini-3.6-flash": 0.86,
  "claude-opus-5": 0.84,
  "claude-opus-4.8": 0.82,
};

// gpt-4o-mini's only measured values are these two tau2 retail risk bands.
// GPT-6 Luna ($0.10/$0.50, the one cheaper tool-verified OpenAI chat model)
// was paired against it on 2026-11-27 and is NOT added here:
//  - BFCL, all 60 rows of the pinned RouterBench slice, BFCL's own FC handler
//    and AST checker: 4o-mini 49/60, Luna 41/60, discordant 12 vs 4 (p =
//    0.077). On the 30 parallel rows 26/30 vs 18/30, discordant 9 vs 1 (p =
//    0.021): Luna is worse beyond noise at parallel calls, mostly wrong call
//    counts and argument values; on three live_multiple rows it replied in
//    prose (two of them clarifying questions) instead of calling a tool.
//  - Reduced tau2 slice (8 tasks completed for both, generic base tasks, not
//    policy-exception ones): 4o-mini 4/8, Luna 6/8, discordant 0 vs 2 (p =
//    0.5); retail alone 2/4 each.
// Neither run isolates the policy-exception risk split these bands encode,
// and a parallel-call weakness argues against admitting Luna to them.
const RETAIL_POLICY_EXCEPTION: AffinityBand = {
  "gpt-4.1": 1,
  "claude-sonnet-5": 0.9,
  "deepseek-v4-pro": 0.82,
  "gpt-5.6-luna": 0.8,
  "gpt-4o-mini": 0.76,
};
const RETAIL_POLICY_EXCEPTION_SIMPLE: AffinityBand = {
  "gpt-5.6-luna": 1,
  "gpt-4.1": 0.86,
  "deepseek-v4-pro": 0.82,
  "gpt-4o-mini": 0.8,
};

const AFFINITY = {
  // Seven valid full agent + official Terminal-Bench trajectories (2026-07-28)
  // gave GPT-5 Mini 4/7 resolved tasks versus 1/7 for the prior dynamic
  // code-agent choice. Its token-normalized total cost was higher in this small
  // calibration, so Codex and Sonnet keep quality priors above it; admitting
  // Mini to the scoring band lets the normal quality/cost profile choose it
  // without erasing stronger fallbacks. DeepSeek V4 Pro is kept below the
  // primary band after two consecutive mid-trajectory provider timeouts
  // contaminated its calibration runs.
  codeAgent: {
    "gpt-5.3-codex": 1,
    "claude-sonnet-5": 0.98,
    "gpt-5.6-luna": 0.96,
    "gemini-3.6-flash": 0.92,
    "kimi-k3.1-pro": 0.9,
    "deepseek-v4-pro": 0.88,
    "glm-5.3": 0.88,
  },
  // Seven official Terminal-Bench calibration trajectories favoured GPT-5 Mini
  // over the prior dynamic choice. Codex/Sonnet are close fallbacks; actual
  // request cost breaks the tie.
  terminalTool: {
    "gpt-5.6-luna": 1,
    "gpt-5.3-codex": 0.98,
    "claude-sonnet-5": 0.9,
    "gemini-3.6-flash": 0.89,
  },
  // Two complete agent observations on the public Terminal-Bench
  // new-encrypt-command task ended in Codex repeating the same TerminalExec
  // input until the loop guard fired. Codex stays an availability fallback,
  // below the safety-band affinity floor, until its Responses function-output
  // path is verified on both gateways.
  terminalToolSafety: {
    "claude-sonnet-5": 1,
    "claude-opus-4.8": 0.9,
    "gpt-5.3-codex": 0.84,
  },
  // Full-session calibration: GPT-5 Mini completed two local/single retail
  // workflows at a fraction of Sonnet's token cost. It stays ineligible for
  // promotion when the prompt asks for multiple actions, cross-record
  // discovery or a global optimum; those trajectories exposed unstable write
  // arguments. DeepSeek V4 Pro completed all three high-risk retail calibration
  // trajectories (global-choice, cross-record, multi-write); Sonnet one.
  retailStandard: {
    "gpt-5.6-luna": 1,
    "claude-sonnet-5": 0.88,
    "gemini-3.6-flash": 0.82,
    "gpt-5.3-codex": 0.81,
    "kimi-k3.1-pro": 0.78,
    "deepseek-v4-pro": 0.76,
  },
  retailHigh: {
    "deepseek-v4-pro": 1,
    "claude-sonnet-5": 0.88,
    "gemini-3.6-flash": 0.82,
    "gpt-5.3-codex": 0.81,
    "kimi-k3.1-pro": 0.78,
    "gpt-5.6-luna": 0.76,
  },
  // Standard airline workflows stay on GPT-5 Mini: six full-session
  // development trajectories gave it the same 5/6 success as Sonnet at roughly
  // one order of magnitude lower normalized token cost. A held-out high-risk
  // cabin/date negotiation then produced a persistent empty assistant turn on
  // Mini even after a semantic retry, while Sonnet 5 completed the identical
  // official tau2 trajectory with reward 1.0. Only global optimization /
  // conditional-global work is promoted. A known batch of reservations is
  // operationally high-risk but still a structured tool workflow: current Tau
  // evidence has Mini and Sonnet at equal task reward there, while Sonnet costs
  // roughly two orders of magnitude more on the long-tail case.
  airlineComplex: {
    "claude-sonnet-5": 1,
    "gpt-5.6-luna": 0.78,
    "gemini-3.6-flash": 0.76,
    "deepseek-v4-pro": 0.74,
  },
  airlineStandard: {
    "gpt-5.6-luna": 1,
    "claude-sonnet-5": 0.9,
    "gemini-3.6-flash": 0.8,
    "deepseek-v4-pro": 0.76,
  },
  // Full-trajectory tau2 calibration (2026-07-28, official gpt-4.1 simulator):
  // Sonnet 5 completed both an airline policy task and a retail multi-write
  // task with reward 1.0. Gemini 3.5 Flash emitted function calls as plain text
  // after the first structured calls and looped to the 100-step ceiling on the
  // airline task.
  //
  // Claude Sonnet 5.5, paired against Sonnet 5 (2026-11-27), a REDUCED tau2
  // slice: 12 pinned base tasks (6 airline, 6 retail, chosen by a fixed
  // SHA-256 order from the RouterBench tau slice), one trial each, official
  // tau2 harness at 1d244f5d, frozen gpt-4.1 user simulator and evaluator,
  // temperature 0. Nine tasks completed for both before the run's spend cap
  // (airline-45, retail-49 and retail-69 were cut off unpaired). Sonnet 5 7/9,
  // Sonnet 5.5 9/9; discordant pairs 0 Sonnet-5-only vs 2 Sonnet-5.5-only
  // (airline-38, retail-64; p = 0.5). Not worse, so its own value is 1. This
  // is the generic tau2 band only: the risk-split airline/retail bands and the
  // Terminal-Bench and BrowseComp bands keep Sonnet 5 alone until risk-
  // stratified trajectories and a Docker/Franklin host run measure 5.5 there.
  toolAgent: {
    "claude-sonnet-5": 1,
    "claude-sonnet-5.5": 1,
    "gemini-3.6-flash": 0.88,
    "gpt-5.3-codex": 0.87,
    "kimi-k3.1-pro": 0.85,
    "gpt-5.6-luna": 0.84,
    "deepseek-v4-pro": 0.82,
  },
  // Multi-file Terminal work is not equivalent to a one-turn parallel
  // function-call benchmark. Sonnet is the strongest trajectory-tested
  // cost-controlled default; Opus remains a close safety fallback.
  parallelTerminalSafety: {
    "claude-sonnet-5": 1,
    "claude-opus-4.8": 0.9,
    "gpt-5.3-codex": 0.86,
  },
  parallelTerminal: {
    "gpt-5.6-luna": 1,
    "gpt-5.3-codex": 0.98,
    "claude-sonnet-5": 0.92,
    "gemini-3.6-flash": 0.88,
  },
  parallelRetail: {
    "deepseek-v4-pro": 1,
    "claude-sonnet-5": 0.88,
    "claude-opus-4.8": 0.84,
    "gpt-5.6-luna": 0.78,
    "gemini-3.6-flash": 0.76,
  },
  parallelAirlineComplex: {
    "claude-sonnet-5": 1,
    "gpt-5.6-luna": 0.78,
    "claude-opus-4.8": 0.76,
    "gemini-3.6-flash": 0.74,
  },
  parallelAirline: {
    "gpt-5.6-luna": 1,
    "claude-sonnet-5": 0.9,
    "gemini-3.6-flash": 0.8,
  },
  // RouterBench calibration, 2026-07-26: Opus 4.8 produced complete multi-call
  // payloads on 2/3 multilingual BFCL parallel cases. Gemini 3.5 Flash, Sonnet
  // 5, DeepSeek V4 Pro and Grok 4.5 were 0/3. This narrow prior only applies
  // after the conservative prompt feature in likelyNeedsParallelToolCalls.
  //
  // Claude Sonnet 5.5, paired against Sonnet 5 (2026-11-27): all 60 BFCL rows
  // of the pinned RouterBench slice (15 each of live_simple, live_multiple,
  // live_parallel, live_parallel_multiple; gorilla 6ea57973), BFCL's own
  // OpenAI-compatible FC handler and AST checker. Overall 46/60 vs 48/60,
  // discordant 3 Sonnet-5-only vs 5 Sonnet-5.5-only (p = 0.73). On the 30
  // parallel rows both scored 24/30, and on the five non-English rows both
  // passed the same three. A tie: Sonnet 5.5's own value is Sonnet 5's 0.84.
  parallel: {
    "claude-opus-4.8": 1,
    "claude-sonnet-5": 0.84,
    "claude-sonnet-5.5": 0.84,
    "grok-4.5": 0.82,
    "gemini-3.6-flash": 0.8,
    "deepseek-v4-pro": 0.78,
  },
  codeEdit: {
    "gpt-5.3-codex": 1,
    "claude-sonnet-5.5": 0.94,
    "glm-5.3": 0.9,
    "deepseek-v4-pro": 0.86,
  },
  reasoning: {
    "claude-sonnet-5": 0.98,
    "claude-sonnet-5.5": 0.98,
    "deepseek-v4-pro": 0.95,
    "grok-4.7": 0.94,
    "gemini-3.1-pro": 0.92,
    "gemini-3.6-flash": 0.92,
  },
  // RouterBench calibration (2026-07-28, six stratified GPQA Diamond tasks,
  // identical agent adapter and 512-token budget): Gemini 3 Flash Preview
  // scored 5/6, Gemini 3.5 Flash 4/6, and Gemini 3.1 Pro 3/6 while costing
  // ~170x more than Flash. The measured winner is the narrow default; version
  // recency alone is not a quality signal. Unused host tools must not change
  // this reasoning-only model choice.
  //
  // Claude Sonnet 5.5, paired against Sonnet 5 (2026-11-27): all 60 rows of
  // the pinned RouterBench GPQA Diamond slice, the text adapter's
  // `Answer: <letter>` contract and deterministic grader, 512 output tokens,
  // temperature 0, same rows and settings for both. Sonnet 5 19/60, Sonnet 5.5
  // 28/60; discordant pairs 3 Sonnet-5-only vs 12 Sonnet-5.5-only (exact
  // McNemar p = 0.035). Sonnet 5 hit the 512-token cap on 38 rows and 5.5 on
  // 28, and Sonnet 5 stopped with content_filter on two chemistry rows that
  // 5.5 answered. Rerunning the 41 rows that either model truncated at 2,048
  // tokens gave 18 vs 31 (overall 33/60 vs 47/60, discordant 3 vs 17, p =
  // 0.003): the gap is not only verbosity. Sonnet 5.5 moves above Sonnet 5's
  // 0.88 to 0.9, level with Grok 4.5 and below the two Gemini models, which no
  // paired run compared it with. Sonnet 5's 0.88 is unchanged.
  reasoningMcq: {
    "gemini-3-flash-preview": 1,
    "gemini-3.6-flash": 0.91,
    "grok-4.5": 0.9,
    "claude-sonnet-5.5": 0.9,
    "claude-sonnet-5": 0.88,
    "deepseek-v4-pro": 0.84,
  },
  // Same calibration, five multilingual MGSM tasks: Gemini 3.5 Flash was 5/5
  // with the lowest cost and latency; four current flagships were 4/5 and Kimi
  // K2.7 was 3/5.
  //
  // Kimi K3.1 Pro, paired against Kimi K3 (2026-11-23): all 50 rows of the
  // pinned RouterBench MGSM slice (5 per language x 10 languages), the text
  // adapter's `Answer: <number>` contract and deterministic grader, 512 output
  // tokens, temperature 0, same rows and settings for both. K3 44/50, K3.1 Pro
  // 41/50; discordant pairs 5 K3-only vs 2 K3.1-only (not significant). Every
  // K3-only win was K3.1 Pro hitting the 512-token cap; the non-truncated
  // errors were the same two rows for both. Rerunning the 10 truncated rows at
  // 2048 tokens gave 8/10 each (46/50 each overall), so the gap is verbosity at
  // the calibration budget, not arithmetic. K3.1 Pro was also slower (p95
  // 10.4s vs 4.7s). It moves from K3's carried 0.9 to 0.88: below the models
  // the 4/5 calibration put at 0.9, by less than the raw 41/44 ratio because
  // the difference is within noise.
  //
  // Claude Sonnet 5.5, paired against Sonnet 5 on the same 50 rows and
  // settings (2026-11-27): Sonnet 5 46/50, Sonnet 5.5 45/50; discordant pairs
  // 1 Sonnet-5-only (mgsm-sw-062, 5.5 truncated at 512) vs 0. At 2,048 tokens
  // the 4 rows either model truncated gave 2 vs 3 (46/50 vs 47/50 overall,
  // discordant 0 vs 1). A tie: Sonnet 5.5's own measurement lands on the same
  // 0.9.
  reasoningMath: {
    "gemini-3.6-flash": 1,
    "grok-4.5": 0.93,
    "claude-sonnet-5": 0.9,
    "claude-sonnet-5.5": 0.9,
    "deepseek-v4-pro": 0.9,
    "kimi-k3.1-pro": 0.88,
  },
  vision: {
    "gemini-3.1-pro": 0.96,
    "qwen3.7-max": 0.9,
    "claude-sonnet-5.5": 0.9,
    "kimi-k3.1-pro": 0.9,
    "grok-4.3": 0.9,
  },
  // Long-context eligibility is necessary but not sufficient: a provider can
  // advertise a 1M window yet return an empty completion near that boundary.
  // The proven long-context flagship leads, and less-established alternatives
  // sit in a separate band so price alone cannot displace it.
  longContext: {
    "gemini-3.1-pro": 1,
    "qwen3.7-max": 0.89,
    "glm-5.3": 0.89,
    "gemini-3.6-flash": 0.88,
    "deepseek-v4-pro": 0.85,
  },
  // A structured extraction must preserve both the output contract and the
  // source-language fields. For Mandarin input the language-native Kimi
  // candidate gets a distinct band — a candidate-pool decision, not a post-hoc
  // override, so it still falls back normally when Kimi is unavailable. The
  // Kimi flagship costs several times the cheap extraction models, so the band
  // must be wider than the auto affinityFloorGap (0.10) or price alone
  // re-selects a non-native model for Mandarin input; 0.12 keeps Kimi alone in
  // the primary band for zh and leaves every other language untouched.
  //
  // Only one "kimi-k3.1-pro" value in AFFINITY is measured on K3.1 Pro:
  // reasoningMath (paired K3 vs K3.1 Pro on 50 MGSM rows, 2026-11-23; see that
  // band). Every other value (codeAgent, retailStandard, retailHigh,
  // toolAgent, vision, extractionZh, extraction, chat) is still carried over
  // from the Kimi flagship it replaced (K3, whose values were in turn carried
  // from K2.7). Those bands' calibrations could not be rerun locally: the
  // Terminal-Bench and tau2 trajectories need the RouterBench Franklin host
  // (and Docker for Terminal-Bench), and no extraction or vision slice has a
  // runner. K3.1 Pro's other evidence is the 2026-11-23 live probe: 3/3
  // completions, 0 errors, a well-formed tool call.
  extractionZh: {
    "kimi-k3.1-pro": 1,
    "gemini-3.6-flash": 0.88,
    "gemini-3.5-flash-lite": 0.88,
    "gpt-4o-mini": 0.88,
    "claude-sonnet-5": 0.88,
    "claude-sonnet-5.5": 0.88,
  },
  extraction: {
    "kimi-k3.1-pro": 0.9,
    "gemini-3.6-flash": 0.9,
    "gemini-3.5-flash-lite": 0.9,
    "gpt-4o-mini": 0.9,
    "claude-sonnet-5": 0.9,
    "claude-sonnet-5.5": 0.9,
  },
  chat: {
    "gemini-3.6-flash": 0.86,
    "gemini-3.5-flash-lite": 0.86,
    "kimi-k3.1-pro": 0.86,
  },
} as const satisfies Record<string, AffinityBand>;

/** The affinity band that applies to a classified request. */
function affinityBand(features: TaskFeatures): AffinityBand {
  const { taskType, agentDomain, agentRisk, deepWebResearch, terminalToolSignal } = features;
  const terminalSafety = features.terminalSafetySensitive;
  switch (taskType) {
    case "code_agent":
      return terminalToolSignal && agentRisk === "complex_high"
        ? TERMINAL_COMPLEX_HIGH
        : AFFINITY.codeAgent;
    case "tool_agent":
      if (terminalToolSignal && agentRisk === "complex_high") return TERMINAL_COMPLEX_HIGH;
      if (terminalToolSignal) return terminalSafety ? AFFINITY.terminalToolSafety : AFFINITY.terminalTool;
      if (agentDomain === "web_research") return deepWebResearch ? WEB_RESEARCH_DEEP : WEB_RESEARCH;
      if (agentDomain === "retail") {
        if (agentRisk === "standard") return AFFINITY.retailStandard;
        if (agentRisk === "policy_exception") return RETAIL_POLICY_EXCEPTION;
        if (agentRisk === "policy_exception_simple") return RETAIL_POLICY_EXCEPTION_SIMPLE;
        return AFFINITY.retailHigh;
      }
      if (agentDomain === "airline") {
        return agentRisk === "complex_high" ? AFFINITY.airlineComplex : AFFINITY.airlineStandard;
      }
      return AFFINITY.toolAgent;
    case "tool_agent_parallel":
      if (terminalToolSignal) {
        return terminalSafety ? AFFINITY.parallelTerminalSafety : AFFINITY.parallelTerminal;
      }
      if (agentDomain === "web_research") return deepWebResearch ? WEB_RESEARCH_DEEP : WEB_RESEARCH;
      if (agentDomain === "retail") {
        if (agentRisk === "policy_exception") return RETAIL_POLICY_EXCEPTION;
        if (agentRisk === "policy_exception_simple") return RETAIL_POLICY_EXCEPTION_SIMPLE;
        return AFFINITY.parallelRetail;
      }
      if (agentDomain === "airline") {
        return agentRisk === "complex_high" ? AFFINITY.parallelAirlineComplex : AFFINITY.parallelAirline;
      }
      return AFFINITY.parallel;
    case "code_edit":
    case "debug":
      return AFFINITY.codeEdit;
    case "reasoning":
      return AFFINITY.reasoning;
    case "reasoning_mcq":
      return AFFINITY.reasoningMcq;
    case "reasoning_math":
      return AFFINITY.reasoningMath;
    case "vision":
      return AFFINITY.vision;
    case "long_context":
      return AFFINITY.longContext;
    case "extraction":
      return features.language === "zh" ? AFFINITY.extractionZh : AFFINITY.extraction;
    case "chat":
      return AFFINITY.chat;
  }
}

/** A model's affinity within a band: its calibrated score, never below neutral. */
function affinityIn(band: AffinityBand, modelId: string): number {
  const name = modelId.toLowerCase().slice(modelId.indexOf("/") + 1);
  return Math.max(NEUTRAL_AFFINITY, band[name] ?? 0);
}

function evidenceCandidates(task: TaskType): string[] {
  if (task === "code_agent") {
    return [
      "openai/gpt-5.3-codex",
      "anthropic/claude-sonnet-5",
      "openai/gpt-5.6-luna",
      "google/gemini-3.6-flash",
      "moonshot/kimi-k3.1-pro",
      "deepseek/deepseek-v4-pro",
    ];
  }
  if (task === "tool_agent") {
    return [
      "anthropic/claude-sonnet-5",
      "anthropic/claude-opus-5",
      "openai/gpt-5.6-luna",
      "openai/gpt-4.1",
      "openai/gpt-4o-mini",
      "google/gemini-3.6-flash",
      "openai/gpt-5.3-codex",
      "moonshot/kimi-k3.1-pro",
      "deepseek/deepseek-v4-pro",
    ];
  }
  if (task === "tool_agent_parallel") {
    return [
      "anthropic/claude-opus-5",
      "anthropic/claude-opus-4.8",
      "anthropic/claude-sonnet-5",
      "openai/gpt-5.6-luna",
      "openai/gpt-4.1",
      "openai/gpt-4o-mini",
      "xai/grok-4.5",
      "google/gemini-3.6-flash",
      "deepseek/deepseek-v4-pro",
    ];
  }
  if (task === "long_context") {
    return [
      "google/gemini-3.1-pro",
      "deepseek/deepseek-v4-pro",
      "qwen/qwen3.7-max",
      "zai/glm-5.3",
      "google/gemini-3.6-flash",
    ];
  }
  if (task === "reasoning_mcq") {
    return [
      "google/gemini-3-flash-preview",
      "google/gemini-3.6-flash",
      "xai/grok-4.5",
      "anthropic/claude-sonnet-5.5",
      "anthropic/claude-sonnet-5",
      "deepseek/deepseek-v4-pro",
    ];
  }
  if (task === "extraction") {
    // The Kimi flagship is not on the auto MEDIUM chain (K2.7 was); the
    // language-native extraction band (AFFINITY.extractionZh) needs it in the pool.
    return ["moonshot/kimi-k3.1-pro", "google/gemini-3.6-flash", "anthropic/claude-sonnet-5"];
  }
  if (task === "reasoning_math") {
    return [
      "google/gemini-3.6-flash",
      "xai/grok-4.5",
      "anthropic/claude-sonnet-5",
      "anthropic/claude-sonnet-5.5",
      "deepseek/deepseek-v4-pro",
      "moonshot/kimi-k3.1-pro",
    ];
  }
  return [];
}

/**
 * Recently added catalog models with a verified structured function call.
 *
 * Tool compliance is enough to make these models safe availability fallbacks,
 * but it is not evidence that they should displace a trajectory-benchmarked
 * primary. Keep them after the configured and benchmark-backed chains until a
 * full agent evaluation earns a task-specific affinity above NEUTRAL_AFFINITY
 * floor. `isEligible` still applies every host capability override, context
 * limit, vision constraint, and unavailable-model guard before they are used.
 *
 * 2026-11-27 refresh: gpt-6-sol, gpt-6.1-sol and gpt-6-astra give way to
 * GPT-6.2 Sol and Astra, which replace them at the same or a lower price. The
 * Gemini 4 line (Argon, Hydrogen, Neon; Carbon was already here), the GPT-6.2
 * pair and GPT-5.6 Luna Pro each returned a well-formed tool call on the
 * 2026-11-27 probe. Opus 5.5, Sonnet 5.5, Grok 4.7 and GPT-6.2 Sol now also
 * sit in configured chains; they stay listed so a tier whose chain lacks them
 * keeps them as a rescue. Claude Fable 5.2 passed too, but only Base serves it
 * (Solana answers 503 and does not list it), so it is not admitted to a
 * chain-neutral list; Fable 5.1 stays. The free models that passed
 * (nemotron-3.5-bolt, laguna-xs-2.1) are not admitted either: outside Premium
 * this list is walked cheapest-first, which would put a capacity-limited free
 * tier first in line to rescue a paid tool turn.
 *
 * 2026-12-11: GPT-6.3 Astra takes GPT-6.2 Astra's place (same $8/$40, same
 * measured request contract, tool calls verified on /v1/responses), the
 * generation-refresh rule; 6.2 Astra stays served, it is just no longer the
 * Astra rung here.
 *
 * 2026-12-11: xiaomi/mimo-v2.5 leaves the list. No provider serves MiMo V2.5
 * any more and the gateways redirect it to deepseek/deepseek-v4.1-flash, which
 * is already listed here, so the rescue it offered is unchanged.
 */
const VERIFIED_TOOL_FALLBACKS = [
  "anthropic/claude-fable-5.1",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-sonnet-5.5",
  "deepseek/deepseek-v4.1-flash",
  "google/gemini-3.8-flash",
  "google/gemini-4-argon",
  "google/gemini-4-carbon",
  "google/gemini-4-hydrogen",
  "google/gemini-4-neon",
  "openai/gpt-5.1",
  "openai/gpt-5.6-luna-pro",
  "openai/gpt-6-luna",
  "openai/gpt-6.2-sol",
  "openai/gpt-6.3-astra",
  "xai/grok-4.6",
  "xai/grok-4.7",
] as const;

function isEligible(
  modelId: string,
  features: TaskFeatures,
  maxOutputTokens: number,
  options: RouterOptions,
): boolean {
  const model = options.modelCapabilities?.[modelId] ?? DEFAULT_MODEL_CAPABILITIES[modelId];
  // Preserve compatibility for temporarily catalog-less fallback IDs. They are
  // kept behind known-model candidates but are not silently dropped.
  if (!model) return true;
  if (features.needsTools && !model.supportsTools) return false;
  if (features.needsVision && !model.supportsVision) return false;
  if (features.needsStructuredOutput && !model.supportsTools) return false;
  if (model.maxOutputTokens < maxOutputTokens) return false;
  return model.contextWindow >= (features.estimatedInputTokens + maxOutputTokens) * 1.1;
}

function estimatedCost(
  modelId: string,
  options: RouterOptions,
  inputTokens: number,
  outputTokens: number,
): number {
  const price = usablePricing(options.modelPricing.get(modelId));
  if (!price) return Number.POSITIVE_INFINITY;
  if (price.flatPrice !== undefined) return price.flatPrice;
  return (inputTokens * price.inputPrice + outputTokens * price.outputPrice) / 1_000_000;
}

function profileScore(
  modelId: string,
  options: RouterOptions,
  now: Date,
):
  | { quality?: number; speed: number; tailSpeed: number; reliability: number; freshness: number }
  | undefined {
  const profile: ModelPerformanceProfile | undefined =
    options.modelPerformance?.[modelId] ??
    LIVE_MODEL_PROFILES[modelId] ??
    HISTORICAL_MODEL_PROFILES[modelId];
  if (!profile) return undefined;
  const measuredAt = Date.parse(profile.measuredAt);
  if (!Number.isFinite(measuredAt)) return undefined;
  // A host-injected observation with a missing or non-numeric field would
  // turn the whole score into NaN, and NaN compares as "equal" in the sort,
  // freezing that candidate wherever it landed. Treat it as no observation.
  const finite = (value: number | undefined, optional: boolean) =>
    value === undefined ? optional : Number.isFinite(value) && value >= 0;
  if (
    !finite(profile.latencyMs, false) ||
    !finite(profile.outputTokensPerSecond, false) ||
    !finite(profile.p95LatencyMs, true) ||
    !finite(profile.intelligenceIndex, true) ||
    !finite(profile.errorRate, true) ||
    !finite(profile.samples, true)
  ) {
    return undefined;
  }
  const ageDays = Math.max(0, (now.getTime() - measuredAt) / 86_400_000);
  // A 30-day half-life makes old data a tie-breaker only. Small probe runs are
  // also weak evidence: three quick samples should not overturn a curated
  // tier ordering merely because of a transient provider tail. Callers that
  // inject an observation without a sample count retain the legacy full
  // confidence behaviour for compatibility.
  const sampleConfidence =
    profile.samples === undefined ? 1 : Math.min(1, Math.max(0, profile.samples) / 10);
  const freshness = Math.pow(0.5, ageDays / 30) * sampleConfidence;
  const quality =
    profile.intelligenceIndex === undefined
      ? undefined
      : Math.min(1, profile.intelligenceIndex / 50);
  const speed = Math.min(
    1,
    (2_000 / Math.max(500, profile.latencyMs) + profile.outputTokensPerSecond / 250) / 2,
  );
  const tailSpeed = Math.min(1, 3_000 / Math.max(750, profile.p95LatencyMs ?? profile.latencyMs));
  const reliability = Math.max(0, 1 - (profile.errorRate ?? 0));
  return { quality, speed, tailSpeed, reliability, freshness };
}

/** Candidate router used for Auto. Rules still set the capability tier; V3 ranks within it. */
export class PortfolioStrategy implements RouterStrategy {
  readonly name = "portfolio";
  // Rules set the capability tier; the strategy is stateless, so one instance serves every request.
  private readonly rules = new RulesStrategy();

  route(
    prompt: string,
    systemPrompt: string | undefined,
    maxOutputTokens: number,
    options: RouterOptions,
  ) {
    const features = classifyTask(prompt, systemPrompt, options);
    const base = this.rules.route(prompt, systemPrompt, maxOutputTokens, {
      ...options,
      requiresTools: features.needsTools,
    });
    const tierConfigs = base.tierConfigs;
    if (!tierConfigs) return base;
    // The rules score sets the capability tier, but two task types carry a
    // floor of their own: a compact reasoning problem belongs on the
    // reasoning chain however short it is, and a code edit or stack trace
    // belongs at least on the MEDIUM chain — the SIMPLE chain is curated for
    // trivia and translation and has no model with code affinity. The code
    // floor requires a code artifact or coding action: `debug` and `code_edit`
    // are also assigned from bare verbs ("rewrite this sentence", "margin of
    // error") and bare language names ("What is Python?"), and that prose
    // must stay on the cheap chain.
    const targetTier: Tier =
      (features.taskType === "reasoning_mcq" || features.taskType === "reasoning_math") &&
      (base.tier === "SIMPLE" || base.tier === "MEDIUM")
        ? "REASONING"
        : (features.taskType === "debug" || features.taskType === "code_edit") &&
            features.codeArtifact &&
            base.tier === "SIMPLE"
          ? "MEDIUM"
          : base.tier;
    const tierConfig = tierConfigs[targetTier];
    const configuredCandidates = tierConfig ? getFallbackChain(targetTier, tierConfigs) : [];
    // Evidence candidates join the configured chain, but the host's
    // unavailable set applies to both: the configured side arrives filtered
    // through RulesStrategy, and a dead evidence model must not re-enter here.
    const unavailable = new Set(options.unavailableModels ?? []);
    // `modelPricing` is the host's live catalog view. Do not introduce a
    // built-in fallback that the current gateway does not advertise. These
    // models carry no task evidence, so outside Premium the cheapest one is
    // the first recovery hop; otherwise an outage of the curated chain would
    // jump an Eco turn straight to the most expensive model in the list.
    const verifiedToolFallbacks = features.needsTools
      ? VERIFIED_TOOL_FALLBACKS.filter((model) => options.modelPricing.has(model))
      : [];
    if (options.routingProfile !== "premium") {
      const fallbackCost = (model: string) =>
        estimatedCost(model, options, features.estimatedInputTokens, maxOutputTokens);
      verifiedToolFallbacks.sort((a, b) => fallbackCost(a) - fallbackCost(b));
    }
    const chain = [
      ...new Set([
        ...configuredCandidates,
        ...evidenceCandidates(features.taskType),
        ...verifiedToolFallbacks,
      ]),
    ].filter(
      (model): model is string =>
        typeof model === "string" && model.length > 0 && !unavailable.has(model),
    );
    const eligible = new Set(
      chain.filter((model) => isEligible(model, features, maxOutputTokens, options)),
    );
    // When nothing is eligible the whole chain competes, scored as incapable.
    const eligibleCandidates = eligible.size > 0 ? [...eligible] : chain;
    if (eligibleCandidates.length === 0) return base;
    const profileName =
      options.routingProfile === "eco"
        ? "eco"
        : options.routingProfile === "premium"
          ? "premium"
          : "auto";
    const portfolio = options.config.portfolio ?? DEFAULT_PORTFOLIO_WEIGHTS;
    const band = affinityBand(features);
    const affinityCache = new Map<string, number>();
    const getAffinity = (model: string) => {
      let value = affinityCache.get(model);
      if (value === undefined) {
        value = affinityIn(band, model);
        affinityCache.set(model, value);
      }
      return value;
    };
    const bestAffinity = Math.max(...eligibleCandidates.map(getAffinity));
    const specificAffinity = eligibleCandidates.filter((model) => getAffinity(model) > NEUTRAL_AFFINITY);
    // A tier's fallback list is primarily an availability/recovery chain, not a
    // set of equally validated substitutes.  Re-ranking every fallback lets a
    // cheap generic model displace the curated primary merely because it has a
    // favourable short performance probe.  Only promote models with explicit
    // task affinity; otherwise retain the first capability-eligible tier model.
    const affinityPool = specificAffinity.length > 0 ? specificAffinity : [eligibleCandidates[0]];
    // Generic Terminal work has much wider trajectory variance than a BFCL-like
    // one-turn parallel call. Keep the strong-model safety band, but admit the
    // next capable tier so Auto's cost/reliability score can reject an Opus
    // primary that is materially more expensive without measured benefit.
    const affinityFloorGap = features.terminalToolSignal
      ? Math.max(
          portfolio.affinityFloorGap[profileName],
          features.terminalSafetySensitive ? 0.15 : 0.12,
        )
      : portfolio.affinityFloorGap[profileName];
    const candidates = affinityPool.filter(
      (model) => getAffinity(model) >= bestAffinity - affinityFloorGap,
    );
    const costs = candidates.map((model) =>
      estimatedCost(model, options, features.estimatedInputTokens, maxOutputTokens),
    );
    const finiteCosts = costs.filter(Number.isFinite);
    const minCost = finiteCosts.length > 0 ? Math.min(...finiteCosts) : 0;
    const maxCost = finiteCosts.length > 0 ? Math.max(...finiteCosts) : 1;

    const now = options.now ?? new Date();
    const profileWeights = portfolio[profileName];
    const rankedEntries = candidates
      .map((model, index) => {
        const cost = costs[index];
        // An unpriced candidate costs an unknown amount, so it scores as the
        // most expensive rather than a neutral 0.5 that let it outrank
        // priced models. Pricing presence still never filters a candidate.
        const costScore = !Number.isFinite(cost)
          ? 0
          : maxCost > minCost
            ? 1 - (cost - minCost) / (maxCost - minCost)
            : 0.5;
        const capabilityScore = eligible.has(model) ? 1 : 0;
        const profile = profileScore(model, options, now);
        // Fresh observations can refine affinity. Historical observations fade
        // quickly and never replace task-level RouterBench evidence.
        const observedQuality =
          profile?.quality === undefined
            ? getAffinity(model)
            : getAffinity(model) * (1 - profile.freshness) + profile.quality * profile.freshness;
        // Every observed dimension fades toward its neutral prior as the
        // observation ages, exactly like reliability below. Fading speed
        // toward zero instead ranked any model with a stale probe below a
        // model nobody had measured, which the latter's 0.5 silently won.
        const observedSpeed = profile
          ? profile.speed * profile.freshness + 0.5 * (1 - profile.freshness)
          : 0.5;
        const observedTailSpeed = profile
          ? profile.tailSpeed * profile.freshness + 0.5 * (1 - profile.freshness)
          : 0.5;
        const observedReliability = profile
          ? profile.reliability * profile.freshness + (1 - profile.freshness)
          : 1;
        // Preserve a small amount of the hand-curated fallback order while V3's
        // task affinity and real request constraints do the primary work.
        const legacyScore = 1 - index / Math.max(1, candidates.length - 1);
        const qualityWeight =
          profileWeights.quality + (features.highStakes ? portfolio.highStakesBoost.quality : 0);
        const speedScore = features.latencySensitive ? observedTailSpeed : observedSpeed;
        const speedWeight =
          profileWeights.speed +
          (features.latencySensitive ? portfolio.latencySensitiveSpeedBoost : 0);
        const reliabilityWeight =
          profileWeights.reliability +
          (features.highStakes ? portfolio.highStakesBoost.reliability : 0);
        const score =
          observedQuality * qualityWeight +
          capabilityScore * profileWeights.capability +
          costScore * profileWeights.cost +
          speedScore * speedWeight +
          observedReliability * reliabilityWeight +
          legacyScore * profileWeights.legacy;
        return {
          model,
          score,
          quality: observedQuality,
          cost: costScore,
          speed: speedScore,
          reliability: observedReliability,
        };
      })
      .sort((a, b) => b.score - a.score);
    const scoredModels = rankedEntries.map((item) => item.model);
    // The affinity floor controls which models may compete for the primary;
    // it must not erase availability fallbacks. Append all remaining eligible
    // models in their curated chain order after the scored primary pool.
    const webResearchFallbackOrder = [
      "anthropic/claude-sonnet-5",
      "openai/gpt-5.6-luna",
      "google/gemini-3.6-flash",
      "anthropic/claude-opus-5",
      "anthropic/claude-opus-4.8",
      "openai/gpt-5.3-codex",
    ];
    const ranked =
      features.agentDomain === "web_research"
        ? [
            ...scoredModels,
            ...webResearchFallbackOrder.filter(
              (model) => eligibleCandidates.includes(model) && !scoredModels.includes(model),
            ),
            ...eligibleCandidates.filter(
              (model) => !scoredModels.includes(model) && !webResearchFallbackOrder.includes(model),
            ),
          ]
        : [...scoredModels, ...eligibleCandidates.filter((model) => !scoredModels.includes(model))];

    const model = ranked[0] ?? base.model;
    const selectedTierConfigs: Record<Tier, TierConfig> = {
      ...tierConfigs,
      [targetTier]: { primary: model, fallback: ranked.slice(1) },
    };
    // selectModel only reads the selected tier; retain the complete tier map for host fallback.
    const decision = selectModel(
      targetTier,
      base.confidence,
      "portfolio",
      `${base.reasoning} | v3 task=${features.taskType} agentRisk=${features.agentRisk} deepWebResearch=${features.deepWebResearch} terminalCode=${features.implicitTerminalCode} terminalSafety=${features.terminalSafetySensitive} candidates=${ranked.length}`,
      selectedTierConfigs,
      options.modelPricing,
      features.estimatedInputTokens,
      maxOutputTokens,
      options.routingProfile,
      base.agenticScore,
    );
    return {
      ...decision,
      tierConfigs: selectedTierConfigs,
      profile: base.profile,
      candidates: ranked,
      candidateScores: rankedEntries.map(({ model, score, quality, cost, speed, reliability }) => ({
        model,
        score,
        quality,
        cost,
        speed,
        reliability,
      })),
      taskType: features.taskType,
      routerVersion: "v3-portfolio" as const,
    };
  }
}
