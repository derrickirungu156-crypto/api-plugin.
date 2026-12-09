import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderTree, Terminal } from 'lucide-react';
import { type PluginFile } from '../data/providers';

interface PluginBundleViewProps {
  files: PluginFile[];
  proxyPort: number;
  onDownloadZip: () => void;
}

export const PluginBundleView: React.FC<PluginBundleViewProps> = ({
  files,
  proxyPort,
  onDownloadZip,
}) => {
  const [selectedPath, setSelectedPath] = useState<string>(
    files[0]?.path ?? '.claude-plugin/plugin.json'
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Fallback ignored in restricted clipboard contexts
    }
  };

  const launchCommand = `ANTHROPIC_BASE_URL=http://127.0.0.1:${proxyPort} ANTHROPIC_AUTH_TOKEN=freellm-local claude --plugin-dir ~/.claude/plugins/claude-freellm-fallback`;

  const settingsSnippet = JSON.stringify(
    {
      env: {
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${proxyPort}`,
        ANTHROPIC_AUTH_TOKEN: 'freellm-local',
      },
    },
    null,
    2
  );

  return (
    <div className="space-y-6">
      {/* Quick Launch & ~/.claude/settings.json Strip */}
      <div className="border border-slate-200 bg-white rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Claude Code Plugin Installation
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Download the generated plugin archive, export your free keys from <span className="font-mono text-xs">awesome-freellm-apis</span>, and launch Claude Code through the local proxy.
            </p>
          </div>
          <button
            type="button"
            onClick={onDownloadZip}
            className="inline-flex items-center gap-2 h-9 px-4 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Download Plugin (.zip)
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <Terminal className="w-3.5 h-3.5 text-slate-500" />
                One-Line Failover Launch Command
              </span>
              <button
                type="button"
                onClick={() => copyText('launch', launchCommand)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
              >
                {copiedId === 'launch' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap break-all leading-relaxed">
              {launchCommand}
            </pre>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 bg-slate-50">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                <FileCode2 className="w-3.5 h-3.5 text-slate-500" />
                Persistent ~/.claude/settings.json
              </span>
              <button
                type="button"
                onClick={() => copyText('settings', settingsSnippet)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
              >
                {copiedId === 'settings' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="text-xs font-mono text-slate-800 whitespace-pre overflow-x-auto leading-relaxed">
              {settingsSnippet}
            </pre>
          </div>
        </div>
      </div>

      {/* Two-Column Plugin File Inspector */}
      <div className="border border-slate-200 bg-white rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/60">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-xs font-semibold text-slate-700">
            <FolderTree className="w-4 h-4 text-slate-500" />
            claude-freellm-fallback/ ({files.length} files)
          </div>
          <div className="divide-y divide-slate-200/70">
            {files.map((file) => {
              const active = file.path === activeFile?.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-4 py-2.5 transition-colors ${
                    active ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-100/80 text-slate-700'
                  }`}
                >
                  <div className="text-xs font-mono font-medium truncate">{file.path}</div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">{file.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 flex flex-col min-w-0">
          {activeFile && (
            <>
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
                <div className="min-w-0">
                  <div className="text-sm font-mono font-semibold text-slate-900 truncate">
                    {activeFile.path}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{activeFile.description}</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('file', activeFile.content)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
                >
                  {copiedId === 'file' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied File
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy File
                    </>
                  )}
                </button>
              </div>
              <pre className="p-5 text-xs font-mono text-slate-100 bg-slate-900 overflow-x-auto max-h-[540px] leading-relaxed">
                <code>{activeFile.content}</code>
              </pre>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
