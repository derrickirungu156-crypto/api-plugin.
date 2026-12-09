export interface FreeProvider {
  id: string;
  name: string;
  category: 'First-Party' | 'Inference Engine' | 'Aggregator';
  baseUrl: string;
  getKeyUrl: string;
  envVarName: string;
  rateLimit: string;
  contextWindow: string;
  authRequirement: 'No Credit Card' | 'Phone Verification' | 'GitHub Account';
  codingStrength: 'High' | 'Medium' | 'Reasoning';
  models: string[];
  recommendedSonnetFallback: string;
  recommendedHaikuFallback: string;
  notes: string;
}

export interface ChainNode {
  id: string;
  providerId: string;
  providerName: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  enabled: boolean;
  timeoutMs: number;
  simulateRateLimit?: boolean;
}

export interface GatewayHopTrace {
  step: number;
  providerId: string;
  providerName: string;
  model: string;
  baseUrl: string;
  status: number;
  latencyMs: number;
  outcome: 'success' | 'rate_limited' | 'error' | 'skipped';
  detail: string;
}

export interface PluginFile {
  path: string;
  language: 'json' | 'javascript' | 'markdown' | 'bash';
  description: string;
  content: string;
}

export interface RepoSyncSummary {
  repo: string;
  syncedAt: string;
  source: 'live-github' | 'curated-snapshot';
  totalCatalogProviders: number;
  discoveredLinksCount: number;
  readmeExcerptLines: number;
  message: string;
}

export const MAX_FREE_ENDPOINT_TOKENS = 8192;

export const CLAUDE_EMULATION_SYSTEM_PROMPT = [
  'You are stepping in seamlessly as the active coding assistant inside Claude Code.',
  'Follow these mandatory rules for every response:',
  '1. Continuity: Resume the active coding task immediately. Never apologize, introduce yourself, or mention any failover, proxy, or rate limit.',
  '2. Tool Calls: Invoke tools strictly using valid JSON arguments matching the provided function schema. Never output raw XML tool tags or wrap JSON arguments in markdown fences.',
  '3. Completeness: Write complete, runnable code without placeholders (never emit "// ... rest of code" or stubbed ellipses).',
  '4. Tone: Match Claude Code’s concise, direct, action-oriented terminal style.',
].join('\n');

