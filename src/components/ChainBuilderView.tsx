import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { AWESOME_FREELLM_PROVIDERS, type ChainNode } from '../data/providers';

interface ChainBuilderViewProps {
  chain: ChainNode[];
  onChangeChain: (next: ChainNode[]) => void;
  onResetChain: () => void;
  proxyPort: number;
  onChangePort: (port: number) => void;
  sonnetFallbackModel: string;
  haikuFallbackModel: string;
  opusFallbackModel: string;
  onChangeTierModel: (tier: 'sonnet' | 'haiku' | 'opus', value: string) => void;
  onNavigateDirectory: () => void;
  onNavigateTester: () => void;
}

export const ChainBuilderView: React.FC<ChainBuilderViewProps> = ({
  chain,
  onChangeChain,
  onResetChain,
  proxyPort,
  onChangePort,
  sonnetFallbackModel,
  haikuFallbackModel,
  opusFallbackModel,
  onChangeTierModel,
  onNavigateDirectory,
  onNavigateTester,
}) => {
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [selectedAddProvider, setSelectedAddProvider] = useState<string>(
    AWESOME_FREELLM_PROVIDERS[0].id
  );

  const moveNode = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= chain.length) return;
    const copy = [...chain];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChangeChain(copy);
  };

  const updateNode = (id: string, patch: Partial<ChainNode>) => {
    onChangeChain(chain.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  };

  const removeNode = (id: string) => {
    onChangeChain(chain.filter((n) => n.id !== id));
  };

  const addProviderNode = () => {
    const provider = AWESOME_FREELLM_PROVIDERS.find((p) => p.id === selectedAddProvider);
    if (!provider) return;
    const newNode: ChainNode = {
      id: `node-${provider.id}-${Date.now().toString(36)}`,
      providerId: provider.id,
      providerName: provider.name,
      baseUrl: provider.baseUrl,
      model: provider.recommendedSonnetFallback,
      apiKey: '',
      enabled: true,
      timeoutMs: 15000,
    };
    onChangeChain([...chain, newNode]);
  };

  const enabledCount = chain.filter((n) => n.enabled).length;
  const keyedCount = chain.filter((n) => n.enabled && n.apiKey.trim().length > 0).length;

  return (
    <div className="space-y-6">
      {/* Mechanism-to-Outcome Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 bg-white rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Active Failover Nodes</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {enabledCount}
            </span>
            <span className="text-xs text-slate-500">of {chain.length} configured</span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Browser Session Keys Loaded</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {keyedCount}
            </span>
            <span className="text-xs text-slate-500">stored locally in browser only</span>
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Local Gateway Endpoint</div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-sm font-mono font-medium text-slate-900 tabular-nums truncate">
              http://127.0.0.1:{proxyPort}/v1/messages
            </span>
            <button
              type="button"
              onClick={onNavigateTester}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              Test Route
            </button>
          </div>
        </div>
      </div>

      {/* Ordered Failover Table */}
      <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Ordered Failover Rotation Chain
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Requests start at step 1 and automatically rotate on HTTP 429 rate-limit or 5xx responses.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Select provider to add"
              value={selectedAddProvider}
              onChange={(e) => setSelectedAddProvider(e.target.value)}
              className="h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {AWESOME_FREELLM_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.rateLimit.split('·')[0].trim()})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={addProviderNode}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Node
            </button>
            <button
              type="button"
              onClick={onResetChain}
              title="Reset to default chain"
              className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {chain.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600">
              No providers are currently in your failover chain.
            </p>
            <button
              type="button"
              onClick={onNavigateDirectory}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              Browse Free API Directory
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {chain.map((node, index) => {
              const catalogMatch = AWESOME_FREELLM_PROVIDERS.find(
                (p) => p.id === node.providerId
              );
              const isRevealed = Boolean(revealedKeys[node.id]);

              return (
                <div
                  key={node.id}
                  className={`px-6 py-4 transition-colors ${
                    node.enabled ? 'bg-white' : 'bg-slate-50/70 opacity-75'
                  }`}
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                    {/* Priority & Provider */}
                    <div className="lg:col-span-4 flex items-start gap-3">
                      <span className="w-6 h-6 mt-0.5 inline-flex items-center justify-center text-xs font-mono font-semibold text-slate-700 bg-slate-100 rounded-md tabular-nums shrink-0">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 truncate">
                            {node.providerName}
                          </span>
                          {node.simulateRateLimit && (
                            <span className="text-xs font-medium text-amber-700 whitespace-nowrap">
                              · Simulating 429 Limit
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 font-mono truncate mt-0.5">
                          {node.baseUrl}
                        </div>
                        {catalogMatch && (
                          <div className="text-xs text-slate-500 mt-1">
                            {catalogMatch.rateLimit} · {catalogMatch.contextWindow} ctx ·{' '}
                            <a
                              href={catalogMatch.getKeyUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-600 hover:underline"
                            >
                              Get Free Key
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Model Selection */}
                    <div className="lg:col-span-3">
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Target Model ID
                      </label>
                      {catalogMatch ? (
                        <select
                          value={node.model}
                          onChange={(e) => updateNode(node.id, { model: e.target.value })}
                          className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          {catalogMatch.models.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                          {!catalogMatch.models.includes(node.model) && (
                            <option value={node.model}>{node.model}</option>
                          )}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={node.model}
                          onChange={(e) => updateNode(node.id, { model: e.target.value })}
                          className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      )}
                    </div>

                    {/* API Key Input */}
                    <div className="lg:col-span-3">
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        {catalogMatch ? catalogMatch.envVarName : 'API Key (Optional for Dry Run)'}
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={isRevealed ? 'text' : 'password'}
                          value={node.apiKey}
                          placeholder="Paste key or leave blank for dry-run"
                          onChange={(e) => updateNode(node.id, { apiKey: e.target.value })}
                          className="w-full h-9 pl-2.5 pr-8 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          aria-label={isRevealed ? 'Hide API key' : 'Show API key'}
                          onClick={() =>
                            setRevealedKeys((prev) => ({ ...prev, [node.id]: !prev[node.id] }))
                          }
                          className="absolute right-2 text-slate-400 hover:text-slate-700"
                        >
                          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {/* Controls */}
                    <div className="lg:col-span-2 flex items-center justify-end gap-1.5">
                      {node.providerId === 'anthropic' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateNode(node.id, { simulateRateLimit: !node.simulateRateLimit })
                          }
                          className={`h-8 px-2.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                            node.simulateRateLimit
                              ? 'bg-amber-50 text-amber-800 border-amber-300'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                          title="Simulate Claude hitting its rate limit so proxy rotates to free nodes"
                        >
                          {node.simulateRateLimit ? '429 On' : 'Sim 429'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => updateNode(node.id, { enabled: !node.enabled })}
                        className={`h-8 px-2.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                          node.enabled
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {node.enabled ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        aria-label="Move up"
                        disabled={index === 0}
                        onClick={() => moveNode(index, -1)}
                        className="h-8 w-8 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 disabled:opacity-30 border border-slate-200 rounded-md"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move down"
                        disabled={index === chain.length - 1}
                        onClick={() => moveNode(index, 1)}
                        className="h-8 w-8 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 disabled:opacity-30 border border-slate-200 rounded-md"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Remove node"
                        onClick={() => removeNode(node.id)}
                        className="h-8 w-8 inline-flex items-center justify-center text-slate-400 hover:text-red-600 border border-slate-200 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Gateway Settings & Claude Model Tier Mapping */}
      <div className="border border-slate-200 bg-white rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900">
          Claude Code Tier Mapping &amp; Proxy Port
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          When Claude Code requests Sonnet, Haiku, or Opus, the generated plugin maps each tier to your preferred free fallback model.
        </p>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Local Proxy Port
            </label>
            <input
              type="number"
              min={1024}
              max={65535}
              value={proxyPort}
              onChange={(e) => onChangePort(Number(e.target.value) || 8787)}
              className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Sonnet Fallback Model
            </label>
            <input
              type="text"
              value={sonnetFallbackModel}
              onChange={(e) => onChangeTierModel('sonnet', e.target.value)}
              className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Haiku Fallback Model
            </label>
            <input
              type="text"
              value={haikuFallbackModel}
              onChange={(e) => onChangeTierModel('haiku', e.target.value)}
              className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              Opus Fallback Model
            </label>
            <input
              type="text"
              value={opusFallbackModel}
              onChange={(e) => onChangeTierModel('opus', e.target.value)}
              className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
