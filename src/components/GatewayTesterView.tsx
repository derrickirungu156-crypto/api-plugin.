import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Play,
  SkipForward,
  XCircle,
} from 'lucide-react';
import {
  CLAUDE_EMULATION_SYSTEM_PROMPT,
  MAX_FREE_ENDPOINT_TOKENS,
  type ChainNode,
  type GatewayHopTrace,
} from '../data/providers';

interface GatewayTesterViewProps {
  chain: ChainNode[];
}

interface TestResponsePayload {
  response?: {
    id?: string;
    model?: string;
    stop_reason?: string;
    content?: Array<{ type: string; text?: string; name?: string; input?: unknown }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  servedBy?: {
    providerId: string;
    providerName: string;
    model: string;
  };
  translatedOpenAIRequest?: Record<string, unknown> | null;
  traces?: GatewayHopTrace[];
  sseEvents?: Array<{ event: string; data: unknown }>;
  error?: { type: string; message: string };
}

export const GatewayTesterView: React.FC<GatewayTesterViewProps> = ({ chain }) => {
  const [model, setModel] = useState('claude-sonnet-4-20250514');
  const [maxTokens, setMaxTokens] = useState(16384);
  const [systemPrompt, setSystemPrompt] = useState(
    'You are Claude Code assisting with TypeScript refactoring. Be concise and return clean code.'
  );
  const [userPrompt, setUserPrompt] = useState(
    'Write a TypeScript helper that retries an async fetch call on HTTP 429 with exponential backoff.'
  );
  const [includeToolSchema, setIncludeToolSchema] = useState(true);
  const [streamSse, setStreamSse] = useState(false);
  const [dryRun, setDryRun] = useState(true);
  const [showEmulationPrompt, setShowEmulationPrompt] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [result, setResult] = useState<TestResponsePayload | null>(null);
  const [httpStatus, setHttpStatus] = useState<number | null>(null);

  const runGatewayTest = async () => {
    setIsSending(true);
    setResult(null);
    setHttpStatus(null);

    try {
      const payload: Record<string, unknown> = {
        model,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
        chain,
        dryRun,
        stream: streamSse,
      };

      if (includeToolSchema) {
        payload.tools = [
          {
            name: 'read_file',
            description: 'Read source code from the active workspace path',
            input_schema: {
              type: 'object',
              properties: {
                path: { type: 'string', description: 'Workspace relative path' },
              },
              required: ['path'],
            },
          },
        ];
      }

      const res = await fetch('/api/anthropic/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setHttpStatus(res.status);

      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('text/event-stream') && res.body) {
        const rawTracesHeader = res.headers.get('X-Failover-Traces');
        const servedByHeader = res.headers.get('X-Served-By') || '';
        let parsedTraces: GatewayHopTrace[] = [];
        try {
          if (rawTracesHeader) parsedTraces = JSON.parse(rawTracesHeader) as GatewayHopTrace[];
        } catch {
          // Ignore malformed header
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        const sseEvents: Array<{ event: string; data: unknown }> = [];
        let streamedText = '';
        let streamedModel = servedByHeader || model;
        let stopReason = 'end_turn';
        let inputTokens = 0;
        let outputTokens = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventName = 'message';
            let dataLine = '';
            for (const l of lines) {
              if (l.startsWith('event:')) eventName = l.slice(6).trim();
              if (l.startsWith('data:')) dataLine += l.slice(5).trim();
            }
            if (!dataLine) continue;
            try {
              const parsedData = JSON.parse(dataLine) as Record<string, unknown>;
              sseEvents.push({ event: eventName, data: parsedData });
              if (eventName === 'message_start') {
                const msg = (parsedData.message as Record<string, unknown>) ?? {};
                if (typeof msg.model === 'string') streamedModel = msg.model;
                const usage = (msg.usage as Record<string, number>) ?? {};
                inputTokens = usage.input_tokens ?? 0;
              } else if (eventName === 'content_block_delta') {
                const delta = (parsedData.delta as Record<string, unknown>) ?? {};
                if (delta.type === 'text_delta' && typeof delta.text === 'string') {
                  streamedText += delta.text;
                }
              } else if (eventName === 'message_delta') {
                const delta = (parsedData.delta as Record<string, unknown>) ?? {};
                if (typeof delta.stop_reason === 'string') stopReason = delta.stop_reason;
                const usage = (parsedData.usage as Record<string, number>) ?? {};
                outputTokens = usage.output_tokens ?? outputTokens;
              }
            } catch {
              // Ignore unparseable SSE chunk
            }
          }
        }

        const successHop = parsedTraces.find((t) => t.outcome === 'success');
        setResult({
          traces: parsedTraces,
          sseEvents,
          servedBy: successHop
            ? {
                providerId: successHop.providerId,
                providerName: successHop.providerName,
                model: successHop.model,
              }
            : undefined,
          response: {
            model: streamedModel,
            stop_reason: stopReason,
            content: [{ type: 'text', text: streamedText }],
            usage: { input_tokens: inputTokens, output_tokens: outputTokens },
          },
        });
        return;
      }

      const data = (await res.json()) as TestResponsePayload;
      setResult(data);
    } catch (err) {
      setHttpStatus(500);
      setResult({
        error: {
          type: 'network_error',
          message: err instanceof Error ? err.message : 'Failed to reach local gateway endpoint.',
        },
      });
    } finally {
      setIsSending(false);
    }
  };

