import React from 'react';
import ReactDOM from 'react-dom/client';
import { ensureSupabaseClient, initSupabaseClient } from './lib/supabase.js';
import { aplicarTemaInterfaz } from './lib/temasInterfaz.js';
import { instalarDesbloqueoAudio } from './lib/sonidosPos.js';
import App from './App.jsx';
import ErrorBoundaryApp from './components/ErrorBoundaryApp.jsx';
import './index.css';

initSupabaseClient();
aplicarTemaInterfaz();
instalarDesbloqueoAudio();

void ensureSupabaseClient().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <ErrorBoundaryApp>
        <App />
      </ErrorBoundaryApp>
    </React.StrictMode>,
  );
});
