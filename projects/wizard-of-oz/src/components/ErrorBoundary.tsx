import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Catches render-time errors anywhere below it and shows a recovery screen
 * instead of letting React unmount the whole tree to a blank white page.
 *
 * lazyRetry() already assumes a boundary like this exists ("Throwing lets the
 * nearest ErrorBoundary render something useful"). Without one, any thrown
 * render error — a failed lazy chunk after a deploy, a bad hook order, a null
 * deref — wipes the screen with no way back. This is the safety net.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary] Render error caught:', error, info.componentStack);
  }

  handleReload = () => {
    // Clear app state but preserve the Supabase auth session so a reload
    // doesn't sign the user out.
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && !key.startsWith('sb-') && !key.includes('supabase') && !key.includes('auth')) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((key) => localStorage.removeItem(key));
      sessionStorage.clear();
    } catch (e) {
      console.error('[ErrorBoundary] Failed to clear storage:', e);
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-gradient-to-b from-linen-50 via-[#FBF5EC] to-linen-100">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-elevated border border-linen-200/80 p-7 sm:p-8 text-center">
          <div className="text-5xl mb-4">😕</div>
          <h1 className="font-serif text-2xl font-semibold text-ink-900 mb-2 tracking-tight">Something went wrong</h1>
          <p className="text-ink-500 text-sm sm:text-[15px] leading-relaxed mb-5">
            Pupils hit an unexpected error. Reloading usually fixes it — your photos are safe.
          </p>
          {this.state.error?.message && (
            <pre className="text-xs text-ink-500 whitespace-pre-wrap bg-linen-50 border border-linen-200/80 rounded-2xl p-3.5 mb-6 text-left overflow-auto max-h-40 font-mono">
              {this.state.error.message}
            </pre>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className="bg-primary-600 text-white px-6 py-3 rounded-xl font-semibold hover:bg-primary-700 active:bg-primary-800 shadow-warm transition-all min-h-[46px]"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
