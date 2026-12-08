import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Component, type ReactNode } from 'react';
import StoreUnavailable from './components/StoreUnavailable';
import { hasBackendConfig } from './lib/backendConfig';
import './index.css';

const root = createRoot(document.getElementById('root')!);
class StartupBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<StoreUnavailable reason="unavailable"/>:this.props.children;}
}
function showUnavailable(reason:'setup'|'unavailable'){
  root.render(<StrictMode><StoreUnavailable reason={reason}/></StrictMode>);
}
if (!hasBackendConfig()) {
  showUnavailable('setup');
} else {
  import('./App.tsx').then(({default:App})=>{
    root.render(<StrictMode><StartupBoundary><App/></StartupBoundary></StrictMode>);
  }).catch(error=>{
    console.error('Cake n Gifts application startup failed',error);
    showUnavailable('unavailable');
  });
}

// The service worker never caches orders, checkout, authentication, or API data.
window.addEventListener('beforeinstallprompt',(event)=>{event.preventDefault();(window as Window & {cngInstallPrompt?:Event}).cngInstallPrompt=event;});
window.addEventListener('appinstalled',()=>{delete (window as Window & {cngInstallPrompt?:Event}).cngInstallPrompt;});
if(import.meta.env.PROD && 'serviceWorker' in navigator){window.addEventListener('load',()=>{void navigator.serviceWorker.register('/sw.js').catch(()=>{/* Online storefront remains available. */});});}
