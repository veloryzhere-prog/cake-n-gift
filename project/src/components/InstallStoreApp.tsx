import { useEffect,useState } from 'react';
import { Download } from 'lucide-react';
type InstallEvent = Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>};
export default function InstallStoreApp(){
 const [prompt,setPrompt]=useState<InstallEvent|null>(null);
 const [installed,setInstalled]=useState(()=>window.matchMedia('(display-mode: standalone)').matches);
 const [message,setMessage]=useState('');
 useEffect(()=>{
  const listen=(event:Event)=>{event.preventDefault();setPrompt(event as InstallEvent)};
  const done=()=>{setPrompt(null);setInstalled(true)};
  window.addEventListener('beforeinstallprompt',listen);window.addEventListener('appinstalled',done);
  const pending=(window as Window & {cngInstallPrompt?:InstallEvent}).cngInstallPrompt;if(pending)setPrompt(pending);
  return()=>{window.removeEventListener('beforeinstallprompt',listen);window.removeEventListener('appinstalled',done)};
 },[]);
 if(installed)return null;
 const install=async()=>{if(!prompt){setMessage('In your browser menu, choose Install app or Add to Home Screen when available.');return;}try{await prompt.prompt();const result=await prompt.userChoice;setPrompt(null);if(result.outcome==='accepted')setMessage('Installation requested.');}catch{setMessage('Use your browser menu to add this website to your home screen.');}};
 return <section className="surface rounded-2xl p-4 mb-5"><div className="flex items-center gap-3"><div className="grid place-items-center w-10 h-10 bg-orange-50 rounded-xl text-brand-green"><Download size={20}/></div><div className="flex-1"><h2 className="font-bold text-sm">Cake n Gifts on your home screen</h2><p className="text-xs text-gray-500">Open the shop directly from your device.</p></div><button onClick={()=>void install()} type="button" className="btn-outline-cta px-3 py-2 rounded-lg text-xs font-bold">{prompt?'Install':'How to add'}</button></div>{message&&<p role="status" className="text-xs text-gray-600 mt-3">{message}</p>}</section>;
}
