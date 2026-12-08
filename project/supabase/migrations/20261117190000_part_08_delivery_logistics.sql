BEGIN;

-- Part 08: delivery zones, shipment lifecycle, customer tracking, proof and exceptions.
-- Additive only. Existing order and delivery-partner workflows remain compatible.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS estimated_delivery_at timestamptz;

CREATE TABLE IF NOT EXISTS public.delivery_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_code text NOT NULL UNIQUE CHECK (zone_code ~ '^[A-Z0-9_-]{2,24}$'),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 100),
  postal_codes text[] NOT NULL CHECK (cardinality(postal_codes) BETWEEN 1 AND 1000 AND array_to_string(postal_codes, ',') ~ '^[0-9]{5,10}(,[0-9]{5,10})*$'),
  delivery_fee numeric(12,2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  minimum_order_value numeric(12,2) NOT NULL DEFAULT 0 CHECK (minimum_order_value >= 0),
  free_delivery_threshold numeric(12,2) CHECK (free_delivery_threshold IS NULL OR free_delivery_threshold >= 0),
  estimated_min_days smallint NOT NULL DEFAULT 1 CHECK (estimated_min_days BETWEEN 0 AND 60),
  estimated_max_days smallint NOT NULL DEFAULT 3 CHECK (estimated_max_days BETWEEN estimated_min_days AND 90),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS delivery_zones_active_idx ON public.delivery_zones(is_active) WHERE is_active;
CREATE INDEX IF NOT EXISTS delivery_zones_postal_codes_gin ON public.delivery_zones USING gin(postal_codes);

CREATE TABLE IF NOT EXISTS public.delivery_shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  zone_id uuid REFERENCES public.delivery_zones(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'label_created' CHECK (status IN ('label_created','pickup_scheduled','picked_up','in_transit','out_for_delivery','delivered','delivery_failed','return_to_sender','cancelled')),
  carrier text CHECK (carrier IS NULL OR length(trim(carrier)) <= 100),
  tracking_number text CHECK (tracking_number IS NULL OR length(trim(tracking_number)) <= 160),
  tracking_url text CHECK (tracking_url IS NULL OR tracking_url ~ '^https://[^[:space:]]+$'),
  carrier_reference text CHECK (carrier_reference IS NULL OR length(carrier_reference) <= 180),
  estimated_delivery_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS delivery_shipments_status_updated_idx ON public.delivery_shipments(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS delivery_shipments_tracking_idx ON public.delivery_shipments(tracking_number) WHERE tracking_number IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.delivery_tracking_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid REFERENCES public.delivery_shipments(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  event_code text NOT NULL CHECK (event_code ~ '^[a-z0-9_]{2,48}$'),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 120),
  description text CHECK (description IS NULL OR length(description) <= 1000),
  location text CHECK (location IS NULL OR length(location) <= 180),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','carrier','driver','system','order_status')),
  is_customer_visible boolean NOT NULL DEFAULT true,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS delivery_tracking_events_order_idx ON public.delivery_tracking_events(order_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS delivery_tracking_events_shipment_idx ON public.delivery_tracking_events(shipment_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS public.delivery_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid NOT NULL REFERENCES public.delivery_shipments(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  verification_method text NOT NULL CHECK (verification_method IN ('recipient_confirmation','signature','photo','otp_verified','other')),
  recipient_name text CHECK (recipient_name IS NULL OR length(trim(recipient_name)) <= 120),
  note text CHECK (note IS NULL OR length(note) <= 1000),
  storage_object_path text CHECK (storage_object_path IS NULL OR (length(storage_object_path) <= 512 AND storage_object_path !~ '^https?://')),
  delivered_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id)
);
CREATE INDEX IF NOT EXISTS delivery_proofs_recorded_idx ON public.delivery_proofs(recorded_by, delivered_at DESC);

CREATE TABLE IF NOT EXISTS public.delivery_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id uuid REFERENCES public.delivery_shipments(id) ON DELETE SET NULL,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  exception_code text NOT NULL CHECK (exception_code IN ('customer_unavailable','address_issue','weather_delay','vehicle_issue','damaged_package','lost_package','carrier_delay','other')),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 5 AND 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','investigating','resolved','waived')),
  resolution_note text CHECK (resolution_note IS NULL OR length(resolution_note) <= 1000),
  reported_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS delivery_exceptions_open_idx ON public.delivery_exceptions(status, created_at DESC) WHERE status IN ('open','investigating');
CREATE INDEX IF NOT EXISTS delivery_exceptions_order_idx ON public.delivery_exceptions(order_id, created_at DESC);

-- Enable realtime for the customer tracking timeline and operations queues.
DO $$
DECLARE v_table text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY['delivery_shipments','delivery_tracking_events','delivery_exceptions'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION %I ADD TABLE public.%I', 'supabase_realtime', v_table);
      END IF;
    END LOOP;
  END IF;
END;
$$;

ALTER TABLE public.delivery_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_tracking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_exceptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS delivery_zones_public_read ON public.delivery_zones;
CREATE POLICY delivery_zones_public_read ON public.delivery_zones FOR SELECT TO anon, authenticated USING (is_active);
DROP POLICY IF EXISTS delivery_zones_staff_manage ON public.delivery_zones;
CREATE POLICY delivery_zones_staff_manage ON public.delivery_zones FOR ALL TO authenticated
  USING (public.has_permission('fulfilment.manage')) WITH CHECK (public.has_permission('fulfilment.manage'));

DROP POLICY IF EXISTS delivery_shipments_scoped_read ON public.delivery_shipments;
CREATE POLICY delivery_shipments_scoped_read ON public.delivery_shipments FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.orders o WHERE o.id = delivery_shipments.order_id AND o.user_id = auth.uid())
  OR public.has_any_permission(ARRAY['fulfilment.read','fulfilment.manage'])
  OR (public.has_permission('delivery.read_assigned') AND EXISTS (
    SELECT 1 FROM public.orders o WHERE o.id = delivery_shipments.order_id AND o.delivery_boy_id = auth.uid()
  ))
);

DROP POLICY IF EXISTS delivery_tracking_events_scoped_read ON public.delivery_tracking_events;
CREATE POLICY delivery_tracking_events_scoped_read ON public.delivery_tracking_events FOR SELECT TO authenticated USING (
  (is_customer_visible AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = delivery_tracking_events.order_id AND o.user_id = auth.uid()))
  OR public.has_any_permission(ARRAY['fulfilment.read','fulfilment.manage'])
  OR (public.has_permission('delivery.read_assigned') AND EXISTS (
    SELECT 1 FROM public.orders o WHERE o.id = delivery_tracking_events.order_id AND o.delivery_boy_id = auth.uid()
  ))
);

DROP POLICY IF EXISTS delivery_proofs_staff_read ON public.delivery_proofs;
CREATE POLICY delivery_proofs_staff_read ON public.delivery_proofs FOR SELECT TO authenticated USING (
  public.has_any_permission(ARRAY['fulfilment.read','fulfilment.manage'])
  OR (public.has_permission('delivery.read_assigned') AND EXISTS (
    SELECT 1 FROM public.orders o WHERE o.id = delivery_proofs.order_id AND o.delivery_boy_id = auth.uid()
  ))
);

DROP POLICY IF EXISTS delivery_exceptions_staff_read ON public.delivery_exceptions;
CREATE POLICY delivery_exceptions_staff_read ON public.delivery_exceptions FOR SELECT TO authenticated USING (
  public.has_any_permission(ARRAY['fulfilment.read','fulfilment.manage'])
  OR (public.has_permission('delivery.read_assigned') AND EXISTS (
    SELECT 1 FROM public.orders o WHERE o.id = delivery_exceptions.order_id AND o.delivery_boy_id = auth.uid()
  ))
);

REVOKE ALL ON public.delivery_shipments, public.delivery_tracking_events, public.delivery_proofs, public.delivery_exceptions FROM anon, authenticated;
GRANT SELECT ON public.delivery_shipments, public.delivery_tracking_events, public.delivery_proofs, public.delivery_exceptions TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.delivery_zones FROM anon, authenticated;
GRANT SELECT ON public.delivery_zones TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.delivery_zones TO authenticated;

CREATE OR REPLACE FUNCTION public.delivery_quote_for_postcode(p_postal_code text, p_subtotal numeric DEFAULT 0)
RETURNS TABLE(serviceable boolean, zone_id uuid, zone_name text, delivery_fee numeric, minimum_order_value numeric, free_delivery_threshold numeric, estimated_min_days smallint, estimated_max_days smallint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT true, z.id, z.name,
    CASE WHEN z.free_delivery_threshold IS NOT NULL AND greatest(coalesce(p_subtotal,0),0) >= z.free_delivery_threshold THEN 0 ELSE z.delivery_fee END,
    z.minimum_order_value, z.free_delivery_threshold, z.estimated_min_days, z.estimated_max_days
  FROM public.delivery_zones z
  WHERE z.is_active AND upper(trim(p_postal_code)) = ANY(z.postal_codes)
  ORDER BY z.delivery_fee ASC, z.estimated_max_days ASC LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.delivery_create_shipment(
  p_order_id uuid, p_carrier text DEFAULT NULL, p_tracking_number text DEFAULT NULL,
  p_tracking_url text DEFAULT NULL, p_estimated_delivery_at timestamptz DEFAULT NULL, p_zone_id uuid DEFAULT NULL
) RETURNS public.delivery_shipments
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_order public.orders%ROWTYPE; v_shipment public.delivery_shipments%ROWTYPE; v_zone_id uuid; v_now timestamptz := now();
BEGIN
  IF auth.role() <> 'service_role' AND (auth.uid() IS NULL OR NOT public.has_permission('fulfilment.manage')) THEN
    RAISE EXCEPTION 'Fulfilment manage permission is required' USING ERRCODE='42501';
  END IF;
  IF p_order_id IS NULL THEN RAISE EXCEPTION 'Order is required' USING ERRCODE='22023'; END IF;
  IF p_carrier IS NOT NULL AND length(trim(p_carrier)) > 100 THEN RAISE EXCEPTION 'Carrier name is too long' USING ERRCODE='22023'; END IF;
  IF p_tracking_number IS NOT NULL AND length(trim(p_tracking_number)) > 160 THEN RAISE EXCEPTION 'Tracking number is too long' USING ERRCODE='22023'; END IF;
  IF p_tracking_url IS NOT NULL AND p_tracking_url !~ '^https://[^[:space:]]+$' THEN RAISE EXCEPTION 'Tracking URL must use HTTPS' USING ERRCODE='22023'; END IF;
  IF p_estimated_delivery_at IS NOT NULL AND (p_estimated_delivery_at < v_now OR p_estimated_delivery_at > v_now + interval '180 days') THEN
    RAISE EXCEPTION 'Estimated delivery must be within the next 180 days' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found' USING ERRCODE='P0002'; END IF;
  IF v_order.status NOT IN ('Ready for Delivery','Out for Delivery','Shipped') THEN
    RAISE EXCEPTION 'Order must be ready for delivery before a shipment can be created' USING ERRCODE='22023';
  END IF;
  IF p_zone_id IS NOT NULL THEN
    v_zone_id := p_zone_id;
  ELSE
    SELECT z.id INTO v_zone_id FROM public.delivery_zones z
    WHERE z.is_active AND (v_order.address->>'pincode') = ANY(z.postal_codes)
    ORDER BY z.delivery_fee ASC, z.estimated_max_days ASC LIMIT 1;
  END IF;
  SELECT * INTO v_shipment FROM public.delivery_shipments WHERE order_id=p_order_id FOR UPDATE;
  IF FOUND AND v_shipment.status NOT IN ('label_created','pickup_scheduled') THEN
    RAISE EXCEPTION 'Shipment has already progressed and cannot be replaced' USING ERRCODE='55000';
  END IF;
  IF FOUND THEN
    UPDATE public.delivery_shipments SET carrier=NULLIF(trim(p_carrier),''), tracking_number=NULLIF(trim(p_tracking_number),''),
      tracking_url=NULLIF(trim(p_tracking_url),''), estimated_delivery_at=p_estimated_delivery_at,
      zone_id=coalesce(v_zone_id,zone_id), updated_by=auth.uid(), updated_at=v_now
    WHERE id=v_shipment.id RETURNING * INTO v_shipment;
  ELSE
    INSERT INTO public.delivery_shipments(order_id,zone_id,carrier,tracking_number,tracking_url,estimated_delivery_at,created_by,updated_by)
    VALUES(p_order_id,v_zone_id,NULLIF(trim(p_carrier),''),NULLIF(trim(p_tracking_number),''),NULLIF(trim(p_tracking_url),''),p_estimated_delivery_at,auth.uid(),auth.uid())
    RETURNING * INTO v_shipment;
  END IF;
  UPDATE public.orders SET courier=coalesce(NULLIF(trim(p_carrier),''),courier), tracking_number=coalesce(NULLIF(trim(p_tracking_number),''),tracking_number),
    tracking_url=coalesce(NULLIF(trim(p_tracking_url),''),tracking_url), estimated_delivery_at=p_estimated_delivery_at, updated_at=v_now
  WHERE id=p_order_id;
  INSERT INTO public.delivery_tracking_events(shipment_id,order_id,event_code,title,description,source,is_customer_visible,created_by)
  VALUES(v_shipment.id,p_order_id,'shipment_label_created','Shipment details added','The delivery team has prepared shipment tracking details.','system',true,auth.uid());
  RETURN v_shipment;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_append_tracking_event(
  p_order_id uuid, p_event_code text, p_title text, p_description text DEFAULT NULL,
  p_location text DEFAULT NULL, p_is_customer_visible boolean DEFAULT true, p_source text DEFAULT 'manual'
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_shipment_id uuid; v_event_id uuid;
BEGIN
  IF auth.role() <> 'service_role' AND NOT (
    public.has_permission('fulfilment.manage') OR
    (public.has_permission('delivery.update_assigned') AND public.has_permission('delivery.read_assigned') AND EXISTS (
      SELECT 1 FROM public.orders o WHERE o.id=p_order_id AND o.delivery_boy_id=auth.uid()
    ))
  ) THEN RAISE EXCEPTION 'Not authorized to add tracking events' USING ERRCODE='42501'; END IF;
  IF p_event_code !~ '^[a-z0-9_]{2,48}$' OR length(trim(p_title)) NOT BETWEEN 2 AND 120
    OR coalesce(length(p_description),0)>1000 OR coalesce(length(p_location),0)>180
    OR p_source NOT IN ('manual','carrier','driver','system','order_status') THEN
    RAISE EXCEPTION 'Invalid tracking event details' USING ERRCODE='22023';
  END IF;
  SELECT id INTO v_shipment_id FROM public.delivery_shipments WHERE order_id=p_order_id;
  INSERT INTO public.delivery_tracking_events(shipment_id,order_id,event_code,title,description,location,source,is_customer_visible,created_by)
  VALUES(v_shipment_id,p_order_id,p_event_code,p_title,p_description,p_location,p_source,coalesce(p_is_customer_visible,true),auth.uid())
  RETURNING id INTO v_event_id;
  RETURN v_event_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_report_exception(
  p_order_id uuid, p_exception_code text, p_description text
) RETURNS public.delivery_exceptions
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_order public.orders%ROWTYPE; v_row public.delivery_exceptions%ROWTYPE; v_shipment_id uuid;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found' USING ERRCODE='P0002'; END IF;
  IF auth.role() <> 'service_role' AND NOT (public.has_permission('fulfilment.manage') OR
      (public.has_permission('delivery.update_assigned') AND v_order.delivery_boy_id=auth.uid())) THEN
    RAISE EXCEPTION 'Not authorized to report this delivery exception' USING ERRCODE='42501';
  END IF;
  IF p_exception_code NOT IN ('customer_unavailable','address_issue','weather_delay','vehicle_issue','damaged_package','lost_package','carrier_delay','other')
    OR length(trim(p_description)) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'Invalid exception details' USING ERRCODE='22023'; END IF;
  SELECT id INTO v_shipment_id FROM public.delivery_shipments WHERE order_id=p_order_id;
  INSERT INTO public.delivery_exceptions(shipment_id,order_id,exception_code,description,reported_by)
  VALUES(v_shipment_id,p_order_id,p_exception_code,trim(p_description),auth.uid()) RETURNING * INTO v_row;
  INSERT INTO public.delivery_tracking_events(shipment_id,order_id,event_code,title,description,source,is_customer_visible,created_by)
  VALUES(v_shipment_id,p_order_id,'delivery_exception_reported','Delivery update','The delivery team has reported an issue and is reviewing the next steps.','driver',true,auth.uid());
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_resolve_exception(p_exception_id uuid,p_status text,p_resolution_note text)
RETURNS public.delivery_exceptions
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_row public.delivery_exceptions%ROWTYPE;
BEGIN
  IF auth.role() <> 'service_role' AND (auth.uid() IS NULL OR NOT public.has_permission('fulfilment.manage')) THEN
    RAISE EXCEPTION 'Fulfilment manage permission is required' USING ERRCODE='42501';
  END IF;
  IF p_status NOT IN ('investigating','resolved','waived') OR coalesce(length(p_resolution_note),0)>1000 THEN
    RAISE EXCEPTION 'Invalid exception resolution' USING ERRCODE='22023';
  END IF;
  UPDATE public.delivery_exceptions SET status=p_status,resolution_note=NULLIF(trim(p_resolution_note),''),
    resolved_by=CASE WHEN p_status IN ('resolved','waived') THEN auth.uid() ELSE NULL END,
    resolved_at=CASE WHEN p_status IN ('resolved','waived') THEN now() ELSE NULL END,updated_at=now()
  WHERE id=p_exception_id RETURNING * INTO v_row;
  IF NOT FOUND THEN RAISE EXCEPTION 'Delivery exception not found' USING ERRCODE='P0002'; END IF;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_record_proof_of_delivery(
  p_order_id uuid,p_verification_method text,p_recipient_name text DEFAULT NULL,
  p_note text DEFAULT NULL,p_storage_object_path text DEFAULT NULL
) RETURNS public.delivery_proofs
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_order public.orders%ROWTYPE; v_shipment public.delivery_shipments%ROWTYPE; v_proof public.delivery_proofs%ROWTYPE;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found' USING ERRCODE='P0002'; END IF;
  IF auth.role() <> 'service_role' AND NOT (public.has_permission('fulfilment.manage') OR
      (public.has_permission('delivery.update_assigned') AND v_order.delivery_boy_id=auth.uid())) THEN
    RAISE EXCEPTION 'Not authorized to confirm this delivery' USING ERRCODE='42501';
  END IF;
  IF v_order.status <> 'Out for Delivery' THEN RAISE EXCEPTION 'Only an order out for delivery can be marked delivered' USING ERRCODE='55000'; END IF;
  IF p_verification_method NOT IN ('recipient_confirmation','signature','photo','otp_verified','other')
    OR coalesce(length(trim(p_recipient_name)),0)>120 OR coalesce(length(p_note),0)>1000
    OR (p_storage_object_path IS NOT NULL AND (length(p_storage_object_path)>512 OR p_storage_object_path ~ '^https?://')) THEN
    RAISE EXCEPTION 'Invalid proof-of-delivery details' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_shipment FROM public.delivery_shipments WHERE order_id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.delivery_shipments(order_id,status,created_by,updated_by,shipped_at)
    VALUES(p_order_id,'out_for_delivery',auth.uid(),auth.uid(),coalesce(v_order.shipped_at,now())) RETURNING * INTO v_shipment;
  END IF;
  INSERT INTO public.delivery_proofs(shipment_id,order_id,verification_method,recipient_name,note,storage_object_path,recorded_by)
  VALUES(v_shipment.id,p_order_id,p_verification_method,NULLIF(trim(p_recipient_name),''),NULLIF(trim(p_note),''),p_storage_object_path,auth.uid())
  RETURNING * INTO v_proof;
  UPDATE public.delivery_shipments SET status='delivered',delivered_at=now(),updated_by=auth.uid(),updated_at=now() WHERE id=v_shipment.id;
  UPDATE public.orders SET status='Delivered',delivery_status='DELIVERED',delivered_at=now(),updated_at=now() WHERE id=p_order_id;
  INSERT INTO public.delivery_tracking_events(shipment_id,order_id,event_code,title,description,source,is_customer_visible,created_by)
  VALUES(v_shipment.id,p_order_id,'delivered','Delivered',coalesce(NULLIF(trim(p_note),''),'Your order has been delivered.'),'driver',true,auth.uid());
  INSERT INTO public.audit_log(actor,action,entity,entity_id,previous_value,new_value,severity)
  VALUES(auth.uid()::text,'delivery_proof_recorded','orders',p_order_id::text,jsonb_build_object('status',v_order.status),
    jsonb_build_object('status','Delivered','verification_method',p_verification_method,'proof_id',v_proof.id),'info');
  RETURN v_proof;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_quote_for_postcode(text,numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delivery_create_shipment(uuid,text,text,text,timestamptz,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delivery_append_tracking_event(uuid,text,text,text,text,boolean,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delivery_report_exception(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delivery_resolve_exception(uuid,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delivery_record_proof_of_delivery(uuid,text,text,text,text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.delivery_quote_for_postcode(text,numeric) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_create_shipment(uuid,text,text,text,timestamptz,uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delivery_append_tracking_event(uuid,text,text,text,text,boolean,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delivery_report_exception(uuid,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delivery_resolve_exception(uuid,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delivery_record_proof_of_delivery(uuid,text,text,text,text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