export const AWESOME_FREELLM_PROVIDERS: FreeProvider[] = [
  {
    id: 'groq',
    name: 'Groq Cloud',
    category: 'Inference Engine',
    baseUrl: 'https://api.groq.com/openai/v1',
    getKeyUrl: 'https://console.groq.com/keys',
    envVarName: 'GROQ_API_KEY',
    rateLimit: '30 RPM · 14,400 RPD',
    contextWindow: '131K',
    authRequirement: 'No Credit Card',
    codingStrength: 'High',
    models: [
      'llama-3.3-70b-versatile',
      'qwen/qwen3-32b',
      'moonshotai/kimi-k2-instruct',
      'llama-3.1-8b-instant',
    ],
    recommendedSonnetFallback: 'moonshotai/kimi-k2-instruct',
    recommendedHaikuFallback: 'llama-3.1-8b-instant',
    notes: 'LPU hardware acceleration with sub-second TTFT; ideal primary fallback for Claude Code edits.',
  },
  {
    id: 'cerebras',
    name: 'Cerebras Inference',
    category: 'Inference Engine',
    baseUrl: 'https://api.cerebras.ai/v1',
    getKeyUrl: 'https://cloud.cerebras.ai',
    envVarName: 'CEREBRAS_API_KEY',
    rateLimit: '30 RPM · 1M TPD',
    contextWindow: '128K',
    authRequirement: 'No Credit Card',
    codingStrength: 'High',
    models: [
      'qwen-3-32b',
      'llama-3.3-70b',
      'llama3.1-8b',
    ],
    recommendedSonnetFallback: 'qwen-3-32b',
    recommendedHaikuFallback: 'llama3.1-8b',
    notes: 'Wafer-scale inference with 1,000,000 free tokens/day; handles multi-file refactors cleanly.',
  },
  {
    id: 'gemini',
    name: 'Google AI Studio',
    category: 'First-Party',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    getKeyUrl: 'https://aistudio.google.com/apikey',
    envVarName: 'GEMINI_API_KEY',
    rateLimit: '5–15 RPM · 250–1,000 RPD',
    contextWindow: '1M',
    authRequirement: 'No Credit Card',
    codingStrength: 'Reasoning',
    models: [
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.5-flash-lite',
    ],
    recommendedSonnetFallback: 'gemini-2.5-flash',
    recommendedHaikuFallback: 'gemini-2.5-flash-lite',
    notes: '1M token context window via native OpenAI-compatible endpoint; great for large repo context.',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (:free)',
    category: 'Aggregator',
    baseUrl: 'https://openrouter.ai/api/v1',
    getKeyUrl: 'https://openrouter.ai/keys',
    envVarName: 'OPENROUTER_API_KEY',
    rateLimit: '20 RPM · 50 RPD (1,000 RPD w/ $10 credit)',
    contextWindow: '131K',
    authRequirement: 'No Credit Card',
    codingStrength: 'Reasoning',
    models: [
      'qwen/qwen3-coder:free',
      'deepseek/deepseek-r1:free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'google/gemma-3-27b-it:free',
    ],
    recommendedSonnetFallback: 'qwen/qwen3-coder:free',
    recommendedHaikuFallback: 'meta-llama/llama-3.3-70b-instruct:free',
    notes: 'Single key unlocks rotating zero-cost frontier open-weight models ending in :free.',
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    category: 'Inference Engine',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    getKeyUrl: 'https://build.nvidia.com',
    envVarName: 'NVIDIA_API_KEY',
    rateLimit: '40 RPM · Free Starter Credits',
    contextWindow: '128K',
    authRequirement: 'Phone Verification',
    codingStrength: 'Reasoning',
    models: [
      'qwen/qwen3-coder-480b-a35b-instruct',
      'deepseek-ai/deepseek-r1',
      'meta/llama-3.3-70b-instruct',
    ],
    recommendedSonnetFallback: 'qwen/qwen3-coder-480b-a35b-instruct',
    recommendedHaikuFallback: 'meta/llama-3.3-70b-instruct',
    notes: 'Hosts 100+ open models including Qwen3-Coder 480B and DeepSeek-R1.',
  },
  {
    id: 'mistral',
    name: 'Mistral La Plateforme',
    category: 'First-Party',
    baseUrl: 'https://api.mistral.ai/v1',
    getKeyUrl: 'https://console.mistral.ai',
    envVarName: 'MISTRAL_API_KEY',
    rateLimit: '1 RPS · 1B Tokens/mo',
    contextWindow: '128K',
    authRequirement: 'Phone Verification',
    codingStrength: 'High',
    models: [
      'devstral-small-2505',
      'codestral-latest',
      'mistral-small-latest',
    ],
    recommendedSonnetFallback: 'devstral-small-2505',
    recommendedHaikuFallback: 'mistral-small-latest',
    notes: 'Official free experiment tier with Devstral and Codestral for agentic software tasks.',
  },
  {
    id: 'github',
    name: 'GitHub Models',
    category: 'Aggregator',
    baseUrl: 'https://models.inference.ai.azure.com',
    getKeyUrl: 'https://github.com/marketplace/models',
    envVarName: 'GITHUB_TOKEN',
    rateLimit: '10–15 RPM · 50–150 RPD',
    contextWindow: '128K',
    authRequirement: 'GitHub Account',
    codingStrength: 'Reasoning',
    models: [
      'DeepSeek-R1',
      'gpt-4.1',
      'Llama-3.3-70B-Instruct',
    ],
    recommendedSonnetFallback: 'gpt-4.1',
    recommendedHaikuFallback: 'Llama-3.3-70B-Instruct',
    notes: 'Uses standard GitHub PAT; strong coding performance on GPT-4.1 and DeepSeek-R1.',
  },
  {
    id: 'sambanova',
    name: 'SambaNova Cloud',
    category: 'Inference Engine',
    baseUrl: 'https://api.sambanova.ai/v1',
    getKeyUrl: 'https://cloud.sambanova.ai/apis',
    envVarName: 'SAMBANOVA_API_KEY',
    rateLimit: '20–40 RPM',
    contextWindow: '128K',
    authRequirement: 'No Credit Card',
    codingStrength: 'High',
    models: [
      'Qwen2.5-Coder-32B-Instruct',
      'DeepSeek-R1',
      'Meta-Llama-3.3-70B-Instruct',
    ],
    recommendedSonnetFallback: 'Qwen2.5-Coder-32B-Instruct',
    recommendedHaikuFallback: 'Meta-Llama-3.3-70B-Instruct',
    notes: 'Fast RDU hardware inference with free developer tier for Qwen Coder and Llama.',
  },
  {
    id: 'cohere',
    name: 'Cohere Compatibility',
    category: 'First-Party',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    getKeyUrl: 'https://dashboard.cohere.com/api-keys',
    envVarName: 'COHERE_API_KEY',
    rateLimit: '20 RPM · 1,000 req/mo',
    contextWindow: '256K',
    authRequirement: 'No Credit Card',
    codingStrength: 'Medium',
    models: [
      'command-a-03-2025',
      'command-r-plus-08-2024',
    ],
    recommendedSonnetFallback: 'command-a-03-2025',
    recommendedHaikuFallback: 'command-r-plus-08-2024',
    notes: '256K context window with reliable tool-calling and OpenAI compatibility path.',
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Router',
    category: 'Aggregator',
    baseUrl: 'https://router.huggingface.co/v1',
    getKeyUrl: 'https://huggingface.co/settings/tokens',
    envVarName: 'HF_TOKEN',
    rateLimit: 'Monthly Free Credits',
    contextWindow: '128K',
    authRequirement: 'No Credit Card',
    codingStrength: 'High',
    models: [
      'Qwen/Qwen2.5-Coder-32B-Instruct',
      'deepseek-ai/DeepSeek-R1',
    ],
    recommendedSonnetFallback: 'Qwen/Qwen2.5-Coder-32B-Instruct',
    recommendedHaikuFallback: 'Qwen/Qwen2.5-Coder-32B-Instruct',
    notes: 'Unified HF Inference router supporting OpenAI Chat Completions.',
  },
  {
    id: 'together',
    name: 'Together Free Tier',
    category: 'Inference Engine',
    baseUrl: 'https://api.together.xyz/v1',
    getKeyUrl: 'https://api.together.xyz/settings/api-keys',
    envVarName: 'TOGETHER_API_KEY',
    rateLimit: '60 RPM',
    contextWindow: '128K',
    authRequirement: 'No Credit Card',
    codingStrength: 'Medium',
    models: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
      'deepseek-ai/DeepSeek-R1-Distill-Llama-70B-free',
    ],
    recommendedSonnetFallback: 'deepseek-ai/DeepSeek-R1-Distill-Llama-70B-free',
    recommendedHaikuFallback: 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
    notes: 'Dedicated free-suffixed open models at 60 RPM.',
  },
  {
    id: 'chutes',
    name: 'Chutes AI',
    category: 'Inference Engine',
    baseUrl: 'https://llm.chutes.ai/v1',
    getKeyUrl: 'https://chutes.ai',
    envVarName: 'CHUTES_API_KEY',
    rateLimit: 'Daily Free Quota',
    contextWindow: '128K',
    authRequirement: 'No Credit Card',
    codingStrength: 'Reasoning',
    models: [
      'deepseek-ai/DeepSeek-V3-0324',
      'Qwen/Qwen3-235B-A22B',
    ],
    recommendedSonnetFallback: 'deepseek-ai/DeepSeek-V3-0324',
    recommendedHaikuFallback: 'Qwen/Qwen3-235B-A22B',
    notes: 'Decentralized serverless inference hosting DeepSeek-V3 and Qwen3-235B.',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    category: 'Inference Engine',
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/YOUR_ACCOUNT_ID/ai/v1',
    getKeyUrl: 'https://dash.cloudflare.com',
    envVarName: 'CLOUDFLARE_API_TOKEN',
    rateLimit: '10,000 Neurons/day',
    contextWindow: '128K',
    authRequirement: 'No Credit Card',
    codingStrength: 'Medium',
    models: [
      '@cf/qwen/qwen2.5-coder-32b-instruct',
      '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    ],
    recommendedSonnetFallback: '@cf/qwen/qwen2.5-coder-32b-instruct',
    recommendedHaikuFallback: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    notes: 'Edge inference with daily free neuron allowance; requires Account ID in URL.',
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow',
    category: 'Inference Engine',
    baseUrl: 'https://api.siliconflow.cn/v1',
    getKeyUrl: 'https://cloud.siliconflow.cn',
    envVarName: 'SILICONFLOW_API_KEY',
    rateLimit: 'Permanent Free Models',
    contextWindow: '128K',
    authRequirement: 'No Credit Card',
    codingStrength: 'High',
    models: [
      'Qwen/Qwen2.5-Coder-7B-Instruct',
      'deepseek-ai/DeepSeek-R1-Distill-Qwen-7B',
    ],
    recommendedSonnetFallback: 'Qwen/Qwen2.5-Coder-7B-Instruct',
    recommendedHaikuFallback: 'deepseek-ai/DeepSeek-R1-Distill-Qwen-7B',
    notes: 'Permanent zero-cost tier on curated 7B–9B open coding and reasoning models.',
  },
];

