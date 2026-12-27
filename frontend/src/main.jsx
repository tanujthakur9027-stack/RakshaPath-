import React, { Component } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import './index.css';
import Portal from './Portal';
const demo = import.meta.env.VITE_APP_ENV === 'demo' && import.meta.env.VITE_ENABLE_DEMO_FALLBACKS === 'true';
const App = demo ? React.lazy(() => import('./App.jsx')) : Portal;

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("Raksh Path Dashboard Error:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '40px', background: '#020617', color: '#f8fafc', fontFamily: 'sans-serif', height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <h1 style={{ fontSize: '24px', color: '#38bdf8', marginBottom: '12px' }}>Raksh Path (रक्ष पथ)</h1>
          <p style={{ color: '#94a3b8', marginBottom: '20px' }}>An interface error occurred while rendering telemetry data.</p>
          <pre style={{ background: '#0f172a', padding: '16px', borderRadius: '8px', color: '#f43f5e', maxWidth: '600px', overflowX: 'auto', fontSize: '13px' }}>
            {this.state.error?.message || String(this.state.error)}
          </pre>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: '20px', padding: '10px 20px', borderRadius: '8px', background: '#0284c7', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}
          >
            Reload Dashboard
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
      {import.meta.env.VITE_APP_ENV === 'staging' && (
        <div
          role="status"
          style={{
            width: '100%',
            padding: '4px 12px',
            fontSize: '12px',
            lineHeight: 1.4,
            fontWeight: 600,
            textAlign: 'center',
            background: '#422006',
            color: '#fff',
            flexShrink: 0,
          }}
        >
          STAGING TEST ONLY | Safety guidance unavailable | Dispatch disabled
        </div>
      )}
      {demo && (
        <div
          role="status"
          style={{
            width: '100%',
            padding: '4px 12px',
            fontSize: '12px',
            lineHeight: 1.4,
            fontWeight: 700,
            textAlign: 'center',
            background: '#111827',
            color: '#fef3c7',
            flexShrink: 0,
          }}
        >
          DEMONSTRATION ONLY | Simulated data — do not rely on this for emergencies
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <React.Suspense fallback={<div style={{ padding: '24px', fontSize: '14px' }}>Loading...</div>}><App /></React.Suspense>
      </div>
    </div>
  </ErrorBoundary>
);
