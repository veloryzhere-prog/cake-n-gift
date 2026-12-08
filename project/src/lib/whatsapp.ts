import { supabase } from '@/lib/supabase';

type WhatsAppInvoice = {
  orderId: string;
  orderNumber: string;
  customerName: string;
  items: { name: string; quantity: number; price: number }[];
  total: number;
  paymentMethod: string;
  address: string;
  status: string;
};

function buildInvoiceText(invoice: WhatsAppInvoice): string {
  const lines = [
    '🛒 *Order Update*',
    `Order: #${invoice.orderNumber}`,
    `Customer: ${invoice.customerName}`,
    '',
    '*Items:*',
    ...invoice.items.map((item) => `• ${item.name} x${item.quantity} — ₹${(item.price * item.quantity).toFixed(2)}`),
    '',
    `*Total:* ₹${invoice.total.toFixed(2)}`,
    `*Payment:* ${invoice.paymentMethod}`,
    `*Address:* ${invoice.address}`,
    `*Status:* ${invoice.status}`,
    '',
    'Thank you for shopping with The Daily Shop!',
  ];
  return lines.join('\n');
}

/**
 * Sends outbound WhatsApp messages through a JWT-protected Supabase Edge Function.
 * Provider URL and bearer token are server-side secrets and must never use VITE_ variables.
 */
export async function sendWhatsAppMessage(to: string, body: string): Promise<boolean> {
  const recipient = to.replace(/\D/g, '');
  const message = body.trim();
  if (recipient.length < 8 || recipient.length > 15 || !message || message.length > 4000) {
    console.warn('WhatsApp message rejected because its recipient or content is invalid.');
    return false;
  }

  try {
    const { data, error } = await supabase.functions.invoke('send-whatsapp', {
      body: { to: recipient, body: message },
    });
    if (error) {
      console.error('WhatsApp message request failed', error.message);
      return false;
    }
    return data?.success === true;
  } catch (error) {
    console.error('WhatsApp message request failed', error);
    return false;
  }
}

export async function sendWhatsAppInvoice(to: string, invoice: WhatsAppInvoice): Promise<boolean> {
  if (!invoice.orderId || !invoice.orderNumber) return false;
  return sendWhatsAppMessage(to, buildInvoiceText(invoice));
}
