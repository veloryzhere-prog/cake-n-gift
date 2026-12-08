import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
mkdirSync('browser-screenshots',{recursive:true});
const timestamp='2026-12-01T00:00:00Z';
const categories=[
 {id:'00000000-0000-4000-8000-000000000001',name:'Cakes',slug:'cakes',image:'/cng/cake.webp',is_active:true,sort_order:1},
 {id:'00000000-0000-4000-8000-000000000002',name:'Pizza',slug:'pizza',image:'/cng/pizza.webp',is_active:true,sort_order:2},
 {id:'00000000-0000-4000-8000-000000000003',name:'Burgers',slug:'burgers',image:'/cng/burger.webp',is_active:true,sort_order:3}
];
const products=[
 {id:'10000000-0000-4000-8000-000000000001',name:'Test chocolate cake',category_id:categories[0].id,image:'/cng/cake.webp',stock:12,price:400,mrp:400,is_bestseller:true,option_group:'test-cake',option_label:'500 g'},
 {id:'10000000-0000-4000-8000-000000000002',name:'Test chocolate cake large',category_id:categories[0].id,image:'/cng/cake.webp',stock:5,price:700,mrp:700,is_bestseller:false,option_group:'test-cake',option_label:'1 kg'},
 {id:'10000000-0000-4000-8000-000000000003',name:'Test paneer pizza',category_id:categories[1].id,image:'/cng/pizza.webp',stock:10,price:120,mrp:120,is_bestseller:true},
 {id:'10000000-0000-4000-8000-000000000004',name:'Test veg burger',category_id:categories[2].id,image:'/cng/burger.webp',stock:0,price:60,mrp:60,is_bestseller:false},
].map((p,i)=>({brand:'Cake n Gifts',description:'Isolated browser test product. Not a live menu item.',unit:'1 item',rating:0,is_active:true,catalogue_status:'published',created_at:timestamp,sku:'TEST-'+i,low_stock_threshold:2,...p}));
const settings={id:1,store_name:'Cake n Gifts',phone:'+91 82521 98090',address:'Jainamore, Bokaro',whatsapp:'',opening_hours:'Contact store for hours',trust_statement:'100% VEGETARIAN',about_text:'Fixture only',store_lat:null,store_lng:null,delivery_radius_km:3};
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('tds_cookie_consent',JSON.stringify({necessary:true,analytics:false,marketing:false,timestamp:new Date().toISOString()})));
 await page.route('https://example.invalid/**',async route=>{
  const req=route.request();const url=new URL(req.url());
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'*','content-type':'application/json'};
  if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers,body:''});return;}
  const table=url.pathname.split('/').pop();let data=[];
  if(table==='products')data=products;
  if(table==='categories')data=categories;
  if(table==='store_settings')data=[settings];
  if(table==='dev_settings')data=[{key:'store_status',value:'open'},{key:'cod_enabled',value:'true'},{key:'delivery_fee',value:'20'},{key:'free_delivery_threshold',value:'500'}];
  await route.fulfill({status:200,headers,body:JSON.stringify(data)});
 });
});
for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
 test('home and menu at '+viewport.width,async({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/');
  await expect(page.getByRole('heading',{name:/Good food\. Great moods/i})).toBeVisible();
  await expect(page.getByRole('heading',{name:/What.s on your mind/i})).toBeVisible();
  await expect(page.locator('img[src="/cng/cake.webp"]').first()).toBeVisible();
  await page.screenshot({path:'browser-screenshots/home-'+viewport.width+'.png',fullPage:true,animations:'disabled'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width+2);
  await page.goto('/category/pizza');
  await expect(page.getByRole('heading',{name:'Pizza',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Test paneer pizza',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Test chocolate cake',exact:true})).toHaveCount(0);
  await page.goto('/products');
  await expect(page.getByRole('heading',{name:'Full menu',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Test veg burger',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Available now',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Test veg burger',exact:true})).toHaveCount(0);
  await page.getByRole('textbox',{name:'Search the food menu',exact:true}).fill('paneer');
  await expect(page.getByRole('heading',{name:'Test paneer pizza',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Test chocolate cake',exact:true})).toHaveCount(0);
  await page.screenshot({path:'browser-screenshots/menu-'+viewport.width+'.png',fullPage:true,animations:'disabled'});
 });
}
test('product options and quote UI',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/products/'+products[0].id);
 await expect(page.getByRole('heading',{name:'Choose your option'})).toBeVisible();
 await page.getByRole('link',{name:/1 kg/}).click();
 await expect(page.getByRole('heading',{name:'Test chocolate cake large',exact:true})).toBeVisible();
 await page.screenshot({path:'browser-screenshots/product-390.png',fullPage:true,animations:'disabled'});
 await page.goto('/custom-cake');
 await expect(page.getByRole('heading',{name:'Build your cake brief'})).toBeVisible();
 await page.getByLabel('Shape',{exact:true}).selectOption('Heart');
 await expect(page.locator('pre')).toContainText('Shape: Heart');
 await page.screenshot({path:'browser-screenshots/custom-cake-390.png',fullPage:true,animations:'disabled'});
});
