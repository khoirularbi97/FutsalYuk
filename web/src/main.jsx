import '@fontsource-variable/plus-jakarta-sans';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import { OfflineBanner, ToastProvider } from './components/ui.jsx';
import { PhoneFrame } from './components/ViewMode.jsx';
import { BackExit } from './components/BackExit.jsx';
import { applyViewport, getMode, inFrame, NARROW } from './lib/viewmode.js';
import './styles.css';

applyViewport();
if (inFrame()) document.documentElement.dataset.frame = 'phone';
// Laptop + Mode HP: tampilkan aplikasi di dalam bingkai ponsel.
const showFrame = !inFrame() && getMode() === 'mobile' && (window.screen?.width || window.innerWidth) >= NARROW;

ReactDOM.createRoot(document.getElementById('root')).render(
  showFrame ? (
    <React.StrictMode><div className="bg" /><PhoneFrame /></React.StrictMode>
  ) : (
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <div className="bg" />
          <OfflineBanner />
          <BackExit />
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
  ),
);
