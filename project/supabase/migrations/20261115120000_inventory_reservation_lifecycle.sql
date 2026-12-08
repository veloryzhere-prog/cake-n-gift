-- Daily Shop 2.0: integrated warehouse reservation lifecycle.
-- Existing order, POS, cancellation, adjustment and transfer entry points are
-- preserved through compatibility wrappers. This migration is additive.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Reservation, coupon redemption and idempotency ledgers
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.order_stock_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  status text NOT NULL CHECK (status IN ('held', 'committed', 'released', 'expired', 'returned')),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  committed_at timestamptz,
  released_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT order_stock_reservations_expiry_check
    CHECK (status <> 'held' OR expires_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_order_stock_reservation_order_product_warehouse
  ON public.order_stock_reservations(order_id, product_id, warehouse_id);
CREATE INDEX IF NOT EXISTS idx_order_stock_reservations_expiry
  ON public.order_stock_reservations(expires_at, order_id)
  WHERE status = 'held';
CREATE INDEX IF NOT EXISTS idx_order_stock_reservations_product_warehouse
  ON public.order_stock_reservations(product_id, warehouse_id)
  WHERE status = 'held';

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  discount_amount numeric(12,2) NOT NULL CHECK (discount_amount >= 0),
  status text NOT NULL CHECK (status IN ('held', 'redeemed', 'released', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  redeemed_at timestamptz,
  released_at timestamptz,
  CONSTRAINT coupon_redemptions_coupon_order_unique UNIQUE (coupon_id, order_id)
);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon_status
  ON public.coupon_redemptions(coupon_id, status);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_user
  ON public.coupon_redemptions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.commerce_idempotency (
  scope text NOT NULL CHECK (scope IN ('checkout', 'pos')),
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  result_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  PRIMARY KEY (scope, idempotency_key),
  CHECK (length(idempotency_key) BETWEEN 8 AND 128)
);
CREATE INDEX IF NOT EXISTS idx_commerce_idempotency_expiry
  ON public.commerce_idempotency(expires_at);

ALTER TABLE public.order_stock_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commerce_idempotency ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "operator_read_order_stock_reservations" ON public.order_stock_reservations;
CREATE POLICY "operator_read_order_stock_reservations"
  ON public.order_stock_reservations FOR SELECT TO authenticated
  USING (public.is_store_operator());
DROP POLICY IF EXISTS "operator_read_coupon_redemptions" ON public.coupon_redemptions;
CREATE POLICY "operator_read_coupon_redemptions"
  ON public.coupon_redemptions FOR SELECT TO authenticated
  USING (public.is_store_operator());
-- commerce_idempotency intentionally has no client-facing policy.
REVOKE ALL ON public.order_stock_reservations FROM anon, authenticated;
REVOKE ALL ON public.coupon_redemptions FROM anon, authenticated;
REVOKE ALL ON public.commerce_idempotency FROM anon, authenticated;
GRANT SELECT ON public.order_stock_reservations, public.coupon_redemptions TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Sellable product stock = active warehouse on-hand minus live holds
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.refresh_product_sellable_stock(p_product_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sellable integer;
BEGIN
  IF p_product_id IS NULL THEN RETURN 0; END IF;

  SELECT COALESCE(sum(GREATEST(b.on_hand - COALESCE(r.held_quantity, 0), 0)), 0)::integer
    INTO v_sellable
  FROM public.inventory_balances b
  JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
  LEFT JOIN LATERAL (
    SELECT sum(res.quantity)::integer AS held_quantity
    FROM public.order_stock_reservations res
    WHERE res.product_id = b.product_id
      AND res.warehouse_id = b.warehouse_id
      AND res.status = 'held'
      AND res.expires_at > now()
  ) r ON true
  WHERE b.product_id = p_product_id;

  UPDATE public.products
  SET stock = v_sellable, updated_at = now()
  WHERE id = p_product_id;
  RETURN v_sellable;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_active_warehouse_product_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.stock := COALESCE((
    SELECT sum(GREATEST(b.on_hand - COALESCE(r.held_quantity, 0), 0))::integer
    FROM public.inventory_balances b
    JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
    LEFT JOIN LATERAL (
      SELECT sum(res.quantity)::integer AS held_quantity
      FROM public.order_stock_reservations res
      WHERE res.product_id = b.product_id
        AND res.warehouse_id = b.warehouse_id
        AND res.status = 'held'
        AND res.expires_at > now()
    ) r ON true
    WHERE b.product_id = NEW.id
  ), 0);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_product_stock_after_inventory_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_product_sellable_stock(OLD.product_id);
    RETURN NULL;
  END IF;

  PERFORM public.refresh_product_sellable_stock(NEW.product_id);
  IF TG_OP = 'UPDATE' AND OLD.product_id IS DISTINCT FROM NEW.product_id THEN
    PERFORM public.refresh_product_sellable_stock(OLD.product_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_product_stock_after_warehouse_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product record;
BEGIN
  IF OLD.is_active IS DISTINCT FROM NEW.is_active THEN
    FOR v_product IN
      SELECT DISTINCT b.product_id
      FROM public.inventory_balances b
      WHERE b.warehouse_id = NEW.id
    LOOP
      PERFORM public.refresh_product_sellable_stock(v_product.product_id);
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_product_stock_after_reservation_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_product_sellable_stock(OLD.product_id);
    RETURN NULL;
  END IF;
  PERFORM public.refresh_product_sellable_stock(NEW.product_id);
  IF TG_OP = 'UPDATE' AND OLD.product_id IS DISTINCT FROM NEW.product_id THEN
    PERFORM public.refresh_product_sellable_stock(OLD.product_id);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS sync_product_stock_after_reservation_change ON public.order_stock_reservations;
CREATE TRIGGER sync_product_stock_after_reservation_change
  AFTER INSERT OR UPDATE OR DELETE ON public.order_stock_reservations
  FOR EACH ROW EXECUTE FUNCTION public.sync_product_stock_after_reservation_change();

REVOKE ALL ON FUNCTION public.refresh_product_sellable_stock(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_active_warehouse_product_stock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_product_stock_after_inventory_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_product_stock_after_warehouse_status_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_product_stock_after_reservation_change() FROM PUBLIC, anon, authenticated;

-- Recalculate after existing stock and reservation records are available.
DO $$
DECLARE v_product record;
BEGIN
  FOR v_product IN SELECT id FROM public.products LOOP
    PERFORM public.refresh_product_sellable_stock(v_product.id);
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Integrated stock commit/release and legacy-order compatibility
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.commit_order_stock_reservations(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_reservations boolean;
  v_line record;
  v_res record;
  v_updated integer;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.order_stock_reservations WHERE order_id = p_order_id
  ) INTO v_has_reservations;
  IF NOT v_has_reservations THEN
    -- Historical orders consumed stock at placement and have no reservation rows.
    RETURN false;
  END IF;

  FOR v_line IN
    SELECT oi.product_id, sum(oi.quantity)::integer AS quantity
    FROM public.order_items oi
    WHERE oi.order_id = p_order_id AND oi.product_id IS NOT NULL
    GROUP BY oi.product_id
  LOOP
    IF COALESCE((
      SELECT sum(r.quantity)
      FROM public.order_stock_reservations r
      WHERE r.order_id = p_order_id
        AND r.product_id = v_line.product_id
        AND (r.status = 'committed' OR (r.status = 'held' AND r.expires_at > now()))
    ), 0) <> v_line.quantity THEN
      RAISE EXCEPTION 'Order reservation coverage is incomplete for product %', v_line.product_id;
    END IF;
  END LOOP;

  FOR v_res IN
    SELECT r.id, r.product_id, r.warehouse_id, r.quantity
    FROM public.order_stock_reservations r
    JOIN public.warehouses w ON w.id = r.warehouse_id AND w.is_active IS TRUE
    WHERE r.order_id = p_order_id AND r.status = 'held' AND r.expires_at > now()
    ORDER BY r.product_id, r.warehouse_id
    FOR UPDATE OF r
  LOOP
    -- Keep the global lock order consistent with checkout/POS: product first,
    -- then warehouse balance. This reduces deadlock risk under concurrent traffic.
    PERFORM 1 FROM public.products WHERE id = v_res.product_id FOR UPDATE;
    UPDATE public.inventory_balances
    SET on_hand = on_hand - v_res.quantity, updated_at = now()
    WHERE product_id = v_res.product_id
      AND warehouse_id = v_res.warehouse_id
      AND on_hand >= v_res.quantity;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated <> 1 THEN
      RAISE EXCEPTION 'Reserved stock is no longer available in warehouse %', v_res.warehouse_id;
    END IF;

    INSERT INTO public.inventory_movements (
      product_id, warehouse_id, movement_type, quantity_delta,
      reference_type, reference_id, reason, actor_id
    ) VALUES (
      v_res.product_id, v_res.warehouse_id, 'order_sale', -v_res.quantity,
      'order', p_order_id, 'Stock committed when order entered preparation', auth.uid()
    );

    UPDATE public.order_stock_reservations
    SET status = 'committed', committed_at = now(), expires_at = NULL
    WHERE id = v_res.id AND status = 'held';
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM public.order_stock_reservations
    WHERE order_id = p_order_id AND status = 'held'
  ) THEN
    RAISE EXCEPTION 'Not all order reservations could be committed';
  END IF;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_order_inventory_and_coupon(
  p_order_id uuid,
  p_expired boolean DEFAULT false,
  p_reason text DEFAULT 'Order cancelled or rejected'
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_reservations boolean;
  v_res record;
  v_movement_id uuid;
  v_coupon record;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.order_stock_reservations WHERE order_id = p_order_id
  ) INTO v_has_reservations;

  IF v_has_reservations THEN
    -- Held units were never removed from on_hand: releasing them only changes the hold state.
    UPDATE public.order_stock_reservations
    SET status = CASE WHEN p_expired THEN 'expired' ELSE 'released' END,
        released_at = now(), expires_at = NULL
    WHERE order_id = p_order_id AND status = 'held';

    -- Committed units were deducted at preparation: return them exactly once.
    FOR v_res IN
      SELECT id, product_id, warehouse_id, quantity
      FROM public.order_stock_reservations
      WHERE order_id = p_order_id AND status = 'committed'
      ORDER BY product_id, warehouse_id
      FOR UPDATE
    LOOP
      PERFORM 1 FROM public.products WHERE id = v_res.product_id FOR UPDATE;
      v_movement_id := NULL;
      INSERT INTO public.inventory_movements (
        product_id, warehouse_id, movement_type, quantity_delta,
        reference_type, reference_id, reason, actor_id
      ) VALUES (
        v_res.product_id, v_res.warehouse_id, 'order_return', v_res.quantity,
        'order', p_order_id, p_reason, auth.uid()
      )
      ON CONFLICT DO NOTHING
      RETURNING id INTO v_movement_id;

      IF v_movement_id IS NOT NULL THEN
        INSERT INTO public.inventory_balances (product_id, warehouse_id, on_hand)
        VALUES (v_res.product_id, v_res.warehouse_id, v_res.quantity)
        ON CONFLICT (product_id, warehouse_id)
        DO UPDATE SET on_hand = public.inventory_balances.on_hand + EXCLUDED.on_hand,
                      updated_at = now();
      END IF;

      UPDATE public.order_stock_reservations
      SET status = 'returned', released_at = now(), expires_at = NULL
      WHERE id = v_res.id AND status = 'committed';
    END LOOP;
  ELSE
    -- Preserve the legacy movement-ledger restoration path for pre-migration orders.
    IF NOT EXISTS (
      SELECT 1 FROM public.inventory_movements
      WHERE reference_type = 'order' AND reference_id = p_order_id
        AND movement_type = 'order_return'
    ) THEN
      FOR v_res IN
        SELECT product_id, warehouse_id, -quantity_delta AS quantity
        FROM public.inventory_movements
        WHERE reference_type = 'order' AND reference_id = p_order_id
          AND movement_type = 'order_sale'
        FOR UPDATE
      LOOP
        PERFORM 1 FROM public.products WHERE id = v_res.product_id FOR UPDATE;
        v_movement_id := NULL;
        INSERT INTO public.inventory_movements (
          product_id, warehouse_id, movement_type, quantity_delta,
          reference_type, reference_id, reason, actor_id
        ) VALUES (
          v_res.product_id, v_res.warehouse_id, 'order_return', v_res.quantity,
          'order', p_order_id, p_reason, auth.uid()
        )
        ON CONFLICT DO NOTHING
        RETURNING id INTO v_movement_id;
        IF v_movement_id IS NOT NULL THEN
          INSERT INTO public.inventory_balances (product_id, warehouse_id, on_hand)
          VALUES (v_res.product_id, v_res.warehouse_id, v_res.quantity)
          ON CONFLICT (product_id, warehouse_id)
          DO UPDATE SET on_hand = public.inventory_balances.on_hand + EXCLUDED.on_hand,
                        updated_at = now();
        END IF;
      END LOOP;
    END IF;
  END IF;

  -- Release coupon capacity only for redemptions that were not retained.
  FOR v_coupon IN
    UPDATE public.coupon_redemptions
    SET status = CASE WHEN p_expired THEN 'expired' ELSE 'released' END,
        released_at = now()
    WHERE order_id = p_order_id AND status IN ('held', 'redeemed')
    RETURNING coupon_id
  LOOP
    UPDATE public.coupons
    SET used_count = GREATEST(COALESCE(used_count, 0) - 1, 0)
    WHERE id = v_coupon.coupon_id;
  END LOOP;

  RETURN v_has_reservations;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_inventory_for_order(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  PERFORM public.release_order_inventory_and_coupon(p_order_id, false, 'Stock restored after order cancellation or rejection');
  RETURN true;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Idempotent web checkout: reserve stock instead of deducting it
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.checkout_request_hash(
  p_user_id uuid,
  p_address jsonb,
  p_items jsonb,
  p_coupon_id uuid,
  p_coupon_code text
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT md5(jsonb_build_object(
    'user_id', p_user_id,
    'address', p_address,
    'items', p_items,
    'coupon_id', p_coupon_id,
    'coupon_code', upper(trim(COALESCE(p_coupon_code, '')))
  )::text);
$$;

CREATE OR REPLACE FUNCTION public.lookup_checkout_order_idempotency(
  p_user_id uuid,
  p_idempotency_key text,
  p_address jsonb,
  p_items jsonb,
  p_coupon_id uuid,
  p_coupon_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_idem public.commerce_idempotency%ROWTYPE;
  v_hash text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_user_id IS NULL OR p_idempotency_key IS NULL
     OR p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' THEN
    RAISE EXCEPTION 'A valid checkout idempotency key is required';
  END IF;
  v_hash := public.checkout_request_hash(
    p_user_id, p_address, p_items, p_coupon_id, p_coupon_code
  );
  SELECT * INTO v_idem
  FROM public.commerce_idempotency
  WHERE scope = 'checkout' AND idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF NOT FOUND OR v_idem.expires_at <= now() THEN RETURN NULL; END IF;
  IF v_idem.actor_id <> p_user_id OR v_idem.request_hash <> v_hash THEN
    RAISE EXCEPTION 'This checkout key was already used for a different request';
  END IF;
  RETURN v_idem.result_payload;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_order_with_inventory_idempotent(
  p_user_id uuid,
  p_address jsonb,
  p_items jsonb,
  p_delivery_fee_setting numeric,
  p_free_delivery_threshold numeric,
  p_coupon_id uuid,
  p_coupon_code text,
  p_min_order numeric,
  p_cod_min numeric,
  p_cod_max numeric,
  p_idempotency_key text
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
  v_hash text;
  v_idem public.commerce_idempotency%ROWTYPE;
  v_result jsonb;
  v_operator record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'Customer not found';
  END IF;
  IF p_idempotency_key IS NULL OR p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' THEN
    RAISE EXCEPTION 'A valid checkout idempotency key is required';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Order items must be a JSON array';
  END IF;
  IF jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 100 THEN
    RAISE EXCEPTION 'Order must contain between 1 and 100 lines';
  END IF;
  IF jsonb_typeof(p_address) IS DISTINCT FROM 'object'
     OR NULLIF(trim(p_address->>'name'), '') IS NULL
     OR NULLIF(trim(p_address->>'phone'), '') IS NULL
     OR NULLIF(trim(p_address->>'address'), '') IS NULL THEN
    RAISE EXCEPTION 'A complete delivery address is required';
  END IF;

  v_hash := public.checkout_request_hash(
    p_user_id, p_address, p_items, p_coupon_id, p_coupon_code
  );

  INSERT INTO public.commerce_idempotency(scope, idempotency_key, request_hash, actor_id)
  VALUES ('checkout', p_idempotency_key, v_hash, p_user_id)
  ON CONFLICT (scope, idempotency_key) DO UPDATE
    SET request_hash = EXCLUDED.request_hash, actor_id = EXCLUDED.actor_id,
        order_id = NULL, result_payload = NULL, created_at = now(), expires_at = now() + interval '30 days'
    WHERE public.commerce_idempotency.expires_at <= now();
  SELECT * INTO v_idem
  FROM public.commerce_idempotency
  WHERE scope = 'checkout' AND idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF v_idem.actor_id <> p_user_id OR v_idem.request_hash <> v_hash THEN
    RAISE EXCEPTION 'This checkout key was already used for a different request';
  END IF;
  IF v_idem.result_payload IS NOT NULL THEN
    RETURN v_idem.result_payload;
  END IF;

  -- Validate mutable store settings only after idempotent replay lookup. If the
  -- order committed but the HTTP response was lost, a store-hours/fee change
  -- must not turn a safe retry into a false checkout failure.
  IF p_delivery_fee_setting IS NULL OR p_delivery_fee_setting < 0
     OR p_free_delivery_threshold IS NULL OR p_free_delivery_threshold < 0
     OR p_min_order IS NULL OR p_min_order < 0
     OR p_cod_min IS NULL OR p_cod_min < 0
     OR p_cod_max IS NULL OR p_cod_max < p_cod_min THEN
    RAISE EXCEPTION 'Store checkout configuration is invalid';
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
    IF NOT FOUND OR NOT v_product.is_active THEN RAISE EXCEPTION 'Product is unavailable'; END IF;

    PERFORM 1
    FROM public.inventory_balances b
    JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
    WHERE b.product_id = v_product.id
    ORDER BY b.warehouse_id
    FOR UPDATE OF b;

    IF COALESCE((
      SELECT sum(GREATEST(b.on_hand - COALESCE(r.held_quantity, 0), 0))
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
      LEFT JOIN LATERAL (
        SELECT sum(res.quantity)::integer AS held_quantity
        FROM public.order_stock_reservations res
        WHERE res.product_id = b.product_id AND res.warehouse_id = b.warehouse_id
          AND res.status = 'held' AND res.expires_at > now()
      ) r ON true
      WHERE b.product_id = v_product.id
    ), 0) < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient available stock for %', v_product.name;
    END IF;
    v_subtotal := v_subtotal + v_product.price * v_item.quantity;
  END LOOP;
  IF v_subtotal < p_min_order THEN RAISE EXCEPTION 'Minimum order value is not met'; END IF;

  IF p_coupon_id IS NOT NULL OR NULLIF(trim(p_coupon_code), '') IS NOT NULL THEN
    SELECT * INTO v_coupon FROM public.coupons
    WHERE id = p_coupon_id AND code = upper(trim(p_coupon_code)) AND is_active IS TRUE
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Coupon is invalid'; END IF;
    IF v_coupon.expiry IS NOT NULL AND v_coupon.expiry < CURRENT_DATE THEN
      RAISE EXCEPTION 'Coupon has expired';
    END IF;
    IF COALESCE(v_coupon.used_count, 0) >= COALESCE(v_coupon.usage_limit, 2147483647) THEN
      RAISE EXCEPTION 'Coupon usage limit reached';
    END IF;
    IF v_subtotal < COALESCE(v_coupon.min_order, 0) THEN RAISE EXCEPTION 'Coupon minimum order is not met'; END IF;
    IF v_coupon.discount_type = 'percent' THEN
      v_discount := least(v_subtotal * v_coupon.discount_value / 100,
        CASE WHEN COALESCE(v_coupon.max_discount, 0) > 0 THEN v_coupon.max_discount ELSE v_subtotal END);
    ELSE
      v_discount := least(v_coupon.discount_value, v_subtotal);
    END IF;
  END IF;

  v_delivery_fee := CASE WHEN v_subtotal >= p_free_delivery_threshold THEN 0 ELSE p_delivery_fee_setting END;
  v_total := v_subtotal - v_discount + v_delivery_fee;
  IF v_total > 0 AND (v_total < p_cod_min OR v_total > p_cod_max) THEN
    RAISE EXCEPTION 'Order total is outside the Cash on Delivery limits';
  END IF;

  v_order_number := 'TDS-' || to_char(now(), 'YYMMDD') || '-' ||
    lpad(nextval('public.store_order_number_seq')::text, 6, '0');
  INSERT INTO public.orders (
    id, order_number, user_id, status, subtotal, discount, delivery_fee, tax,
    total, payment_method, payment_status, address, channel
  ) VALUES (
    v_order_id, v_order_number, p_user_id, 'Pending', v_subtotal, v_discount,
    v_delivery_fee, 0, v_total, 'COD', CASE WHEN v_total = 0 THEN 'Paid' ELSE 'Pending' END, p_address, 'web'
  ) RETURNING * INTO v_order;

  FOR v_item IN
    SELECT product_id, sum(quantity)::integer AS quantity
    FROM jsonb_to_recordset(p_items) AS line(product_id uuid, quantity integer)
    GROUP BY product_id ORDER BY product_id
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id;
    INSERT INTO public.order_items(order_id, product_id, name, image, unit, price, quantity)
    VALUES (v_order_id, v_product.id, v_product.name, v_product.image, v_product.unit, v_product.price, v_item.quantity);

    v_remaining := v_item.quantity;
    FOR v_balance IN
      SELECT b.product_id, b.warehouse_id, b.on_hand,
        GREATEST(b.on_hand - COALESCE(r.held_quantity, 0), 0) AS available
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
      LEFT JOIN LATERAL (
        SELECT sum(res.quantity)::integer AS held_quantity
        FROM public.order_stock_reservations res
        WHERE res.product_id = b.product_id AND res.warehouse_id = b.warehouse_id
          AND res.status = 'held' AND res.expires_at > now()
      ) r ON true
      WHERE b.product_id = v_product.id AND b.on_hand > COALESCE(r.held_quantity, 0)
      ORDER BY w.is_default DESC, w.name, b.warehouse_id
      FOR UPDATE OF b
    LOOP
      EXIT WHEN v_remaining = 0;
      v_take := least(v_remaining, v_balance.available);
      IF v_take > 0 THEN
        INSERT INTO public.order_stock_reservations(
          order_id, product_id, warehouse_id, quantity, status, expires_at, created_by
        ) VALUES (
          v_order_id, v_product.id, v_balance.warehouse_id, v_take,
          'held', now() + interval '30 minutes', p_user_id
        );
        v_remaining := v_remaining - v_take;
      END IF;
    END LOOP;
    IF v_remaining > 0 THEN RAISE EXCEPTION 'Stock changed during checkout for %', v_product.name; END IF;
  END LOOP;

  IF p_coupon_id IS NOT NULL THEN
    UPDATE public.coupons SET used_count = COALESCE(used_count, 0) + 1 WHERE id = p_coupon_id;
    INSERT INTO public.coupon_redemptions(coupon_id, order_id, user_id, discount_amount, status)
    VALUES (p_coupon_id, v_order_id, p_user_id, v_discount, 'held');
  END IF;

  -- payment_transactions.amount is constrained to be positive. A fully
  -- discounted zero-total order has no payment to collect or transaction to
  -- create; it is settled with a zero balance.
  IF v_total > 0 THEN
    INSERT INTO public.payment_transactions(order_id, method, status, amount, notes)
    VALUES (v_order_id, 'COD', 'pending', v_total, 'Collect on delivery');
  END IF;

  INSERT INTO public.notifications(user_id, order_id, type, title, message)
  VALUES (p_user_id, v_order_id, 'order_placed', 'Order Placed Successfully',
    'Your order #' || v_order_number || ' is pending store confirmation.');

  FOR v_operator IN
    SELECT id FROM public.staff
    WHERE role IN ('admin', 'manager', 'developer') AND is_active IS TRUE
  LOOP
    INSERT INTO public.notifications(user_id, order_id, type, title, message)
    VALUES (v_operator.id, v_order_id, 'new_order', 'New order awaiting confirmation',
      'Order #' || v_order_number || ' is awaiting confirmation.');
  END LOOP;

  INSERT INTO public.audit_log(actor, action, entity, entity_id, new_value)
  VALUES (p_user_id::text, 'order_placed', 'orders', v_order_id::text,
    jsonb_build_object('order_number', v_order_number, 'total', v_total,
      'item_count', jsonb_array_length(p_items), 'reservation_expires_at', now() + interval '30 minutes'));

  v_result := jsonb_build_object(
    'id', v_order.id, 'order_number', v_order.order_number, 'user_id', v_order.user_id,
    'status', v_order.status, 'subtotal', v_order.subtotal, 'discount', v_order.discount,
    'delivery_fee', v_order.delivery_fee, 'tax', v_order.tax, 'total', v_order.total,
    'payment_method', v_order.payment_method, 'payment_status', v_order.payment_status,
    'address', v_order.address, 'created_at', v_order.created_at
  );

  UPDATE public.commerce_idempotency
  SET order_id = v_order_id, result_payload = v_result, expires_at = now() + interval '30 days'
  WHERE scope = 'checkout' AND idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

-- Compatibility wrapper for clients which still call the original RPC.
CREATE OR REPLACE FUNCTION public.create_order_with_inventory(
  p_user_id uuid, p_address jsonb, p_items jsonb, p_delivery_fee_setting numeric,
  p_free_delivery_threshold numeric, p_coupon_id uuid, p_coupon_code text,
  p_min_order numeric, p_cod_min numeric, p_cod_max numeric
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.create_order_with_inventory_idempotent(
    p_user_id, p_address, p_items, p_delivery_fee_setting, p_free_delivery_threshold,
    p_coupon_id, p_coupon_code, p_min_order, p_cod_min, p_cod_max, gen_random_uuid()::text
  );
$$;

-- ---------------------------------------------------------------------------
-- 5. POS: consume only stock not held by web checkouts; idempotent sale
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_pos_sale_idempotent(
  p_items jsonb,
  p_method text,
  p_tendered numeric,
  p_idempotency_key text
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
  v_hash text;
  v_idem public.commerce_idempotency%ROWTYPE;
  v_result jsonb;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('admin', 'manager', 'staff', 'billing', 'developer') THEN
    RAISE EXCEPTION 'Not authorized to use the point of sale';
  END IF;
  IF p_idempotency_key IS NULL OR p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' THEN
    RAISE EXCEPTION 'A valid POS idempotency key is required';
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('Cash', 'UPI', 'Card') THEN
    RAISE EXCEPTION 'Choose Cash, verified UPI, or verified Card';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Sale items must be a JSON array';
  END IF;
  IF jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 100 THEN
    RAISE EXCEPTION 'Sale must contain between 1 and 100 lines';
  END IF;
  IF p_tendered IS NULL OR p_tendered <= 0 THEN RAISE EXCEPTION 'Tendered amount is invalid'; END IF;
  SELECT * INTO v_staff FROM public.staff WHERE id = auth.uid() AND is_active IS TRUE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active staff account required'; END IF;

  v_hash := md5(jsonb_build_object('actor', auth.uid(), 'items', p_items,
    'method', p_method, 'tendered', p_tendered)::text);
  INSERT INTO public.commerce_idempotency(scope, idempotency_key, request_hash, actor_id)
  VALUES ('pos', p_idempotency_key, v_hash, auth.uid())
  ON CONFLICT (scope, idempotency_key) DO UPDATE
    SET request_hash = EXCLUDED.request_hash, actor_id = EXCLUDED.actor_id,
        order_id = NULL, result_payload = NULL, created_at = now(), expires_at = now() + interval '30 days'
    WHERE public.commerce_idempotency.expires_at <= now();
  SELECT * INTO v_idem FROM public.commerce_idempotency
  WHERE scope = 'pos' AND idempotency_key = p_idempotency_key FOR UPDATE;
  IF v_idem.actor_id <> auth.uid() OR v_idem.request_hash <> v_hash THEN
    RAISE EXCEPTION 'This POS key was already used for a different sale';
  END IF;
  IF v_idem.result_payload IS NOT NULL THEN RETURN v_idem.result_payload; END IF;

  FOR v_item IN
    SELECT product_id, sum(quantity)::integer AS quantity
    FROM jsonb_to_recordset(p_items) AS line(product_id uuid, quantity integer)
    GROUP BY product_id ORDER BY product_id
  LOOP
    IF v_item.product_id IS NULL OR v_item.quantity IS NULL OR v_item.quantity < 1 OR v_item.quantity > 100 THEN
      RAISE EXCEPTION 'Sale quantity or product is invalid';
    END IF;
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id FOR UPDATE;
    IF NOT FOUND OR NOT v_product.is_active THEN RAISE EXCEPTION 'Product is unavailable'; END IF;
    PERFORM 1
    FROM public.inventory_balances b
    JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
    WHERE b.product_id = v_product.id ORDER BY b.warehouse_id FOR UPDATE OF b;
    IF COALESCE((
      SELECT sum(GREATEST(b.on_hand - COALESCE(r.held_quantity, 0), 0))
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
      LEFT JOIN LATERAL (
        SELECT sum(res.quantity)::integer AS held_quantity
        FROM public.order_stock_reservations res
        WHERE res.product_id = b.product_id AND res.warehouse_id = b.warehouse_id
          AND res.status = 'held' AND res.expires_at > now()
      ) r ON true
      WHERE b.product_id = v_product.id
    ), 0) < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient unreserved stock for %', v_product.name;
    END IF;
    v_subtotal := v_subtotal + v_product.price * v_item.quantity;
  END LOOP;

  IF v_subtotal <= 0 THEN RAISE EXCEPTION 'Sale total must be greater than zero'; END IF;
  IF p_tendered < v_subtotal OR (p_method <> 'Cash' AND p_tendered <> v_subtotal) THEN
    RAISE EXCEPTION 'Tendered amount must cover the sale; non-cash tender must equal the total';
  END IF;

  v_order_number := 'TDS-POS-' || to_char(now(), 'YYMMDD') || '-' ||
    lpad(nextval('public.store_order_number_seq')::text, 6, '0');
  INSERT INTO public.orders(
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
    INSERT INTO public.order_items(order_id, product_id, name, image, unit, price, quantity)
    VALUES (v_order_id, v_product.id, v_product.name, v_product.image, v_product.unit, v_product.price, v_item.quantity);

    v_remaining := v_item.quantity;
    FOR v_balance IN
      SELECT b.product_id, b.warehouse_id, b.on_hand,
        GREATEST(b.on_hand - COALESCE(r.held_quantity, 0), 0) AS available
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
      LEFT JOIN LATERAL (
        SELECT sum(res.quantity)::integer AS held_quantity
        FROM public.order_stock_reservations res
        WHERE res.product_id = b.product_id AND res.warehouse_id = b.warehouse_id
          AND res.status = 'held' AND res.expires_at > now()
      ) r ON true
      WHERE b.product_id = v_product.id AND b.on_hand > COALESCE(r.held_quantity, 0)
      ORDER BY w.is_default DESC, w.name, b.warehouse_id
      FOR UPDATE OF b
    LOOP
      EXIT WHEN v_remaining = 0;
      v_take := least(v_remaining, v_balance.available);
      IF v_take > 0 THEN
        UPDATE public.inventory_balances
        SET on_hand = on_hand - v_take, updated_at = now()
        WHERE product_id = v_balance.product_id AND warehouse_id = v_balance.warehouse_id
          AND on_hand >= v_take;
        IF NOT FOUND THEN RAISE EXCEPTION 'Stock changed during POS sale'; END IF;
        INSERT INTO public.inventory_movements(
          product_id, warehouse_id, movement_type, quantity_delta,
          reference_type, reference_id, reason, actor_id
        ) VALUES (
          v_product.id, v_balance.warehouse_id, 'order_sale', -v_take,
          'order', v_order_id, v_order_number, auth.uid()
        );
        INSERT INTO public.order_stock_reservations(
          order_id, product_id, warehouse_id, quantity, status, committed_at, created_by
        ) VALUES (
          v_order_id, v_product.id, v_balance.warehouse_id, v_take, 'committed', now(), auth.uid()
        );
        v_remaining := v_remaining - v_take;
      END IF;
    END LOOP;
    IF v_remaining > 0 THEN RAISE EXCEPTION 'Stock changed during POS sale for %', v_product.name; END IF;
  END LOOP;

  INSERT INTO public.payment_transactions(order_id, method, status, amount, recorded_by, notes)
  VALUES (v_order_id, p_method, 'succeeded', v_subtotal, auth.uid(), 'Recorded at point of sale');
  INSERT INTO public.audit_log(actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'pos_sale_created', 'orders', v_order_id::text,
    jsonb_build_object('order_number', v_order_number, 'total', v_subtotal,
      'method', p_method, 'tendered', p_tendered, 'change', p_tendered - v_subtotal));

  v_result := jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'total', v_order.total,
    'method', p_method,
    'change', p_tendered - v_subtotal,
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', oi.product_id, 'name', oi.name, 'quantity', oi.quantity, 'price', oi.price
      ) ORDER BY oi.name)
      FROM public.order_items oi WHERE oi.order_id = v_order_id
    ), '[]'::jsonb)
  );
  UPDATE public.commerce_idempotency
  SET order_id = v_order_id, result_payload = v_result, expires_at = now() + interval '30 days'
  WHERE scope = 'pos' AND idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

-- Compatibility wrapper for older POS clients.
CREATE OR REPLACE FUNCTION public.create_pos_sale(p_items jsonb, p_method text, p_tendered numeric)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.create_pos_sale_idempotent(p_items, p_method, p_tendered, gen_random_uuid()::text);
$$;

-- ---------------------------------------------------------------------------
-- 6. Replace existing stock adjustment/transfer procedures to protect holds
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.apply_inventory_adjustment(
  p_product_id uuid, p_warehouse_id uuid, p_quantity_delta integer, p_reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance integer;
  v_stock integer;
  v_held integer;
BEGIN
  IF NOT public.is_store_operator() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_quantity_delta IS NULL OR p_quantity_delta = 0 OR NULLIF(trim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'A non-zero adjustment and reason are required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_warehouse_id AND is_active IS TRUE) THEN
    RAISE EXCEPTION 'Warehouse is unavailable';
  END IF;
  PERFORM 1 FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
  INSERT INTO public.inventory_balances(product_id, warehouse_id, on_hand)
  VALUES (p_product_id, p_warehouse_id, 0)
  ON CONFLICT (product_id, warehouse_id) DO NOTHING;
  SELECT COALESCE(sum(quantity), 0)::integer INTO v_held
  FROM public.order_stock_reservations
  WHERE product_id = p_product_id AND warehouse_id = p_warehouse_id
    AND status = 'held' AND expires_at > now();
  UPDATE public.inventory_balances
  SET on_hand = on_hand + p_quantity_delta, updated_at = now()
  WHERE product_id = p_product_id AND warehouse_id = p_warehouse_id
    AND on_hand + p_quantity_delta >= v_held;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Adjustment would reduce stock below the % units reserved for orders', v_held;
  END IF;
  SELECT public.refresh_product_sellable_stock(p_product_id) INTO v_stock;
  INSERT INTO public.inventory_movements(
    product_id, warehouse_id, movement_type, quantity_delta, reference_type, reason, actor_id
  ) VALUES (p_product_id, p_warehouse_id, 'adjustment', p_quantity_delta,
    'adjustment', trim(p_reason), auth.uid());
  INSERT INTO public.audit_log(actor, action, entity, entity_id, new_value, severity)
  VALUES (auth.uid()::text, 'inventory_adjusted', 'products', p_product_id::text,
    jsonb_build_object('warehouse_id', p_warehouse_id, 'quantity_delta', p_quantity_delta,
      'sellable_stock', v_stock, 'held_quantity', v_held, 'reason', trim(p_reason)), 'warning');
  RETURN v_stock;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_inventory(
  p_product_id uuid, p_from_warehouse_id uuid, p_to_warehouse_id uuid,
  p_quantity integer, p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transfer_id uuid := gen_random_uuid();
  v_source_on_hand integer;
  v_source_available integer;
  v_held integer;
BEGIN
  IF NOT public.is_store_operator() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_from_warehouse_id = p_to_warehouse_id OR p_quantity IS NULL OR p_quantity <= 0
     OR NULLIF(trim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Choose different warehouses, a positive quantity, and a reason';
  END IF;
  PERFORM 1 FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_to_warehouse_id AND is_active IS TRUE) THEN
    RAISE EXCEPTION 'Destination warehouse is unavailable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_from_warehouse_id AND is_active IS TRUE) THEN
    RAISE EXCEPTION 'Source warehouse is unavailable';
  END IF;
  INSERT INTO public.inventory_balances(product_id, warehouse_id, on_hand)
  VALUES (p_product_id, p_from_warehouse_id, 0), (p_product_id, p_to_warehouse_id, 0)
  ON CONFLICT (product_id, warehouse_id) DO NOTHING;
  PERFORM 1 FROM public.inventory_balances
  WHERE product_id = p_product_id AND warehouse_id IN (p_from_warehouse_id, p_to_warehouse_id)
  ORDER BY warehouse_id FOR UPDATE;
  SELECT COALESCE(sum(quantity), 0)::integer INTO v_held
  FROM public.order_stock_reservations
  WHERE product_id = p_product_id AND warehouse_id = p_from_warehouse_id
    AND status = 'held' AND expires_at > now();
  SELECT on_hand INTO v_source_on_hand FROM public.inventory_balances
  WHERE product_id = p_product_id AND warehouse_id = p_from_warehouse_id;
  v_source_available := GREATEST(v_source_on_hand - v_held, 0);
  IF v_source_available < p_quantity THEN
    RAISE EXCEPTION 'Source warehouse has only % unreserved units; % units are held for orders', v_source_available, v_held;
  END IF;
  UPDATE public.inventory_balances
  SET on_hand = on_hand - p_quantity, updated_at = now()
  WHERE product_id = p_product_id AND warehouse_id = p_from_warehouse_id;
  UPDATE public.inventory_balances
  SET on_hand = on_hand + p_quantity, updated_at = now()
  WHERE product_id = p_product_id AND warehouse_id = p_to_warehouse_id;
  INSERT INTO public.inventory_movements(
    product_id, warehouse_id, movement_type, quantity_delta, reference_type,
    reference_id, reason, actor_id
  ) VALUES
    (p_product_id, p_from_warehouse_id, 'transfer_out', -p_quantity, 'transfer', v_transfer_id, trim(p_reason), auth.uid()),
    (p_product_id, p_to_warehouse_id, 'transfer_in', p_quantity, 'transfer', v_transfer_id, trim(p_reason), auth.uid());
  PERFORM public.refresh_product_sellable_stock(p_product_id);
  INSERT INTO public.audit_log(actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'inventory_transferred', 'products', p_product_id::text,
    jsonb_build_object('from_warehouse_id', p_from_warehouse_id,
      'to_warehouse_id', p_to_warehouse_id, 'quantity', p_quantity,
      'unreserved_source_before', v_source_available, 'reason', trim(p_reason), 'transfer_id', v_transfer_id));
  RETURN jsonb_build_object('transfer_id', v_transfer_id, 'quantity', p_quantity,
    'source_remaining_unreserved', v_source_available - p_quantity);
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Order cancellation, status transition and reservation expiry
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cancel_order_and_restore_inventory(
  p_order_id uuid, p_user_id uuid, p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_order public.orders%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF NULLIF(trim(p_reason), '') IS NULL THEN RAISE EXCEPTION 'A cancellation reason is required'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.user_id <> p_user_id THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF v_order.status NOT IN ('Pending', 'Confirmed', 'Preparing', 'Ready for Delivery') THEN
    RAISE EXCEPTION 'Order can no longer be cancelled';
  END IF;
  UPDATE public.orders
  SET status = 'Cancelled', cancelled_at = now(), cancellation_reason = trim(p_reason), updated_at = now()
  WHERE id = p_order_id RETURNING * INTO v_order;
  PERFORM public.release_order_inventory_and_coupon(p_order_id, false, 'Stock restored after customer cancellation');
  INSERT INTO public.notifications(user_id, order_id, type, title, message)
  VALUES (p_user_id, p_order_id, 'order_cancelled', 'Order Cancelled',
    'Your order #' || v_order.order_number || ' has been cancelled.');
  INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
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
  SELECT role INTO v_role FROM public.staff WHERE id = p_actor_id AND is_active IS TRUE;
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

  IF p_status = 'Preparing' THEN
    PERFORM public.commit_order_stock_reservations(p_order_id);
    UPDATE public.coupon_redemptions
    SET status = 'redeemed', redeemed_at = now()
    WHERE order_id = p_order_id AND status = 'held';
  ELSIF p_status = 'Confirmed' THEN
    -- Do not revive an expired reservation: stock may already have been sold
    -- to another order after the original hold timed out.
    IF EXISTS (
      SELECT 1 FROM public.order_stock_reservations
      WHERE order_id = p_order_id AND status = 'held' AND expires_at <= now()
    ) THEN
      RAISE EXCEPTION 'Order stock reservation has expired; cancel and recreate the order';
    END IF;
    -- Give a confirmed order a longer operational hold; pending abandoned checkout holds remain short.
    UPDATE public.order_stock_reservations
    SET expires_at = now() + interval '24 hours'
    WHERE order_id = p_order_id AND status = 'held';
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
  WHERE id = p_order_id RETURNING * INTO v_order;

  IF p_status IN ('Cancelled', 'Rejected') THEN
    UPDATE public.orders
    SET cancelled_at = now(), cancellation_reason = COALESCE(cancellation_reason, lower(p_status)), updated_at = now()
    WHERE id = p_order_id RETURNING * INTO v_order;
    PERFORM public.release_order_inventory_and_coupon(
      p_order_id, false, 'Stock restored after order ' || lower(p_status)
    );
  END IF;

  INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
  VALUES (p_actor_id::text, 'order_status_changed', 'orders', p_order_id::text,
    jsonb_build_object('status', v_previous_status),
    jsonb_build_object('status', p_status, 'courier', p_courier,
      'tracking_number', p_tracking_number, 'tracking_url', p_tracking_url),
    CASE WHEN p_status IN ('Cancelled', 'Rejected') THEN 'warning' ELSE 'info' END);
  RETURN to_jsonb(v_order);
END;
$$;

CREATE OR REPLACE FUNCTION public.expire_stale_order_reservations(p_limit integer DEFAULT 100)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
  v_count integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 500 THEN
    RAISE EXCEPTION 'Expiry batch limit must be between 1 and 500';
  END IF;

  FOR v_order IN
    SELECT o.id, o.user_id, o.order_number
    FROM public.orders o
    WHERE o.status IN ('Pending', 'Confirmed')
      AND EXISTS (
        SELECT 1 FROM public.order_stock_reservations r
        WHERE r.order_id = o.id AND r.status = 'held' AND r.expires_at <= now()
      )
    ORDER BY o.created_at
    FOR UPDATE OF o SKIP LOCKED
    LIMIT p_limit
  LOOP
    UPDATE public.orders
    SET status = 'Cancelled', cancelled_at = now(),
        cancellation_reason = 'Stock reservation expired', updated_at = now()
    WHERE id = v_order.id;

    PERFORM public.release_order_inventory_and_coupon(
      v_order.id, true, 'Stock released after reservation expiry'
    );

    INSERT INTO public.notifications(user_id, order_id, type, title, message)
    VALUES (v_order.user_id, v_order.id, 'order_cancelled', 'Order expired',
      'Your order #' || v_order.order_number || ' expired because its stock reservation was not confirmed in time.');
    INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
    VALUES ('system', 'order_reservation_expired', 'orders', v_order.id::text,
      jsonb_build_object('status', 'Pending or Confirmed'),
      jsonb_build_object('status', 'Cancelled', 'reason', 'Stock reservation expired'), 'warning');
    v_count := v_count + 1;
  END LOOP;

  -- Reclaim expired retry records in a bounded, concurrency-safe batch.
  WITH stale_keys AS (
    SELECT scope, idempotency_key
    FROM public.commerce_idempotency
    WHERE expires_at <= now()
    ORDER BY expires_at
    FOR UPDATE SKIP LOCKED
    LIMIT p_limit
  )
  DELETE FROM public.commerce_idempotency existing
  USING stale_keys
  WHERE existing.scope = stale_keys.scope
    AND existing.idempotency_key = stale_keys.idempotency_key;

  RETURN v_count;
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. Function privileges and schema refresh
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.commit_order_stock_reservations(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_order_inventory_and_coupon(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.checkout_request_hash(uuid, jsonb, jsonb, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lookup_checkout_order_idempotency(uuid, text, jsonb, jsonb, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_order_with_inventory_idempotent(uuid, jsonb, jsonb, numeric, numeric, uuid, text, numeric, numeric, numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_pos_sale_idempotent(jsonb, text, numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_stale_order_reservations(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_inventory_for_order(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_order_and_restore_inventory(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.transition_order_status(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.lookup_checkout_order_idempotency(uuid, text, jsonb, jsonb, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_order_with_inventory_idempotent(uuid, jsonb, jsonb, numeric, numeric, uuid, text, numeric, numeric, numeric, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_order_with_inventory(uuid, jsonb, jsonb, numeric, numeric, uuid, text, numeric, numeric, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_pos_sale_idempotent(jsonb, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_pos_sale(jsonb, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_inventory_for_order(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_restore_inventory(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.transition_order_status(uuid, uuid, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_stale_order_reservations(integer) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
