import { useCallback, useEffect, useState, useRef } from 'react';
import { Link, useSearchParams, useLocation } from 'react-router-dom';
import { Headphones, Phone, Clock, Truck, RefreshCw, Shield, CreditCard, Send, MessageSquare, Loader2, MessageCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import { motion, AnimatePresence } from 'framer-motion';
import { useStoreSettings, useDevSettings } from '@/lib/useStoreConfig';
import { formatPrice } from '@/lib/utils';

type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

type Conversation = {
  id: string;
  customer_id: string;
  order_id: string | null;
  subject: string;
  status: 'open' | 'resolved';
  last_message_at: string;
  created_at: string;
};

type LinkedOrder = { id: string; order_number: string };

export default function Help() {
  const { userId, role, showToast } = useStore();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const cakeBrief = typeof location.state?.cakeBrief === 'string' ? location.state.cakeBrief.slice(0, 2000) : '';
  const [briefReady, setBriefReady] = useState(false);
  const linkedOrderId = searchParams.get('order');
  const { settings: storeSettings } = useStoreSettings();
  const { settings: devSettings } = useDevSettings();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [showNewConversation, setShowNewConversation] = useState(false);
  const [newSubject, setNewSubject] = useState('');
  const [linkedOrder, setLinkedOrder] = useState<LinkedOrder | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (userId && cakeBrief && !briefReady) {
      setNewSubject('Custom cake enquiry');
      setShowNewConversation(true);
      setBriefReady(true);
    }
  }, [userId, cakeBrief, briefReady]);

  const isOperator = role === 'admin' || role === 'manager' || role === 'developer';

  const loadConversations = useCallback(async () => {
    setLoading(true);
    try {
      if (!userId) {
        setConversations([]);
        return;
      }

      let query = supabase.from('support_conversations').select('*').order('last_message_at', { ascending: false });
      if (!isOperator) {
        query = query.eq('customer_id', userId);
      }
      const { data, error } = await query;
      if (error) throw error;
      setConversations(data || []);
    } catch (error) {
      console.error('Failed to load conversations', error);
      showToast(error instanceof Error ? error.message : 'Failed to load support conversations.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isOperator, showToast, userId]);

  const loadMessages = useCallback(async (conversationId: string) => {
    const { data, error } = await supabase
      .from('support_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    setMessages((current) => {
      const next = data || [];
      const unchanged = current.length === next.length
        && current.every((message, index) => message.id === next[index]?.id);
      return unchanged ? current : next;
    });
  }, [showToast]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    let active = true;
    if (!userId || !linkedOrderId || linkedOrderId === 'guest') {
      setLinkedOrder(null);
      return () => { active = false; };
    }

    (async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number')
        .eq('id', linkedOrderId)
        .eq('user_id', userId)
        .maybeSingle();
      if (!active) return;
      if (error || !data) {
        showToast(error?.message || 'We could not find that order in your account.', 'error');
        setLinkedOrder(null);
        return;
      }
      setLinkedOrder(data);
      setNewSubject(`Help with order #${data.order_number}`);
      setShowNewConversation(true);
    })();

    return () => { active = false; };
  }, [linkedOrderId, userId, showToast]);

  const activeConversationId = activeConversation?.id;

  useEffect(() => {
    if (activeConversationId) void loadMessages(activeConversationId);
  }, [activeConversationId, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (!activeConversationId) return undefined;
    const channel = supabase
      .channel(`support-messages-${activeConversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'support_messages',
          filter: `conversation_id=eq.${activeConversationId}`,
        },
        (payload) => {
          const message = payload.new as Message;
          setMessages((current) => current.some((existing) => existing.id === message.id)
            ? current
            : [...current, message]);
        },
      )
      .subscribe();
    const refreshTimer = window.setInterval(() => {
      void loadMessages(activeConversationId);
    }, 10000);
    return () => {
      window.clearInterval(refreshTimer);
      void supabase.removeChannel(channel);
    };
  }, [activeConversationId, loadMessages]);

  const sendMessage = async () => {
    if (!newMessage.trim() || !activeConversation || !userId || sending) return;
    setSending(true);
    try {
      const { data, error } = await supabase
        .from('support_messages')
        .insert({
          conversation_id: activeConversation.id,
          sender_id: userId,
          body: newMessage.trim(),
        })
        .select()
        .single();

      if (error) throw error;
      setMessages((prev) => prev.some((message) => message.id === data.id) ? prev : [...prev, data]);
      setNewMessage('');

      await supabase
        .from('support_conversations')
        .update({ last_message_at: new Date().toISOString() })
        .eq('id', activeConversation.id);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to send message', 'error');
    } finally {
      setSending(false);
    }
  };

  const createConversation = async () => {
    if (!newSubject.trim() || !userId) return;
    const { data, error } = await supabase
      .from('support_conversations')
      .insert({
        customer_id: userId,
        order_id: linkedOrder?.id || null,
        subject: newSubject.trim(),
        status: 'open',
      })
      .select()
      .single();

    if (error || !data) {
      showToast(error?.message || 'Failed to create conversation', 'error');
      return;
    }

    setShowNewConversation(false);
    setNewSubject('');
    setActiveConversation(data);
    if (cakeBrief && newSubject.trim() === 'Custom cake enquiry') setNewMessage(cakeBrief);
    await loadConversations();
  };

  const resolveConversation = async () => {
    if (!activeConversation) return;
    await supabase.from('support_conversations').update({ status: 'resolved' }).eq('id', activeConversation.id);
    setActiveConversation((prev) => prev ? { ...prev, status: 'resolved' } : null);
    await loadConversations();
    showToast('Conversation resolved');
  };

  const openConversation = (conversation: Conversation) => {
    setActiveConversation(conversation);
  };

  const radius = Number(storeSettings?.delivery_radius_km ?? 3);
  const hours = storeSettings?.opening_hours ?? 'Contact store for hours';
  const phone = storeSettings?.phone ?? '+91 82521 98090';
  const whatsapp = storeSettings?.whatsapp ?? '';
  const minimumOrderValue = Number(devSettings.min_order_value ?? 0);
  const deliveryFee = Number(devSettings.delivery_fee ?? 0);
  const freeDeliveryThreshold = Number(devSettings.free_delivery_threshold ?? 199);
  const codEnabled = devSettings.cod_enabled !== 'false';
  const faqs = [
    { q: 'Where do you deliver?', a: `Delivery is limited to approximately ${Number.isFinite(radius) ? radius : 3} km from the configured store location. Checkout checks your pinned location before accepting the order.` },
    { q: 'What are the store hours?', a: `The current store hours are ${hours}. Order availability may also depend on whether the store is accepting orders.` },
    { q: 'How long will delivery take?', a: 'Delivery time can vary with order volume, traffic, weather, product availability, and address accuracy. We do not promise an exact delivery time; check your order status for progress.' },
    { q: 'What is the delivery fee?', a: freeDeliveryThreshold > 0 ? `${formatPrice(deliveryFee)} applies below the current ${formatPrice(freeDeliveryThreshold)} free-delivery threshold. Checkout displays the final fee before you confirm.` : 'Current settings waive delivery fees for all item subtotals. Check checkout for the final amount.' },
    { q: 'Is there a minimum order?', a: minimumOrderValue > 0 ? `The current configured minimum order value is ${formatPrice(minimumOrderValue)}.` : 'No minimum order value is currently configured. Checkout will show any current requirement.' },
    { q: 'Which payment methods are available?', a: codEnabled ? 'Cash on Delivery is the only payment method currently supported by checkout. UPI and card payments are not enabled.' : 'Cash on Delivery is currently disabled. Check checkout for current order availability; UPI and card payments are not enabled.' },
    { q: 'Can I cancel an order?', a: 'Cancellation is available from My Orders only while the order is in an eligible pre-dispatch status. It is not available after the order is out for delivery.' },
    { q: 'What if an item is unavailable or has an issue?', a: 'Availability and price are checked again when you place the order. For an incorrect, damaged, or expired item, contact the store with your order number and details; see the Refund & Return Policy for eligibility.' },
    { q: 'How do I make delivery easier?', a: 'Enter the complete address and postal code, capture the map location at checkout, add a nearby landmark, and keep the order phone number reachable.' },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Help Center</h1>

      {!userId ? (
        <div className="rounded-2xl bg-white p-8 ring-1 ring-gray-100 shadow-sm">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-50">
              <MessageSquare className="h-5 w-5 text-green-600" />
            </div>
            <div>
              <h2 className="font-bold text-gray-900">Customer Support</h2>
              <p className="text-sm text-gray-500">Login to chat with our support team</p>
              <Link
                to="/login"
                state={{ from: `/help${searchParams.toString() ? `?${searchParams.toString()}` : ''}` }}
                className="mt-2 inline-flex text-sm font-semibold text-green-700 hover:text-green-800"
              >
                Sign in to get order-specific help
              </Link>
            </div>
          </div>

          {/* Quick links */}
          <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { icon: Truck, label: 'Delivery Info' },
              { icon: RefreshCw, label: 'Returns' },
              { icon: Shield, label: 'Privacy' },
              { icon: CreditCard, label: 'Payments' },
            ].map((c) => (
              <div key={c.label} className="flex flex-col items-center gap-2 rounded-2xl bg-gray-50 p-4 ring-1 ring-gray-100">
                <c.icon className="h-6 w-6 text-green-600" />
                <span className="text-xs font-medium text-gray-700">{c.label}</span>
              </div>
            ))}
          </div>

          {/* FAQs */}
          <div className="rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm">
            <h2 className="mb-4 font-bold text-gray-900 flex items-center gap-2">
              <Headphones className="h-5 w-5 text-green-600" /> Frequently Asked Questions
            </h2>
            <div className="space-y-4">
              {faqs.map((f, i) => (
                <div key={i} className="border-b border-gray-50 pb-4 last:border-0">
                  <h3 className="font-semibold text-gray-900 text-sm">{f.q}</h3>
                  <p className="mt-1 text-sm text-gray-600">{f.a}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Contact */}
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <a href={`tel:${phone.replace(/\s/g, '')}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-gray-100 shadow-sm hover:shadow-md transition">
              <Phone className="h-5 w-5 text-green-600" />
              <div>
                <div className="text-sm font-semibold text-gray-900">Call Us</div>
                <div className="text-xs text-gray-500">{phone}</div>
              </div>
            </a>
            <div className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-gray-100 shadow-sm">
              <Clock className="h-5 w-5 text-green-600" />
              <div>
                <div className="text-sm font-semibold text-gray-900">Store Hours</div>
                <div className="text-xs text-gray-500">{hours}</div>
              </div>
            </div>
            {whatsapp && <a href={`https://wa.me/${whatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-gray-100 shadow-sm hover:shadow-md transition">
              <MessageCircle className="h-5 w-5 text-green-600" />
              <div>
                <div className="text-sm font-semibold text-gray-900">WhatsApp</div>
                <div className="text-xs text-gray-500">{whatsapp}</div>
              </div>
            </a>}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {/* Conversations list */}
          <div className="md:col-span-1 rounded-2xl bg-white ring-1 ring-gray-100 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-gray-100">
              <h2 className="font-bold text-gray-900">Conversations</h2>
              <button
                onClick={() => setShowNewConversation(true)}
                className="rounded-lg bg-brand-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-800"
              >
                New Chat
              </button>
            </div>

            {loading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-gray-100" />
                ))}
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-6 text-center">
                <MessageSquare className="mx-auto h-8 w-8 text-gray-300" />
                <p className="mt-2 text-sm text-gray-500">No conversations yet</p>
                <button
                  onClick={() => setShowNewConversation(true)}
                  className="mt-3 text-sm font-semibold text-green-600 hover:text-green-700"
                >
                  Start a conversation
                </button>
              </div>
            ) : (
              <div className="divide-y divide-gray-50">
                {conversations.map((conv) => (
                  <button
                    key={conv.id}
                    onClick={() => openConversation(conv)}
                    className={`w-full p-3 text-left hover:bg-gray-50 transition ${
                      activeConversation?.id === conv.id ? 'bg-green-50' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-gray-900 line-clamp-1">{conv.subject}</span>
                      <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                        conv.status === 'open' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {conv.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {new Date(conv.last_message_at).toLocaleDateString('en-IN')}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Chat area */}
          <div className="md:col-span-2 rounded-2xl bg-white ring-1 ring-gray-100 shadow-sm flex flex-col min-h-[500px]">
            {activeConversation ? (
              <>
                <div className="flex items-center justify-between p-4 border-b border-gray-100">
                  <div>
                    <h3 className="font-bold text-gray-900">{activeConversation.subject}</h3>
                    <p className="text-xs text-gray-500">
                      {activeConversation.status === 'open' ? 'Active conversation' : 'Resolved'}
                    </p>
                  </div>
                  {isOperator && activeConversation.status === 'open' && (
                    <button
                      onClick={resolveConversation}
                      className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-200"
                    >
                      Resolve
                    </button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {messages.map((msg) => {
                    const isMe = msg.sender_id === userId;
                    return (
                      <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${
                          isMe
                            ? 'bg-brand-green text-white rounded-br-sm'
                            : 'bg-gray-100 text-gray-900 rounded-bl-sm'
                        }`}>
                          {msg.body}
                          <div className={`mt-1 text-[10px] ${isMe ? 'text-green-100' : 'text-gray-400'}`}>
                            {new Date(msg.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>

                {activeConversation.status === 'open' && (
                  <div className="p-4 border-t border-gray-100">
                    <div className="flex gap-2">
                      <input
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), sendMessage())}
                        placeholder="Type your message..."
                        className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:border-green-500"
                      />
                      <button
                        onClick={sendMessage}
                        disabled={sending || !newMessage.trim()}
                        className="rounded-xl bg-brand-green px-4 py-2.5 text-white hover:bg-orange-800 disabled:opacity-50"
                      >
                        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-center p-6">
                <div>
                  <MessageSquare className="mx-auto h-12 w-12 text-gray-300" />
                  <p className="mt-3 text-sm text-gray-500">Select a conversation or start a new chat</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* New conversation modal */}
      <AnimatePresence>
        {showNewConversation && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            onClick={() => setShowNewConversation(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="mb-4 text-lg font-bold text-gray-900">New Conversation</h3>
              {linkedOrder && <p className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-xs font-medium text-green-800">This support request is linked to order #{linkedOrder.order_number}.</p>}
              <input
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="What do you need help with?"
                className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-green-500"
              />
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => setShowNewConversation(false)}
                  className="flex-1 rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-700"
                >
                  Cancel
                </button>
                <button
                  onClick={createConversation}
                  disabled={!newSubject.trim()}
                  className="flex-1 rounded-xl bg-brand-green py-2.5 text-sm font-semibold text-white hover:bg-orange-800 disabled:opacity-50"
                >
                  Start Chat
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
