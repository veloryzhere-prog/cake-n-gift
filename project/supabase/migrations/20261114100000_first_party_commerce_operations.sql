-- First-party commerce operations: catalog identifiers, warehouse stock,
-- purchasing/receiving, payments, and transactional order inventory.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'web'
    CHECK (channel IN ('web', 'pos'));

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS barcode text,
  ADD COLUMN IF NOT EXISTS cost_price numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_barcode_unique
  ON public.products (barcode) WHERE barcode IS NOT NULL AND barcode <> '';
CREATE INDEX IF NOT EXISTS idx_products_sku ON public.products (sku);

CREATE TABLE IF NOT EXISTS public.warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  address text,
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_warehouses_single_default
  ON public.warehouses (is_default) WHERE is_default;

INSERT INTO public.warehouses (name, is_default)
VALUES ('Main Store', true)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.inventory_balances (
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  on_hand integer NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, warehouse_id)
);

INSERT INTO public.inventory_balances (product_id, warehouse_id, on_hand)
SELECT p.id, w.id, GREATEST(p.stock, 0)
FROM public.products p
CROSS JOIN public.warehouses w
WHERE w.is_default
ON CONFLICT (product_id, warehouse_id) DO NOTHING;

UPDATE public.products p
SET stock = (
  SELECT COALESCE(sum(b.on_hand), 0)::integer
  FROM public.inventory_balances b
  WHERE b.product_id = p.id
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  movement_type text NOT NULL CHECK (movement_type IN (
    'opening', 'adjustment', 'purchase_receipt', 'order_sale', 'order_return',
    'transfer_in', 'transfer_out', 'damage', 'return'
  )),
  quantity_delta integer NOT NULL CHECK (quantity_delta <> 0),
  unit_cost numeric(10,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  reference_type text,
  reference_id uuid,
  reason text,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_product_time
  ON public.inventory_movements (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_movements_reference
  ON public.inventory_movements (reference_type, reference_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_order_effect_once
  ON public.inventory_movements (movement_type, reference_id, product_id, warehouse_id)
  WHERE reference_type = 'order' AND movement_type IN ('order_sale', 'order_return');

INSERT INTO public.inventory_movements (
  product_id, warehouse_id, movement_type, quantity_delta, reference_type, reason
)
SELECT b.product_id, b.warehouse_id, 'opening', b.on_hand, 'migration',
       'Opening balance imported from the existing product catalog'
FROM public.inventory_balances b
WHERE b.on_hand > 0
  AND NOT EXISTS (
    SELECT 1 FROM public.inventory_movements m
    WHERE m.product_id = b.product_id
      AND m.warehouse_id = b.warehouse_id
      AND m.movement_type = 'opening'
      AND m.reference_type = 'migration'
  );

CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  contact_name text,
  email text,
  phone text,
  address text,
  tax_id text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_number text NOT NULL UNIQUE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'ordered' CHECK (status IN (
    'ordered', 'partially_received', 'received', 'cancelled'
  )),
  expected_at timestamptz,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  tax_total numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity_ordered integer NOT NULL CHECK (quantity_ordered > 0),
  quantity_received integer NOT NULL DEFAULT 0
    CHECK (quantity_received >= 0 AND quantity_received <= quantity_ordered),
  unit_cost numeric(10,2) NOT NULL CHECK (unit_cost >= 0),
  tax_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0 AND tax_rate <= 100),
  line_subtotal numeric(12,2) NOT NULL,
  line_tax numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_orders_status_created
  ON public.purchase_orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_order_items_order
  ON public.purchase_order_items (purchase_order_id);

CREATE TABLE IF NOT EXISTS public.goods_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  notes text,
  received_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.goods_receipt_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goods_receipt_id uuid NOT NULL REFERENCES public.goods_receipts(id) ON DELETE CASCADE,
  purchase_order_item_id uuid NOT NULL REFERENCES public.purchase_order_items(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity_received integer NOT NULL CHECK (quantity_received > 0),
  unit_cost numeric(10,2) NOT NULL CHECK (unit_cost >= 0)
);

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  method text NOT NULL CHECK (method IN ('COD', 'Cash', 'UPI', 'Card', 'Razorpay', 'Refund')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending', 'succeeded', 'failed', 'refunded'
  )),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  provider_reference text,
  idempotency_key text UNIQUE,
  notes text,
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_order
  ON public.payment_transactions (order_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.audit_commerce_entity_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_id text;
BEGIN
  IF TG_OP <> 'INSERT' THEN v_old := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN v_new := to_jsonb(NEW); END IF;
  v_id := COALESCE(v_new->>'id', v_old->>'id');
  INSERT INTO public.audit_log (
    actor, action, entity, entity_id, previous_value, new_value, severity
  ) VALUES (
    auth.uid()::text,
    lower(TG_TABLE_NAME) || '_' || lower(TG_OP),
    TG_TABLE_NAME,
    v_id,
    v_old,
    v_new,
    CASE WHEN TG_OP = 'DELETE' THEN 'warning' ELSE 'info' END
  );
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS audit_products_change ON public.products;
CREATE TRIGGER audit_products_change
  AFTER INSERT OR UPDATE OR DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.audit_commerce_entity_change();
DROP TRIGGER IF EXISTS audit_categories_change ON public.categories;
CREATE TRIGGER audit_categories_change
  AFTER INSERT OR UPDATE OR DELETE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.audit_commerce_entity_change();
DROP TRIGGER IF EXISTS audit_suppliers_change ON public.suppliers;
CREATE TRIGGER audit_suppliers_change
  AFTER INSERT OR UPDATE OR DELETE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.audit_commerce_entity_change();
DROP TRIGGER IF EXISTS audit_warehouses_change ON public.warehouses;
CREATE TRIGGER audit_warehouses_change
  AFTER INSERT OR UPDATE OR DELETE ON public.warehouses
  FOR EACH ROW EXECUTE FUNCTION public.audit_commerce_entity_change();

ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "operator_read_warehouses" ON public.warehouses;
CREATE POLICY "operator_read_warehouses" ON public.warehouses FOR SELECT TO authenticated
  USING (public.is_store_operator());
DROP POLICY IF EXISTS "operator_manage_warehouses" ON public.warehouses;
CREATE POLICY "operator_manage_warehouses" ON public.warehouses FOR ALL TO authenticated
  USING (public.is_admin_or_developer()) WITH CHECK (public.is_admin_or_developer());

DROP POLICY IF EXISTS "operator_read_inventory_balances" ON public.inventory_balances;
CREATE POLICY "operator_read_inventory_balances" ON public.inventory_balances FOR SELECT TO authenticated
  USING (public.is_store_operator());
DROP POLICY IF EXISTS "operator_read_inventory_movements" ON public.inventory_movements;
CREATE POLICY "operator_read_inventory_movements" ON public.inventory_movements FOR SELECT TO authenticated
  USING (public.is_store_operator());

DROP POLICY IF EXISTS "operator_manage_suppliers" ON public.suppliers;
CREATE POLICY "operator_manage_suppliers" ON public.suppliers FOR ALL TO authenticated
  USING (public.is_store_operator()) WITH CHECK (public.is_store_operator());
DROP POLICY IF EXISTS "operator_manage_purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "operator_read_purchase_orders" ON public.purchase_orders;
CREATE POLICY "operator_read_purchase_orders" ON public.purchase_orders FOR SELECT TO authenticated
  USING (public.is_store_operator());
DROP POLICY IF EXISTS "operator_manage_purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "operator_read_purchase_order_items" ON public.purchase_order_items;
CREATE POLICY "operator_read_purchase_order_items" ON public.purchase_order_items FOR SELECT TO authenticated
  USING (public.is_store_operator());
DROP POLICY IF EXISTS "operator_read_goods_receipts" ON public.goods_receipts;
CREATE POLICY "operator_read_goods_receipts" ON public.goods_receipts FOR SELECT TO authenticated
  USING (public.is_store_operator());
DROP POLICY IF EXISTS "operator_read_goods_receipt_items" ON public.goods_receipt_items;
CREATE POLICY "operator_read_goods_receipt_items" ON public.goods_receipt_items FOR SELECT TO authenticated
  USING (public.is_store_operator());

DROP POLICY IF EXISTS "operator_read_payment_transactions" ON public.payment_transactions;
CREATE POLICY "operator_read_payment_transactions" ON public.payment_transactions FOR SELECT TO authenticated
  USING (
    public.is_store_operator()
    OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = auth.uid())
  );

CREATE SEQUENCE IF NOT EXISTS public.store_order_number_seq;
CREATE SEQUENCE IF NOT EXISTS public.purchase_order_number_seq;
CREATE SEQUENCE IF NOT EXISTS public.goods_receipt_number_seq;

CREATE OR REPLACE FUNCTION public.apply_inventory_adjustment(
  p_product_id uuid,
  p_warehouse_id uuid,
  p_quantity_delta integer,
  p_reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance integer;
  v_stock integer;
BEGIN
  IF NOT public.is_store_operator() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_quantity_delta IS NULL OR p_quantity_delta = 0 OR NULLIF(trim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'A non-zero adjustment and reason are required';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.warehouses WHERE id = p_warehouse_id AND is_active
  ) THEN RAISE EXCEPTION 'Warehouse is unavailable'; END IF;
  PERFORM 1 FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;

  INSERT INTO public.inventory_balances (product_id, warehouse_id, on_hand)
  VALUES (p_product_id, p_warehouse_id, 0)
  ON CONFLICT (product_id, warehouse_id) DO NOTHING;

  UPDATE public.inventory_balances
  SET on_hand = on_hand + p_quantity_delta, updated_at = now()
  WHERE product_id = p_product_id AND warehouse_id = p_warehouse_id
    AND on_hand + p_quantity_delta >= 0
  RETURNING on_hand INTO v_balance;
  IF NOT FOUND THEN RAISE EXCEPTION 'Adjustment would make stock negative'; END IF;

  SELECT COALESCE(sum(on_hand), 0)::integer INTO v_stock
  FROM public.inventory_balances WHERE product_id = p_product_id;
  UPDATE public.products SET stock = v_stock, updated_at = now() WHERE id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;

  INSERT INTO public.inventory_movements (
    product_id, warehouse_id, movement_type, quantity_delta, reference_type,
    reason, actor_id
  ) VALUES (
    p_product_id, p_warehouse_id, 'adjustment', p_quantity_delta,
    'adjustment', trim(p_reason), auth.uid()
  );
  INSERT INTO public.audit_log (actor, action, entity, entity_id, new_value, severity)
  VALUES (auth.uid()::text, 'inventory_adjusted', 'products', p_product_id::text,
    jsonb_build_object('warehouse_id', p_warehouse_id, 'quantity_delta', p_quantity_delta,
      'stock', v_stock, 'reason', trim(p_reason)), 'warning');
  RETURN v_stock;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_default_warehouse(p_warehouse_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin_or_developer() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.warehouses WHERE id = p_warehouse_id AND is_active
  ) THEN RAISE EXCEPTION 'An active warehouse is required'; END IF;
  UPDATE public.warehouses SET is_default = false, updated_at = now() WHERE is_default;
  UPDATE public.warehouses SET is_default = true, updated_at = now() WHERE id = p_warehouse_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_inventory(
  p_product_id uuid,
  p_from_warehouse_id uuid,
  p_to_warehouse_id uuid,
  p_quantity integer,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transfer_id uuid := gen_random_uuid();
  v_source_stock integer;
BEGIN
  IF NOT public.is_store_operator() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_from_warehouse_id = p_to_warehouse_id OR p_quantity IS NULL OR p_quantity <= 0
     OR NULLIF(trim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Choose different warehouses, a positive quantity, and a reason';
  END IF;
  PERFORM 1 FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_to_warehouse_id AND is_active) THEN
    RAISE EXCEPTION 'Destination warehouse is unavailable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_from_warehouse_id AND is_active) THEN
    RAISE EXCEPTION 'Source warehouse is unavailable';
  END IF;
  INSERT INTO public.inventory_balances (product_id, warehouse_id, on_hand)
  VALUES (p_product_id, p_from_warehouse_id, 0), (p_product_id, p_to_warehouse_id, 0)
  ON CONFLICT (product_id, warehouse_id) DO NOTHING;
  PERFORM 1 FROM public.inventory_balances
  WHERE product_id = p_product_id AND warehouse_id IN (p_from_warehouse_id, p_to_warehouse_id)
  ORDER BY warehouse_id FOR UPDATE;
  UPDATE public.inventory_balances
  SET on_hand = on_hand - p_quantity, updated_at = now()
  WHERE product_id = p_product_id AND warehouse_id = p_from_warehouse_id
    AND on_hand >= p_quantity
  RETURNING on_hand INTO v_source_stock;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source warehouse does not have enough stock'; END IF;
  UPDATE public.inventory_balances
  SET on_hand = on_hand + p_quantity, updated_at = now()
  WHERE product_id = p_product_id AND warehouse_id = p_to_warehouse_id;
  INSERT INTO public.inventory_movements (
    product_id, warehouse_id, movement_type, quantity_delta, reference_type,
    reference_id, reason, actor_id
  ) VALUES
    (p_product_id, p_from_warehouse_id, 'transfer_out', -p_quantity,
      'transfer', v_transfer_id, trim(p_reason), auth.uid()),
    (p_product_id, p_to_warehouse_id, 'transfer_in', p_quantity,
      'transfer', v_transfer_id, trim(p_reason), auth.uid());
  INSERT INTO public.audit_log (actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'inventory_transferred', 'products', p_product_id::text,
    jsonb_build_object('from_warehouse_id', p_from_warehouse_id,
      'to_warehouse_id', p_to_warehouse_id, 'quantity', p_quantity,
      'reason', trim(p_reason), 'transfer_id', v_transfer_id));
  RETURN jsonb_build_object('transfer_id', v_transfer_id, 'quantity', p_quantity,
    'source_remaining', v_source_stock);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_purchase_order(
  p_supplier_id uuid,
  p_expected_at timestamptz,
  p_lines jsonb,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_line record;
  v_subtotal numeric(12,2) := 0;
  v_tax numeric(12,2) := 0;
  v_line_subtotal numeric(12,2);
  v_line_tax numeric(12,2);
BEGIN
  IF NOT public.is_store_operator() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.suppliers WHERE id = p_supplier_id AND is_active) THEN
    RAISE EXCEPTION 'An active supplier is required';
  END IF;
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'At least one purchase line is required';
  END IF;

  v_order_number := 'PO-' || to_char(now(), 'YYMMDD') || '-' ||
    lpad(nextval('public.purchase_order_number_seq')::text, 6, '0');
  INSERT INTO public.purchase_orders (
    id, purchase_order_number, supplier_id, expected_at, notes, created_by
  ) VALUES (v_order_id, v_order_number, p_supplier_id, p_expected_at, p_notes, auth.uid());

  FOR v_line IN
    SELECT product_id, quantity, unit_cost, COALESCE(tax_rate, 0) AS tax_rate
    FROM jsonb_to_recordset(p_lines)
      AS line(product_id uuid, quantity integer, unit_cost numeric, tax_rate numeric)
  LOOP
    IF v_line.quantity <= 0 OR v_line.unit_cost < 0 OR v_line.tax_rate < 0 OR v_line.tax_rate > 100 THEN
      RAISE EXCEPTION 'Purchase line values are invalid';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = v_line.product_id) THEN
      RAISE EXCEPTION 'Purchase line contains an unknown product';
    END IF;
    v_line_subtotal := round(v_line.quantity * v_line.unit_cost, 2);
    v_line_tax := round(v_line_subtotal * v_line.tax_rate / 100, 2);
    v_subtotal := v_subtotal + v_line_subtotal;
    v_tax := v_tax + v_line_tax;
    INSERT INTO public.purchase_order_items (
      purchase_order_id, product_id, quantity_ordered, unit_cost, tax_rate,
      line_subtotal, line_tax
    ) VALUES (
      v_order_id, v_line.product_id, v_line.quantity, v_line.unit_cost,
      v_line.tax_rate, v_line_subtotal, v_line_tax
    );
  END LOOP;

  UPDATE public.purchase_orders
  SET subtotal = v_subtotal, tax_total = v_tax, total = v_subtotal + v_tax,
      updated_at = now()
  WHERE id = v_order_id;
  INSERT INTO public.audit_log (actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'purchase_order_created', 'purchase_orders', v_order_id::text,
    jsonb_build_object('purchase_order_number', v_order_number, 'total', v_subtotal + v_tax));
  RETURN jsonb_build_object('id', v_order_id, 'purchase_order_number', v_order_number,
    'status', 'ordered', 'subtotal', v_subtotal, 'tax_total', v_tax, 'total', v_subtotal + v_tax);
END;
$$;

CREATE OR REPLACE FUNCTION public.receive_purchase_order(
  p_purchase_order_id uuid,
  p_warehouse_id uuid,
  p_lines jsonb,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_receipt_id uuid := gen_random_uuid();
  v_receipt_number text;
  v_order record;
  v_line record;
  v_po_item public.purchase_order_items%ROWTYPE;
  v_new_status text;
BEGIN
  IF NOT public.is_store_operator() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT * INTO v_order FROM public.purchase_orders
  WHERE id = p_purchase_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status IN ('received', 'cancelled') THEN
    RAISE EXCEPTION 'Purchase order cannot receive stock';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_warehouse_id AND is_active) THEN
    RAISE EXCEPTION 'An active warehouse is required';
  END IF;
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'At least one received line is required';
  END IF;

  v_receipt_number := 'GRN-' || to_char(now(), 'YYMMDD') || '-' ||
    lpad(nextval('public.goods_receipt_number_seq')::text, 6, '0');
  INSERT INTO public.goods_receipts (
    id, receipt_number, purchase_order_id, warehouse_id, notes, received_by
  ) VALUES (v_receipt_id, v_receipt_number, p_purchase_order_id, p_warehouse_id,
    p_notes, auth.uid());

  FOR v_line IN
    SELECT purchase_order_item_id, quantity
    FROM jsonb_to_recordset(p_lines)
      AS line(purchase_order_item_id uuid, quantity integer)
  LOOP
    IF v_line.quantity <= 0 THEN RAISE EXCEPTION 'Received quantity must be greater than zero'; END IF;
    SELECT * INTO v_po_item FROM public.purchase_order_items
    WHERE id = v_line.purchase_order_item_id
      AND purchase_order_id = p_purchase_order_id
    FOR UPDATE;
    IF NOT FOUND OR v_po_item.quantity_received + v_line.quantity > v_po_item.quantity_ordered THEN
      RAISE EXCEPTION 'Received quantity exceeds the outstanding purchase quantity';
    END IF;

    UPDATE public.purchase_order_items
    SET quantity_received = quantity_received + v_line.quantity
    WHERE id = v_po_item.id;
    PERFORM 1 FROM public.products WHERE id = v_po_item.product_id FOR UPDATE;
    INSERT INTO public.goods_receipt_items (
      goods_receipt_id, purchase_order_item_id, product_id, quantity_received, unit_cost
    ) VALUES (v_receipt_id, v_po_item.id, v_po_item.product_id, v_line.quantity, v_po_item.unit_cost);

    INSERT INTO public.inventory_balances (product_id, warehouse_id, on_hand)
    VALUES (v_po_item.product_id, p_warehouse_id, v_line.quantity)
    ON CONFLICT (product_id, warehouse_id)
    DO UPDATE SET on_hand = public.inventory_balances.on_hand + EXCLUDED.on_hand,
      updated_at = now();
    UPDATE public.products
    SET stock = (SELECT COALESCE(sum(on_hand), 0)::integer FROM public.inventory_balances
      WHERE product_id = v_po_item.product_id),
      cost_price = v_po_item.unit_cost,
      updated_at = now()
    WHERE id = v_po_item.product_id;

    INSERT INTO public.inventory_movements (
      product_id, warehouse_id, movement_type, quantity_delta, unit_cost,
      reference_type, reference_id, reason, actor_id
    ) VALUES (
      v_po_item.product_id, p_warehouse_id, 'purchase_receipt', v_line.quantity,
      v_po_item.unit_cost, 'goods_receipt', v_receipt_id, v_receipt_number, auth.uid()
    );
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM public.purchase_order_items
    WHERE purchase_order_id = p_purchase_order_id
      AND quantity_received < quantity_ordered
  ) THEN
    v_new_status := 'partially_received';
  ELSE
    v_new_status := 'received';
  END IF;
  UPDATE public.purchase_orders
  SET status = v_new_status, updated_at = now()
  WHERE id = p_purchase_order_id;
  INSERT INTO public.audit_log (actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'goods_received', 'goods_receipts', v_receipt_id::text,
    jsonb_build_object('receipt_number', v_receipt_number,
      'purchase_order_id', p_purchase_order_id, 'status', v_new_status));
  RETURN jsonb_build_object('id', v_receipt_id, 'receipt_number', v_receipt_number,
    'purchase_order_id', p_purchase_order_id, 'purchase_order_status', v_new_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_order_payment(
  p_order_id uuid,
  p_method text,
  p_amount numeric,
  p_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := public.current_staff_role();
  v_payment_id uuid := gen_random_uuid();
  v_paid numeric(12,2);
  v_previous_payment_status text;
  v_order public.orders%ROWTYPE;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('admin', 'manager', 'billing', 'developer') THEN
    RAISE EXCEPTION 'Not authorized to record payments';
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('Cash', 'UPI', 'Card')
     OR p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment method or amount is invalid';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF v_order.status IN ('Cancelled', 'Rejected') THEN
    RAISE EXCEPTION 'Cannot record payment for a cancelled or rejected order';
  END IF;
  v_previous_payment_status := v_order.payment_status;
  SELECT COALESCE(sum(amount) FILTER (WHERE status = 'succeeded'), 0)
    INTO v_paid FROM public.payment_transactions
    WHERE order_id = p_order_id AND method <> 'Refund';
  IF v_paid + p_amount > v_order.total THEN
    RAISE EXCEPTION 'Payment amount exceeds the remaining order balance';
  END IF;

  INSERT INTO public.payment_transactions (
    id, order_id, method, status, amount, provider_reference, notes, recorded_by
  ) VALUES (v_payment_id, p_order_id, p_method, 'succeeded', p_amount,
    NULLIF(trim(p_reference), ''), NULLIF(trim(p_notes), ''), auth.uid());
  SELECT COALESCE(sum(amount) FILTER (WHERE status = 'succeeded' AND method <> 'Refund'), 0)
    INTO v_paid FROM public.payment_transactions WHERE order_id = p_order_id;

  UPDATE public.orders
  SET payment_method = p_method,
      payment_status = CASE
        WHEN v_paid >= total THEN 'Paid'
        ELSE 'Partially Paid'
      END,
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;
  INSERT INTO public.audit_log (actor, action, entity, entity_id, previous_value, new_value)
  VALUES (auth.uid()::text, 'order_payment_recorded', 'orders', p_order_id::text,
    jsonb_build_object('payment_status', v_previous_payment_status),
    jsonb_build_object('method', p_method, 'amount', p_amount,
      'provider_reference', NULLIF(trim(p_reference), ''), 'payment_id', v_payment_id));
  RETURN jsonb_build_object('payment_id', v_payment_id, 'payment_status', v_order.payment_status,
    'order_id', p_order_id);
END;
$$;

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
    IF v_item.quantity < 1 OR v_item.quantity > 100 THEN
      RAISE EXCEPTION 'Product quantity must be between 1 and 100';
    END IF;
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id FOR UPDATE;
    IF NOT FOUND OR NOT v_product.is_active THEN
      RAISE EXCEPTION 'Product is unavailable';
    END IF;
    PERFORM 1 FROM public.inventory_balances
      WHERE product_id = v_product.id ORDER BY warehouse_id FOR UPDATE;
    IF COALESCE((SELECT sum(on_hand) FROM public.inventory_balances
      WHERE product_id = v_product.id), 0) < v_item.quantity THEN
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
      FROM public.inventory_balances WHERE product_id = v_product.id),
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
    IF v_item.quantity < 1 OR v_item.quantity > 100 THEN RAISE EXCEPTION 'Product quantity is invalid'; END IF;
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id FOR UPDATE;
    IF NOT FOUND OR NOT v_product.is_active THEN RAISE EXCEPTION 'Product is unavailable'; END IF;
    PERFORM 1 FROM public.inventory_balances
      WHERE product_id = v_product.id ORDER BY warehouse_id FOR UPDATE;
    IF COALESCE((SELECT sum(on_hand) FROM public.inventory_balances
      WHERE product_id = v_product.id), 0) < v_item.quantity THEN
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
    SET stock = (SELECT COALESCE(sum(on_hand), 0)::integer FROM public.inventory_balances
      WHERE product_id = v_product.id), updated_at = now()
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

CREATE OR REPLACE FUNCTION public.restore_inventory_for_order(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.inventory_movements
    WHERE reference_type = 'order' AND reference_id = p_order_id
      AND movement_type = 'order_return'
  ) THEN RETURN false; END IF;
  FOR v_sale IN
    SELECT product_id, warehouse_id, -quantity_delta AS quantity
    FROM public.inventory_movements
    WHERE reference_type = 'order' AND reference_id = p_order_id
      AND movement_type = 'order_sale'
    FOR UPDATE
  LOOP
    PERFORM 1 FROM public.products WHERE id = v_sale.product_id FOR UPDATE;
    INSERT INTO public.inventory_balances (product_id, warehouse_id, on_hand)
    VALUES (v_sale.product_id, v_sale.warehouse_id, v_sale.quantity)
    ON CONFLICT (product_id, warehouse_id)
    DO UPDATE SET on_hand = public.inventory_balances.on_hand + EXCLUDED.on_hand,
      updated_at = now();
    INSERT INTO public.inventory_movements (
      product_id, warehouse_id, movement_type, quantity_delta,
      reference_type, reference_id, reason
    ) VALUES (
      v_sale.product_id, v_sale.warehouse_id, 'order_return', v_sale.quantity,
      'order', p_order_id, 'Stock restored after order cancellation or rejection'
    );
    UPDATE public.products
    SET stock = (SELECT COALESCE(sum(on_hand), 0)::integer
      FROM public.inventory_balances WHERE product_id = v_sale.product_id),
      updated_at = now()
    WHERE id = v_sale.product_id;
  END LOOP;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_inventory(
  p_order_id uuid,
  p_user_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.user_id <> p_user_id THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF v_order.status NOT IN ('Pending', 'Confirmed', 'Preparing', 'Ready for Delivery') THEN
    RAISE EXCEPTION 'Order can no longer be cancelled';
  END IF;

  UPDATE public.orders
  SET status = 'Cancelled', cancelled_at = now(),
      cancellation_reason = trim(p_reason), updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;
  PERFORM public.restore_inventory_for_order(p_order_id);
  INSERT INTO public.notifications (user_id, order_id, type, title, message)
  VALUES (p_user_id, p_order_id, 'order_cancelled', 'Order Cancelled',
    'Your order #' || v_order.order_number || ' has been cancelled.');
  INSERT INTO public.audit_log (actor, action, entity, entity_id, previous_value, new_value, severity)
  VALUES (p_user_id::text, 'order_cancelled', 'orders', p_order_id::text,
    jsonb_build_object('status', 'before cancellation'),
    jsonb_build_object('status', 'Cancelled', 'reason', trim(p_reason)), 'warning');
  RETURN jsonb_build_object('id', v_order.id, 'order_number', v_order.order_number, 'status', v_order.status);
END;
$$;

CREATE OR REPLACE FUNCTION public.transition_order_status(
  p_order_id uuid,
  p_actor_id uuid,
  p_status text,
  p_courier text DEFAULT NULL,
  p_tracking_number text DEFAULT NULL,
  p_tracking_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_previous_status text;
  v_order public.orders%ROWTYPE;
  v_allowed boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT role INTO v_role FROM public.staff WHERE id = p_actor_id AND is_active;
  IF v_role IS NULL OR v_role NOT IN ('admin', 'manager', 'delivery', 'developer') THEN
    RAISE EXCEPTION 'Only authorized staff can update order status';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  v_previous_status := v_order.status;
  IF v_role = 'delivery' AND v_order.delivery_boy_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'You are not assigned to this order';
  END IF;

  v_allowed := CASE v_order.status
    WHEN 'Pending' THEN p_status IN ('Confirmed', 'Rejected')
    WHEN 'Confirmed' THEN p_status IN ('Preparing', 'Cancelled')
    WHEN 'Preparing' THEN p_status IN ('Ready for Delivery', 'Cancelled')
    WHEN 'Ready for Delivery' THEN p_status IN ('Out for Delivery', 'Cancelled')
    WHEN 'Out for Delivery' THEN p_status = 'Delivered'
    ELSE false
  END;
  IF NOT v_allowed THEN RAISE EXCEPTION 'Cannot transition from % to %', v_order.status, p_status; END IF;
  IF v_role = 'delivery' AND p_status NOT IN ('Out for Delivery', 'Delivered') THEN
    RAISE EXCEPTION 'Delivery partners can only dispatch or deliver assigned orders';
  END IF;
  IF p_status = 'Out for Delivery' AND v_order.delivery_boy_id IS NULL THEN
    RAISE EXCEPTION 'Assign an active delivery partner before dispatching this order';
  END IF;
  IF p_tracking_url IS NOT NULL AND p_tracking_url !~ '^https://[^[:space:]]+$' THEN
    RAISE EXCEPTION 'Tracking URL must use HTTPS';
  END IF;

  UPDATE public.orders
  SET status = p_status,
      courier = COALESCE(NULLIF(trim(p_courier), ''), courier),
      tracking_number = COALESCE(NULLIF(trim(p_tracking_number), ''), tracking_number),
      tracking_url = COALESCE(NULLIF(trim(p_tracking_url), ''), tracking_url),
      shipped_at = CASE WHEN p_status = 'Out for Delivery' THEN now() ELSE shipped_at END,
      delivery_status = CASE WHEN p_status = 'Out for Delivery' THEN 'OUT_FOR_DELIVERY' ELSE delivery_status END,
      delivered_at = CASE WHEN p_status = 'Delivered' THEN now() ELSE delivered_at END,
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  IF p_status IN ('Cancelled', 'Rejected') THEN
    PERFORM public.restore_inventory_for_order(p_order_id);
  END IF;
  INSERT INTO public.audit_log (actor, action, entity, entity_id, previous_value, new_value,
    severity)
  VALUES (p_actor_id::text, 'order_status_changed', 'orders', p_order_id::text,
    jsonb_build_object('status', v_previous_status),
    jsonb_build_object('status', p_status, 'courier', p_courier,
      'tracking_number', p_tracking_number, 'tracking_url', p_tracking_url),
    CASE WHEN p_status IN ('Cancelled', 'Rejected') THEN 'warning' ELSE 'info' END);
  RETURN to_jsonb(v_order);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_inventory_adjustment(uuid, uuid, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_default_warehouse(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.transfer_inventory(uuid, uuid, uuid, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_purchase_order(uuid, timestamptz, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.receive_purchase_order(uuid, uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_order_payment(uuid, text, numeric, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_order_with_inventory(uuid, jsonb, jsonb, numeric, numeric, uuid, text, numeric, numeric, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_pos_sale(jsonb, text, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_inventory_for_order(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order_and_restore_inventory(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.transition_order_status(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_inventory_adjustment(uuid, uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_default_warehouse(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_inventory(uuid, uuid, uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_purchase_order(uuid, timestamptz, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.receive_purchase_order(uuid, uuid, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_order_payment(uuid, text, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_pos_sale(jsonb, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_with_inventory(uuid, jsonb, jsonb, numeric, numeric, uuid, text, numeric, numeric, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_inventory_for_order(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_inventory(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.transition_order_status(uuid, uuid, text, text, text, text) TO service_role;

NOTIFY pgrst, 'reload schema';
