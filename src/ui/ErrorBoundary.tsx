// If one screen breaks, the rest of the app stays usable and the data stays where it is.
import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section className="tile">
        <div className="flex flex-col items-start gap-3 px-2 py-6">
          <div className="t-title">This screen ran into a problem</div>
          <p className="max-w-[60ch] text-[14px] text-ink-2">Your project is safe: nothing was changed. Open another screen from the menu, or reload the page. If it keeps happening, download a backup from Clients &amp; projects and send it with the message below.</p>
          <pre className="code-block max-w-full">{String(this.state.error.message || this.state.error)}</pre>
          <button className="btn" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      </section>
    );
  }
}
