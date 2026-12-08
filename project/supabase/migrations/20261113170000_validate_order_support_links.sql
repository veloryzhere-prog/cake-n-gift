DROP POLICY IF EXISTS "customer_create_conversations" ON public.support_conversations;

CREATE POLICY "customer_create_conversations"
  ON public.support_conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND (
      order_id IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.orders AS customer_order
        WHERE customer_order.id = support_conversations.order_id
          AND customer_order.user_id = auth.uid()
      )
    )
  );
