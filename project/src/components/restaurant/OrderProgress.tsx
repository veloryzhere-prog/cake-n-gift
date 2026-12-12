// Adapted from Arnob Mahmud, OrderStatusHeader.tsx (MIT).
// The original calculated ETA is replaced by the server-confirmed ETA only.
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './RestaurantCard';
import type { Order } from '@/lib/types';
import { Check, Clock3, Truck } from 'lucide-react';

const statusConfig: Record<Order['status'], {label:string;progressValue:number}> = {
 Pending:{label:'Order received',progressValue:0},
 Confirmed:{label:'Confirmed by the bakery',progressValue:20},
 Preparing:{label:'In the kitchen',progressValue:40},
 Packed:{label:'Packed',progressValue:60},
 'Ready for Delivery':{label:'Ready for dispatch',progressValue:60},
 Shipped:{label:'On the way',progressValue:80},
 'Out for Delivery':{label:'On the way',progressValue:80},
 Delivered:{label:'Delivered',progressValue:100},
 Cancelled:{label:'Cancelled',progressValue:0},
 Rejected:{label:'Rejected',progressValue:0},
};
export default function OrderProgress({order}: {order:Order & {estimated_delivery_at?:string|null}}) {
 const info=statusConfig[order.status] || {label:order.status,progressValue:0};
 const terminal=order.status==='Cancelled'||order.status==='Rejected';
 const date=new Date(order.created_at);
 const eta=order.estimated_delivery_at?new Date(order.estimated_delivery_at):null;
 const fmt=(d:Date)=>d.toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'});
 return <Card className="mb-5"><CardHeader><div className="flex items-center justify-between gap-3"><CardTitle>{info.label}</CardTitle>{order.status==='Delivered'?<Check className="text-green-700"/>:<Truck className="text-purple-800"/>}</div><CardDescription>Live order status · #{order.order_number}</CardDescription></CardHeader><CardContent>{!terminal&&<><div className="h-3 overflow-hidden rounded-full bg-purple-100" role="progressbar" aria-label="Order fulfilment stage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={info.progressValue}><div className="h-full rounded-full bg-purple-800 motion-safe:transition-all" style={{width:info.progressValue+'%'}}/></div><div className="mt-2 flex justify-between text-xs text-gray-500"><span>Received</span><span>Delivered</span></div></>}<div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm"><span><Clock3 className="mr-1 inline h-4 w-4"/> Ordered {Number.isNaN(date.getTime())?'—':fmt(date)}</span>{!terminal&&order.status!=='Delivered'&&<span>{eta&&!Number.isNaN(eta.getTime())?'Estimated by '+fmt(eta):'Delivery estimate not confirmed'}</span>}</div></CardContent></Card>;
}
