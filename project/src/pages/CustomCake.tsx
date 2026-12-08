import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Cake, CalendarDays, Clipboard, Phone, Send, Sparkles } from 'lucide-react';

import { useStore } from '@/store/StoreContext';

export default function CustomCake() {
  const { userId } = useStore();
  const [form, setForm] = useState({ occasion: 'Birthday', flavour: 'Chocolate', weight: '500 g', finish: 'Classic cream', servings: '', inscription: '', date: '', details: '' });
  const [status, setStatus] = useState('');
  const navigate = useNavigate();
  const summary = `Custom cake enquiry\nOccasion: ${form.occasion}\nFlavour preference: ${form.flavour}\nWeight: ${form.weight}\nFinish: ${form.finish}\nServings: ${form.servings || 'Please advise'}\nInscription: ${form.inscription || 'None'}\nRequested date: ${form.date || 'Flexible'}\nNotes: ${form.details || 'None'}`;
  const update = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value }));
  const copy = async () => { try { await navigator.clipboard.writeText(summary); setStatus('Brief copied. Share it with the shop to confirm pricing and availability.'); } catch { setStatus('Could not copy. Select and copy the brief below.'); } };
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); if (!userId) return;
    navigate('/help', { state: { cakeBrief: summary } });
  };
  return <div className="cng-custom-page"><div className="cng-custom-intro"><div><span className="cng-kicker"><Sparkles size={15}/> CELEBRATION STUDIO</span><h1>Make it personal.</h1><p>Choose the details, tell us your idea, and request a quote from the bakery. Final designs, ingredients, prices and dates are confirmed by the shop.</p><Link to="/products" className="cng-secondary">Browse the menu</Link></div><img src="/cng/custom.webp" alt="Example cake from Cake n Gifts promotional material"/></div>
    <div className="cng-custom-grid"><form onSubmit={submit} className="cng-form"><h2><Cake size={22}/> Build your cake brief</h2><p>Selections are requests, not guaranteed stock or options.</p><div className="cng-form-grid">{([['occasion','Occasion',['Birthday','Anniversary','Wedding','Celebration','Other']],['flavour','Flavour',['Chocolate','Black forest','White forest','Vanilla','Butterscotch','Red velvet','Other']],['weight','Size',['500 g','1 kg','1.5 kg','2 kg','Other']],['finish','Finish',['Classic cream','Photo cake','Fondant','Custom theme','Other']]] as const).map(([key,label,options]) => <label key={key}>{label}<select value={form[key]} onChange={e=>update(key,e.target.value)}>{options.map(o=><option key={o}>{o}</option>)}</select></label>)}<label>Servings<input type="number" min="1" max="1000" value={form.servings} onChange={e=>update('servings',e.target.value)} placeholder="e.g. 10"/></label><label><CalendarDays size={15}/> Requested date<input type="date" value={form.date} onChange={e=>update('date',e.target.value)}/></label></div><label>Message on cake<input maxLength={100} value={form.inscription} onChange={e=>update('inscription',e.target.value)} placeholder="Happy Birthday…"/></label><label>Design notes, allergies or other preferences<textarea maxLength={600} rows={4} value={form.details} onChange={e=>update('details',e.target.value)} placeholder="Tell us about the theme, colours or dietary requirements."/></label>{userId ? <button className="cng-primary" type="submit"><Send size={17}/> Continue to Help Centre</button> : <Link to="/login" className="cng-primary">Sign in to request a quote</Link>}<p role="status" aria-live="polite">{status}</p></form><aside className="cng-form cng-summary"><span className="cng-kicker">YOUR CAKE BRIEF</span><h2>One of a kind.</h2><pre>{summary}</pre><button type="button" onClick={copy} className="cng-secondary"><Clipboard size={17}/> Copy brief</button><a href="tel:+918252198090" className="cng-secondary"><Phone size={17}/> Call the bakery</a><Link to="/help">View Help Centre →</Link></aside></div></div>;
}
