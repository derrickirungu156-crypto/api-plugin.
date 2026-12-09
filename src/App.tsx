import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Database,
  Download,
  GitBranch,
  Menu,
  Package,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  DEFAULT_CHAIN,
  type ChainNode,
  type FreeProvider,
  type RepoSyncSummary,
} from './data/providers';
import { generatePluginFiles } from './utils/pluginGenerator';
import { createZipBlob } from './utils/zipBuilder';
import { ChainBuilderView } from './components/ChainBuilderView';
import { PluginBundleView } from './components/PluginBundleView';
import { ProviderDirectoryView } from './components/ProviderDirectoryView';
import { GatewayTesterView } from './components/GatewayTesterView';

type NavTab = 'chain' | 'plugin' | 'directory' | 'tester';

const STORAGE_KEY = 'freellm_claude_fallback_state_v1';

interface SavedWorkspaceState {
  chain: ChainNode[];
  proxyPort: number;
  sonnetFallbackModel: string;
  haikuFallbackModel: string;
  opusFallbackModel: string;
}

function loadSavedState(): SavedWorkspaceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedWorkspaceState>;
      if (Array.isArray(parsed.chain) && parsed.chain.length > 0) {
        return {
          chain: parsed.chain,
          proxyPort: parsed.proxyPort ?? 8787,
          sonnetFallbackModel: parsed.sonnetFallbackModel ?? 'moonshotai/kimi-k2-instruct',
          haikuFallbackModel: parsed.haikuFallbackModel ?? 'llama-3.1-8b-instant',
          opusFallbackModel: parsed.opusFallbackModel ?? 'qwen/qwen3-coder:free',
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }

  return {
    chain: DEFAULT_CHAIN,
    proxyPort: 8787,
    sonnetFallbackModel: 'moonshotai/kimi-k2-instruct',
    haikuFallbackModel: 'llama-3.1-8b-instant',
    opusFallbackModel: 'qwen/qwen3-coder:free',
  };
}

export default function App() {
  const initial = useMemo(() => loadSavedState(), []);
  const [activeTab, setActiveTab] = useState<NavTab>('chain');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [chain, setChain] = useState<ChainNode[]>(initial.chain);
  const [proxyPort, setProxyPort] = useState<number>(initial.proxyPort);
  const [sonnetFallbackModel, setSonnetFallbackModel] = useState(initial.sonnetFallbackModel);
  const [haikuFallbackModel, setHaikuFallbackModel] = useState(initial.haikuFallbackModel);
  const [opusFallbackModel, setOpusFallbackModel] = useState(initial.opusFallbackModel);

  const [syncSummary, setSyncSummary] = useState<RepoSyncSummary | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stateToSave: SavedWorkspaceState = {
        chain,
        proxyPort,
        sonnetFallbackModel,
        haikuFallbackModel,
        opusFallbackModel,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
    } catch {
      // Ignore storage quota errors
    }
  }, [chain, proxyPort, sonnetFallbackModel, haikuFallbackModel, opusFallbackModel]);

  const pluginFiles = useMemo(
    () =>
      generatePluginFiles(chain, {
        proxyPort,
        sonnetFallbackModel,
        haikuFallbackModel,
        opusFallbackModel,
      }),
    [chain, proxyPort, sonnetFallbackModel, haikuFallbackModel, opusFallbackModel]
  );

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const handleSyncRepo = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch('/api/repo/sync');
      const data = (await res.json()) as RepoSyncSummary;
      setSyncSummary(data);
      showNotice(data.message);
    } catch {
      showNotice('Could not reach backend sync endpoint.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDownloadZip = () => {
    const zipBlob = createZipBlob(
      pluginFiles.map((f) => ({
        path: `claude-freellm-fallback/${f.path}`,
        content: f.content,
      }))
    );
    const url = URL.createObjectURL(zipBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'claude-freellm-fallback.zip';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showNotice('Downloaded claude-freellm-fallback.zip with your active failover chain.');
  };

  const handleAddProvider = (provider: FreeProvider) => {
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
    setChain((prev) => [...prev, newNode]);
    showNotice(`Added ${provider.name} (${provider.recommendedSonnetFallback}) to failover chain.`);
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'chain', label: 'Failover Chain', icon: <GitBranch className="w-4 h-4" /> },
    { id: 'plugin', label: 'Plugin Bundle', icon: <Package className="w-4 h-4" /> },
    { id: 'directory', label: 'Provider Directory', icon: <Database className="w-4 h-4" /> },
    { id: 'tester', label: 'Gateway Tester', icon: <Activity className="w-4 h-4" /> },
  ];

  const activeLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Failover Chain';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-5 flex items-center border-b border-slate-200">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            FreeLLM Fallback
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-700">Upstream Directory</div>
          <a
            href="https://github.com/open-free-llm-api/awesome-freellm-apis"
            target="_blank"
            rel="noopener noreferrer"
            className="block font-mono text-blue-600 hover:underline truncate"
          >
            open-free-llm-api/awesome-freellm-apis
          </a>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white h-full border-r border-slate-200 flex flex-col z-50">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-base font-bold text-slate-900">
                FreeLLM Fallback
              </span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Claude Code Plugin</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {activeLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isSyncing}
              onClick={handleSyncRepo}
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing' : 'Sync Repo'}
            </button>
            <button
              type="button"
              onClick={handleDownloadZip}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download Plugin (.zip)
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto space-y-6">
          {notice && (
            <div
              role="status"
              className="px-4 py-3 text-sm text-slate-800 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-4"
            >
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'chain' && (
            <ChainBuilderView
              chain={chain}
              onChangeChain={setChain}
              onResetChain={() => {
                setChain(DEFAULT_CHAIN);
                showNotice('Restored default failover chain.');
              }}
              proxyPort={proxyPort}
              onChangePort={setProxyPort}
              sonnetFallbackModel={sonnetFallbackModel}
              haikuFallbackModel={haikuFallbackModel}
              opusFallbackModel={opusFallbackModel}
              onChangeTierModel={(tier, value) => {
                if (tier === 'sonnet') setSonnetFallbackModel(value);
                if (tier === 'haiku') setHaikuFallbackModel(value);
                if (tier === 'opus') setOpusFallbackModel(value);
              }}
              onNavigateDirectory={() => setActiveTab('directory')}
              onNavigateTester={() => setActiveTab('tester')}
            />
          )}

          {activeTab === 'plugin' && (
            <PluginBundleView
              files={pluginFiles}
              proxyPort={proxyPort}
              onDownloadZip={handleDownloadZip}
            />
          )}

          {activeTab === 'directory' && (
            <ProviderDirectoryView
              chain={chain}
              onAddProvider={handleAddProvider}
              syncSummary={syncSummary}
              isSyncing={isSyncing}
              onSyncRepo={handleSyncRepo}
            />
          )}

          {activeTab === 'tester' && <GatewayTesterView chain={chain} />}
        </main>
      </div>
    </div>
  );
}
