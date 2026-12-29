import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'An unexpected error occurred.';
    if (/Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk \d+ failed|error loading dynamically imported module/i.test(message)) {
      return {
        hasError: true,
        message: 'A module failed to load because the connection interrupted or the app was updated. Please reload to continue.',
      };
    }
    try {
      const parsed = JSON.parse(message) as { error?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        message = parsed.path
          ? `${parsed.error} (path: ${parsed.path})`
          : parsed.error;
      }
    } catch {
      // plain error message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('App ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F4F8FB] p-6 dark:bg-[#071521]">
          <div className="w-full max-w-md rounded-3xl border border-red-200 bg-white p-6 text-center shadow-sm dark:border-red-900/40 dark:bg-[#0D2134]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-300">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-lg font-extrabold text-[#0B3C5D] dark:text-white">
              Something went wrong
            </h1>
            <p className="mt-2 break-words text-xs text-slate-600 dark:text-slate-300">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="pressable mt-5 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#0B3C5D] px-5 text-sm font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086A8B]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
