import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// The service worker never caches orders, checkout, authentication, or API data.
window.addEventListener('beforeinstallprompt',(event)=>{event.preventDefault();(window as Window & {cngInstallPrompt?:Event}).cngInstallPrompt=event;});
window.addEventListener('appinstalled',()=>{delete (window as Window & {cngInstallPrompt?:Event}).cngInstallPrompt;});
if(import.meta.env.PROD && 'serviceWorker' in navigator){window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js').catch(()=>{/* Online storefront remains available. */});});}
