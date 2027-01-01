import { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, Download, ExternalLink, Sparkles, X } from 'lucide-react';
import { CURRENT_APP_VERSION, type RemoteVersionInfo } from '../lib/updateChecker';

interface UpdateModalProps {
  open: boolean;
  update: RemoteVersionInfo | null;
  isNativeAndroid?: boolean;
  onDismiss: () => void;
  onSkip: () => void;
}

export function UpdateModal({
  open,
  update,
  isNativeAndroid = true,
  onDismiss,
  onSkip,
}: UpdateModalProps) {
  const [copied, setCopied] = useState(false);

  const isForced = Boolean(update?.forceUpdate) && isNativeAndroid;

  useEffect(() => {
    if (!open || !update || isForced) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, update, isForced, onDismiss]);

  if (!open || !update || !isNativeAndroid) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(update.downloadUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4"
      onClick={() => {
        if (!isForced) onDismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="surface-elevated animate-modal-in w-full max-w-md overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3.5 dark:border-[#2a2a30]">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600/12 text-emerald-600 dark:bg-emerald-500/18 dark:text-emerald-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <h3
              id="update-modal-title"
              className="text-[15px] font-semibold text-zinc-900 dark:text-[#ececef]"
            >
              发现新版本
            </h3>
          </div>
          {!isForced && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="关闭升级提示"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-[#8e8e93] dark:hover:bg-[#2a2a30] dark:hover:text-[#ececef]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {/* 版本号对比 */}
          <div className="flex items-center justify-center gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 py-2.5 text-[13px] dark:border-[#2a2a31] dark:bg-[#141417]">
            <span className="rounded bg-zinc-200/80 px-2 py-0.5 font-mono text-[12px] text-zinc-700 dark:bg-[#25252c] dark:text-[#a1a1aa]">
              v{CURRENT_APP_VERSION}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
            <span className="rounded bg-emerald-600/15 px-2 py-0.5 font-mono text-[12px] font-semibold text-emerald-700 dark:bg-[#1d4431] dark:text-[#6ee7b7]">
              v{update.version}
            </span>
          </div>

          {/* 更新内容 */}
          {update.releaseNotes && (
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-zinc-600 dark:text-[#a1a1aa]">
                更新内容
              </p>
              <div className="max-h-44 overflow-y-auto whitespace-pre-line rounded-lg border border-zinc-200/70 bg-zinc-50/70 p-3 text-[13px] leading-relaxed text-zinc-700 thin-scroll dark:border-[#2a2a31] dark:bg-[#151518] dark:text-[#d4d4d8]">
                {update.releaseNotes}
              </div>
            </div>
          )}

          {/* 主操作：下载 APK */}
          <div className="space-y-2">
            <a
              href={update.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 text-[14px] font-medium text-white shadow-xs transition-colors hover:bg-emerald-500 active:scale-[0.99] dark:bg-[#1d4431] dark:text-[#c7f2da] dark:ring-1 dark:ring-[#2d6d4d] dark:hover:bg-[#24563e]"
            >
              <Download className="h-4 w-4" />
              <span>立即下载安装包 (.apk)</span>
            </a>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={update.releasePageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 text-[12px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-[#303038] dark:text-[#d4d4d8] dark:hover:bg-[#27272e]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>打开发布页</span>
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-zinc-200 text-[12px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-[#303038] dark:text-[#d4d4d8] dark:hover:bg-[#27272e]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400">已复制</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>复制下载链接</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {!isForced && (
            <div className="flex items-center justify-between border-t border-zinc-200/70 pt-3 text-[12px] dark:border-[#2a2a30]">
              <button
                type="button"
                onClick={onSkip}
                className="cursor-pointer text-zinc-500 transition-colors hover:text-zinc-900 dark:text-[#8e8e93] dark:hover:text-[#ececef]"
              >
                忽略此版本
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="cursor-pointer font-medium text-zinc-600 transition-colors hover:text-zinc-900 dark:text-[#a1a1aa] dark:hover:text-[#ececef]"
              >
                稍后再说
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
