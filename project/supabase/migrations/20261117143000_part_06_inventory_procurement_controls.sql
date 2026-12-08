-- Part 06: inventory controls, stock counts, lot traceability and reorder intelligence.
-- Additive only: preserves existing balances, movements, suppliers, purchase orders and receipts.
BEGIN;

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS payment_terms text,
  ADD COLUMN IF NOT EXISTS lead_time_days integer NOT NULL DEFAULT 7 CHECK (lead_time_days BETWEEN 0 AND 365),
  ADD COLUMN IF NOT EXISTS minimum_order_value numeric(12,2) NOT NULL DEFAULT 0 CHECK (minimum_order_value >= 0);

CREATE TABLE IF NOT EXISTS public.inventory_stock_counts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  count_number text NOT NULL UNIQUE,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'counting' CHECK (status IN ('counting','finalized','cancelled')),
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  finalized_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  finalized_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.inventory_stock_count_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stock_count_id uuid NOT NULL REFERENCES public.inventory_stock_counts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  expected_quantity integer NOT NULL CHECK (expected_quantity >= 0),
  counted_quantity integer CHECK (counted_quantity >= 0),
  counted_at timestamptz,
  UNIQUE(stock_count_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_stock_counts_warehouse_created ON public.inventory_stock_counts(warehouse_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.inventory_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  lot_number text NOT NULL,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  goods_receipt_item_id uuid REFERENCES public.goods_receipt_items(id) ON DELETE SET NULL,
  quantity_received integer NOT NULL CHECK (quantity_received > 0),
  quantity_remaining integer NOT NULL CHECK (quantity_remaining >= 0 AND quantity_remaining <= quantity_received),
  unit_cost numeric(10,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  manufactured_at date,
  expires_at date,
  received_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(product_id, warehouse_id, lot_number),
  CHECK (expires_at IS NULL OR manufactured_at IS NULL OR expires_at >= manufactured_at)
);
CREATE INDEX IF NOT EXISTS idx_inventory_lots_expiry ON public.inventory_lots(expires_at) WHERE quantity_remaining > 0;
CREATE INDEX IF NOT EXISTS idx_inventory_lots_product_warehouse ON public.inventory_lots(product_id, warehouse_id, received_at);

ALTER TABLE public.inventory_stock_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_stock_count_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_lots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS inventory_stock_counts_read ON public.inventory_stock_counts;
CREATE POLICY inventory_stock_counts_read ON public.inventory_stock_counts FOR SELECT TO authenticated USING (public.has_permission('inventory.read'));
DROP POLICY IF EXISTS inventory_stock_count_lines_read ON public.inventory_stock_count_lines;
CREATE POLICY inventory_stock_count_lines_read ON public.inventory_stock_count_lines FOR SELECT TO authenticated USING (public.has_permission('inventory.read'));
DROP POLICY IF EXISTS inventory_lots_read ON public.inventory_lots;
CREATE POLICY inventory_lots_read ON public.inventory_lots FOR SELECT TO authenticated USING (public.has_permission('inventory.read'));
REVOKE ALL ON public.inventory_stock_counts, public.inventory_stock_count_lines, public.inventory_lots FROM anon, authenticated;
GRANT SELECT ON public.inventory_stock_counts, public.inventory_stock_count_lines, public.inventory_lots TO authenticated;

CREATE OR REPLACE FUNCTION public.create_inventory_stock_count(p_warehouse_id uuid, p_notes text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count_id uuid := gen_random_uuid(); v_number text;
BEGIN
  IF NOT public.has_permission('inventory.adjust') THEN RAISE EXCEPTION 'Not authorized: inventory.adjust permission required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id=p_warehouse_id AND is_active FOR SHARE) THEN RAISE EXCEPTION 'Active warehouse required'; END IF;
  v_number := 'SC-' || to_char(now(),'YYMMDD') || '-' || upper(substr(replace(v_count_id::text,'-',''),1,8));
  INSERT INTO public.inventory_stock_counts(id,count_number,warehouse_id,notes,created_by)
  VALUES(v_count_id,v_number,p_warehouse_id,NULLIF(trim(p_notes),''),auth.uid());
  INSERT INTO public.inventory_stock_count_lines(stock_count_id,product_id,expected_quantity)
  SELECT v_count_id,p.id,COALESCE(b.on_hand,0)
  FROM public.products p LEFT JOIN public.inventory_balances b ON b.product_id=p.id AND b.warehouse_id=p_warehouse_id
  WHERE p.catalogue_status <> 'archived';
  RETURN v_count_id;
END; $$;

CREATE OR REPLACE FUNCTION public.record_inventory_stock_count_line(p_line_id uuid,p_counted_quantity integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count public.inventory_stock_counts%ROWTYPE;
BEGIN
  IF NOT public.has_permission('inventory.adjust') THEN RAISE EXCEPTION 'Not authorized: inventory.adjust permission required'; END IF;
  IF p_counted_quantity IS NULL OR p_counted_quantity < 0 THEN RAISE EXCEPTION 'Counted quantity must be zero or greater'; END IF;
  SELECT c.* INTO v_count FROM public.inventory_stock_counts c JOIN public.inventory_stock_count_lines l ON l.stock_count_id=c.id WHERE l.id=p_line_id FOR UPDATE OF c;
  IF NOT FOUND OR v_count.status <> 'counting' THEN RAISE EXCEPTION 'Stock count is not open'; END IF;
  UPDATE public.inventory_stock_count_lines SET counted_quantity=p_counted_quantity,counted_at=now() WHERE id=p_line_id;
END; $$;

CREATE OR REPLACE FUNCTION public.finalize_inventory_stock_count(p_stock_count_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count public.inventory_stock_counts%ROWTYPE; v_line record; v_delta integer; v_changed integer:=0;
BEGIN
  IF NOT public.has_permission('inventory.adjust') THEN RAISE EXCEPTION 'Not authorized: inventory.adjust permission required'; END IF;
  SELECT * INTO v_count FROM public.inventory_stock_counts WHERE id=p_stock_count_id FOR UPDATE;
  IF NOT FOUND OR v_count.status <> 'counting' THEN RAISE EXCEPTION 'Stock count is not open'; END IF;
  IF EXISTS(SELECT 1 FROM public.inventory_stock_count_lines WHERE stock_count_id=p_stock_count_id AND counted_quantity IS NULL) THEN RAISE EXCEPTION 'Every line must be counted before finalization'; END IF;
  FOR v_line IN SELECT l.*,b.on_hand AS current_quantity FROM public.inventory_stock_count_lines l LEFT JOIN public.inventory_balances b ON b.product_id=l.product_id AND b.warehouse_id=v_count.warehouse_id WHERE l.stock_count_id=p_stock_count_id ORDER BY l.product_id FOR UPDATE OF l LOOP
    PERFORM 1 FROM public.products WHERE id=v_line.product_id FOR UPDATE;
    v_delta := v_line.counted_quantity - COALESCE(v_line.current_quantity,0);
    IF v_delta <> 0 THEN
      INSERT INTO public.inventory_balances(product_id,warehouse_id,on_hand) VALUES(v_line.product_id,v_count.warehouse_id,v_line.counted_quantity)
      ON CONFLICT(product_id,warehouse_id) DO UPDATE SET on_hand=EXCLUDED.on_hand,updated_at=now();
      INSERT INTO public.inventory_movements(product_id,warehouse_id,movement_type,quantity_delta,reference_type,reference_id,reason,actor_id)
      VALUES(v_line.product_id,v_count.warehouse_id,'adjustment',v_delta,'stock_count',p_stock_count_id,'Physical stock count reconciliation',auth.uid());
      v_changed:=v_changed+1;
    END IF;
  END LOOP;
  UPDATE public.inventory_stock_counts SET status='finalized',finalized_by=auth.uid(),finalized_at=now() WHERE id=p_stock_count_id;
  INSERT INTO public.audit_log(actor,action,entity,entity_id,new_value,severity)
  VALUES(auth.uid()::text,'inventory_stock_count_finalized','inventory_stock_counts',p_stock_count_id::text,jsonb_build_object('warehouse_id',v_count.warehouse_id,'adjusted_products',v_changed),'warning');
  RETURN jsonb_build_object('stock_count_id',p_stock_count_id,'adjusted_products',v_changed,'status','finalized');
END; $$;

CREATE OR REPLACE FUNCTION public.record_inventory_lot(
  p_goods_receipt_item_id uuid,
  p_lot_number text,
  p_quantity integer,
  p_unit_cost numeric DEFAULT 0,
  p_manufactured_at date DEFAULT NULL,
  p_expires_at date DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_receipt public.goods_receipt_items%ROWTYPE; v_receipt_header public.goods_receipts%ROWTYPE; v_supplier_id uuid; v_id uuid := gen_random_uuid(); v_existing integer;
BEGIN
  IF NOT public.has_permission('procurement.manage') THEN RAISE EXCEPTION 'Not authorized: procurement.manage permission required'; END IF;
  IF NULLIF(trim(p_lot_number),'') IS NULL OR length(trim(p_lot_number)) > 80 OR p_quantity IS NULL OR p_quantity <= 0 OR p_unit_cost IS NULL OR p_unit_cost < 0 THEN RAISE EXCEPTION 'Valid lot number, positive quantity and nonnegative cost are required'; END IF;
  IF p_expires_at IS NOT NULL AND p_manufactured_at IS NOT NULL AND p_expires_at < p_manufactured_at THEN RAISE EXCEPTION 'Expiry date cannot precede manufacture date'; END IF;
  SELECT * INTO v_receipt FROM public.goods_receipt_items WHERE id=p_goods_receipt_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Goods receipt line not found'; END IF;
  SELECT * INTO v_receipt_header FROM public.goods_receipts WHERE id=v_receipt.goods_receipt_id;
  SELECT po.supplier_id INTO v_supplier_id FROM public.purchase_orders po WHERE po.id=v_receipt_header.purchase_order_id;
  SELECT COALESCE(sum(quantity_received),0)::integer INTO v_existing FROM public.inventory_lots WHERE goods_receipt_item_id=p_goods_receipt_item_id;
  IF v_existing + p_quantity > v_receipt.quantity_received THEN RAISE EXCEPTION 'Lot quantities cannot exceed the received goods quantity'; END IF;
  INSERT INTO public.inventory_lots(id,product_id,warehouse_id,lot_number,supplier_id,goods_receipt_item_id,quantity_received,quantity_remaining,unit_cost,manufactured_at,expires_at)
  VALUES(v_id,v_receipt.product_id,v_receipt_header.warehouse_id,trim(p_lot_number),v_supplier_id,p_goods_receipt_item_id,p_quantity,p_quantity,p_unit_cost,p_manufactured_at,p_expires_at);
  RETURN v_id;
END; $$;

CREATE OR REPLACE VIEW public.inventory_reorder_suggestions WITH (security_invoker = true) AS
SELECT p.id AS product_id,p.name,p.sku,p.low_stock_threshold,
       COALESCE(sum(b.on_hand) FILTER (WHERE w.is_active),0)::integer AS on_hand,
       GREATEST(p.low_stock_threshold-COALESCE(sum(b.on_hand) FILTER (WHERE w.is_active),0),0)::integer AS suggested_reorder_quantity,
       p.cost_price,
       (GREATEST(p.low_stock_threshold-COALESCE(sum(b.on_hand) FILTER (WHERE w.is_active),0),0)*p.cost_price)::numeric(12,2) AS estimated_reorder_cost
FROM public.products p LEFT JOIN public.inventory_balances b ON b.product_id=p.id
LEFT JOIN public.warehouses w ON w.id=b.warehouse_id
WHERE p.is_active IS TRUE AND p.catalogue_status <> 'archived'
GROUP BY p.id,p.name,p.sku,p.low_stock_threshold,p.cost_price
HAVING COALESCE(sum(b.on_hand) FILTER (WHERE w.is_active),0) <= p.low_stock_threshold;
GRANT SELECT ON public.inventory_reorder_suggestions TO authenticated;

REVOKE ALL ON FUNCTION public.record_inventory_lot(uuid,text,integer,numeric,date,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_inventory_lot(uuid,text,integer,numeric,date,date) TO authenticated;
REVOKE ALL ON FUNCTION public.create_inventory_stock_count(uuid,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.record_inventory_stock_count_line(uuid,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finalize_inventory_stock_count(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_inventory_stock_count(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_inventory_stock_count_line(uuid,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_inventory_stock_count(uuid) TO authenticated;
COMMIT;
