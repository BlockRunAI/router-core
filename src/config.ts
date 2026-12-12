/**
 * Default Routing Config
 *
 * All routing parameters as a TypeScript constant.
 * Operators override via openclaw.yaml plugin config.
 *
 * Scoring uses 15 weighted dimensions with sigmoid confidence calibration.
 */

import type { RoutingConfig } from "./types.js";

export const DEFAULT_ROUTING_CONFIG: RoutingConfig = {
  version: "3.5",
  strategy: "portfolio",
  portfolio: {
    auto: {
      quality: 0.47,
      capability: 0.2,
      cost: 0.18,
      speed: 0.07,
      reliability: 0.03,
      legacy: 0.05,
    },
    eco: {
      quality: 0.36,
      capability: 0.2,
      cost: 0.28,
      speed: 0.1,
      reliability: 0.04,
      legacy: 0.02,
    },
    premium: {
      quality: 0.58,
      capability: 0.2,
      cost: 0.08,
      speed: 0.06,
      reliability: 0.06,
      legacy: 0.02,
    },
    highStakesBoost: { quality: 0.08, reliability: 0.05 },
    latencySensitiveSpeedBoost: 0.08,
    affinityFloorGap: { auto: 0.1, eco: 0.22, premium: 0.05 },
  },

  classifier: {
    // gemini-2.5-flash until Google retired it on 2026-12-01 (the gateways
    // redirect it to 3.5 Flash-Lite). Nothing in this package or ClawRouter
    // reads llmModel today. Before wiring it, note that 3.5 Flash-Lite always
    // thinks (it rejects a thinking budget of 0), so llmMaxTokens 10 may be
    // spent on reasoning before any label is emitted.
    llmModel: "google/gemini-3.5-flash-lite",
    llmMaxTokens: 10,
    llmTemperature: 0,
    promptTruncationChars: 500,
    cacheTtlMs: 3_600_000, // 1 hour
  },

  scoring: {
    tokenCountThresholds: { simple: 50, complex: 500 },

    // Multilingual keywords: EN + ZH + JA + RU + DE + ES + PT + KO + AR
    codeKeywords: [
      // English
      "function",
      "class",
      "import",
      "def",
      "SELECT",
      "async",
      "await",
      "const",
      "let",
      "var",
      "return",
      "```",
      // Chinese
      "函数",
      "类",
      "导入",
      "定义",
      "查询",
      "异步",
      "等待",
      "常量",
      "变量",
      "返回",
      // Japanese
      "関数",
      "クラス",
      "インポート",
      "非同期",
      "定数",
      "変数",
      // Russian
      "функция",
      "класс",
      "импорт",
      "определ",
      "запрос",
      "асинхронный",
      "ожидать",
      "константа",
      "переменная",
      "вернуть",
      // German
      "funktion",
      "klasse",
      "importieren",
      "definieren",
      "abfrage",
      "asynchron",
      "erwarten",
      "konstante",
      "variable",
      "zurückgeben",
      // Spanish
      "función",
      "clase",
      "importar",
      "definir",
      "consulta",
      "asíncrono",
      "esperar",
      "constante",
      "variable",
      "retornar",
      // Portuguese
      "função",
      "classe",
      "importar",
      "definir",
      "consulta",
      "assíncrono",
      "aguardar",
      "constante",
      "variável",
      "retornar",
      // Korean
      "함수",
      "클래스",
      "가져오기",
      "정의",
      "쿼리",
      "비동기",
      "대기",
      "상수",
      "변수",
      "반환",
      // Arabic
      "دالة",
      "فئة",
      "استيراد",
      "تعريف",
      "استعلام",
      "غير متزامن",
      "انتظار",
      "ثابت",
      "متغير",
      "إرجاع",
    ],
    reasoningKeywords: [
      // English
      "prove",
      "theorem",
      "derive",
      "step by step",
      "chain of thought",
      "formally",
      "mathematical",
      "proof",
      "logically",
      // Chinese
      "证明",
      "定理",
      "推导",
      "逐步",
      "思维链",
      "形式化",
      "数学",
      "逻辑",
      // Japanese
      "証明",
      "定理",
      "導出",
      "ステップバイステップ",
      "論理的",
      // Russian
      "доказать",
      "докажи",
      "доказательств",
      "теорема",
      "вывести",
      "шаг за шагом",
      "пошагово",
      "поэтапно",
      "цепочка рассуждений",
      "рассуждени",
      "формально",
      "математически",
      "логически",
      // German
      "beweisen",
      "beweis",
      "theorem",
      "ableiten",
      "schritt für schritt",
      "gedankenkette",
      "formal",
      "mathematisch",
      "logisch",
      // Spanish
      "demostrar",
      "teorema",
      "derivar",
      "paso a paso",
      "cadena de pensamiento",
      "formalmente",
      "matemático",
      "prueba",
      "lógicamente",
      // Portuguese
      "provar",
      "teorema",
      "derivar",
      "passo a passo",
      "cadeia de pensamento",
      "formalmente",
      "matemático",
      "prova",
      "logicamente",
      // Korean
      "증명",
      "정리",
      "도출",
      "단계별",
      "사고의 연쇄",
      "형식적",
      "수학적",
      "논리적",
      // Arabic
      "إثبات",
      "نظرية",
      "اشتقاق",
      "خطوة بخطوة",
      "سلسلة التفكير",
      "رسمياً",
      "رياضي",
      "برهان",
      "منطقياً",
    ],
    simpleKeywords: [
      // English
      "what is",
      "define",
      "translate",
      "hello",
      "yes or no",
      "capital of",
      "how old",
      "who is",
      "when was",
      // Chinese
      "什么是",
      "定义",
      "翻译",
      "你好",
      "是否",
      "首都",
      "多大",
      "谁是",
      "何时",
      // Japanese
      "とは",
      "定義",
      "翻訳",
      "こんにちは",
      "はいかいいえ",
      "首都",
      "誰",
      // Russian
      "что такое",
      "определение",
      "перевести",
      "переведи",
      "привет",
      "да или нет",
      "столица",
      "сколько лет",
      "кто такой",
      "когда",
      "объясни",
      // German
      "was ist",
      "definiere",
      "übersetze",
      "hallo",
      "ja oder nein",
      "hauptstadt",
      "wie alt",
      "wer ist",
      "wann",
      "erkläre",
      // Spanish
      "qué es",
      "definir",
      "traducir",
      "hola",
      "sí o no",
      "capital de",
      "cuántos años",
      "quién es",
      "cuándo",
      // Portuguese
      "o que é",
      "definir",
      "traduzir",
      "olá",
      "sim ou não",
      "capital de",
      "quantos anos",
      "quem é",
      "quando",
      // Korean
      "무엇",
      "정의",
      "번역",
      "안녕하세요",
      "예 또는 아니오",
      "수도",
      "누구",
      "언제",
      // Arabic
      "ما هو",
      "تعريف",
      "ترجم",
      "مرحبا",
      "نعم أو لا",
      "عاصمة",
      "من هو",
      "متى",
    ],
    technicalKeywords: [
      // English
      "algorithm",
      "optimize",
      "architecture",
      "distributed",
      "kubernetes",
      "microservice",
      "database",
      "infrastructure",
      // Chinese
      "算法",
      "优化",
      "架构",
      "分布式",
      "微服务",
      "数据库",
      "基础设施",
      // Japanese
      "アルゴリズム",
      "最適化",
      "アーキテクチャ",
      "分散",
      "マイクロサービス",
      "データベース",
      // Russian
      "алгоритм",
      "оптимизировать",
      "оптимизаци",
      "оптимизируй",
      "архитектура",
      "распределённый",
      "микросервис",
      "база данных",
      "инфраструктура",
      // German
      "algorithmus",
      "optimieren",
      "architektur",
      "verteilt",
      "kubernetes",
      "mikroservice",
      "datenbank",
      "infrastruktur",
      // Spanish
      "algoritmo",
      "optimizar",
      "arquitectura",
      "distribuido",
      "microservicio",
      "base de datos",
      "infraestructura",
      // Portuguese
      "algoritmo",
      "otimizar",
      "arquitetura",
      "distribuído",
      "microsserviço",
      "banco de dados",
      "infraestrutura",
      // Korean
      "알고리즘",
      "최적화",
      "아키텍처",
      "분산",
      "마이크로서비스",
      "데이터베이스",
      "인프라",
      // Arabic
      "خوارزمية",
      "تحسين",
      "بنية",
      "موزع",
      "خدمة مصغرة",
      "قاعدة بيانات",
      "بنية تحتية",
    ],
    creativeKeywords: [
      // English
      "story",
      "poem",
      "compose",
      "brainstorm",
      "creative",
      "imagine",
      "write a",
      // Chinese
      "故事",
      "诗",
      "创作",
      "头脑风暴",
      "创意",
      "想象",
      "写一个",
      // Japanese
      "物語",
      "詩",
      "作曲",
      "ブレインストーム",
      "創造的",
      "想像",
      // Russian
      "история",
      "рассказ",
      "стихотворение",
      "сочинить",
      "сочини",
      "мозговой штурм",
      "творческий",
      "представить",
      "придумай",
      "напиши",
      // German
      "geschichte",
      "gedicht",
      "komponieren",
      "brainstorming",
      "kreativ",
      "vorstellen",
      "schreibe",
      "erzählung",
      // Spanish
      "historia",
      "poema",
      "componer",
      "lluvia de ideas",
      "creativo",
      "imaginar",
      "escribe",
      // Portuguese
      "história",
      "poema",
      "compor",
      "criativo",
      "imaginar",
      "escreva",
      // Korean
      "이야기",
      "시",
      "작곡",
      "브레인스토밍",
      "창의적",
      "상상",
      "작성",
      // Arabic
      "قصة",
      "قصيدة",
      "تأليف",
      "عصف ذهني",
      "إبداعي",
      "تخيل",
      "اكتب",
    ],

    // New dimension keyword lists (multilingual)
    imperativeVerbs: [
      // English
      "build",
      "create",
      "implement",
      "design",
      "develop",
      "construct",
      "generate",
      "deploy",
      "configure",
      "set up",
      // Chinese
      "构建",
      "创建",
      "实现",
      "设计",
      "开发",
      "生成",
      "部署",
      "配置",
      "设置",
      // Japanese
      "構築",
      "作成",
      "実装",
      "設計",
      "開発",
      "生成",
      "デプロイ",
      "設定",
      // Russian
      "построить",
      "построй",
      "создать",
      "создай",
      "реализовать",
      "реализуй",
      "спроектировать",
      "разработать",
      "разработай",
      "сконструировать",
      "сгенерировать",
      "сгенерируй",
      "развернуть",
      "разверни",
      "настроить",
      "настрой",
      // German
      "erstellen",
      "bauen",
      "implementieren",
      "entwerfen",
      "entwickeln",
      "konstruieren",
      "generieren",
      "bereitstellen",
      "konfigurieren",
      "einrichten",
      // Spanish
      "construir",
      "crear",
      "implementar",
      "diseñar",
      "desarrollar",
      "generar",
      "desplegar",
      "configurar",
      // Portuguese
      "construir",
      "criar",
      "implementar",
      "projetar",
      "desenvolver",
      "gerar",
      "implantar",
      "configurar",
      // Korean
      "구축",
      "생성",
      "구현",
      "설계",
      "개발",
      "배포",
      "설정",
      // Arabic
      "بناء",
      "إنشاء",
      "تنفيذ",
      "تصميم",
      "تطوير",
      "توليد",
      "نشر",
      "إعداد",
    ],
    constraintIndicators: [
      // English
      "under",
      "at most",
      "at least",
      "within",
      "no more than",
      "o(",
      "maximum",
      "minimum",
      "limit",
      "budget",
      // Chinese
      "不超过",
      "至少",
      "最多",
      "在内",
      "最大",
      "最小",
      "限制",
      "预算",
      // Japanese
      "以下",
      "最大",
      "最小",
      "制限",
      "予算",
      // Russian
      "не более",
      "не менее",
      "как минимум",
      "в пределах",
      "максимум",
      "минимум",
      "ограничение",
      "бюджет",
      // German
      "höchstens",
      "mindestens",
      "innerhalb",
      "nicht mehr als",
      "maximal",
      "minimal",
      "grenze",
      "budget",
      // Spanish
      "como máximo",
      "al menos",
      "dentro de",
      "no más de",
      "máximo",
      "mínimo",
      "límite",
      "presupuesto",
      // Portuguese
      "no máximo",
      "pelo menos",
      "dentro de",
      "não mais que",
      "máximo",
      "mínimo",
      "limite",
      "orçamento",
      // Korean
      "이하",
      "이상",
      "최대",
      "최소",
      "제한",
      "예산",
      // Arabic
      "على الأكثر",
      "على الأقل",
      "ضمن",
      "لا يزيد عن",
      "أقصى",
      "أدنى",
      "حد",
      "ميزانية",
    ],
    outputFormatKeywords: [
      // English
      "json",
      "yaml",
      "xml",
      "table",
      "csv",
      "markdown",
      "schema",
      "format as",
      "structured",
      // Chinese
      "表格",
      "格式化为",
      "结构化",
      // Japanese
      "テーブル",
      "フォーマット",
      "構造化",
      // Russian
      "таблица",
      "форматировать как",
      "структурированный",
      // German
      "tabelle",
      "formatieren als",
      "strukturiert",
      // Spanish
      "tabla",
      "formatear como",
      "estructurado",
      // Portuguese
      "tabela",
      "formatar como",
      "estruturado",
      // Korean
      "테이블",
      "형식",
      "구조화",
      // Arabic
      "جدول",
      "تنسيق",
      "منظم",
    ],
    referenceKeywords: [
      // English
      "above",
      "below",
      "previous",
      "following",
      "the docs",
      "the api",
      "the code",
      "earlier",
      "attached",
      // Chinese
      "上面",
      "下面",
      "之前",
      "接下来",
      "文档",
      "代码",
      "附件",
      // Japanese
      "上記",
      "下記",
      "前の",
      "次の",
      "ドキュメント",
      "コード",
      // Russian
      "выше",
      "ниже",
      "предыдущий",
      "следующий",
      "документация",
      "код",
      "ранее",
      "вложение",
      // German
      "oben",
      "unten",
      "vorherige",
      "folgende",
      "dokumentation",
      "der code",
      "früher",
      "anhang",
      // Spanish
      "arriba",
      "abajo",
      "anterior",
      "siguiente",
      "documentación",
      "el código",
      "adjunto",
      // Portuguese
      "acima",
      "abaixo",
      "anterior",
      "seguinte",
      "documentação",
      "o código",
      "anexo",
      // Korean
      "위",
      "아래",
      "이전",
      "다음",
      "문서",
      "코드",
      "첨부",
      // Arabic
      "أعلاه",
      "أدناه",
      "السابق",
      "التالي",
      "الوثائق",
      "الكود",
      "مرفق",
    ],
    negationKeywords: [
      // English
      "don't",
      "do not",
      "avoid",
      "never",
      "without",
      "except",
      "exclude",
      "no longer",
      // Chinese
      "不要",
      "避免",
      "从不",
      "没有",
      "除了",
      "排除",
      // Japanese
      "しないで",
      "避ける",
      "決して",
      "なしで",
      "除く",
      // Russian
      "не делай",
      "не надо",
      "нельзя",
      "избегать",
      "никогда",
      "без",
      "кроме",
      "исключить",
      "больше не",
      // German
      "nicht",
      "vermeide",
      "niemals",
      "ohne",
      "außer",
      "ausschließen",
      "nicht mehr",
      // Spanish
      "no hagas",
      "evitar",
      "nunca",
      "sin",
      "excepto",
      "excluir",
      // Portuguese
      "não faça",
      "evitar",
      "nunca",
      "sem",
      "exceto",
      "excluir",
      // Korean
      "하지 마",
      "피하다",
      "절대",
      "없이",
      "제외",
      // Arabic
      "لا تفعل",
      "تجنب",
      "أبداً",
      "بدون",
      "باستثناء",
      "استبعاد",
    ],
    domainSpecificKeywords: [
      // English
      "quantum",
      "fpga",
      "vlsi",
      "risc-v",
      "asic",
      "photonics",
      "genomics",
      "proteomics",
      "topological",
      "homomorphic",
      "zero-knowledge",
      "lattice-based",
      // Chinese
      "量子",
      "光子学",
      "基因组学",
      "蛋白质组学",
      "拓扑",
      "同态",
      "零知识",
      "格密码",
      // Japanese
      "量子",
      "フォトニクス",
      "ゲノミクス",
      "トポロジカル",
      // Russian
      "квантовый",
      "фотоника",
      "геномика",
      "протеомика",
      "топологический",
      "гомоморфный",
      "с нулевым разглашением",
      "на основе решёток",
      // German
      "quanten",
      "photonik",
      "genomik",
      "proteomik",
      "topologisch",
      "homomorph",
      "zero-knowledge",
      "gitterbasiert",
      // Spanish
      "cuántico",
      "fotónica",
      "genómica",
      "proteómica",
      "topológico",
      "homomórfico",
      // Portuguese
      "quântico",
      "fotônica",
      "genômica",
      "proteômica",
      "topológico",
      "homomórfico",
      // Korean
      "양자",
      "포토닉스",
      "유전체학",
      "위상",
      "동형",
      // Arabic
      "كمي",
      "ضوئيات",
      "جينوميات",
      "طوبولوجي",
      "تماثلي",
    ],

    // Agentic task keywords - file ops, execution, multi-step, iterative work
    // Pruned: removed overly common words like "then", "first", "run", "test", "build"
    agenticTaskKeywords: [
      // English - File operations (clearly agentic)
      "read file",
      "read the file",
      "look at",
      "check the",
      "open the",
      "edit",
      "modify",
      "update the",
      "change the",
      "write to",
      "create file",
      // English - Execution (specific commands only)
      "execute",
      "deploy",
      "install",
      "npm",
      "pip",
      "compile",
      // English - Multi-step patterns (specific only)
      "after that",
      "and also",
      "once done",
      "step 1",
      "step 2",
      // English - Iterative work
      "fix",
      "debug",
      "until it works",
      "keep trying",
      "iterate",
      "make sure",
      "verify",
      "confirm",
      // Chinese (keep specific ones)
      "读取文件",
      "查看",
      "打开",
      "编辑",
      "修改",
      "更新",
      "创建",
      "执行",
      "部署",
      "安装",
      "第一步",
      "第二步",
      "修复",
      "调试",
      "直到",
      "确认",
      "验证",
      // Spanish
      "leer archivo",
      "editar",
      "modificar",
      "actualizar",
      "ejecutar",
      "desplegar",
      "instalar",
      "paso 1",
      "paso 2",
      "arreglar",
      "depurar",
      "verificar",
      // Portuguese
      "ler arquivo",
      "editar",
      "modificar",
      "atualizar",
      "executar",
      "implantar",
      "instalar",
      "passo 1",
      "passo 2",
      "corrigir",
      "depurar",
      "verificar",
      // Korean
      "파일 읽기",
      "편집",
      "수정",
      "업데이트",
      "실행",
      "배포",
      "설치",
      "단계 1",
      "단계 2",
      "디버그",
      "확인",
      // Arabic
      "قراءة ملف",
      "تحرير",
      "تعديل",
      "تحديث",
      "تنفيذ",
      "نشر",
      "تثبيت",
      "الخطوة 1",
      "الخطوة 2",
      "إصلاح",
      "تصحيح",
      "تحقق",
    ],

    // Dimension weights (sum to 1.0)
    dimensionWeights: {
      tokenCount: 0.08,
      codePresence: 0.15,
      reasoningMarkers: 0.18,
      technicalTerms: 0.1,
      creativeMarkers: 0.05,
      simpleIndicators: 0.02, // Reduced from 0.12 to make room for agenticTask
      multiStepPatterns: 0.12,
      questionComplexity: 0.05,
      imperativeVerbs: 0.03,
      constraintCount: 0.04,
      outputFormat: 0.03,
      referenceComplexity: 0.02,
      negationComplexity: 0.01,
      domainSpecificity: 0.02,
      agenticTask: 0.04, // Reduced - agentic signals influence tier selection, not dominate it
    },

    // Tier boundaries on weighted score axis
    tierBoundaries: {
      simpleMedium: 0.0,
      mediumComplex: 0.3, // Raised from 0.18 - prevent simple tasks from reaching expensive COMPLEX tier
      complexReasoning: 0.5, // Raised from 0.4 - reserve for true reasoning tasks
    },

    // Sigmoid steepness for confidence calibration
    confidenceSteepness: 12,
    // Below this confidence → ambiguous (null tier)
    confidenceThreshold: 0.7,
  },

  // ─── Tier chains ───
  //
  // Catalog refresh 2026-08-29 (V3.5). Every chain below names only models
  // the public catalog lists (GET https://blockrun.ai/api/v1/models). Ids the
  // gateway withholds (`hidden: true`) — kimi-k2.5/k2.6/k2.7, the grok-4-fast
  // and grok-4-1-fast pairs, grok-4-0709, claude-opus-4.6, gemini-3-pro-preview,
  // the whole `free/*` namespace — were removed everywhere, including fallback
  // rungs, so a routed model is always one a user can find on blockrun.ai/models.
  //
  // Primaries moved only where portfolio.ts already carries calibration
  // evidence for the successor (Sonnet 5 over Sonnet 4.6, GPT-5 Mini for
  // agentic MEDIUM, Gemini 3.5 Flash where Kimi K2.7 was). Newcomers with no
  // trajectory evidence yet (gemini-3.6-flash, glm-5.3, glm-5.3-flash,
  // gpt-5.6-luna, grok-4.3, minimax-m3, qwen3.7-plus) enter as fallback rungs;
  // promotion waits for a calibration run, because version recency is not a
  // quality signal.
  //
  // Latency figures in comments are the 2026-08-29 gateway probe
  // (model-profiles.generated.json); prices are the catalog list.
  //
  // Retirements 2026-11-24 (owner-approved; the gateways redirect each id
  // before pricing, so a stale name here is a silent model swap, not an error):
  //  - google/gemini-3.5-flash -> google/gemini-3.6-flash. Google has served
  //    3.6 Flash under the 3.5 name since ~2026-10-10. Each 3.5 rung now names
  //    3.6 at the same position; where 3.6 already sat in the same chain, the
  //    later of the two is dropped, so the order of the models actually served
  //    is unchanged. 3.6 inherits 3.5's affinity values, carried, not measured
  //    (portfolio.ts).
  //  - openai/o4-mini (and o1, o3-mini) -> openai/gpt-5.4-mini, at the same
  //    position. Dead at OpenAI since 2026-10-23 and on Azure since 2026-11-19.
  //
  // Retirements 2026-12-01 (Google retires Gemini 2.5; the gateways redirect):
  //  - google/gemini-2.5-flash -> google/gemini-3.5-flash-lite (same
  //    $0.30/$2.50), in place, with the same dedupe rule. 3.5 Flash-Lite has
  //    no vision tag where 2.5 Flash had one, so a SIMPLE vision turn now
  //    falls past it to the next vision-capable rung instead of reaching a
  //    redirected model that would drop the image.
  //  - google/gemini-2.5-pro -> google/gemini-3.8-flash ($0.75/$3.75), in
  //    place.
  //
  // Retirements 2026-12-11 (OpenAI shuts down o3, gpt-5-mini and gpt-5-nano —
  // developers.openai.com/api/docs/deprecations, notice 2026-06-11; the
  // gateways redirect each and quote the successor):
  //  - openai/o3 -> openai/gpt-5.4-mini ($2/$8 -> $0.75/$4.50). Both o3 rungs
  //    (auto and premium REASONING) sat directly behind gpt-5.4-mini, so they
  //    are dropped by the dedupe rule; the order actually served is unchanged.
  //  - openai/gpt-5-mini -> openai/gpt-5.6-luna ($0.25/$2 -> $0.20/$1.20), in
  //    place as the agentic MEDIUM primary. Luna inherits gpt-5-mini's
  //    affinity values, CARRIED, not measured (portfolio.ts) — gpt-5-mini is a
  //    reasoning model and luna runs without reasoning, so those values are a
  //    placeholder until a Terminal-Bench/tau2 run on luna.
  //  - openai/gpt-5-nano is NOT redirected (owner decision 2026-11-24): the
  //    gateways keep serving it from Azure at its own $0.05/$0.40 until
  //    2027-02-09. It is hidden and in no chain, and none is added.
  //
  // Retirements 2026-12-11 (no provider serves Xiaomi MiMo V2.5 or V2.5 Pro;
  // the gateways redirect both to deepseek/deepseek-v4.1-flash — blockrun
  // CAT-025b): neither sat in a configured chain. mimo-v2.5 is dropped from
  // VERIFIED_TOOL_FALLBACKS (portfolio.ts), where the successor already sits.
  //
  // Generation refresh 2026-11-27 (owner-approved). Nothing below is retired
  // at the gateway — every id it replaces still answers on both chains. The
  // rule: a fallback rung, or a primary with no calibration behind it, moves
  // to the same family's newer model when that model costs the same or less
  // and is tool-verified. Primaries carrying measured trajectory evidence
  // (Sonnet 5, GPT-4o Mini, Gemini 3.1 Pro's long-context lead) stay until a
  // calibration run says otherwise, and so do the measured values in
  // portfolio.ts (BFCL parallel, GPQA, MGSM, BrowseComp, tau2, Terminal-Bench)
  // and the evidence pools that reach them.
  //
  // Calibration 2026-11-27 (paired runs, results in portfolio.ts): both of
  // those primaries STAY.
  //  - Sonnet 5 vs Sonnet 5.5: 5.5 is not worse on any band that could be run
  //    (GPQA better beyond noise, MGSM, BFCL and a reduced tau2 slice tied or
  //    ahead), but Sonnet 5's Terminal-Bench and BrowseComp bands, which make
  //    it the agentic COMPLEX/REASONING and premium REASONING default, need a
  //    Docker host and the RouterBench Franklin host and were not rerun.
  //    Sonnet 5.5 stays the in-family hot swap behind it and gets its own
  //    measured values in the bands that were run.
  //  - GPT-4o Mini vs GPT-6 Luna: Luna is worse beyond noise on BFCL parallel
  //    calls (18/30 vs 26/30) while ahead on the tau2 slice (6/8 vs 4/8):
  //    mixed evidence, so the agentic SIMPLE primary stays.
  //  - claude-opus-5 / -4.8 / -4.7 ($5/$25) -> claude-opus-5.5 ($4/$20), with
  //    opus-5 kept directly behind it as the in-family hot swap; 4.8 and 4.7
  //    leave the chains.
  //  - claude-sonnet-4.6 ($3/$15) -> claude-sonnet-5.5 ($2/$10), in place.
  //  - grok-4.5 -> grok-4.7 (both $2/$6), in place.
  //  - gpt-5.4-nano ($0.20/$1.25) -> gpt-6-luna ($0.10/$0.50), in place.
  //  - gpt-5.5 ($5/$30) and gpt-5.4 ($2.50/$15), adjacent in three COMPLEX
  //    chains -> one gpt-6.2-sol rung ($2/$10; tool call, 3/3 completions,
  //    6.3s mean on the 2026-11-27 probe). gpt-5.6-terra stays where it is.
  //  - premiumTiers.COMPLEX primary: claude-fable-5 ($10/$50) ->
  //    claude-opus-5.5 ($4/$20), owner decision. Fable 5.2 ($8/$40) is served
  //    on Base only (Solana answers 503 and does not list it), so it is in no
  //    chain; Fable 5 leaves the chains.

  // Auto (balanced) tier configs - current default smart routing
  tiers: {
    SIMPLE: {
      // Was google/gemini-2.5-flash (60% retention, best, in the 2026-03 run)
      // until its 2026-12-01 retirement. 3.5 Flash-Lite is what the gateways
      // serve under that name from then on; it was this chain's second
      // fallback and is dropped there.
      primary: "google/gemini-3.5-flash-lite", // $0.30/$2.50, 1M ctx, thinking mode, no vision
      fallback: [
        "google/gemini-3-flash-preview", // $0.50/$3 — GPQA 5/6 in the 2026-07 calibration
        "deepseek/deepseek-chat", // $0.14/$0.28, 1M ctx
        "google/gemini-3.1-flash-lite", // $0.25/$1.50, 1M ctx
        "openai/gpt-5.6-luna", // $0.20/$1.20, 1M ctx — GPT-5.6 cost tier (cut 2026-07-30)
        "openai/gpt-6-luna", // $0.10/$0.50, 1M ctx, vision + tools — gpt-5.4-nano's successor (2026-11-27)
        "google/gemini-2.5-flash-lite", // $0.10/$0.40
        "nvidia/nemotron-3.5-lightning", // FREE backstop — NVIDIA free tier (probed 2026-08-30)
      ],
    },
    MEDIUM: {
      // Was moonshot/kimi-k2.7 (hidden 2026-08), then Gemini 3.5 Flash — the
      // calibrated successor (MGSM 5/5, GPQA 4/6, extraction band) — until its
      // 2026-11-24 retirement. 3.6 Flash is what Google served under that name
      // since ~10-10; it was this chain's first fallback and is dropped there.
      primary: "google/gemini-3.6-flash", // $0.75/$3.75, 1M ctx, vision + tools — 3.5's affinity, carried
      fallback: [
        "zai/glm-5.3-flash", // $0.15/$0.50, 1M ctx, vision + tools verified live 2026-08-27
        "openai/gpt-5.6-terra", // $2/$12, 1M ctx — GPT-5.6 balanced tier
        "google/gemini-3-flash-preview", // $0.50/$3
        "deepseek/deepseek-chat", // $0.14/$0.28
        "google/gemini-3.5-flash-lite", // $0.30/$2.50 — 2.5 Flash's successor (retired 2026-12-01)
        "minimax/minimax-m3", // $0.30/$1.20, 1M ctx
        "google/gemini-3.1-flash-lite", // $0.25/$1.50
        "openai/gpt-5.6-luna", // $0.20/$1.20
        "google/gemini-2.5-flash-lite", // $0.10/$0.40
      ],
    },
    COMPLEX: {
      primary: "google/gemini-3.1-pro", // $2/$12 — proven long-context flagship (portfolio.ts long_context lead)
      fallback: [
        "google/gemini-3.6-flash", // $0.75/$3.75 — Pro-level quality at Flash price (Google's claim); also 3.5 Flash's successor (3.5 retired 2026-11-24 and was the next rung)
        "anthropic/claude-sonnet-5", // $2/$10 — near-Opus quality, tau2 + Terminal-Bench calibrated
        "xai/grok-4.7", // $2/$6 — 503-resistant, independent infra (grok-4.5's successor, 2026-11-27)
        "google/gemini-3.8-flash", // $0.75/$3.75 — 2.5 Pro's successor (retired 2026-12-01)
        "anthropic/claude-sonnet-5.5", // $2/$10 — sonnet-4.6's successor (2026-11-27)
        "openai/gpt-5.6-terra", // $2/$12 — GPT-5.6 balanced tier (Sol excluded: #202)
        "openai/gpt-6.2-sol", // $2/$10, vision + tools (probed 2026-11-27) — replaces gpt-5.5 ($5/$30) and gpt-5.4 ($2.50/$15)
        "zai/glm-5.3", // $1.40/$4.40, 1M ctx, always-on thinking — verified live 2026-08-19
        "moonshot/kimi-k3.1-pro", // $2/$10, 1M ctx — Moonshot flagship (K3 successor)
        "deepseek/deepseek-v4-pro", // $1.32/$3.96 — strongest open-weight reasoner
        "deepseek/deepseek-chat", // $0.14/$0.28 — cheap last resort
        "google/gemini-3.5-flash-lite", // $0.30/$2.50 — 2.5 Flash's successor (retired 2026-12-01)
      ],
    },
    REASONING: {
      // Was xai/grok-4-1-fast-reasoning ($0.20/$0.50, hidden 2026-08). DeepSeek
      // Reasoner is the cheapest listed reasoner at the same 1M context.
      primary: "deepseek/deepseek-reasoner", // $0.14/$0.28, 1M ctx
      fallback: [
        "deepseek/deepseek-v4-pro", // $1.32/$3.96 — calibrated reasoning band 0.95
        "xai/grok-4.3", // $1.25/$2.50, 1M ctx — xAI reasoning model, vision
        "qwen/qwen3.7-plus", // $0.32/$1.28, 1M ctx — reasoning; needs a generous max_tokens (thinking is billed)
        "google/gemini-3.6-flash", // $0.75/$3.75 — 3.5 Flash's successor (MGSM 5/5 on 3.5, carried)
        "openai/gpt-5.4-mini", // $0.75/$4.50 — o4-mini's and o3's successor (retired 2026-11-24 and 2026-12-11; o3 was the next rung)
      ],
    },
  },

  // Eco tier configs - absolute cheapest (blockrun/eco)
  ecoTiers: {
    SIMPLE: {
      primary: "nvidia/nemotron-3.5-lightning", // FREE — NVIDIA free tier flagship, 1M ctx
      fallback: [
        // Was nvidia/nemotron-3-nano-30b until blockrun delisted it on 2026-09-08
        // (NVIDIA deprovisioned it for the account — a structured per-account
        // 404). nano-omni is blockrun's own redirect target for that id, so this
        // follows the same rule as the head: the router and the gateway name the
        // same model.
        "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", // FREE — nano-30b's successor, 256K ctx
        // The free head keeps rotting with NVIDIA's hosting (deepseek-v4-flash
        // 410 2026-08-12, seed-oss-36b 410 2026-08-03, gpt-oss-120b/20b 400
        // 2026-08-21, and on 2026-08-30 FOUR of the five visible free models at
        // once — step-3.7-flash, nemotron-nano-9b-v2 and nemotron-nano-12b-v2-vl
        // all 410, mistral-nemotron hung). Each retirement retargets the two
        // free rungs to the current free tier; the paid rungs below never move.
        // The head follows blockrun's own redirect of the model it replaces, so
        // the router and the gateway never name different models.
        "google/gemini-2.5-flash-lite", // $0.10/$0.40 — cheapest paid rung
        "zai/glm-5.3-flash", // $0.15/$0.50, 1M ctx, vision + tools
        "openai/gpt-5.6-luna", // $0.20/$1.20, 1M ctx
        "openai/gpt-6-luna", // $0.10/$0.50 — gpt-5.4-nano's successor (2026-11-27)
        "google/gemini-3.1-flash-lite", // $0.25/$1.50
      ],
    },
    MEDIUM: {
      primary: "zai/glm-5.3-flash", // $0.15/$0.50, 1M ctx, vision + tools verified live — cheapest full-capability model
      fallback: [
        "deepseek/deepseek-chat", // $0.14/$0.28
        "google/gemini-3.1-flash-lite", // $0.25/$1.50
        "openai/gpt-5.6-luna", // $0.20/$1.20
        "openai/gpt-6-luna", // $0.10/$0.50 — gpt-5.4-nano's successor (2026-11-27)
        "google/gemini-2.5-flash-lite", // $0.10/$0.40
        "google/gemini-3.5-flash-lite", // $0.30/$2.50 — 2.5 Flash's successor (retired 2026-12-01)
      ],
    },
    COMPLEX: {
      primary: "zai/glm-5.3-flash", // $0.15/$0.50, 1M ctx
      fallback: [
        "deepseek/deepseek-chat", // $0.14/$0.28, 1M ctx
        "minimax/minimax-m3", // $0.30/$1.20, 1M ctx
        "deepseek/deepseek-v4-pro", // $1.32/$3.96
        "google/gemini-3.1-flash-lite", // $0.25/$1.50
        "google/gemini-3.5-flash-lite", // $0.30/$2.50 — 2.5 Flash's successor (retired 2026-12-01)
      ],
    },
    REASONING: {
      primary: "deepseek/deepseek-reasoner", // $0.14/$0.28, 1M ctx — cheapest listed reasoner
      fallback: [
        "deepseek/deepseek-v4-pro", // $1.32/$3.96
        "qwen/qwen3.7-plus", // $0.32/$1.28 — reasoning
        "minimax/minimax-m3", // $0.30/$1.20 — reasoning + coding
        "zai/glm-5.3-flash", // $0.15/$0.50 — reasoning tokens alongside content
      ],
    },
  },

  // Premium tier configs - best quality (blockrun/premium)
  // codex=complex coding, flash=simple coding, sonnet=reasoning/instructions, opus=architecture/PM/audits
  premiumTiers: {
    SIMPLE: {
      // Was moonshot/kimi-k2.7 (hidden 2026-08), then Gemini 3.5 Flash until
      // its 2026-11-24 retirement; 3.6 Flash was the first fallback and is
      // dropped there.
      primary: "google/gemini-3.6-flash", // $0.75/$3.75, 1M ctx, vision + tools — 3.5's affinity, carried
      fallback: [
        "anthropic/claude-haiku-5.5", // $0.10/$0.50, 1M ctx — haiku-4.5's successor (2026-12-06)
        "zai/glm-5.3", // $1.40/$4.40, 1M ctx
        "google/gemini-3.5-flash-lite", // $0.30/$2.50 — written where 2.5 Flash sat (retired 2026-12-01); the duplicate after it is dropped
        "deepseek/deepseek-chat", // $0.14/$0.28
      ],
    },
    MEDIUM: {
      primary: "openai/gpt-5.3-codex", // $1.75/$14 - 400K context, 128K output — code_edit/debug lead (portfolio.ts)
      fallback: [
        "anthropic/claude-sonnet-5", // $2/$10 — code_agent band 0.98
        "moonshot/kimi-k3.1-pro", // $2/$10, 1M ctx — Moonshot flagship
        "zai/glm-5.3", // $1.40/$4.40 — long-horizon coding
        "google/gemini-3.6-flash", // $0.75/$3.75 (3.5 Flash, the next rung, retired 2026-11-24)
        "google/gemini-3.8-flash", // $0.75/$3.75 — 2.5 Pro's successor (retired 2026-12-01)
        "xai/grok-4.7", // $2/$6 — grok-4.5's successor (2026-11-27)
        "anthropic/claude-sonnet-5.5", // $2/$10 — sonnet-4.6's successor (2026-11-27)
        "openai/gpt-5.6-terra", // $2/$12
      ],
    },
    COMPLEX: {
      // fable-5 was promoted here 2026-06-11, force-reverted 2026-06-13 when Anthropic
      // withdrew the offer, and restored 2026-07-14 when BlockRun relisted it.
      // 2026-11-27 (owner decision): Opus 5.5 takes the slot. Fable 5.2 is
      // Base-only (Solana 503s it), and Fable 5 / 5.1 cost 2.5x Opus 5.5.
      primary: "anthropic/claude-opus-5.5", // $4/$20, 1M ctx, adaptive thinking, vision + tools (probed 2026-11-27)
      // Fallback chain de-Gemini'd 2026-04-22: when Anthropic 503s, Gemini is
      // also prone to "high demand" 503s (correlated failure — everyone falls
      // back to Google at the same time). Prefer in-family → xAI → Moonshot →
      // OpenAI flagship → Z.AI → DeepSeek → NVIDIA free instead.
      fallback: [
        "anthropic/claude-opus-5", // in-family hot swap first ($5/$25, 1M ctx + adaptive thinking); 4.8 and 4.7 left 2026-11-27
        "anthropic/claude-sonnet-5", // Sonnet-tier drop-down, near-Opus quality
        "anthropic/claude-sonnet-5.5", // $2/$10 — sonnet-4.6's successor (2026-11-27)
        "xai/grok-4.7", // xAI flagship — 503-resistant, direct-xAI SKU
        "moonshot/kimi-k3.1-pro", // Moonshot flagship, independent infra
        "openai/gpt-5.6-terra", // GPT-5.6 balanced tier — stable (Sol excluded: #202)
        "openai/gpt-6.2-sol", // OpenAI flagship tier, $2/$10 — replaces gpt-5.5 and gpt-5.4 (2026-11-27)
        "openai/gpt-5.3-codex",
        "zai/glm-5.3", // Z.AI flagship, 1M ctx
        "deepseek/deepseek-v4-pro", // strongest open-weight reasoner
        "deepseek/deepseek-chat", // Cheap, reliable
        "nvidia/nemotron-3.5-lightning", // NVIDIA free ultimate backstop
      ],
    },
    REASONING: {
      // Sonnet 5 promoted over Sonnet 4.6 (same price; reasoning band 0.98 for both,
      // plus Sonnet 5's tau2/BrowseComp trajectory evidence).
      primary: "anthropic/claude-sonnet-5", // $2/$10, 1M ctx, adaptive thinking
      fallback: [
        "anthropic/claude-sonnet-5.5", // in-family hot swap — same cost (sonnet-4.6's successor, 2026-11-27)
        "anthropic/claude-opus-5.5", // Newest flagship Opus w/ adaptive thinking, $4/$20
        "anthropic/claude-opus-5", // Prior flagship Opus — in-family hot swap ($5/$25)
        "xai/grok-4.7", // reasoning band 0.94 (grok-4.5's prior, carried)
        "deepseek/deepseek-v4-pro", // reasoning band 0.95
        "xai/grok-4.3", // $1.25/$2.50 — xAI reasoning model
        "openai/gpt-5.4-mini", // $0.75/$4.50 — o4-mini's and o3's successor (retired 2026-11-24 and 2026-12-11; o3 was the next rung)
      ],
    },
  },

  // Agentic tier configs - models that excel at multi-step autonomous tasks
  agenticTiers: {
    SIMPLE: {
      // 2026-11-27: kept over GPT-6 Luna ($0.10/$0.50) — BFCL 49/60 vs 41/60 on
      // the pinned slice, parallel rows 26/30 vs 18/30 (portfolio.ts).
      primary: "openai/gpt-4o-mini", // $0.15/$0.60 - best tool compliance at lowest cost
      fallback: [
        "openai/gpt-5.6-luna", // $0.20/$1.20 — lightweight agentic tier of GPT-5.6
        "zai/glm-5.3-flash", // $0.15/$0.50 — tool calls verified live 2026-08-27
        "anthropic/claude-haiku-5.5", // $0.10/$0.50, 1M ctx — haiku-4.5's successor (2026-12-06)
        "google/gemini-3.5-flash-lite", // $0.30/$2.50 — 2.5 Flash's successor (retired 2026-12-01)
      ],
    },
    MEDIUM: {
      // Was moonshot/kimi-k2.7 (hidden 2026-08), then GPT-5 Mini — which
      // carries the Terminal-Bench and tau2 trajectory evidence in
      // portfolio.ts — until its 2026-12-11 retirement. GPT-5.6 Luna is what
      // the gateways serve under that name from then on.
      primary: "openai/gpt-5.6-luna", // $0.20/$1.20, 1M ctx, vision + tools — gpt-5-mini's affinity (4/7 Terminal-Bench, 5/6 tau2 airline), carried
      fallback: [
        "google/gemini-3.6-flash", // $0.75/$3.75 — tool_agent band 0.88 (3.5's, carried)
        "zai/glm-5.3-flash", // $0.15/$0.50 — tools verified
        "openai/gpt-5.6-terra", // $2/$12
        "openai/gpt-4o-mini", // $0.15/$0.60 — reliable tool calling
        "anthropic/claude-haiku-5.5", // $0.10/$0.50, 1M ctx — haiku-4.5's successor (2026-12-06)
        "deepseek/deepseek-chat", // $0.14/$0.28
        "moonshot/kimi-k3.1-pro", // $2/$10 — tool_agent band 0.85
      ],
    },
    COMPLEX: {
      // Sonnet 5 promoted over Sonnet 4.6: tau2 airline + retail reward 1.0,
      // Terminal-Bench safety band lead (portfolio.ts).
      primary: "anthropic/claude-sonnet-5", // $2/$10 — best agentic quality per trajectory evidence
      // Fallback chain de-Gemini'd 2026-04-22: Gemini's "high demand" 503s
      // correlate with Anthropic outages (everyone falls back together).
      // Prefer 503-resistant providers first.
      fallback: [
        "anthropic/claude-sonnet-5.5", // in-family hot swap — same cost (sonnet-4.6's successor, 2026-11-27)
        "anthropic/claude-opus-5.5", // Newest flagship Opus — in-family hot swap, $4/$20
        "anthropic/claude-opus-5", // Prior flagship Opus — in-family hot swap ($5/$25)
        "xai/grok-4.7", // xAI flagship — strong tool use, independent infra
        "moonshot/kimi-k3.1-pro", // Moonshot flagship — independent infra
        "openai/gpt-5.6-terra", // GPT-5.6 balanced tier — stable (Sol excluded: #202)
        "openai/gpt-6.2-sol", // OpenAI flagship tier, $2/$10, tools verified — replaces gpt-5.5 and gpt-5.4 (2026-11-27)
        "openai/gpt-5.3-codex", // code_agent lead
        "zai/glm-5.3", // long-horizon coding
        "deepseek/deepseek-v4-pro", // retail high-risk 3/3
        "deepseek/deepseek-chat", // cheap, reliable
        "nvidia/nemotron-3.5-lightning", // NVIDIA free ultimate backstop
      ],
    },
    REASONING: {
      primary: "anthropic/claude-sonnet-5", // $2/$10 — strong tool use + adaptive thinking
      fallback: [
        "anthropic/claude-sonnet-5.5", // in-family hot swap — same cost (sonnet-4.6's successor, 2026-11-27)
        "anthropic/claude-opus-5.5", // Newest flagship Opus w/ adaptive thinking, $4/$20
        "anthropic/claude-opus-5", // Prior flagship Opus — in-family hot swap ($5/$25)
        "xai/grok-4.7", // reasoning band 0.94 (grok-4.5's prior, carried)
        "deepseek/deepseek-v4-pro", // reasoning band 0.95
        "deepseek/deepseek-reasoner", // $0.14/$0.28
      ],
    },
  },

  // Time-windowed promotions — auto-applied when active, ignored when expired.
  // The GLM-5.1 launch promo (2026-04-01 → 2026-05-01) was the last entry and
  // has expired; the list is kept empty so the mechanism stays wired.
  promotions: [],

  overrides: {
    maxTokensForceComplex: 100_000,
    structuredOutputMinTier: "MEDIUM",
    ambiguousDefaultTier: "MEDIUM",
    // agenticMode left undefined → auto-detect via tools/agenticScore.
    // Set to `true` to force agentic tiers; `false` to disable them entirely.
  },
};
