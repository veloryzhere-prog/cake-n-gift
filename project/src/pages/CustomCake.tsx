import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Cake, Check, Clipboard, Send, Sparkles } from 'lucide-react';
import { useStore } from '@/store/StoreContext';
import { supabase } from '@/lib/supabase';
import '@/components/EditorialFoodHero.css';
import './CustomCakeStudio.css';

const choices = {
 occasion:['Birthday','Anniversary','Wedding','Celebration','Other'],
 flavour:['Chocolate','Black forest','White forest','Vanilla','Butterscotch','Red velvet','Other'],
 weight:['500 g','1 kg','1.5 kg','2 kg','Other'],
 finish:['Classic cream','Photo cake','Fondant','Custom theme','Other'],
 shape:['Round','Square','Heart','Custom'],
 layers:['Please advise','Single tier','Two tiers','Three tiers'],
 fulfilment:['Delivery request','Collect from bakery'],
};
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const initial = {occasion:'Birthday',flavour:'Chocolate',weight:'500 g',finish:'Classic cream',shape:'Round',layers:'Single tier',fulfilment:'Delivery request',time:'',servings:'',inscription:'',date:'',details:'',colour:'#fbb6dc'};
const steps=['The occasion','The cake','The decoration','Review & send'];
type Draft=typeof initial;
export default function CustomCake() {
 const {userId}=useStore();
 const [form,setForm]=useState<Draft>(initial);
 const [step,setStep]=useState(0);
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [sent,setSent]=useState(false);
 const conversationRef=useRef<{id:string;user:string}|null>(null);
 const inFlight=useRef(false);
 const navigate=useNavigate();
 const update=(key:keyof Draft,value:string)=>setForm(current=>({...current,[key]:value}));
 const summary=['Custom cake enquiry', 'Occasion: '+form.occasion,'Flavour preference: '+form.flavour,'Weight: '+form.weight,'Finish: '+form.finish,'Shape: '+form.shape,'Layers: '+form.layers,'Colour inspiration: '+form.colour,'Fulfilment: '+form.fulfilment,'Date: '+(form.date||'Flexible'),'Time: '+(form.time||'Flexible'),'Servings: '+(form.servings||'Please advise'),'Inscription: '+(form.inscription||'None'),'Notes: '+(form.details||'None')].join('\n');
 const send=async()=>{
   if(!userId||inFlight.current||sent)return;
   if(form.date&&form.date<today()){setStep(0);setStatus('Choose today or a future date.');return}
   inFlight.current=true;setBusy(true);setStatus('');
   try {
     const session=await supabase.auth.getUser();
     if(session.error||session.data.user?.id!==userId) throw new Error('Please sign in again.');
     let conversation=conversationRef.current;
     if(!conversation||conversation.user!==userId){
       const result=await supabase.from('support_conversations').insert({customer_id:userId,order_id:null,subject:'Custom cake enquiry',status:'open'}).select('id').single();
       if(result.error||!result.data)throw new Error(result.error?.message||'Could not create request.');
       conversation={id:result.data.id,user:userId};conversationRef.current=conversation;
     }
     const existing=await supabase.from('support_messages').select('id').eq('conversation_id',conversation.id).eq('sender_id',userId).eq('body',summary).limit(1);
     if(existing.error)throw new Error(existing.error.message);
     if(!existing.data?.length){const message=await supabase.from('support_messages').insert({conversation_id:conversation.id,sender_id:userId,body:summary});if(message.error)throw new Error(message.error.message)}
     setSent(true);setStatus('Your request has been sent to the bakery. The team will confirm the price and availability in Help Centre.');
   }catch(error){setStatus(error instanceof Error?error.message:'Could not send your request. Please retry.')}
   finally{setBusy(false);inFlight.current=false}
 };
 const choice=(key:keyof typeof choices,label:string)=><fieldset className="cake-studio-choice"><legend>{label}</legend><div>{choices[key].map(option=><button type="button" key={option} aria-pressed={form[key]===option} onClick={()=>update(key,option)}>{option}</button>)}</div></fieldset>;
 const next=()=>{if(step===0&&form.date&&form.date<today()){setStatus('Choose today or a future date.');return}setStatus('');setStep(s=>Math.min(3,s+1))};
 const copy=async()=>{try{await navigator.clipboard.writeText(summary);setStatus('Brief copied.')}catch{setStatus('Copy the text from the review instead.')}};
 const colour=/^#[0-9a-f]{6}$/i.test(form.colour)?form.colour:'#fbb6dc';
 return <div className="cake-studio">
  <header><div><span><Sparkles size={15}/> THE CELEBRATION STUDIO</span><h1>Make a wish.<br/><em>Make it yours.</em></h1><p>Design a cake request for your big little moments. Your final cake, price and date will be confirmed by the bakery.</p></div><Link to="/products">Explore ready-made cakes <ArrowRight size={17}/></Link></header>
  <div className="cake-studio-layout">
   <aside className="cake-studio-art" aria-label="Illustrative cake design preview">
    <div className="cake-studio-art-label">YOUR DESIGN / CONCEPT PREVIEW</div>
    <svg viewBox="0 0 360 310" role="img" aria-label={form.shape+' '+form.flavour+' cake concept with '+form.finish}>
      <ellipse cx="180" cy="267" rx="142" ry="20" fill="#34136e" opacity=".16"/>
      <ellipse cx="180" cy="250" rx="142" ry="23" fill="#fff9e8" stroke="#34136e" strokeWidth="2"/>
      {Array.from({length:form.layers==='Three tiers'?3:form.layers==='Two tiers'?2:1},(_,i)=>{const w=122-i*29,y=196-i*58;return <g key={i}><path d={`M${180-w} ${y} V${y+49} Q180 ${y+83} ${180+w} ${y+49} V${y}Z`} fill={colour} stroke="#34136e" strokeWidth="2"/>{form.shape==='Square'?<rect x={180-w} y={y-24} width={w*2} height="45" rx="7" fill={colour} stroke="#34136e" strokeWidth="2"/>:<ellipse cx="180" cy={y} rx={w} ry="24" fill={colour} stroke="#34136e" strokeWidth="2"/>}{Array.from({length:8},(_,j)=><circle key={j} cx={180-w+15+j*(w*2-30)/7} cy={y+41} r="5" fill="#fff8dc"/>)}</g>})}
      {form.shape==='Heart'&&<path d="M180 94C138 64 108 112 180 156C252 112 222 64 180 94Z" fill="#d3007b" stroke="#fff" strokeWidth="2"/>}
      <text x="180" y="292" textAnchor="middle" fontSize="13" fontWeight="700" fill="#34136e">{form.inscription.slice(0,34)||'A little joy in every bite'}</text>
    </svg>
    <div className="cake-studio-tags"><span>{form.flavour}</span><span>{form.weight}</span><span>{form.shape}</span></div><p>Illustration only, not a photograph or final design guarantee.</p>
   </aside>
   <div className="cake-studio-form">
    <nav aria-label="Cake design steps">{steps.map((label,i)=><button type="button" key={label} disabled={i>step||busy||sent} aria-current={step===i?'step':undefined} onClick={()=>setStep(i)}><span>{i<step?<Check size={15}/>:i+1}</span><small>{label}</small></button>)}</nav>
    <h2>{steps[step]}</h2>
    {sent?<div role="status"><Check size={32}/><p>{status}</p><button type="button" onClick={()=>navigate('/help')}>Open Help Centre <ArrowRight size={16}/></button></div>:<>
    {step===0&&<>{choice('occasion','What are we celebrating?')}{choice('fulfilment','How would you like to receive it?')}<div className="cake-studio-inputs"><label>Preferred date<input type="date" min={today()} value={form.date} onChange={e=>update('date',e.target.value)}/></label><label>Preferred time<input type="time" value={form.time} onChange={e=>update('time',e.target.value)}/></label></div></>}
    {step===1&&<>{choice('flavour','Flavour')}{choice('weight','Cake weight')}{choice('shape','Shape')}{choice('layers','Tiers')}<label>Number of guests<input type="number" min="1" max="1000" value={form.servings} onChange={e=>update('servings',e.target.value)} placeholder="Optional"/></label></>}
    {step===2&&<>{choice('finish','Finish')}<fieldset className="cake-studio-choice"><legend>Colour inspiration</legend><div>{['#fbb6dc','#f6dda0','#d0bbf8','#fef9eb','#845041','#b9dfbc'].map(c=><button type="button" aria-label={'Colour '+c} key={c} style={{background:c}} aria-pressed={form.colour===c} onClick={()=>update('colour',c)}>{form.colour===c?<Check size={16}/>:null}</button>)}</div></fieldset><label>Inscription<input value={form.inscription} maxLength={100} onChange={e=>update('inscription',e.target.value)} placeholder="Happy Birthday…"/></label><label>Theme, design and dietary notes<textarea maxLength={600} rows={4} value={form.details} onChange={e=>update('details',e.target.value)}/></label></>}
    {step===3&&<><pre>{summary}</pre><p>Submitting a request does not place a paid order. The bakery will confirm the quote and availability.</p><button type="button" onClick={copy}><Clipboard size={16}/> Copy brief</button></>}
    <div className="cake-studio-controls">{step>0&&<button type="button" disabled={busy} onClick={()=>setStep(s=>s-1)}><ArrowLeft size={16}/> Back</button>}{step<3?<button type="button" onClick={next}>Continue <ArrowRight size={17}/></button>:userId?<button type="button" disabled={busy} onClick={()=>void send()}><Send size={17}/>{busy?'Sending…':'Send cake request'}</button>:<Link to="/login" state={{from:'/custom-cake'}}>Sign in to send</Link>}</div><p role="status">{status}</p></>}
   </div>
  </div>
 </div>
}
