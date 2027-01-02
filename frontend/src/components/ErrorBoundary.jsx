import { Component } from 'react';

/** What shows when a page breaks: a way to try again instead of a blank window. */
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error(error, info);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="message">
        <h1 className="wide">Something broke</h1>
        <p className="soft">This page didn’t load properly. Reloading usually fixes it.</p>
        <button type="button" className="pill" onClick={() => window.location.reload()}>Reload the page</button>
      </main>
    );
  }
}
