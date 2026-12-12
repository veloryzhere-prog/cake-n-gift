// Adapted from Eslam Ashraf, Food-Delivery/src/pages/AllFoods.jsx (MIT).
// See project/third-party/eslam-food-delivery.LICENSE for license and copyright.
// The original filter/slice pagination is adapted to the published Supabase catalogue.
import { useState } from 'react';
import { Search, ChevronLeft, ChevronRight, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Category, Product } from '@/lib/types';
import ProductCard from '@/components/ProductCard';
import './EditorialFoodHero.css';

export default function EditorialMenu({products,categories,order,loading}: {products: Product[];categories: Category[];order:number;loading:boolean}) {
  const [searchTerm,setSearchTerm]=useState('');
  const [pageNumber,setPageNumber]=useState(0);
  const [category,setCategory]=useState('');
  const [sort,setSort]=useState('default');
  const searchedProduct=products.filter(item=>(!category||item.category_id===category)&&item.name.toLowerCase().includes(searchTerm.trim().toLowerCase()));
  const sorted=[...searchedProduct].sort((a,b)=>sort==='price-low'?a.price-b.price:sort==='price-high'?b.price-a.price:sort==='name'?a.name.localeCompare(b.name):0);
  const productPerPage=8;
  const pageCount=Math.ceil(sorted.length/productPerPage);
  const safePage=Math.min(pageNumber,Math.max(0,pageCount-1));
  const visitedPage=safePage*productPerPage;
  const displayPage=sorted.slice(visitedPage,visitedPage+productPerPage);
  return <section className="cng-ed-menu" style={{order}} aria-label="Browse the food menu">
    <div className="cng-ed-menu-head"><div><span>FIND YOUR HAPPY BITE</span><h2>What are you<br/>craving today?</h2></div><Link to="/products">Explore full menu <ArrowUpRight size={18}/></Link></div>
    <div className="cng-ed-menu-categories"><button type="button" aria-pressed={!category} onClick={()=>{setCategory('');setPageNumber(0)}}>All favourites</button>{categories.map(item=><button key={item.id} type="button" aria-pressed={category===item.id} onClick={()=>{setCategory(item.id);setPageNumber(0)}}>{item.name}</button>)}</div>
    <div className="cng-ed-menu-tools"><label><Search size={19}/><input type="search" value={searchTerm} onChange={e=>{setSearchTerm(e.target.value);setPageNumber(0)}} placeholder="Find your favourites…" aria-label="Search food"/></label><select aria-label="Sort food" value={sort} onChange={e=>{setSort(e.target.value);setPageNumber(0)}}><option value="default">Recommended</option><option value="name">Name A–Z</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option></select></div>
    {loading?<p role="status">Loading the menu…</p>:displayPage.length?<div className="cng-ed-menu-grid">{displayPage.map(product=><ProductCard key={product.id} product={product}/>)}</div>:<p role="status">No matching items. Try a different search or category.</p>}
    {pageCount>1&&<div className="cng-ed-pagination"><button type="button" aria-label="Previous product page" disabled={safePage===0} onClick={()=>setPageNumber(safePage-1)}><ChevronLeft/></button><span>Page {safePage+1} of {pageCount}</span><button type="button" aria-label="Next product page" disabled={safePage>=pageCount-1} onClick={()=>setPageNumber(safePage+1)}><ChevronRight/></button></div>}
  </section>
}
