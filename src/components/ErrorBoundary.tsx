import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { toFriendlyErrorMessage } from '../lib/omnixEngine';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: toFriendlyErrorMessage(error, 'An unexpected interface error occurred.'),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('OMNIX ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#05060b] p-6 text-[#e7e9f0]">
          <div className="w-full max-w-lg rounded-2xl border border-rose-500/30 bg-[#0b0d16]/90 backdrop-blur-xl p-6">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="font-display text-lg font-semibold">OMNIX Runtime Recovery</h1>
            </div>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              An unexpected operation error occurred. Your workspace state remains protected.
            </p>
            <div className="mt-4 rounded-lg border border-white/10 bg-black/40 p-3 text-xs text-rose-300">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#8b5cf6] px-5 py-2 text-sm font-medium text-white hover:bg-[#7c3aed] transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Restore Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
