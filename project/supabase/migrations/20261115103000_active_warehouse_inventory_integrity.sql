-- Active-warehouse stock integrity.
-- Products.stock is the sellable aggregate across active warehouses only.
-- Inventory balances remain the physical on-hand source of truth.
-- Orders and POS may never allocate stock from an inactive warehouse.

-- Keep the legacy products.stock field synchronized for existing storefront
-- components while making active warehouse balances authoritative.
CREATE OR REPLACE FUNCTION public.enforce_active_warehouse_product_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.stock := COALESCE((
    SELECT sum(b.on_hand)::integer
    FROM public.inventory_balances b
    JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
    WHERE b.product_id = NEW.id
  ), 0);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_active_warehouse_product_stock ON public.products;
CREATE TRIGGER enforce_active_warehouse_product_stock
  BEFORE INSERT OR UPDATE OF stock ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_active_warehouse_product_stock();

CREATE OR REPLACE FUNCTION public.sync_product_stock_after_inventory_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_product_id := OLD.product_id;
  ELSE
    v_product_id := NEW.product_id;
  END IF;

  UPDATE public.products
  SET stock = COALESCE((
    SELECT sum(b.on_hand)::integer
    FROM public.inventory_balances b
    JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
    WHERE b.product_id = v_product_id
  ), 0)
  WHERE id = v_product_id;

  IF TG_OP = 'UPDATE' AND OLD.product_id IS DISTINCT FROM NEW.product_id THEN
    UPDATE public.products
    SET stock = COALESCE((
      SELECT sum(b.on_hand)::integer
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
      WHERE b.product_id = OLD.product_id
    ), 0)
    WHERE id = OLD.product_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS sync_product_stock_after_inventory_change ON public.inventory_balances;
CREATE TRIGGER sync_product_stock_after_inventory_change
  AFTER INSERT OR UPDATE OR DELETE ON public.inventory_balances
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_product_stock_after_inventory_change();

CREATE OR REPLACE FUNCTION public.sync_product_stock_after_warehouse_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.is_active IS DISTINCT FROM NEW.is_active THEN
    UPDATE public.products p
    SET stock = COALESCE((
      SELECT sum(b.on_hand)::integer
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
      WHERE b.product_id = p.id
    ), 0)
    WHERE EXISTS (
      SELECT 1 FROM public.inventory_balances b
      WHERE b.product_id = p.id AND b.warehouse_id = NEW.id
    );
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS sync_product_stock_after_warehouse_status_change ON public.warehouses;
CREATE TRIGGER sync_product_stock_after_warehouse_status_change
  AFTER UPDATE OF is_active ON public.warehouses
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_product_stock_after_warehouse_status_change();

REVOKE ALL ON FUNCTION public.enforce_active_warehouse_product_stock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_product_stock_after_inventory_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_product_stock_after_warehouse_status_change() FROM PUBLIC, anon, authenticated;

-- Recalculate the denormalized storefront quantity from active warehouses.
UPDATE public.products p
SET stock = COALESCE((
  SELECT sum(b.on_hand)::integer
  FROM public.inventory_balances b
  JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
  WHERE b.product_id = p.id
), 0);

