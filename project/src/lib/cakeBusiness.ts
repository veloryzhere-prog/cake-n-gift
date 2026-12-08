export const CAKE_BUSINESS = {
  name: 'Cake n Gifts', phone: '+91 82521 98090', secondaryPhone: '+91 95462 26529',
  address: 'Near Prajapati Market, Jainamore, Bokaro, Jharkhand 829301',
  swiggy: 'https://www.swiggy.com/city/bokaro/cake-n-gifts-jainamore-rest1218202',
  zomato: 'https://www.zomato.com/hi/bokaro/cake-n-gifts-shop-bokaro-locality',
  instagram: 'https://www.instagram.com/cake_n_gifts_shop/',
} as const;
export function safePartnerLink(value: string | null | undefined, hosts: string[]): string | null {
  if (!value) return null;
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && hosts.some(h => u.hostname === h || u.hostname === 'www.' + h) ? u.href : null; } catch { return null; }
}