  const renderOutcomeIcon = (outcome: GatewayHopTrace['outcome']) => {
    if (outcome === 'success') return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
    if (outcome === 'rate_limited')
      return <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />;
    if (outcome === 'skipped') return <SkipForward className="w-4 h-4 text-slate-400 shrink-0" />;
    return <XCircle className="w-4 h-4 text-red-600 shrink-0" />;
  };

  const rateLimitedHops = result?.traces?.filter((t) => t.outcome === 'rate_limited') ?? [];
  const successHop = result?.traces?.find((t) => t.outcome === 'success');
  const activeFallbackNode =
    result?.servedBy ??
    (successHop
      ? {
          providerId: successHop.providerId,
          providerName: successHop.providerName,
          model: successHop.model,
        }
      : null);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Request Builder */}
        <div className="lg:col-span-5 border border-slate-200 bg-white rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Anthropic /v1/messages Gateway Tester
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Send an Anthropic Messages request through your failover chain with emulation prompt injection and token clamping.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Requested Claude Model
              </label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="claude-sonnet-4-20250514">claude-sonnet-4-20250514</option>
                <option value="claude-haiku-4-5-20251001">claude-haiku-4-5-20251001</option>
                <option value="claude-opus-4-1-20250805">claude-opus-4-1-20250805</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Incoming max_tokens (clamped &le; {MAX_FREE_ENDPOINT_TOKENS})
              </label>
              <input
                type="number"
                min={128}
                max={65536}
                value={maxTokens}
                onChange={(e) => setMaxTokens(Number(e.target.value) || 4096)}
                className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Collapsible Auto-Injected Claude Emulation Prompt Preview */}
          <div className="border border-slate-200 rounded-lg bg-slate-50/70">
            <button
              type="button"
              onClick={() => setShowEmulationPrompt((v) => !v)}
              className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-slate-700 hover:text-slate-900"
            >
              <span>Auto-Prepended Claude Emulation Directive</span>
              {showEmulationPrompt ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
              )}
            </button>
            {showEmulationPrompt && (
              <pre className="px-3 pb-3 pt-1 text-xs font-mono text-slate-600 whitespace-pre-wrap leading-relaxed border-t border-slate-200/80">
                {CLAUDE_EMULATION_SYSTEM_PROMPT}
              </pre>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Caller System Prompt (appended after emulation directive)
            </label>
            <textarea
              rows={2}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className="w-full p-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              User Prompt
            </label>
            <textarea
              rows={4}
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              className="w-full p-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeToolSchema}
                onChange={(e) => setIncludeToolSchema(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              Include Anthropic tool schema (`read_file`) to test tool translation
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={streamSse}
                onChange={(e) => setStreamSse(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              Enable Anthropic SSE streaming (`stream: true`)
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setDryRun(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              Allow dry-run translation when node has no API key
            </label>
          </div>

          <button
            type="button"
            disabled={isSending}
            onClick={runGatewayTest}
            className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors"
          >
            <Play className="w-4 h-4" />
            {isSending ? 'Routing Request...' : 'Send Through Failover Proxy'}
          </button>
        </div>

        {/* Right: Failover Summary + Hop Trace + Translated Payload + Response */}
        <div className="lg:col-span-7 space-y-6">
          {/* Active Failover Resolution Banner */}
          {activeFallbackNode && (
            <div className="border border-slate-200 bg-white rounded-xl px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div className="text-sm text-slate-800">
                  {rateLimitedHops.length > 0 ? (
                    <>
                      <span className="font-semibold text-amber-700">429 Failover Triggered</span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span>
                        Served by{' '}
                        <span className="font-semibold text-slate-900">
                          {activeFallbackNode.providerName}
                        </span>{' '}
                        <span className="font-mono text-xs text-slate-500">
                          ({activeFallbackNode.model})
                        </span>
                      </span>
                    </>
                  ) : (
                    <>
                      Served directly by{' '}
                      <span className="font-semibold text-slate-900">
                        {activeFallbackNode.providerName}
                      </span>{' '}
                      <span className="font-mono text-xs text-slate-500">
                        ({activeFallbackNode.model})
                      </span>
                    </>
                  )}
                </div>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                max_tokens clamped to {Math.min(maxTokens, MAX_FREE_ENDPOINT_TOKENS)}
              </span>
            </div>
          )}

          {/* Hop Trace */}
          <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Failover Hop Trace</h3>
              {httpStatus !== null && (
                <span
                  className={`text-xs font-mono font-semibold tabular-nums ${
                    httpStatus === 200 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  HTTP {httpStatus}
                </span>
              )}
            </div>

            {!result?.traces || result.traces.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Run a test request to inspect step-by-step rate-limit detection and provider rotation.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {result.traces.map((hop) => (
                  <div
                    key={`${hop.step}-${hop.providerId}`}
                    className="px-6 py-3 flex items-start justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {renderOutcomeIcon(hop.outcome)}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900">
                          Step {hop.step}: {hop.providerName}{' '}
                          <span className="font-mono text-xs text-slate-500">({hop.model})</span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">{hop.detail}</div>
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs tabular-nums shrink-0">
                      <div
                        className={
                          hop.outcome === 'success'
                            ? 'text-emerald-700 font-semibold'
                            : hop.outcome === 'rate_limited'
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-600'
                        }
                      >
                        {hop.status > 0 ? `HTTP ${hop.status}` : 'SKIPPED'}
                      </div>
                      <div className="text-slate-400 mt-0.5">{hop.latencyMs} ms</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Anthropic Response & Translated Request / SSE Stream */}
          {result && (
            <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  {result.error
                    ? 'Gateway Error'
                    : result.sseEvents
                      ? 'Anthropic SSE Stream Output'
                      : 'Anthropic Messages Response'}
                </h3>
                {result.response?.usage && (
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {result.response.usage.input_tokens ?? 0} in /{' '}
                    {result.response.usage.output_tokens ?? 0} out tokens
                  </span>
                )}
              </div>

              {result.error ? (
                <div className="p-6 text-sm text-red-700 bg-red-50/40">
                  {result.error.message}
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  <div className="p-6">
                    <div className="text-xs font-mono text-slate-500 mb-2">
                      Routed Model: {result.response?.model}
                    </div>
                    <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {result.response?.content
                        ?.map((b) =>
                          b.type === 'text'
                            ? b.text
                            : `[Tool Call: ${b.name}(${JSON.stringify(b.input)})]`
                        )
                        .join('\n')}
                    </div>
                  </div>
                  {result.sseEvents && result.sseEvents.length > 0 && (
                    <div className="p-5 bg-slate-900 text-slate-100">
                      <div className="text-xs font-mono text-slate-400 mb-2">
                        Captured Anthropic SSE Frames ({result.sseEvents.length} events)
                      </div>
                      <pre className="text-xs font-mono overflow-x-auto max-h-64 leading-relaxed">
                        {result.sseEvents
                          .map((ev) => `event: ${ev.event}\ndata: ${JSON.stringify(ev.data)}`)
                          .join('\n\n')}
                      </pre>
                    </div>
                  )}
                  {result.translatedOpenAIRequest && (
                    <div className="p-5 bg-slate-900 text-slate-100">
                      <div className="text-xs font-mono text-slate-400 mb-2">
                        Translated Upstream OpenAI Payload (with Injected Emulation Prompt &amp; Clamped Tokens)
                      </div>
                      <pre className="text-xs font-mono overflow-x-auto max-h-72 leading-relaxed">
                        {JSON.stringify(result.translatedOpenAIRequest, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
