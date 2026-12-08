BEGIN;

-- Part 07: payment-provider orchestration and refund governance. Additive only.
CREATE TABLE IF NOT EXISTS public.payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('razorpay')),
  provider_order_id text UNIQUE,
  provider_payment_id text UNIQUE,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','authorized','captured','failed','expired')),
  idempotency_key text NOT NULL UNIQUE,
  failure_code text,
  failure_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  captured_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_order_created ON public.payment_attempts(order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.payment_provider_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('razorpay')),
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz,
  processing_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS public.refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 5 AND 1000),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected','processed')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  provider_refund_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_refund_requests_status_created ON public.refund_requests(status, created_at DESC);

ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_provider_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_attempt_customer_read ON public.payment_attempts;
CREATE POLICY payment_attempt_customer_read ON public.payment_attempts FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.has_permission('payments.manage'));
DROP POLICY IF EXISTS refund_request_customer_read ON public.refund_requests;
CREATE POLICY refund_request_customer_read ON public.refund_requests FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.has_permission('refunds.manage'));
DROP POLICY IF EXISTS refund_request_customer_insert ON public.refund_requests;
CREATE POLICY refund_request_customer_insert ON public.refund_requests FOR INSERT TO authenticated
  WITH CHECK (customer_id = auth.uid());
REVOKE ALL ON public.payment_attempts, public.payment_provider_events, public.refund_requests FROM anon, authenticated;
GRANT SELECT ON public.payment_attempts, public.refund_requests TO authenticated;
GRANT INSERT ON public.refund_requests TO authenticated;
GRANT ALL ON public.payment_attempts, public.payment_provider_events, public.refund_requests TO service_role;

CREATE OR REPLACE FUNCTION public.request_order_refund(p_order_id uuid, p_amount numeric, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_order public.orders%ROWTYPE; v_paid numeric(12,2); v_pending numeric(12,2); v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_order FROM public.orders WHERE id=p_order_id AND user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF v_order.payment_status NOT IN ('Paid','Partially Paid','Refunded') THEN RAISE EXCEPTION 'Only paid orders can be refunded'; END IF;
  SELECT COALESCE(sum(amount),0) INTO v_paid FROM public.payment_transactions
    WHERE order_id=p_order_id AND status='succeeded' AND method <> 'Refund';
  SELECT COALESCE(sum(amount),0) INTO v_pending FROM public.refund_requests
    WHERE order_id=p_order_id AND status IN ('requested','approved','processed');
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > v_paid-v_pending THEN RAISE EXCEPTION 'Refund amount exceeds refundable balance'; END IF;
  IF p_reason IS NULL OR length(trim(p_reason)) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'Refund reason must be 5 to 1000 characters'; END IF;
  INSERT INTO public.refund_requests(order_id,customer_id,amount,reason)
    VALUES(p_order_id,auth.uid(),p_amount,trim(p_reason)) RETURNING id INTO v_id;
  RETURN v_id;
END; $$;

CREATE OR REPLACE FUNCTION public.settle_razorpay_payment(
  p_attempt_id uuid, p_provider_payment_id text, p_amount_paise bigint, p_event_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_attempt public.payment_attempts%ROWTYPE; v_order public.orders%ROWTYPE; v_event uuid;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Service role required'; END IF;
  IF p_provider_payment_id IS NULL OR p_provider_payment_id='' OR p_event_id IS NULL OR p_event_id='' THEN RAISE EXCEPTION 'Payment reference is required'; END IF;
  INSERT INTO public.payment_provider_events(provider,provider_event_id,event_type,payload,processed_at)
    VALUES('razorpay',p_event_id,'payment.captured',jsonb_build_object('attempt_id',p_attempt_id,'payment_id',p_provider_payment_id,'amount_paise',p_amount_paise),now())
    ON CONFLICT(provider,provider_event_id) DO NOTHING RETURNING id INTO v_event;
  IF v_event IS NULL THEN RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;
  SELECT * INTO v_attempt FROM public.payment_attempts WHERE id=p_attempt_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment attempt not found'; END IF;
  IF v_attempt.amount_paise <> p_amount_paise THEN RAISE EXCEPTION 'Captured amount does not match order amount'; END IF;
  IF v_attempt.status='captured' THEN RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;
  SELECT * INTO v_order FROM public.orders WHERE id=v_attempt.order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  UPDATE public.payment_attempts SET status='captured',provider_payment_id=p_provider_payment_id,captured_at=now(),updated_at=now() WHERE id=v_attempt.id;
  INSERT INTO public.payment_transactions(order_id,method,status,amount,provider_reference,idempotency_key,notes)
    VALUES(v_attempt.order_id,'Razorpay','succeeded',v_attempt.amount_paise::numeric/100,p_provider_payment_id,'razorpay:'||p_provider_payment_id,'Verified Razorpay capture')
    ON CONFLICT(idempotency_key) DO NOTHING;
  UPDATE public.orders SET payment_method='Razorpay',payment_status='Paid',updated_at=now() WHERE id=v_attempt.order_id;
  UPDATE public.payment_provider_events SET processed_at=now() WHERE id=v_event;
  RETURN jsonb_build_object('ok',true,'order_id',v_attempt.order_id,'payment_attempt_id',v_attempt.id);
END; $$;

REVOKE ALL ON FUNCTION public.request_order_refund(uuid,numeric,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_order_refund(uuid,numeric,text) TO authenticated;
REVOKE ALL ON FUNCTION public.settle_razorpay_payment(uuid,text,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_razorpay_payment(uuid,text,bigint,text) TO service_role;

COMMIT;