CREATE OR REPLACE FUNCTION public.create_order_with_inventory(
  p_user_id uuid,
  p_address jsonb,
  p_items jsonb,
  p_delivery_fee_setting numeric,
  p_free_delivery_threshold numeric,
  p_coupon_id uuid,
  p_coupon_code text,
  p_min_order numeric,
  p_cod_min numeric,
  p_cod_max numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_item record;
  v_balance record;
  v_coupon public.coupons%ROWTYPE;
  v_subtotal numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_total numeric(12,2);
  v_delivery_fee numeric(12,2);
  v_remaining integer;
  v_take integer;
  v_product public.products%ROWTYPE;
  v_order public.orders%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN RAISE EXCEPTION 'Customer not found'; END IF;
  IF p_delivery_fee_setting IS NULL OR p_delivery_fee_setting < 0
     OR p_free_delivery_threshold IS NULL OR p_free_delivery_threshold < 0
     OR p_min_order IS NULL OR p_min_order < 0
     OR p_cod_min IS NULL OR p_cod_min < 0
     OR p_cod_max IS NULL OR p_cod_max < p_cod_min THEN
    RAISE EXCEPTION 'Store checkout configuration is invalid';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0
     OR jsonb_array_length(p_items) > 100 THEN
    RAISE EXCEPTION 'Order must contain between 1 and 100 lines';
  END IF;
  IF jsonb_typeof(p_address) <> 'object'
     OR NULLIF(trim(p_address->>'name'), '') IS NULL
     OR NULLIF(trim(p_address->>'phone'), '') IS NULL
     OR NULLIF(trim(p_address->>'address'), '') IS NULL THEN
    RAISE EXCEPTION 'A complete delivery address is required';
  END IF;

  FOR v_item IN
    SELECT product_id, sum(quantity)::integer AS quantity
    FROM jsonb_to_recordset(p_items) AS line(product_id uuid, quantity integer)
    GROUP BY product_id ORDER BY product_id
  LOOP
    IF v_item.product_id IS NULL OR v_item.quantity IS NULL OR v_item.quantity < 1 OR v_item.quantity > 100 THEN
      RAISE EXCEPTION 'Product quantity must be between 1 and 100';
    END IF;
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id FOR UPDATE;
    IF NOT FOUND OR NOT v_product.is_active THEN
      RAISE EXCEPTION 'Product is unavailable';
    END IF;
    PERFORM 1
    FROM public.inventory_balances b
    JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
    WHERE b.product_id = v_product.id
    ORDER BY b.warehouse_id
    FOR UPDATE OF b;
    IF COALESCE((
      SELECT sum(b.on_hand)
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
      WHERE b.product_id = v_product.id
    ), 0) < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for %', v_product.name;
    END IF;
    v_subtotal := v_subtotal + v_product.price * v_item.quantity;
  END LOOP;
  IF v_subtotal < p_min_order THEN RAISE EXCEPTION 'Minimum order value is not met'; END IF;

  IF p_coupon_id IS NOT NULL OR NULLIF(trim(p_coupon_code), '') IS NOT NULL THEN
    SELECT * INTO v_coupon FROM public.coupons
    WHERE id = p_coupon_id AND code = upper(trim(p_coupon_code)) AND is_active
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Coupon is invalid'; END IF;
    IF v_coupon.expiry IS NOT NULL AND v_coupon.expiry < CURRENT_DATE THEN
      RAISE EXCEPTION 'Coupon has expired';
    END IF;
    IF v_coupon.used_count >= v_coupon.usage_limit THEN RAISE EXCEPTION 'Coupon usage limit reached'; END IF;
    IF v_subtotal < v_coupon.min_order THEN RAISE EXCEPTION 'Coupon minimum order is not met'; END IF;
    IF v_coupon.discount_type = 'percent' THEN
      v_discount := least(v_subtotal * v_coupon.discount_value / 100,
        CASE WHEN v_coupon.max_discount > 0 THEN v_coupon.max_discount ELSE v_subtotal END);
    ELSE
      v_discount := least(v_coupon.discount_value, v_subtotal);
    END IF;
  END IF;

  v_delivery_fee := CASE WHEN v_subtotal >= p_free_delivery_threshold
    THEN 0 ELSE p_delivery_fee_setting END;
  v_total := v_subtotal - v_discount + v_delivery_fee;
  IF v_total < p_cod_min OR v_total > p_cod_max THEN
    RAISE EXCEPTION 'Order total is outside the Cash on Delivery limits';
  END IF;
  v_order_number := 'TDS-' || to_char(now(), 'YYMMDD') || '-' ||
    lpad(nextval('public.store_order_number_seq')::text, 6, '0');

  INSERT INTO public.orders (
    id, order_number, user_id, status, subtotal, discount, delivery_fee, tax,
    total, payment_method, payment_status, address
  ) VALUES (
    v_order_id, v_order_number, p_user_id, 'Pending', v_subtotal, v_discount,
    v_delivery_fee, 0, v_total, 'COD', 'Pending', p_address
  ) RETURNING * INTO v_order;

  FOR v_item IN
    SELECT product_id, sum(quantity)::integer AS quantity
    FROM jsonb_to_recordset(p_items) AS line(product_id uuid, quantity integer)
    GROUP BY product_id ORDER BY product_id
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id;
    INSERT INTO public.order_items (
      order_id, product_id, name, image, unit, price, quantity
    ) VALUES (
      v_order_id, v_product.id, v_product.name, v_product.image, v_product.unit,
      v_product.price, v_item.quantity
    );

    v_remaining := v_item.quantity;
    FOR v_balance IN
      SELECT b.product_id, b.warehouse_id, b.on_hand
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id
      WHERE b.product_id = v_product.id
        AND w.is_active
      ORDER BY w.is_default DESC, w.name, b.warehouse_id
      FOR UPDATE OF b
    LOOP
      EXIT WHEN v_remaining = 0;
      v_take := least(v_remaining, v_balance.on_hand);
      IF v_take > 0 THEN
        UPDATE public.inventory_balances
        SET on_hand = on_hand - v_take, updated_at = now()
        WHERE product_id = v_balance.product_id AND warehouse_id = v_balance.warehouse_id;
        INSERT INTO public.inventory_movements (
          product_id, warehouse_id, movement_type, quantity_delta,
          reference_type, reference_id, reason
        ) VALUES (
          v_product.id, v_balance.warehouse_id, 'order_sale', -v_take,
          'order', v_order_id, v_order_number
        );
        v_remaining := v_remaining - v_take;
      END IF;
    END LOOP;
    IF v_remaining > 0 THEN RAISE EXCEPTION 'Insufficient stock for %', v_product.name; END IF;
    UPDATE public.products
    SET stock = (SELECT COALESCE(sum(on_hand), 0)::integer
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
      WHERE b.product_id = v_product.id),
      updated_at = now()
    WHERE id = v_product.id;
  END LOOP;

  IF p_coupon_id IS NOT NULL THEN
    UPDATE public.coupons SET used_count = used_count + 1 WHERE id = p_coupon_id;
  END IF;
  INSERT INTO public.payment_transactions (order_id, method, status, amount, notes)
  VALUES (v_order_id, 'COD', 'pending', v_total, 'Collect on delivery');
  INSERT INTO public.audit_log (actor, action, entity, entity_id, new_value)
  VALUES (p_user_id::text, 'order_placed', 'orders', v_order_id::text,
    jsonb_build_object('order_number', v_order_number, 'total', v_total, 'item_count', jsonb_array_length(p_items)));

  RETURN jsonb_build_object(
    'id', v_order.id, 'order_number', v_order.order_number, 'user_id', v_order.user_id,
    'status', v_order.status, 'subtotal', v_order.subtotal, 'discount', v_order.discount,
    'delivery_fee', v_order.delivery_fee, 'tax', v_order.tax, 'total', v_order.total,
    'payment_method', v_order.payment_method, 'payment_status', v_order.payment_status,
    'address', v_order.address, 'created_at', v_order.created_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_pos_sale(
  p_items jsonb,
  p_method text,
  p_tendered numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := public.current_staff_role();
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_item record;
  v_balance record;
  v_product public.products%ROWTYPE;
  v_staff public.staff%ROWTYPE;
  v_subtotal numeric(12,2) := 0;
  v_remaining integer;
  v_take integer;
  v_order public.orders%ROWTYPE;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('admin', 'manager', 'staff', 'billing', 'developer') THEN
    RAISE EXCEPTION 'Not authorized to use the point of sale';
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('Cash', 'UPI', 'Card') THEN
    RAISE EXCEPTION 'Choose Cash, verified UPI, or verified Card';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0
     OR jsonb_array_length(p_items) > 100 THEN
    RAISE EXCEPTION 'Sale must contain between 1 and 100 lines';
  END IF;
  IF p_tendered IS NULL OR p_tendered <= 0 THEN RAISE EXCEPTION 'Tendered amount is invalid'; END IF;

  SELECT * INTO v_staff FROM public.staff WHERE id = auth.uid() AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active staff account required'; END IF;

  FOR v_item IN
    SELECT product_id, sum(quantity)::integer AS quantity
    FROM jsonb_to_recordset(p_items) AS line(product_id uuid, quantity integer)
    GROUP BY product_id ORDER BY product_id
  LOOP
    IF v_item.product_id IS NULL OR v_item.quantity IS NULL OR v_item.quantity < 1 OR v_item.quantity > 100 THEN RAISE EXCEPTION 'Sale quantity or product is invalid'; END IF;
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id FOR UPDATE;
    IF NOT FOUND OR NOT v_product.is_active THEN RAISE EXCEPTION 'Product is unavailable'; END IF;
    PERFORM 1
    FROM public.inventory_balances b
    JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
    WHERE b.product_id = v_product.id
    ORDER BY b.warehouse_id
    FOR UPDATE OF b;
    IF COALESCE((
      SELECT sum(b.on_hand)
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
      WHERE b.product_id = v_product.id
    ), 0) < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for %', v_product.name;
    END IF;
    v_subtotal := v_subtotal + v_product.price * v_item.quantity;
  END LOOP;

  IF p_tendered < v_subtotal OR (p_method <> 'Cash' AND p_tendered <> v_subtotal) THEN
    RAISE EXCEPTION 'Tendered amount must cover the sale; non-cash tender must equal the total';
  END IF;
  v_order_number := 'TDS-POS-' || to_char(now(), 'YYMMDD') || '-' ||
    lpad(nextval('public.store_order_number_seq')::text, 6, '0');
  INSERT INTO public.orders (
    id, order_number, user_id, status, subtotal, discount, delivery_fee, tax,
    total, payment_method, payment_status, address, delivered_at, updated_at, channel
  ) VALUES (
    v_order_id, v_order_number, auth.uid(), 'Delivered', v_subtotal, 0, 0, 0,
    v_subtotal, p_method, 'Paid',
    jsonb_build_object('label', 'In-store', 'name', v_staff.full_name, 'address', 'In-store POS'),
    now(), now(), 'pos'
  ) RETURNING * INTO v_order;

  FOR v_item IN
    SELECT product_id, sum(quantity)::integer AS quantity
    FROM jsonb_to_recordset(p_items) AS line(product_id uuid, quantity integer)
    GROUP BY product_id ORDER BY product_id
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id;
    INSERT INTO public.order_items (
      order_id, product_id, name, image, unit, price, quantity
    ) VALUES (
      v_order_id, v_product.id, v_product.name, v_product.image, v_product.unit,
      v_product.price, v_item.quantity
    );
    v_remaining := v_item.quantity;
    FOR v_balance IN
      SELECT b.product_id, b.warehouse_id, b.on_hand
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id
      WHERE b.product_id = v_product.id
        AND w.is_active
      ORDER BY w.is_default DESC, w.name, b.warehouse_id
      FOR UPDATE OF b
    LOOP
      EXIT WHEN v_remaining = 0;
      v_take := least(v_remaining, v_balance.on_hand);
      IF v_take > 0 THEN
        UPDATE public.inventory_balances
        SET on_hand = on_hand - v_take, updated_at = now()
        WHERE product_id = v_balance.product_id AND warehouse_id = v_balance.warehouse_id;
        INSERT INTO public.inventory_movements (
          product_id, warehouse_id, movement_type, quantity_delta,
          reference_type, reference_id, reason, actor_id
        ) VALUES (
          v_product.id, v_balance.warehouse_id, 'order_sale', -v_take,
          'order', v_order_id, v_order_number, auth.uid()
        );
        v_remaining := v_remaining - v_take;
      END IF;
    END LOOP;
    IF v_remaining > 0 THEN RAISE EXCEPTION 'Insufficient stock for %', v_product.name; END IF;
    UPDATE public.products
    SET stock = (SELECT COALESCE(sum(b.on_hand), 0)::integer
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active
      WHERE b.product_id = v_product.id), updated_at = now()
    WHERE id = v_product.id;
  END LOOP;

  INSERT INTO public.payment_transactions (
    order_id, method, status, amount, recorded_by, notes
  ) VALUES (v_order_id, p_method, 'succeeded', v_subtotal, auth.uid(), 'Recorded at point of sale');
  INSERT INTO public.audit_log (actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'pos_sale_created', 'orders', v_order_id::text,
    jsonb_build_object('order_number', v_order_number, 'total', v_subtotal,
      'method', p_method, 'tendered', p_tendered, 'change', p_tendered - v_subtotal));
  RETURN jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number,
    'total', v_order.total, 'method', p_method, 'change', p_tendered - v_subtotal);
END;
$$;

REVOKE ALL ON FUNCTION public.create_order_with_inventory(uuid, jsonb, jsonb, numeric, numeric, uuid, text, numeric, numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_pos_sale(jsonb, text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_with_inventory(uuid, jsonb, jsonb, numeric, numeric, uuid, text, numeric, numeric, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_pos_sale(jsonb, text, numeric) TO authenticated;

NOTIFY pgrst, 'reload schema';