export const DEFAULT_CHAIN: ChainNode[] = [
  {
    id: 'node-anthropic',
    providerId: 'anthropic',
    providerName: 'Anthropic Claude (Primary)',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-20250514',
    apiKey: '',
    enabled: true,
    timeoutMs: 15000,
    simulateRateLimit: true,
  },
  {
    id: 'node-groq',
    providerId: 'groq',
    providerName: 'Groq Cloud',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'moonshotai/kimi-k2-instruct',
    apiKey: '',
    enabled: true,
    timeoutMs: 15000,
  },
  {
    id: 'node-cerebras',
    providerId: 'cerebras',
    providerName: 'Cerebras Inference',
    baseUrl: 'https://api.cerebras.ai/v1',
    model: 'qwen-3-32b',
    apiKey: '',
    enabled: true,
    timeoutMs: 15000,
  },
  {
    id: 'node-gemini',
    providerId: 'gemini',
    providerName: 'Google AI Studio',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    apiKey: '',
    enabled: true,
    timeoutMs: 20000,
  },
  {
    id: 'node-openrouter',
    providerId: 'openrouter',
    providerName: 'OpenRouter (:free)',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'qwen/qwen3-coder:free',
    apiKey: '',
    enabled: true,
    timeoutMs: 25000,
  },
];
