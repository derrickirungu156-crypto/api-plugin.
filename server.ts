import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import dotenv from 'dotenv';
import {
  AWESOME_FREELLM_PROVIDERS,
  CLAUDE_EMULATION_SYSTEM_PROMPT,
  DEFAULT_CHAIN,
  MAX_FREE_ENDPOINT_TOKENS,
  type ChainNode,
  type GatewayHopTrace,
} from './src/data/providers.ts';

dotenv.config();

const app = express();
app.use(express.json({ limit: '4mb' }));

const REPO_RAW_URL =
  'https://raw.githubusercontent.com/open-free-llm-api/awesome-freellm-apis/main/README.md';

interface AnthropicContentBlock {
  type: 'text' | 'tool_use' | 'tool_result';
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: string | Array<{ type: string; text?: string }>;
}

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicContentBlock[];
}

interface AnthropicTool {
  name: string;
  description?: string;
  input_schema: Record<string, unknown>;
}

interface AnthropicRequestBody {
  model?: string;
  max_tokens?: number;
  temperature?: number;
  system?: string | Array<{ type: string; text?: string }>;
  messages?: AnthropicMessage[];
  tools?: AnthropicTool[];
  stream?: boolean;
  chain?: ChainNode[];
  dryRun?: boolean;
}

function extractSystemText(system: AnthropicRequestBody['system']): string {
  if (!system) return '';
  if (typeof system === 'string') return system;
  if (Array.isArray(system)) {
    return system
      .filter((b) => b.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join('\n');
  }
  return '';
}

function toOpenAIMessages(body: AnthropicRequestBody) {
  const openAIMessages: Array<Record<string, unknown>> = [];
  const systemText = extractSystemText(body.system);
  const combinedSystem = systemText
    ? `${CLAUDE_EMULATION_SYSTEM_PROMPT}\n\n${systemText}`
    : CLAUDE_EMULATION_SYSTEM_PROMPT;
  openAIMessages.push({ role: 'system', content: combinedSystem });

  for (const msg of body.messages ?? []) {
    if (typeof msg.content === 'string') {
      openAIMessages.push({ role: msg.role, content: msg.content });
      continue;
    }

    if (!Array.isArray(msg.content)) continue;

    if (msg.role === 'assistant') {
      const textParts: string[] = [];
      const toolCalls: Array<Record<string, unknown>> = [];

      for (const block of msg.content) {
        if (block.type === 'text' && block.text) {
          textParts.push(block.text);
        } else if (block.type === 'tool_use' && block.name) {
          toolCalls.push({
            id: block.id || `call_${Math.random().toString(36).slice(2, 10)}`,
            type: 'function',
            function: {
              name: block.name,
              arguments: JSON.stringify(block.input ?? {}),
            },
          });
        }
      }

      const assistantMsg: Record<string, unknown> = {
        role: 'assistant',
        content: textParts.length > 0 ? textParts.join('\n') : null,
      };
      if (toolCalls.length > 0) {
        assistantMsg.tool_calls = toolCalls;
      }
      openAIMessages.push(assistantMsg);
    } else {
      const textParts: string[] = [];
      for (const block of msg.content) {
        if (block.type === 'text' && block.text) {
          textParts.push(block.text);
        } else if (block.type === 'tool_result') {
          const resultStr =
            typeof block.content === 'string'
              ? block.content
              : Array.isArray(block.content)
                ? block.content.map((c) => c.text ?? '').join('\n')
                : '';
          openAIMessages.push({
            role: 'tool',
            tool_call_id: block.tool_use_id || 'tool_call',
            content: resultStr,
          });
        }
      }
      if (textParts.length > 0) {
        openAIMessages.push({ role: 'user', content: textParts.join('\n') });
      }
    }
  }

  return openAIMessages;
}

function anthropicToolsToOpenAI(tools?: AnthropicTool[]) {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  return tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description ?? '',
      parameters: t.input_schema ?? { type: 'object', properties: {} },
    },
  }));
}

function parseToolArguments(rawArgs: unknown): Record<string, unknown> {
  if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
    return rawArgs as Record<string, unknown>;
  }
  if (typeof rawArgs !== 'string') {
    return {};
  }
  const stripped = rawArgs
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!stripped) return {};
  try {
    const parsed = JSON.parse(stripped);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : { value: parsed };
  } catch {
    return { raw: rawArgs };
  }
}

