import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, TriangleAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || '界面渲染遇到意外错误',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="app-canvas flex h-full w-full items-center justify-center p-6">
        <div className="surface-elevated w-full max-w-sm rounded-3xl border p-6 text-center shadow-2xl">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
            <TriangleAlert className="h-6 w-6" />
          </div>
          <h1 className="text-[17px] font-bold text-zinc-900 dark:text-white">页面遇到异常</h1>
          <p className="mt-1.5 break-words text-[13px] text-zinc-500 dark:text-slate-400">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 text-[13px] font-semibold text-white shadow-md hover:brightness-105"
          >
            <RefreshCw className="h-4 w-4" />
            <span>重新加载</span>
          </button>
        </div>
      </div>
    );
  }
}
