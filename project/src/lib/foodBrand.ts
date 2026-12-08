export function foodImage(name: string): string | undefined {
  const n = name.toLowerCase();
  if (/pizza/.test(n)) return '/cng/pizza.webp';
  if (/burger/.test(n)) return '/cng/burger.webp';
  if (/sandwich|patties|patty|puff/.test(n)) return '/cng/sandwich.webp';
  if (/pastry|pastries|pudding|dessert/.test(n)) return '/cng/pastry.webp';
  if (/custom|fondant|photo cake/.test(n)) return '/cng/custom.webp';
  if (/cake|bakery/.test(n)) return '/cng/cake.webp';
  if (/chocolate|gift|bouquet/.test(n)) return '/cng/chocolate.webp';
  return undefined;
}
