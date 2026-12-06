import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/arcade.css';
import './styles/mobile.css';
import { I18nProvider } from './lib/i18n.jsx';
import { initPwaInstallCapture } from './lib/pwaInstall.js';
import { initTelegramMiniApp } from './lib/telegramMiniApp.js';
import App from './App.jsx';

initTelegramMiniApp();
initPwaInstallCapture();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </React.StrictMode>
);
