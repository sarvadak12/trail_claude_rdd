import { Component } from "react";

/**
 * Catches a crash in any page so the app never shows a blank white screen.
 * Shows what went wrong and a button to reload; the error is also logged to the console.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("[RoadWatch] page crashed:", error, info?.componentStack);
  }

  componentDidUpdate(prev) {
    // A new page (different route) gets a fresh chance.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-medium">This page could not load</h1>
        <p className="max-w-md text-sm text-muted-foreground">{String(this.state.error?.message || this.state.error)}</p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
          >
            Reload page
          </button>
          <a href="/upload" className="rounded-full border border-primary/40 px-6 py-3 text-sm font-semibold text-primary">
            Analyze a road
          </a>
        </div>
      </div>
    );
  }
}
