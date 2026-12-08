import { Link } from 'react-router-dom';
import { ArrowUpRight, Cake, Tag, Pizza } from 'lucide-react';
import type { Category } from '@/lib/types';

export default function FoodDiscovery({order, categories}: {order: number; categories: Category[]}) {
  const pizza = categories.find(c => /pizza/i.test(c.name));
  return <section style={{order}} className="mx-auto w-full max-w-7xl px-4 pb-5" aria-label="Explore food and offers">
    <div className="cng-section-heading"><div><span>DISCOVER MORE</span><h2>Something for every craving</h2></div><Link to="/offers">View offers ↗</Link></div><div className="cng-promo-grid">
      <Link to="/custom-cake" className="cng-promo cng-promo-cake"><div><Cake size={20}/><span>CELEBRATION STUDIO</span><h3>Make it your own.</h3><p>Design a custom cake</p><ArrowUpRight size={20}/></div><img src="/cng/custom.webp" alt="Custom cake example" loading="lazy"/></Link>
      <Link to={pizza ? `/category/${pizza.slug}` : '/products?q=pizza'} className="cng-promo cng-promo-pizza"><div><Pizza size={20}/><span>CRAVING SOMETHING?</span><h3>Pizza time.</h3><p>Find your favourite</p><ArrowUpRight size={20}/></div><img src="/cng/pizza.webp" alt="Pizza example" loading="lazy"/></Link>
      <Link to="/offers" className="cng-promo cng-promo-offer"><div><Tag size={20}/><span>STORE OFFERS</span><h3>Discover deals.</h3><p>See available deals</p><ArrowUpRight size={20}/></div><span className="cng-promo-percent" aria-hidden="true">%</span></Link>
    </div>
  </section>;
}
