import { Link } from 'react-router-dom';
import { useEffect,useState } from 'react';
import { useStoreSettings,useDevSettings } from '@/lib/useStoreConfig';
import { useStore } from '@/store/StoreContext';
import { supabase } from '@/lib/supabase';
import { CheckCircle2,AlertCircle,RefreshCw } from 'lucide-react';
import { safePartnerLink } from '@/lib/cakeBusiness';
type Counts={products:number|null;categories:number|null;zones:number|null};
export default function LaunchReadiness(){
 const {settings,loading,refresh}=useStoreSettings();
 const {settings:dev,loading:devLoading,error:devError}=useDevSettings();
 const {hasPermission}=useStore();
 const [counts,setCounts]=useState<Counts>({products:null,categories:null,zones:null});
 const [reload,setReload]=useState(0);
 useEffect(()=>{
  let active=true;setCounts({products:null,categories:null,zones:null});
  const count=async()=>{const [p,c,z]=await Promise.all([
   supabase.from('products').select('id',{head:true,count:'exact'}).eq('is_active',true).eq('catalogue_status','published').gt('stock',0),
   supabase.from('categories').select('id',{head:true,count:'exact'}).eq('is_active',true),
   hasPermission('fulfilment.read')?supabase.from('delivery_zones').select('id',{head:true,count:'exact'}).eq('is_active',true):Promise.resolve({error:true,count:null})
  ]);if(active)setCounts({products:p.error?null:p.count,categories:c.error?null:c.count,zones:z.error?null:z.count});};
  void count().catch(()=>{});return()=>{active=false};
 },[reload,hasPermission]);
 const coords=settings?.store_lat!=null&&settings?.store_lng!=null&&Number.isFinite(Number(settings.store_lat))&&Number.isFinite(Number(settings.store_lng));
 const checks=[
  {name:'Cake n Gifts business identity',ok:settings?.store_name?.trim().toLowerCase()==='cake n gifts',detail:'Confirm the dedicated store before enabling orders.'},
  {name:'Store contact details',ok:Boolean(settings?.phone&&settings?.address),detail:'Confirm the correct phone and delivery address.'},
  {name:'Delivery coordinates',ok:Boolean(coords&&Number(settings?.delivery_radius_km)>0),detail:'Enter verified coordinates and radius.'},
  {name:'Operating hours',ok:Boolean(settings?.opening_time&&settings?.closing_time),detail:'Confirm opening and closing times.'},
  {name:'Published, in-stock menu items',ok:counts.products!==null&&counts.products>0,detail:counts.products===null?'Not verified':counts.products+' available items'},
  {name:'Active categories',ok:counts.categories!==null&&counts.categories>0,detail:counts.categories===null?'Not verified':counts.categories+' active categories'},
  {name:'Delivery zones',ok:counts.zones!==null&&counts.zones>0,detail:counts.zones===null?'Not verified':counts.zones+' active zones; radius-only ordering remains available where configured.'},
  {name:'Swiggy and Zomato URLs',ok:Boolean(safePartnerLink(settings?.swiggy_url,['swiggy.com'])&&safePartnerLink(settings?.zomato_url,['zomato.com'])),detail:'External ordering links only; not merchant feed synchronization.'},
  {name:'Support channels',ok:Boolean(settings?.email&&settings?.whatsapp),detail:'Confirm the business email and WhatsApp number.'}
 ];
 return <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100 mb-5"><div className="flex justify-between items-start gap-3"><div><p className="ds-eyebrow">Launch control</p><h2 className="font-extrabold text-lg text-gray-900">Business readiness</h2><p className="text-xs text-gray-500 mt-1">Configuration checks only; they do not certify live payments or delivery.</p></div><button aria-label="Refresh readiness checks" onClick={()=>{void refresh();setReload(n=>n+1)}} className="rounded-lg border p-2"><RefreshCw size={16}/></button></div><div className="mt-4 grid gap-2 sm:grid-cols-2">{checks.map(c=><div key={c.name} className="flex gap-2 border rounded-xl p-3">{c.ok?<CheckCircle2 className="text-green-700 shrink-0" size={18}/>:<AlertCircle className="text-orange-700 shrink-0" size={18}/>}<div><p className="font-semibold text-sm">{c.name}</p><p className="text-xs text-gray-500 mt-1">{c.detail}</p></div></div>)}</div><p className="mt-4 text-sm font-medium">{loading||devLoading?'Checking store status…':devError?'Store status unavailable':dev.store_status==='open'?'Store accepts orders subject to checkout rules.':'Store ordering is paused or not configured.'}</p><div className="flex gap-3 flex-wrap mt-4"><Link className="text-sm underline" to="/admin/products">Review menu</Link><Link className="text-sm underline" to="/admin/delivery">Delivery setup</Link><Link className="text-sm underline" to="/admin/marketing">Campaigns</Link>{hasPermission('system.developer_tools.access')&&<Link className="text-sm underline" to="/developer/settings">Operational switches</Link>}</div></section>
}
