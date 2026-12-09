import React, { useMemo, useState } from 'react';
import { ExternalLink, Plus, RefreshCw, Search } from 'lucide-react';
import {
  AWESOME_FREELLM_PROVIDERS,
  type ChainNode,
  type FreeProvider,
  type RepoSyncSummary,
} from '../data/providers';

interface ProviderDirectoryViewProps {
  chain: ChainNode[];
  onAddProvider: (provider: FreeProvider) => void;
  syncSummary: RepoSyncSummary | null;
  isSyncing: boolean;
  onSyncRepo: () => void;
}

export const ProviderDirectoryView: React.FC<ProviderDirectoryViewProps> = ({
  chain,
  onAddProvider,
  syncSummary,
  isSyncing,
  onSyncRepo,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | FreeProvider['category']>('All');
  const [noCardOnly, setNoCardOnly] = useState(false);

  const filteredProviders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return AWESOME_FREELLM_PROVIDERS.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (noCardOnly && p.authRequirement !== 'No Credit Card') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.baseUrl.toLowerCase().includes(q) ||
        p.models.some((m) => m.toLowerCase().includes(q)) ||
        p.notes.toLowerCase().includes(q)
      );
    });
  }, [query, category, noCardOnly]);

  const chainProviderIds = new Set(chain.map((n) => n.providerId));

  return (
    <div className="space-y-6">
      {/* Repository Sync Header */}
      <div className="border border-slate-200 bg-white rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              open-free-llm-api/awesome-freellm-apis Directory
            </h2>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            {syncSummary
              ? syncSummary.message
              : 'Permanent free-tier OpenAI-compatible endpoints ready for Claude Code failover routing.'}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <a
            href="https://github.com/open-free-llm-api/awesome-freellm-apis"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            View GitHub Repo
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            disabled={isSyncing}
            onClick={onSyncRepo}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Syncing...' : 'Sync Live Repo'}
          </button>
        </div>
      </div>

      {/* Filter Toolbar + High-Density Table */}
      <div className="border border-slate-200 bg-white rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter providers, models, or endpoints..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', 'Inference Engine', 'First-Party', 'Aggregator'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    category === cat
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setNoCardOnly((v) => !v)}
              className={`h-8 px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                noCardOnly
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              No Credit Card Only
            </button>
          </div>
        </div>

        {filteredProviders.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600">No providers match your current filters.</p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategory('All');
                setNoCardOnly(false);
              }}
              className="mt-3 text-sm font-medium text-blue-600 hover:underline"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-4">Provider</th>
                  <th className="py-3 px-4">Base URL &amp; Recommended Model</th>
                  <th className="py-3 px-4">Free Limits</th>
                  <th className="py-3 px-4 text-right">Context</th>
                  <th className="py-3 px-4">Auth</th>
                  <th className="py-3 pl-4 pr-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredProviders.map((provider) => {
                  const inChain = chainProviderIds.has(provider.id);
                  return (
                    <tr
                      key={provider.id}
                      className="hover:bg-slate-50/80 transition-colors align-top"
                    >
                      <td className="py-3.5 pl-6 pr-4">
                        <div className="font-semibold text-slate-900">{provider.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {provider.category} · {provider.codingStrength} coding
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="text-xs font-mono text-slate-700 truncate">
                          {provider.baseUrl}
                        </div>
                        <div className="text-xs font-mono text-blue-700 mt-1 truncate">
                          {provider.recommendedSonnetFallback}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-700 tabular-nums whitespace-nowrap">
                        {provider.rateLimit}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-700 tabular-nums text-right whitespace-nowrap">
                        {provider.contextWindow}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        <div>{provider.authRequirement}</div>
                        <a
                          href={provider.getKeyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline mt-0.5"
                        >
                          Get Key
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </td>
                      <td className="py-3.5 pl-4 pr-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onAddProvider(provider)}
                          className={`inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium rounded-md border transition-colors ${
                            inChain
                              ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              : 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {inChain ? 'Add Another' : 'Add to Chain'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
