import {
  AWESOME_FREELLM_PROVIDERS,
  CLAUDE_EMULATION_SYSTEM_PROMPT,
  MAX_FREE_ENDPOINT_TOKENS,
  type ChainNode,
  type PluginFile,
} from '../data/providers';

export interface PluginConfigOptions {
  proxyPort: number;
  sonnetFallbackModel: string;
  haikuFallbackModel: string;
  opusFallbackModel: string;
}

function getEnvVarForProvider(providerId: string): string {
  if (providerId === 'anthropic') return 'ANTHROPIC_UPSTREAM_KEY';
  const match = AWESOME_FREELLM_PROVIDERS.find((p) => p.id === providerId);
  return match?.envVarName ?? `${providerId.toUpperCase()}_API_KEY`;
}

export function generatePluginFiles(
  chain: ChainNode[],
  options: PluginConfigOptions
): PluginFile[] {
  const enabledChain = chain.filter((n) => n.enabled);
  const proxyUrl = `http://127.0.0.1:${options.proxyPort}`;

  const chainConfig = enabledChain.map((node) => ({
    id: node.id,
    providerId: node.providerId,
    providerName: node.providerName,
    baseUrl: node.baseUrl,
    model: node.model,
    envVar: getEnvVarForProvider(node.providerId),
    timeoutMs: node.timeoutMs,
  }));

  const pluginJson = JSON.stringify(
    {
      name: 'claude-freellm-fallback',
      version: '1.0.0',
      description:
        'Automatic Anthropic-to-OpenAI failover proxy and MCP toolkit powered by open-free-llm-api/awesome-freellm-apis when Claude rate limits are reached.',
      author: {
        name: 'FreeLLM Claude Fallback',
        url: 'https://github.com/open-free-llm-api/awesome-freellm-apis',
      },
      keywords: ['claude-code', 'failover', 'free-llm-api', 'proxy', 'mcp'],
    },
    null,
    2
  );

  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        'freellm-fallback': {
          command: 'node',
          args: ['${CLAUDE_PLUGIN_ROOT}/scripts/mcp-server.mjs'],
          env: {
            FREELLM_PROXY_URL: proxyUrl,
          },
        },
      },
    },
    null,
    2
  );

  const hooksJson = JSON.stringify(
    {
      hooks: {
        SessionStart: [
          {
            matcher: '*',
            hooks: [
              {
                type: 'command',
                command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/check-proxy.mjs"',
              },
            ],
          },
        ],
      },
    },
    null,
    2
  );

  const configJson = JSON.stringify(
    {
      port: options.proxyPort,
      host: '127.0.0.1',
      modelTierMap: {
        sonnet: options.sonnetFallbackModel,
        haiku: options.haikuFallbackModel,
        opus: options.opusFallbackModel,
      },
      chain: chainConfig,
    },
    null,
    2
  );

  const envExampleLines = [
    '# Export your free API keys from open-free-llm-api/awesome-freellm-apis',
    '# Optional primary Anthropic key (if empty, proxy routes straight to free providers)',
    'ANTHROPIC_UPSTREAM_KEY=""',
    ...Array.from(
      new Set(
        enabledChain
          .filter((n) => n.providerId !== 'anthropic')
          .map((n) => `${getEnvVarForProvider(n.providerId)}=""`)
      )
    ),
  ].join('\n');

  const checkProxyMjs = `#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

const req = http.get(\`http://\${config.host}:\${config.port}/health\`, { timeout: 800 }, (res) => {
  if (res.statusCode === 200) {
    console.log(\`[freellm-fallback] Gateway active on http://\${config.host}:\${config.port} (\${config.chain.length} nodes)\`);
  }
  res.resume();
});

req.on('error', () => {
  console.log(\`[freellm-fallback] Tip: Start local failover proxy with: node "\${path.join(__dirname, 'proxy-server.mjs')}"\`);
});
`;

  const proxyServerMjs = `#!/usr/bin/env node
/**
 * Claude Code FreeLLM Failover Proxy
 * Translates Anthropic /v1/messages requests to OpenAI-compatible endpoints
 * indexed in open-free-llm-api/awesome-freellm-apis with automatic 429 failover.
 * Zero external npm dependencies (Node.js 18+ required).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));

const CLAUDE_EMULATION_SYSTEM_PROMPT = ${JSON.stringify(CLAUDE_EMULATION_SYSTEM_PROMPT)};
const MAX_FREE_ENDPOINT_TOKENS = ${MAX_FREE_ENDPOINT_TOKENS};

function resolveFallbackModel(requestedModel, nodeModel) {
  const lower = (requestedModel || '').toLowerCase();
  if (lower.includes('haiku') && config.modelTierMap?.haiku) {
    return nodeModel || config.modelTierMap.haiku;
  }
  if (lower.includes('opus') && config.modelTierMap?.opus) {
    return nodeModel || config.modelTierMap.opus;
  }
  return nodeModel || config.modelTierMap?.sonnet || requestedModel;
}

function extractSystemText(system) {
  if (!system) return '';
  if (typeof system === 'string') return system;
  if (Array.isArray(system)) {
    return system.filter((b) => b.type === 'text' && b.text).map((b) => b.text).join('\\n');
  }
  return '';
}

function toOpenAIMessages(body) {
  const out = [];
  const sys = extractSystemText(body.system);
  const combinedSystem = sys
    ? \`\${CLAUDE_EMULATION_SYSTEM_PROMPT}\\n\\n\${sys}\`
    : CLAUDE_EMULATION_SYSTEM_PROMPT;
  out.push({ role: 'system', content: combinedSystem });

  for (const msg of body.messages || []) {
    if (typeof msg.content === 'string') {
      out.push({ role: msg.role, content: msg.content });
      continue;
    }
    if (!Array.isArray(msg.content)) continue;

    if (msg.role === 'assistant') {
      const texts = [];
      const toolCalls = [];
      for (const b of msg.content) {
        if (b.type === 'text' && b.text) texts.push(b.text);
        if (b.type === 'tool_use') {
          toolCalls.push({
            id: b.id || 'call_' + Math.random().toString(36).slice(2, 9),
            type: 'function',
            function: { name: b.name, arguments: JSON.stringify(b.input || {}) },
          });
        }
      }
      const entry = { role: 'assistant', content: texts.join('\\n') || null };
      if (toolCalls.length > 0) entry.tool_calls = toolCalls;
      out.push(entry);
    } else {
      const texts = [];
      for (const b of msg.content) {
        if (b.type === 'text' && b.text) texts.push(b.text);
        if (b.type === 'tool_result') {
          const content = typeof b.content === 'string'
            ? b.content
            : Array.isArray(b.content)
              ? b.content.map((c) => c.text || '').join('\\n')
              : '';
          out.push({ role: 'tool', tool_call_id: b.tool_use_id || 'call', content });
        }
      }
      if (texts.length > 0) out.push({ role: 'user', content: texts.join('\\n') });
    }
  }
  return out;
}

function toOpenAITools(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  return tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description || '',
      parameters: t.input_schema || { type: 'object', properties: {} },
    },
  }));
}

function parseToolArguments(rawArgs) {
  if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
    return rawArgs;
  }
  if (typeof rawArgs !== 'string') return {};
  const stripped = rawArgs
    .trim()
    .replace(/^\`\`\`(?:json)?\\s*/i, '')
    .replace(/\\s*\`\`\`$/i, '')
    .trim();
  if (!stripped) return {};
  try {
    const parsed = JSON.parse(stripped);
    return parsed && typeof parsed === 'object' ? parsed : { value: parsed };
  } catch {
    return { raw: rawArgs };
  }
}

function toAnthropicResponse(openAIJson, requestedModel, providerLabel) {
  const choice = openAIJson.choices?.[0] || {};
  const msg = choice.message || {};
  const content = [];

  if (typeof msg.content === 'string' && msg.content.length > 0) {
    content.push({ type: 'text', text: msg.content });
  }
  if (Array.isArray(msg.tool_calls)) {
    for (const tc of msg.tool_calls) {
      const input = parseToolArguments(tc.function?.arguments);
      content.push({
        type: 'tool_use',
        id: tc.id || 'toolu_' + Math.random().toString(36).slice(2, 9),
        name: tc.function?.name || 'tool',
        input,
      });
    }
  }
  if (content.length === 0) content.push({ type: 'text', text: '' });

  const stopReason =
    choice.finish_reason === 'tool_calls'
      ? 'tool_use'
      : choice.finish_reason === 'length'
        ? 'max_tokens'
        : 'end_turn';

  return {
    id: 'msg_' + Date.now().toString(36),
    type: 'message',
    role: 'assistant',
    model: requestedModel || providerLabel,
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: {
      input_tokens: openAIJson.usage?.prompt_tokens || 0,
      output_tokens: openAIJson.usage?.completion_tokens || 0,
    },
  };
}

function sendAnthropicSSE(res, anthropicObj) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  });
  res.flushHeaders?.();
  const send = (event, data) => {
    res.write(\`event: \${event}\\ndata: \${JSON.stringify(data)}\\n\\n\`);
  };
  send('message_start', {
    type: 'message_start',
    message: { ...anthropicObj, content: [], stop_reason: null, stop_sequence: null },
  });
  (anthropicObj.content || []).forEach((block, idx) => {
    if (block.type === 'text') {
      send('content_block_start', { type: 'content_block_start', index: idx, content_block: { type: 'text', text: '' } });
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
        content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} },
      });
      send('content_block_delta', {
        type: 'content_block_delta',
        index: idx,
        delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input || {}) },
      });
      send('content_block_stop', { type: 'content_block_stop', index: idx });
    }
  });
  send('message_delta', {
    type: 'message_delta',
    delta: { stop_reason: anthropicObj.stop_reason || 'end_turn', stop_sequence: null },
    usage: { output_tokens: anthropicObj.usage?.output_tokens || 0 },
  });
  send('message_stop', { type: 'message_stop' });
  res.end();
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', chainLength: config.chain.length }));
    return;
  }

  if (req.method === 'POST' && req.url?.startsWith('/v1/messages')) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    const openAIMessages = toOpenAIMessages(body);
    const openAITools = toOpenAITools(body.tools);

    for (const node of config.chain) {
      const apiKey = process.env[node.envVar] || '';
      if (!apiKey) continue;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), node.timeoutMs || 20000);

      try {
        if (node.providerId === 'anthropic') {
          const upstream = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({ ...body, stream: false }),
          });
          clearTimeout(timer);
          if (upstream.status === 429 || upstream.status === 529 || upstream.status >= 500) {
            console.warn(\`[freellm] Anthropic primary returned \${upstream.status}; failing over...\`);
            continue;
          }
          if (upstream.ok) {
            const json = await upstream.json();
            if (body.stream) return sendAnthropicSSE(res, json);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(json));
            return;
          }
          continue;
        }

        const targetModel = resolveFallbackModel(body.model, node.model);
        const clampedMaxTokens = Math.min(body.max_tokens || 4096, MAX_FREE_ENDPOINT_TOKENS);
        const upstream = await fetch(\`\${node.baseUrl.replace(/\\/$/, '')}/chat/completions\`, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: \`Bearer \${apiKey}\`,
          },
          body: JSON.stringify({
            model: targetModel,
            messages: openAIMessages,
            max_tokens: clampedMaxTokens,
            ...(typeof body.temperature === 'number' ? { temperature: body.temperature } : {}),
            ...(openAITools ? { tools: openAITools } : {}),
            stream: false,
          }),
        });
        clearTimeout(timer);

        if (upstream.status === 429 || upstream.status === 402 || upstream.status >= 500) {
          console.warn(\`[freellm] \${node.providerName} returned \${upstream.status}; trying next provider...\`);
          continue;
        }
        if (!upstream.ok) {
          console.warn(\`[freellm] \${node.providerName} error \${upstream.status}\`);
          continue;
        }

        const openAIJson = await upstream.json();
        const anthropicObj = toAnthropicResponse(openAIJson, body.model, \`\${node.providerName}/\${targetModel}\`);
        console.log(\`[freellm] Served via \${node.providerName} (\${targetModel})\`);

        if (body.stream) return sendAnthropicSSE(res, anthropicObj);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(anthropicObj));
        return;
      } catch (err) {
        clearTimeout(timer);
        console.warn(\`[freellm] \${node.providerName} failed: \${err.message}\`);
      }
    }

    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        type: 'error',
        error: {
          type: 'overloaded_error',
          message: 'All configured free LLM fallback providers failed or lacked API keys.',
        },
      })
    );
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(config.port, config.host, () => {
  console.log(\`FreeLLM Claude Fallback Gateway listening on http://\${config.host}:\${config.port}\`);
  console.log(\`Configured failover order: \${config.chain.map((c) => c.providerName).join(' -> ')}\`);
});
`;

  const mcpServerMjs = `#!/usr/bin/env node
/**
 * Minimal stdio MCP server for Claude Code.
 * Exposes tools to inspect active free fallback providers and run secondary prompts.
 */
import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const proxyUrl = process.env.FREELLM_PROXY_URL || \`http://\${config.host}:\${config.port}\`;

const rl = readline.createInterface({ input: process.stdin, terminal: false });

function respond(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n');
}

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return; }

  if (req.method === 'initialize') {
    respond(req.id, {
      protocolVersion: '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'freellm-fallback', version: '1.0.0' },
    });
  } else if (req.method === 'tools/list') {
    respond(req.id, {
      tools: [
        {
          name: 'freellm_status',
          description: 'List configured free LLM fallback providers and detect which API key env vars are active.',
          inputSchema: { type: 'object', properties: {} },
        },
        {
          name: 'freellm_delegate',
          description: 'Send a prompt directly through the local FreeLLM failover gateway.',
          inputSchema: {
            type: 'object',
            properties: {
              prompt: { type: 'string', description: 'Prompt to execute on free fallback providers' },
            },
            required: ['prompt'],
          },
        },
      ],
    });
  } else if (req.method === 'tools/call') {
    const name = req.params?.name;
    if (name === 'freellm_status') {
      const summary = config.chain.map((node, idx) => ({
        order: idx + 1,
        provider: node.providerName,
        model: node.model,
        envVar: node.envVar,
        keyPresent: Boolean(process.env[node.envVar]),
      }));
      respond(req.id, {
        content: [{ type: 'text', text: JSON.stringify({ proxyUrl, chain: summary }, null, 2) }],
      });
    } else if (name === 'freellm_delegate') {
      try {
        const res = await fetch(\`\${proxyUrl}/v1/messages\`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: config.modelTierMap.sonnet,
            max_tokens: 2048,
            messages: [{ role: 'user', content: req.params?.arguments?.prompt || '' }],
          }),
        });
        const data = await res.json();
        const text = data.content?.map((c) => c.text || '').join('\\n') || JSON.stringify(data);
        respond(req.id, { content: [{ type: 'text', text }] });
      } catch (err) {
        respond(req.id, {
          content: [{ type: 'text', text: \`Gateway call failed: \${err.message}\` }],
          isError: true,
        });
      }
    }
  }
});
`;

  const commandMd = `---
description: Inspect active FreeLLM fallback providers and verify the local Claude failover gateway
---

Use the \`freellm_status\` MCP tool to inspect the configured failover chain from \`open-free-llm-api/awesome-freellm-apis\`.
Report which provider keys are currently loaded in the environment, the local proxy URL (\`${proxyUrl}\`), and how to switch \`ANTHROPIC_BASE_URL\` if the Claude session quota is exhausted.
`;

  const skillMd = `---
name: freellm-fallback
description: Delegate tasks or continue Claude Code sessions via free LLM APIs indexed in open-free-llm-api/awesome-freellm-apis when rate limits occur.
---

# FreeLLM Fallback Workflow

When primary Anthropic quotas are exhausted, this plugin provides:
1. A local Anthropic-compatible gateway at \`${proxyUrl}/v1/messages\` that automatically rotates across configured free providers on HTTP 429.
2. An MCP tool (\`freellm_delegate\`) to offload sub-tasks to free-tier models (Groq, Cerebras, Google AI Studio, OpenRouter \`:free\`, NVIDIA NIM).
`;

  const installSh = `#!/usr/bin/env bash
set -euo pipefail

PLUGIN_DIR="$HOME/.claude/plugins/claude-freellm-fallback"
mkdir -p "$PLUGIN_DIR"
cp -R . "$PLUGIN_DIR"
chmod +x "$PLUGIN_DIR/scripts/proxy-server.mjs" "$PLUGIN_DIR/scripts/mcp-server.mjs" "$PLUGIN_DIR/scripts/check-proxy.mjs"

echo ""
echo "Installed claude-freellm-fallback plugin to: $PLUGIN_DIR"
echo ""
echo "1) Export at least one free API key (see .env.example):"
echo "   export GROQ_API_KEY=your_key_here"
echo ""
echo "2) Start the local failover proxy in a background terminal:"
echo "   node $PLUGIN_DIR/scripts/proxy-server.mjs"
echo ""
echo "3) Launch Claude Code with automatic fallback:"
echo "   ANTHROPIC_BASE_URL=${proxyUrl} ANTHROPIC_AUTH_TOKEN=freellm-local claude --plugin-dir $PLUGIN_DIR"
echo ""
`;

  const readmeMd = `# Claude Code FreeLLM Fallback Plugin

Generated from the **open-free-llm-api/awesome-freellm-apis** directory.

## Why this works
When your Claude subscription or Anthropic API rate limit is reached, Claude Code can continue operating seamlessly by pointing \`ANTHROPIC_BASE_URL\` at the included zero-dependency local gateway (\`${proxyUrl}\`). The gateway translates Anthropic \`/v1/messages\` requests (including tool calls and SSE streaming) into OpenAI Chat Completions and rotates across your configured free providers on HTTP \`429\`.

## Quick Start
\`\`\`bash
chmod +x install.sh && ./install.sh
\`\`\`

Or run directly from this directory:
\`\`\`bash
# 1. Export free provider keys from awesome-freellm-apis
source .env

# 2. Start the failover proxy
node scripts/proxy-server.mjs

# 3. Run Claude Code through the gateway with the plugin loaded
ANTHROPIC_BASE_URL=${proxyUrl} ANTHROPIC_AUTH_TOKEN=freellm-local claude --plugin-dir .
\`\`\`

## Configured Failover Chain
${enabledChain.map((n, i) => `${i + 1}. **${n.providerName}** (\`${n.model}\`) — env \`${getEnvVarForProvider(n.providerId)}\``).join('\n')}
`;

  return [
    {
      path: '.claude-plugin/plugin.json',
      language: 'json',
      description: 'Official Claude Code plugin manifest',
      content: pluginJson,
    },
    {
      path: '.mcp.json',
      language: 'json',
      description: 'MCP server registration exposing freellm_status and freellm_delegate',
      content: mcpJson,
    },
    {
      path: 'hooks/hooks.json',
      language: 'json',
      description: 'SessionStart hook verifying local gateway availability',
      content: hooksJson,
    },
    {
      path: 'commands/freellm.md',
      language: 'markdown',
      description: 'Custom /freellm slash command for Claude Code',
      content: commandMd,
    },
    {
      path: 'skills/freellm-fallback/SKILL.md',
      language: 'markdown',
      description: 'Agent skill documenting free-tier fallback routing',
      content: skillMd,
    },
    {
      path: 'scripts/config.json',
      language: 'json',
      description: 'Ordered failover chain & model tier mappings',
      content: configJson,
    },
    {
      path: 'scripts/proxy-server.mjs',
      language: 'javascript',
      description: 'Zero-dependency Anthropic-to-OpenAI failover gateway',
      content: proxyServerMjs,
    },
    {
      path: 'scripts/mcp-server.mjs',
      language: 'javascript',
      description: 'Zero-dependency stdio MCP server for Claude Code',
      content: mcpServerMjs,
    },
    {
      path: 'scripts/check-proxy.mjs',
      language: 'javascript',
      description: 'SessionStart health probe script',
      content: checkProxyMjs,
    },
    {
      path: '.env.example',
      language: 'bash',
      description: 'Required free provider API key environment variables',
      content: envExampleLines + '\n',
    },
    {
      path: 'install.sh',
      language: 'bash',
      description: 'One-command installer into ~/.claude/plugins/',
      content: installSh,
    },
    {
      path: 'README.md',
      language: 'markdown',
      description: 'Setup guide and configured provider summary',
      content: readmeMd,
    },
  ];
}
