'use client';

import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import React from 'react';

interface PanelErrorBoundaryProps {
  children: React.ReactNode;
  homeHref?: string;
  homeLabel?: string;
  panelName?: string;
}

interface PanelErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

/**
 * React Error Boundary wrapping each of the 4 Dharix panel shells so an unexpected
 * runtime error shows a friendly recovery screen instead of a blank white page.
 */
export class PanelErrorBoundary extends React.Component<
  PanelErrorBoundaryProps,
  PanelErrorBoundaryState
> {
  constructor(props: PanelErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: Error): PanelErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (typeof console !== 'undefined') {
      console.error(`[Dharix ErrorBoundary${this.props.panelName ? ` · ${this.props.panelName}` : ''}]`, error, info.componentStack);
    }
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: null });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: null });
    if (typeof window !== 'undefined') {
      window.location.href = this.props.homeHref || '/dashboard';
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[70vh] w-full items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-red-200 dark:border-red-900/50 bg-card p-6 shadow-lg text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FEF2F2] dark:bg-red-950/50 text-[#DC2626] border border-red-200 dark:border-red-900/50">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-black text-foreground">
                Something went wrong on this screen
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Don&apos;t worry — your saved sales, offline queue, and store data remain completely safe. Reload this page or return to your home panel.
              </p>
              {this.state.errorMessage && (
                <p className="mt-2 rounded-lg bg-muted/60 px-3 py-2 text-[11px] font-mono text-muted-foreground break-words">
                  {this.state.errorMessage}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-xs font-bold text-white shadow-sm hover:opacity-95"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reload Page</span>
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-bold text-foreground hover:bg-muted"
              >
                <Home className="h-3.5 w-3.5" />
                <span>{this.props.homeLabel || 'Go Back to Dashboard'}</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
