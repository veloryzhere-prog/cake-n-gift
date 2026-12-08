-- Run manually in the dedicated Cake n Gifts database only, AFTER all migrations.
BEGIN;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM public.orders) OR EXISTS (SELECT 1 FROM public.products WHERE coalesce(sku,'') NOT LIKE 'CNG-%') THEN
 RAISE EXCEPTION 'Not an empty Cake n Gifts catalogue. Refusing to seed.';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM public.store_settings WHERE id=1 AND lower(store_name) IN ('the daily shop','cake n gifts')) THEN
 RAISE EXCEPTION 'Unexpected store identity.';
 END IF;
END $$;
UPDATE public.store_settings SET store_name='Cake n Gifts',phone='+91 82521 98090',
 secondary_phone='+91 95462 26529',address='Near Prajapati Market, Jainamore, Bokaro, Jharkhand 829301',
 whatsapp='',email=NULL,opening_hours='Contact store for hours',opening_time=NULL,closing_time=NULL,
 store_lat=NULL,store_lng=NULL,about_text='Vegetarian bakery and fast food in Jainamore.',
 trust_statement='100% VEGETARIAN',instagram_url='https://www.instagram.com/cake_n_gifts_shop/',
 swiggy_url='https://www.swiggy.com/city/bokaro/cake-n-gifts-jainamore-rest1218202',
 zomato_url='https://www.zomato.com/hi/bokaro/cake-n-gifts-shop-bokaro-locality',updated_at=now()
 WHERE id=1 AND lower(store_name)='the daily shop';
INSERT INTO public.categories(name,slug,image,sort_order,is_active) VALUES
('Cakes','cakes','/cng/cake.webp',0,true),
('Pizza','pizza','/cng/pizza.webp',1,true),
('Burgers','burgers','/cng/burger.webp',2,true),
('Pastries','pastries','/cng/pastry.webp',3,true),
('Sandwiches','sandwiches','/cng/sandwich.webp',4,true),
('Patties','patties','/cng/sandwich.webp',5,true),
('Kulhad Pizza','kulhad-pizza','/cng/pizza.webp',6,true),
('Custom Cakes','custom-cakes','/cng/custom.webp',7,true),
('Gifts & Bouquets','gifts-bouquets','/cng/chocolate.webp',8,true)
ON CONFLICT (slug) DO NOTHING;
INSERT INTO public.products(sku,name,brand,category_id,description,unit,price,mrp,stock,low_stock_threshold,is_active,catalogue_status)
SELECT v.sku,v.name,'Cake n Gifts',c.id,'Printed menu reference. Confirm price and availability before publishing.','1 item',v.price,v.price,0,3,false,'draft'
FROM (VALUES ('CNG-001','Classic Pizza','pizza',100),
('CNG-002','Capsicum Pizza','pizza',100),
('CNG-003','Veg Cheese Pizza','pizza',100),
('CNG-004','Special Pizza','pizza',120),
('CNG-005','Paneer Cheese Pizza','pizza',120),
('CNG-006','Corn Pizza','pizza',140),
('CNG-007','Paneer Brust Pizza','pizza',140),
('CNG-008','Corn Cheese Pizza','pizza',150),
('CNG-009','Peppy Paneer Pizza','pizza',160),
('CNG-010','Margharita Pizza','pizza',160),
('CNG-011','Double Layer Pizza','pizza',160),
('CNG-012','Farmhouse Pizza','pizza',160),
('CNG-013','Paneer 65 Pizza','pizza',180),
('CNG-014','Tandoori Paneer Pizza','pizza',180),
('CNG-015','Paneer Chilli Pizza','pizza',180),
('CNG-016','Paneer Makhani Pizza','pizza',180),
('CNG-017','Veg Burger','burgers',45),
('CNG-018','Veg Crispy Burger','burgers',50),
('CNG-019','Cheese Burger','burgers',55),
('CNG-020','Kurkure Burger','burgers',60),
('CNG-021','Paneer Crispy Burger','burgers',60),
('CNG-022','Pizza Burger','burgers',65),
('CNG-023','Maharaja Burger','burgers',70),
('CNG-024','Veg Cheese Sandwich','sandwiches',40),
('CNG-025','Corn Cheese Sandwich','sandwiches',45),
('CNG-026','Paneer Cheese Sandwich','sandwiches',50),
('CNG-027','Mushroom Cheese Sandwich','sandwiches',50),
('CNG-028','Extra Cheese Sandwich','sandwiches',50),
('CNG-029','Butter Grill Sandwich','sandwiches',60),
('CNG-030','Chocolate Pastry','pastries',30),
('CNG-031','White Forest Pastry','pastries',30),
('CNG-032','Butter Scotch Pastry','pastries',30),
('CNG-033','Red Velvet Pastry','pastries',35),
('CNG-034','Chocolate Pudding','pastries',30),
('CNG-035','Butter Scotch Pudding','pastries',30),
('CNG-036','Veg Patties','patties',25),
('CNG-037','Paneer Patties','patties',30),
('CNG-038','Cheese Patties','patties',40)) AS v(sku,name,slug,price)
JOIN public.categories c ON c.slug=v.slug
ON CONFLICT (sku) DO NOTHING;
INSERT INTO public.offers(id,title,description,campaign_type,placement,image,cta_label,cta_url,is_active,priority)
VALUES ('c0000000-0000-4000-8000-000000000001','Make it personal','Request a custom cake quote.','ad','homepage_hero','/cng/custom.webp','Design a cake','/custom-cake',false,10),
 ('c0000000-0000-4000-8000-000000000002','Pizza time','Explore the vegetarian pizza menu.','ad','homepage_hero','/cng/pizza.webp','Explore pizza','/products?q=pizza',false,9),
 ('c0000000-0000-4000-8000-000000000003','Sweet moments','Explore pastries and desserts.','ad','homepage_hero','/cng/pastry.webp','Explore pastries','/products?q=pastry',false,8)
ON CONFLICT (id) DO NOTHING;
COMMIT;
