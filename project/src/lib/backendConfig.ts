// Only inspect browser-safe configuration. Never substitute another store's credentials.
export function hasBackendConfig(): boolean {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
  if(!url || !key || /^(your[_-]|replace[_-]|<)/i.test(key)) return false;
  try{
    const parsed = new URL(url);
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    return (parsed.protocol === 'https:' || local) && !parsed.username && !parsed.password && parsed.hostname !== 'your-project.supabase.co';
  }catch{return false;}
}
