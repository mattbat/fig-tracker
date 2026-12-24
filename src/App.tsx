import { versionLabel } from './beta';

export function App() {
  return (
    <main className="app-shell">
      <header className="app-header">
        <h1 className="app-title">Fig Tracker</h1>
        <span className="app-version">v{versionLabel()}</span>
      </header>
      <section className="app-card" aria-label="Orchard overview">
        <p>Your offline fig orchard harvest journal is ready to grow.</p>
      </section>
    </main>
  );
}

export default App;