function toAnthropicResponse(
  openAIJson: Record<string, unknown>,
  requestedModel: string,
  servedBy: { providerName: string; model: string }
) {
  const choices = Array.isArray(openAIJson.choices) ? openAIJson.choices : [];
  const firstChoice = (choices[0] as Record<string, unknown>) ?? {};
  const message = (firstChoice.message as Record<string, unknown>) ?? {};
  const finishReason = firstChoice.finish_reason as string | undefined;

  const contentBlocks: Array<Record<string, unknown>> = [];
  if (typeof message.content === 'string' && message.content.length > 0) {
    contentBlocks.push({ type: 'text', text: message.content });
  }

  if (Array.isArray(message.tool_calls)) {
    for (const tc of message.tool_calls as Array<Record<string, unknown>>) {
      const fn = (tc.function as Record<string, unknown>) ?? {};
      const parsedArgs = parseToolArguments(fn.arguments);
      contentBlocks.push({
        type: 'tool_use',
        id: (tc.id as string) || `toolu_${Math.random().toString(36).slice(2, 10)}`,
        name: (fn.name as string) || 'unknown_tool',
        input: parsedArgs,
      });
    }
  }

  if (contentBlocks.length === 0) {
    contentBlocks.push({ type: 'text', text: '' });
  }

  const usageObj = (openAIJson.usage as Record<string, number>) ?? {};
  const stopReason =
    finishReason === 'tool_calls'
      ? 'tool_use'
      : finishReason === 'length'
        ? 'max_tokens'
        : 'end_turn';

  return {
    id: `msg_freellm_${Date.now().toString(36)}`,
    type: 'message',
    role: 'assistant',
    model: `${requestedModel} (routed -> ${servedBy.providerName}/${servedBy.model})`,
    content: contentBlocks,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: {
      input_tokens: usageObj.prompt_tokens ?? 0,
      output_tokens: usageObj.completion_tokens ?? 0,
    },
  };
}

function sendAnthropicSSE(
  res: express.Response,
  anthropicObj: Record<string, unknown>,
  extraHeaders?: Record<string, string>
) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    ...(extraHeaders ?? {}),
  });
  res.flushHeaders?.();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  send('message_start', {
    type: 'message_start',
    message: {
      ...anthropicObj,
      content: [],
      stop_reason: null,
      stop_sequence: null,
    },
  });

  const blocks = Array.isArray(anthropicObj.content)
    ? (anthropicObj.content as Array<Record<string, unknown>>)
    : [];

  blocks.forEach((block, idx) => {
    if (block.type === 'text') {
      send('content_block_start', {
        type: 'content_block_start',
        index: idx,
        content_block: { type: 'text', text: '' },
      });
      const text = typeof block.text === 'string' ? block.text : '';
      const chunkSize = 48;
      for (let offset = 0; offset < text.length || offset === 0; offset += chunkSize) {
        send('content_block_delta', {
          type: 'content_block_delta',
          index: idx,
          delta: { type: 'text_delta', text: text.slice(offset, offset + chunkSize) },
        });
        if (text.length === 0) break;
      }
      send('content_block_stop', { type: 'content_block_stop', index: idx });
    } else if (block.type === 'tool_use') {
      send('content_block_start', {
        type: 'content_block_start',
        index: idx,
        content_block: {
          type: 'tool_use',
          id: block.id,
          name: block.name,
          input: {},
        },
      });
      send('content_block_delta', {
        type: 'content_block_delta',
        index: idx,
        delta: {
          type: 'input_json_delta',
          partial_json: JSON.stringify(block.input ?? {}),
        },
      });
      send('content_block_stop', { type: 'content_block_stop', index: idx });
    }
  });

  const usageObj = (anthropicObj.usage as Record<string, number>) ?? {};
  send('message_delta', {
    type: 'message_delta',
    delta: {
      stop_reason: (anthropicObj.stop_reason as string) ?? 'end_turn',
      stop_sequence: null,
    },
    usage: {
      output_tokens: usageObj.output_tokens ?? 0,
    },
  });
  send('message_stop', { type: 'message_stop' });
  res.end();
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'freellm-claude-fallback' });
});

