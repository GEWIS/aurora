import './index.css';
import { lazy, Suspense } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { client } from '@gewis/aurora-api-client/client';
import AuthContextProvider from './contexts/AuthContext';
import ErrorBoundary from './ErrorBoundary';
import ClientView from './ClientView';
import AutoScaler from './components/AutoScaler';

const TillApp = lazy(() => import('./till/TillApp'));

export default function App() {
  client.setConfig({
    baseUrl: '/api',
  });

  // Tills only show the POS, so they load nothing of the screens
  if (/^\/till\/?$/.test(window.location.pathname)) {
    return (
      <ErrorBoundary>
        <Suspense fallback={null}>
          <TillApp />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthContextProvider>
          <AutoScaler />
          <ClientView />
        </AuthContextProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
