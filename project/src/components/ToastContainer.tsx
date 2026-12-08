import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, Info, XCircle } from 'lucide-react';
import { useStore } from '@/store/StoreContext';

export default function ToastContainer() {
  const { toasts } = useStore();
  return (
    <div className="fixed bottom-24 md:bottom-6 right-4 z-[100] flex flex-col gap-2 pointer-events-none">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, x: 60, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 60, scale: 0.9 }}
            className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 shadow-lg ring-1 ring-gray-100 pointer-events-auto"
          >
            {t.type === 'success' && (
              <CheckCircle2 className="h-5 w-5 text-green-600" />
            )}
            {t.type === 'error' && <XCircle className="h-5 w-5 text-red-500" />}
            {t.type === 'info' && <Info className="h-5 w-5 text-gray-500" />}
            <span className="text-sm font-medium text-gray-800">
              {t.message}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