app.get('/api/repo/sync', async (_req, res) => {
  const syncedAt = new Date().toISOString();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(REPO_RAW_URL, {
      signal: controller.signal,
      headers: { 'User-Agent': 'FreeLLM-Claude-Plugin-Studio' },
    });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`GitHub returned HTTP ${response.status}`);
    }

    const markdown = await response.text();
    const lines = markdown.split('\n');
    const urls = markdown.match(/https?:\/\/[^\s)>\]"']+/g) ?? [];
    const uniqueHosts = new Set(
      urls
        .map((u) => {
          try {
            return new URL(u).hostname;
          } catch {
            return '';
          }
        })
        .filter(Boolean)
    );

    res.json({
      repo: 'open-free-llm-api/awesome-freellm-apis',
      syncedAt,
      source: 'live-github',
      totalCatalogProviders: AWESOME_FREELLM_PROVIDERS.length,
      discoveredLinksCount: uniqueHosts.size,
      readmeExcerptLines: lines.length,
      message: `Synced live README (${lines.length} lines, ${uniqueHosts.size} unique provider domains) from open-free-llm-api/awesome-freellm-apis.`,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Network unavailable';
    res.json({
      repo: 'open-free-llm-api/awesome-freellm-apis',
      syncedAt,
      source: 'curated-snapshot',
      totalCatalogProviders: AWESOME_FREELLM_PROVIDERS.length,
      discoveredLinksCount: AWESOME_FREELLM_PROVIDERS.length,
      readmeExcerptLines: 0,
      message: `Using verified local snapshot (${AWESOME_FREELLM_PROVIDERS.length} providers). Live GitHub fetch skipped: ${reason}`,
    });
  }
});

