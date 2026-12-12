import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Pause, Play, ArrowUpRight, CakeSlice, Pizza, Heart, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Category, Offer } from '@/lib/types';
import './EditorialFoodHero.css';

type Props = { title: string; subtitle: string; description: string; image: string; ctaLabel: string; ctaUrl: string; categories: Category[]; offers: Offer[] };
const internal = (url: string | null | undefined, fallback: string) => url && /^\/(?!\/)/.test(url) && !url.includes('\\') ? url : fallback;
export default function EditorialFoodHero({title,subtitle,description,image,ctaLabel,ctaUrl,categories,offers}: Props) {
  const reduce = useReducedMotion();
  const [index,setIndex] = useState(0);
  const [paused,setPaused] = useState(false);
  const [hover,setHover] = useState(false);
  const [focused,setFocused] = useState(false);
  const [visible,setVisible] = useState(!document.hidden);
  const pizza = categories.find(c=>/pizza/i.test(c.name));
  const burger = categories.find(c=>/burger/i.test(c.name));
  const slides = [
    { kicker:'THE GOOD MOOD FOOD CLUB', title, subtitle, description, image, label:ctaLabel, url:internal(ctaUrl,'/products'), theme:'pink' },
    { kicker:'THE CELEBRATION COLLECTION', title:'Make a wish.', subtitle:'Make it delicious.', description:'Choose a cake for your celebration, or tell us about the cake you have in mind.', image:'/cng/custom.webp', label:'Customise your cake', url:'/custom-cake', theme:'yellow' },
    { kicker:'THE SAVOURY SIDE', title:'Slice, slice', subtitle:'baby!', description:'Explore our pizza menu and find your next favourite.', image:'/cng/pizza.webp', label:'Explore pizzas', url:pizza ? '/category/'+pizza.slug : '/search?q=pizza', theme:'purple' },
    { kicker:'BIG CRAVING ENERGY', title:'Bite into', subtitle:'a good day.', description:'Discover burgers and savoury bites on the menu.', image:'/cng/burger.webp', label:'Explore burgers', url:burger ? '/category/'+burger.slug : '/search?q=burger', theme:'cream' },
  ];
  useEffect(()=>{const change=()=>setVisible(!document.hidden);document.addEventListener('visibilitychange',change);return()=>document.removeEventListener('visibilitychange',change)},[]);
  useEffect(()=>{if(reduce||paused||hover||focused||!visible)return;const timer=window.setInterval(()=>setIndex(i=>(i+1)%4),5500);return()=>window.clearInterval(timer)},[reduce,paused,hover,focused,visible,index]);
  const slide=slides[index];
  const advance=(delta:number)=>setIndex(i=>(i+delta+slides.length)%slides.length);
  return <div className="cng-editorial" onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false)}}>
    <div className={'cng-ed-hero cng-ed-'+slide.theme} aria-roledescription="carousel" aria-label="Discover Cake n Gifts">
      <div className="cng-ed-top"><span>CAKE N GIFTS / JAINAMORE</span><span>GOOD FOOD, GOOD MOODS <Heart size={14}/></span></div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={index} className="cng-ed-layout" initial={reduce?false:{opacity:0,x:35}} animate={{opacity:1,x:0}} exit={reduce?{opacity:1}:{opacity:0,x:-35}} transition={{duration:reduce?0:.36}}>
          <div className="cng-ed-copy"><span className="cng-ed-kicker">{slide.kicker}</span><h1>{slide.title}<span>{slide.subtitle}</span></h1><p>{slide.description}</p><div className="cng-ed-actions"><Link to={slide.url}>{slide.label}<ArrowUpRight size={20}/></Link><Link to="/products" className="cng-ed-secondary">Full menu</Link></div></div>
          <div className="cng-ed-art"><svg viewBox="0 0 400 400" className="cng-ed-flower" aria-hidden="true"><path d="M200 34C245-10 295 19 308 78C370 74 410 119 373 174C419 221 392 280 333 291C330 355 277 394 225 363C177 409 117 384 99 327C39 329 0 278 30 225C-7 177 13 122 72 108C67 47 136 4 200 34Z" fill="currentColor"/></svg><motion.img src={slide.image} alt={slide.kicker==='THE GOOD MOOD FOOD CLUB'?'Cake n Gifts food selection':slide.label} initial={reduce?false:{scale:.92,rotate:-5}} animate={{scale:1,rotate:0}} transition={{duration:reduce?0:.55}} fetchPriority={index===0?'high':'auto'}/><span className="cng-ed-sticker" aria-hidden="true">A little<br/>joy in<br/>every bite!</span></div>
        </motion.div>
      </AnimatePresence>
      <div className="cng-ed-controls"><div className="cng-ed-dots" aria-label="Choose a slide">{slides.map((s,i)=><button key={s.theme} type="button" aria-label={'Show slide '+(i+1)} aria-current={i===index?'true':undefined} onClick={()=>setIndex(i)} />)}</div><div className="cng-ed-arrows"><button type="button" aria-label="Previous slide" onClick={()=>advance(-1)}><ArrowLeft/></button><button type="button" aria-label={paused?'Play carousel':'Pause carousel'} onClick={()=>setPaused(p=>!p)} disabled={!!reduce}>{paused||reduce?<Play/>:<Pause/>}</button><button type="button" aria-label="Next slide" onClick={()=>advance(1)}><ArrowRight/></button></div></div>
      <svg className="cng-ed-wave" viewBox="0 0 1440 84" preserveAspectRatio="none" aria-hidden="true"><path d="M0 42Q90 0 180 42T360 42T540 42T720 42T900 42T1080 42T1260 42T1440 42V84H0Z" fill="currentColor"/></svg>
    </div>
    <div className="cng-ed-ticker" aria-label={offers.length?'Current store offers':'Explore the menu'}><div className="cng-ed-track">{[0,1].map(n=><div key={n} className="cng-ed-ticker-group" aria-hidden={n===1?true:undefined}>{(offers.length?offers.map(o=>({id:o.id,title:o.title,url:internal(o.cta_url,'/offers')})):[{id:'cake',title:'Made for celebrations',url:'/custom-cake'},{id:'pizza',title:'Find your favourite slice',url:'/search?q=pizza'},{id:'menu',title:'Something for every craving',url:'/products'}]).map(o=><Link key={o.id} to={o.url} tabIndex={n===1?-1:0}><span aria-hidden="true">✿</span>{o.title}</Link>)}</div>)}</div><button type="button" className="cng-ed-ticker-pause" aria-label={paused?'Resume scrolling offers':'Pause scrolling offers'} onClick={()=>setPaused(p=>!p)}>{paused?<Play size={16}/>:<Pause size={16}/>}</button></div>
    <div className="cng-ed-story"><div className="cng-ed-story-title"><span>THE GOOD STUFF</span><h2>Why our treats<br/>stand out.</h2></div><div className="cng-ed-ribbon"><svg viewBox="0 0 1440 150" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100Q120 150 240 80T480 65T720 65T960 35T1200 25T1440 15V150H0Z" fill="currentColor"/></svg><div className="cng-ed-values">{[{Icon:CakeSlice,title:'Make it personal',body:'Start a custom cake enquiry for your next celebration.',url:'/custom-cake'},{Icon:Pizza,title:'Sweet meets savoury',body:'Explore cakes, pastries, pizzas and more.',url:'/products'},{Icon:ShoppingBag,title:'Order your way',body:'Browse available products and check delivery options at checkout.',url:'/products'}].map(({Icon,title,body,url})=><Link key={title} to={url}><Icon size={34}/><h3>{title}</h3><p>{body}</p><ArrowUpRight size={18}/></Link>)}</div><svg viewBox="0 0 1440 150" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H1440V45Q1320 10 1200 65T960 85T720 90T480 120T240 110T0 65Z" fill="currentColor"/></svg></div></div>
    <style>{paused?'.cng-ed-track{animation-play-state:paused!important}':''}</style>
  </div>;
}
