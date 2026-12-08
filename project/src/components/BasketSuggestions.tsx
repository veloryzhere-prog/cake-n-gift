import { useCatalog } from '@/lib/commerce';
import { useStore } from '@/store/StoreContext';
import { formatPrice } from '@/lib/utils';
import { foodImage } from '@/lib/foodBrand';
import { Plus } from 'lucide-react';

export default function BasketSuggestions(){
 const {cart,addToCart}=useStore();
 const {products,categories,loading,error}=useCatalog();
 if(loading||error||!cart.length)return null;
 const names=cart.map(x=>x.product.name.toLowerCase()).join(' ');
 const complementary=/pizza|burger|sandwich|patty/.test(names)?/pastr|dessert|chocolate|cake/i:/pizza|burger|sandwich|patt/i;
 const options=products.filter(p=>p.stock>0&&!cart.some(x=>x.product.id===p.id)&&!cart.some(x=>x.product.option_group&&x.product.option_group===p.option_group));
 const picks=options.sort((a,b)=>Number(complementary.test(b.name+' '+(categories.find(c=>c.id===b.category_id)?.name||'')))-Number(complementary.test(a.name+' '+(categories.find(c=>c.id===a.category_id)?.name||'')))||Number(b.is_bestseller)-Number(a.is_bestseller)).slice(0,3);
 if(!picks.length)return null;
 return <section className="mt-5 border-t border-gray-100 pt-4" aria-label="More from the menu"><h3 className="font-extrabold text-gray-900 text-sm">Complete your meal</h3><p className="text-xs text-gray-500 mt-1">More available favourites from the menu</p><div className="grid gap-2 mt-3">{picks.map(p=><div key={p.id} className="cng-basket-suggestion"><img src={p.image||foodImage(p.name)||'/cng/logo.webp'} alt="" loading="lazy"/><div><strong>{p.name}</strong><span>{formatPrice(p.price)}</span></div><button type="button" aria-label={'Add '+p.name+' to basket'} onClick={()=>addToCart(p,1)} className="btn-outline-cta rounded-lg px-2 py-2 text-xs font-bold flex items-center gap-1">ADD <Plus size={14}/></button></div>)}</div></section>;
}