async function handleAnthropicMessages(req: express.Request, res: express.Response) {
  const body = (req.body ?? {}) as AnthropicRequestBody;
  const requestedModel = body.model || 'claude-sonnet-4-20250514';
  const isPlaygroundEnvelope = Array.isArray(body.chain);
  const chain: ChainNode[] = isPlaygroundEnvelope ? body.chain! : DEFAULT_CHAIN;
  const dryRun = Boolean(body.dryRun);
  const clampedFreeMaxTokens = Math.min(body.max_tokens || 4096, MAX_FREE_ENDPOINT_TOKENS);
  const traces: GatewayHopTrace[] = [];

  if (chain.length === 0) {
    res.status(400).json({
      type: 'error',
      error: {
        type: 'invalid_request_error',
        message: 'No failover chain provided. Add at least one provider in the Failover Chain builder.',
      },
      traces,
    });
    return;
  }

  const openAIMessages = toOpenAIMessages(body);
  const openAITools = anthropicToolsToOpenAI(body.tools);

  for (let i = 0; i < chain.length; i++) {
    const node = chain[i];
    if (!node.enabled) {
      traces.push({
        step: i + 1,
        providerId: node.providerId,
        providerName: node.providerName,
        model: node.model,
        baseUrl: node.baseUrl,
        status: 0,
        latencyMs: 0,
        outcome: 'skipped',
        detail: 'Node disabled in chain.',
      });
      continue;
    }

    const startedAt = Date.now();

    if (node.simulateRateLimit) {
      traces.push({
        step: i + 1,
        providerId: node.providerId,
        providerName: node.providerName,
        model: node.model,
        baseUrl: node.baseUrl,
        status: 429,
        latencyMs: 42,
        outcome: 'rate_limited',
        detail: 'Simulated 429 rate_limit_error (Claude limit reached) -> failing over to next node.',
      });
      continue;
    }

    if (dryRun && !node.apiKey.trim()) {
      const promptPreview =
        openAIMessages.filter((m) => m.role === 'user').slice(-1)[0]?.content ?? '';
      const simulatedPayload = {
        id: `chatcmpl_dryrun_${Date.now().toString(36)}`,
        choices: [
          {
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: `[Dry-Run Failover Success via ${node.providerName} (${node.model})]\n\nAnthropic Messages API payload was translated to OpenAI Chat Completions format (${openAIMessages.length} message(s)) and routed after upstream rate-limit failover.\n\nPrompt received: "${String(promptPreview).slice(0, 140)}"\n\nEnter a real free API key for ${node.providerName} to execute live inference against ${node.baseUrl}/chat/completions.`,
            },
          },
        ],
        usage: {
          prompt_tokens: Math.max(12, Math.round(JSON.stringify(openAIMessages).length / 4)),
          completion_tokens: 68,
        },
      };

      traces.push({
        step: i + 1,
        providerId: node.providerId,
        providerName: node.providerName,
        model: node.model,
        baseUrl: node.baseUrl,
        status: 200,
        latencyMs: Date.now() - startedAt + 18,
        outcome: 'success',
        detail: `Dry-run schema translation succeeded on ${node.providerName}.`,
      });

      const anthropicResponse = toAnthropicResponse(simulatedPayload, requestedModel, {
        providerName: node.providerName,
        model: node.model,
      });

      const translatedRequest = {
        endpoint: `${node.baseUrl.replace(/\/$/, '')}/chat/completions`,
        model: node.model,
        messages: openAIMessages,
        max_tokens: clampedFreeMaxTokens,
        ...(openAITools ? { tools: openAITools } : {}),
      };

      if (body.stream) {
        sendAnthropicSSE(res, anthropicResponse, {
          'X-Failover-Traces': JSON.stringify(traces),
          'X-Served-By': `${node.providerName} (${node.model})`,
          'X-Clamped-Max-Tokens': String(clampedFreeMaxTokens),
        });
        return;
      }

      if (!isPlaygroundEnvelope) {
        res.status(200).json(anthropicResponse);
        return;
      }

      res.status(200).json({
        response: anthropicResponse,
        servedBy: {
          providerId: node.providerId,
          providerName: node.providerName,
          model: node.model,
        },
        translatedOpenAIRequest: translatedRequest,
        traces,
      });
      return;
    }

    if (!node.apiKey.trim()) {
      traces.push({
        step: i + 1,
        providerId: node.providerId,
        providerName: node.providerName,
        model: node.model,
        baseUrl: node.baseUrl,
        status: 401,
        latencyMs: 1,
        outcome: 'skipped',
        detail: 'No API key configured for this node; advancing to next provider.',
      });
      continue;
    }

    // Native Anthropic endpoint vs OpenAI-compatible free endpoint
    const isAnthropicDirect = node.providerId === 'anthropic';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), node.timeoutMs || 15000);

    try {
      if (isAnthropicDirect) {
        const upstreamRes = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': node.apiKey.trim(),
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: node.model || requestedModel,
            max_tokens: body.max_tokens ?? 1024,
            ...(body.system ? { system: body.system } : {}),
            messages: body.messages ?? [],
            ...(body.tools ? { tools: body.tools } : {}),
          }),
        });
        clearTimeout(timer);
        const latencyMs = Date.now() - startedAt;

        if (upstreamRes.status === 429 || upstreamRes.status === 529 || upstreamRes.status >= 500) {
          const errText = await upstreamRes.text();
          traces.push({
            step: i + 1,
            providerId: node.providerId,
            providerName: node.providerName,
            model: node.model,
            baseUrl: node.baseUrl,
            status: upstreamRes.status,
            latencyMs,
            outcome: 'rate_limited',
            detail: `HTTP ${upstreamRes.status}: ${errText.slice(0, 140)}`,
          });
          continue;
        }

        if (!upstreamRes.ok) {
          const errText = await upstreamRes.text();
          traces.push({
            step: i + 1,
            providerId: node.providerId,
            providerName: node.providerName,
            model: node.model,
            baseUrl: node.baseUrl,
            status: upstreamRes.status,
            latencyMs,
            outcome: 'error',
            detail: `HTTP ${upstreamRes.status}: ${errText.slice(0, 140)}`,
          });
          continue;
        }

        const anthropicJson = (await upstreamRes.json()) as Record<string, unknown>;
        traces.push({
          step: i + 1,
          providerId: node.providerId,
          providerName: node.providerName,
          model: node.model,
          baseUrl: node.baseUrl,
          status: 200,
          latencyMs,
          outcome: 'success',
          detail: 'Primary Anthropic API responded cleanly.',
        });

        if (body.stream) {
          sendAnthropicSSE(res, anthropicJson, {
            'X-Failover-Traces': JSON.stringify(traces),
            'X-Served-By': `${node.providerName} (${node.model})`,
          });
          return;
        }

        if (!isPlaygroundEnvelope) {
          res.status(200).json(anthropicJson);
          return;
        }

        res.status(200).json({
          response: anthropicJson,
          servedBy: {
            providerId: node.providerId,
            providerName: node.providerName,
            model: node.model,
          },
          translatedOpenAIRequest: null,
          traces,
        });
        return;
      }

      const targetUrl = `${node.baseUrl.replace(/\/$/, '')}/chat/completions`;
      const openAIPayload = {
        model: node.model,
        messages: openAIMessages,
        max_tokens: clampedFreeMaxTokens,
        ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
        ...(openAITools ? { tools: openAITools } : {}),
        stream: false,
      };

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${node.apiKey.trim()}`,
      };
      if (node.providerId === 'openrouter') {
        headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
        headers['X-Title'] = 'FreeLLM Claude Fallback';
      }

      const upstreamRes = await fetch(targetUrl, {
        method: 'POST',
        signal: controller.signal,
        headers,
        body: JSON.stringify(openAIPayload),
      });
      clearTimeout(timer);
      const latencyMs = Date.now() - startedAt;

      if (
        upstreamRes.status === 429 ||
        upstreamRes.status === 402 ||
        upstreamRes.status === 503 ||
        upstreamRes.status >= 500
      ) {
        const errText = await upstreamRes.text();
        traces.push({
          step: i + 1,
          providerId: node.providerId,
          providerName: node.providerName,
          model: node.model,
          baseUrl: node.baseUrl,
          status: upstreamRes.status,
          latencyMs,
          outcome: 'rate_limited',
          detail: `HTTP ${upstreamRes.status}: ${errText.slice(0, 140)}`,
        });
        continue;
      }

      if (!upstreamRes.ok) {
        const errText = await upstreamRes.text();
        traces.push({
          step: i + 1,
          providerId: node.providerId,
          providerName: node.providerName,
          model: node.model,
          baseUrl: node.baseUrl,
          status: upstreamRes.status,
          latencyMs,
          outcome: 'error',
          detail: `HTTP ${upstreamRes.status}: ${errText.slice(0, 140)}`,
        });
        continue;
      }

      const openAIJson = (await upstreamRes.json()) as Record<string, unknown>;
      const anthropicResponse = toAnthropicResponse(openAIJson, requestedModel, {
        providerName: node.providerName,
        model: node.model,
      });

      traces.push({
        step: i + 1,
        providerId: node.providerId,
        providerName: node.providerName,
        model: node.model,
        baseUrl: node.baseUrl,
        status: 200,
        latencyMs,
        outcome: 'success',
        detail: `Translated and served via ${node.providerName}.`,
      });

      if (body.stream) {
        sendAnthropicSSE(res, anthropicResponse, {
          'X-Failover-Traces': JSON.stringify(traces),
          'X-Served-By': `${node.providerName} (${node.model})`,
          'X-Clamped-Max-Tokens': String(clampedFreeMaxTokens),
        });
        return;
      }

      if (!isPlaygroundEnvelope) {
        res.status(200).json(anthropicResponse);
        return;
      }

      res.status(200).json({
        response: anthropicResponse,
        servedBy: {
          providerId: node.providerId,
          providerName: node.providerName,
          model: node.model,
        },
        translatedOpenAIRequest: {
          endpoint: targetUrl,
          ...openAIPayload,
        },
        traces,
      });
      return;
    } catch (err) {
      clearTimeout(timer);
      traces.push({
        step: i + 1,
        providerId: node.providerId,
        providerName: node.providerName,
        model: node.model,
        baseUrl: node.baseUrl,
        status: 504,
        latencyMs: Date.now() - startedAt,
        outcome: 'error',
        detail: err instanceof Error ? err.message : 'Upstream fetch error',
      });
    }
  }

  res.status(503).json({
    type: 'error',
    error: {
      type: 'overloaded_error',
      message:
        'All configured failover providers were exhausted, skipped (missing key), or rate-limited. Enable Dry Run or add a free API key to a fallback node.',
    },
    traces,
  });
}

app.post('/api/anthropic/v1/messages', handleAnthropicMessages);
app.post('/v1/messages', handleAnthropicMessages);

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FreeLLM Claude Fallback server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
