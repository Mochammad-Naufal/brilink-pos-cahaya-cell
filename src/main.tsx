import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AuthProvider} from './auth/AuthContext.tsx';
import {AuthGate} from './auth/AuthGate.tsx';
import {PullToRefresh} from './nav/PullToRefresh.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <AuthGate owner={<App />} />
    <PullToRefresh />
  </AuthProvider>,
);
