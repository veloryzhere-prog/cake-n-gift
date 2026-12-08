import {useState} from 'react';
import { CAKE_BUSINESS } from '@/lib/cakeBusiness';
import {foodImage} from '@/lib/foodBrand';
import menu from '../../public/cng/review-menu.json';
import './store-unavailable.css';

const categories = [...new Set(menu.map(item=>item.category))];
export default function StoreUnavailable({reason}:{reason:'setup'|'unavailable'}){
 const [category,setCategory]=useState('');
 const [query,setQuery]=useState('');
 const filtered=menu.filter(item=>(!category||item.category===category)&&item.name.toLowerCase().includes(query.trim().toLowerCase()));
 const phone='tel:+918252198090';
 return <div className="cng-safe">
  <header><a href="/" aria-label="Cake n Gifts home"><img src="/cng/wordmark.svg" alt="Cake n Gifts"/></a><nav aria-label="Store navigation"><a href="#menu">Menu</a><a href="#celebrations">Custom cakes</a><a href={phone} className="cng-safe-action">Call bakery</a></nav></header>
  <main>
   <div className="cng-safe-notice" role="status"><b>{reason==='setup'?'Online ordering is being set up.':'Online ordering is temporarily unavailable.'}</b> Browse the printed menu and contact the bakery to confirm prices and availability. <button onClick={()=>window.location.reload()}>Retry</button></div>
   <section className="cng-safe-hero"><div><p className="cng-safe-kicker">100% VEGETARIAN · JAINAMORE, BOKARO</p><h1>Good food.<br/>Great moods.</h1><p>A slice of happiness. Cakes for celebrations, cheesy pizzas, crispy burgers and your everyday favourites.</p><div className="cng-safe-actions"><a className="cng-safe-action" href="#menu">Explore menu</a><a className="cng-safe-secondary" href="#celebrations">Custom cakes</a></div></div><img src="/cng/hero-food.webp" alt="Cake n Gifts promotional food selection"/></section>
   <section id="menu" className="cng-safe-menu"><p className="cng-safe-kicker">FIND YOUR FAVOURITES</p><h2>What’s on your mind?</h2><div className="cng-safe-categories"><button aria-pressed={!category} onClick={()=>setCategory('')}>All items</button>{categories.map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div><label className="cng-safe-search">Search printed menu<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Pizza, burger, pastry…"/></label><p className="cng-safe-caption">Printed menu reference · {filtered.length} items · Confirm current prices with the bakery.</p><div className="cng-safe-grid">{filtered.map(item=><article key={item.sku}><img src={foodImage(item.name)||foodImage(item.category)||'/cng/logo.webp'} alt="Illustrative food photo" loading="lazy"/><div><p className="cng-safe-caption">{item.category}</p><h3>{item.name}</h3><strong>₹{item.price}</strong><p className="cng-safe-caption">Printed menu price</p></div></article>)}</div>{!filtered.length&&<p>No matching menu items.</p>}</section>
   <section id="celebrations" className="cng-safe-celebration"><img src="/cng/custom.webp" alt="Custom cake example" loading="lazy"/><div><p className="cng-safe-kicker">CELEBRATION STUDIO</p><h2>Make it your own.</h2><p>For personalised cakes, photo cakes, fondant cakes and gifts, contact the bakery to discuss your design, date and quotation.</p><a href={phone} className="cng-safe-action">Discuss a custom cake</a></div></section>
   <section className="cng-safe-contact"><h2>Visit Cake n Gifts</h2><p>{CAKE_BUSINESS.address}</p><a href={phone}>{CAKE_BUSINESS.phone}</a><a href="tel:+919546226529">{CAKE_BUSINESS.secondaryPhone}</a><p>Contact the bakery to confirm operating hours.</p><a href={CAKE_BUSINESS.swiggy} target="_blank" rel="noopener noreferrer">Find on Swiggy</a><a href={CAKE_BUSINESS.zomato} target="_blank" rel="noopener noreferrer">Find on Zomato</a></section>
  </main><footer>Cake n Gifts · Jainamore, Bokaro · Direct ordering unavailable</footer>
 </div>
}
