import React from 'react';
import ReactDOM from 'react-dom/client';
import '@arco-design/web-react/es/_util/react-19-adapter.js';
import { BrowserRouter } from 'react-router-dom';
import './core/arco/style';
import './index.css';
import App from './App';
import { initI18n } from './i18n';
import { initializePantheonTheme } from './core/theme/theme';
import { initializePantheonColorMode } from './core/theme/colorMode';
import { initializePublicSettings } from './core/setting/publicSettings';
import OperationalWorkbenchVisualFixture from './components/operational/OperationalWorkbenchVisualFixture';
import DesignSystemLayoutsVisualFixture from './components/patterns/layout/DesignSystemLayoutsVisualFixture';

function resolveRootContent() {
  if (import.meta.env.DEV) {
    if (globalThis.location.pathname === '/__visual/operational-workbench') {
      return <OperationalWorkbenchVisualFixture />;
    }
    if (globalThis.location.pathname === '/__visual/design-system-layouts') {
      return <DesignSystemLayoutsVisualFixture />;
    }
  }
  return <App />;
}

initializePantheonColorMode();

const root = ReactDOM.createRoot(document.getElementById('root') as HTMLElement);

await Promise.allSettled([initializePublicSettings(), initializePantheonTheme()]);
try {
  await initI18n();
} finally {
  const content = resolveRootContent();
  root.render(
    <React.StrictMode>
      <BrowserRouter>{content}</BrowserRouter>
    </React.StrictMode>,
  );
}
