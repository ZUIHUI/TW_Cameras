import { Component, type ErrorInfo, type ReactNode } from "react";

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error?: Error;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {};

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    return {
      error: error instanceof Error ? error : new Error(String(error))
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Application rendering failed.", error, info.componentStack);
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <main className="fatal-error-screen" role="alert">
        <section className="fatal-error-card">
          <p className="fatal-error-eyebrow">Taiwan Live Cam</p>
          <h1>畫面載入失敗</h1>
          <p>瀏覽器暫時無法完成啟動。請重新載入；若仍失敗，請回報下方技術資訊。</p>
          <button type="button" onClick={() => window.location.reload()}>
            重新載入
          </button>
          <details>
            <summary>技術資訊</summary>
            <code>{this.state.error.message || "Unknown application error"}</code>
          </details>
        </section>
      </main>
    );
  }
}
