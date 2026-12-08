import { motion } from 'framer-motion';
import { ScrollText, AlertCircle } from 'lucide-react';
import { useAuditLog } from '@/lib/useDeveloperCMS';

export default function AuditLog() {
  const { logs, loading } = useAuditLog();

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-700 border-t-green-500" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <ScrollText className="h-5 w-5 text-green-400" /> Audit Logs
        </h1>
        <p className="mt-1 text-sm text-gray-500">Track all developer and admin actions (last 100 entries)</p>
      </div>

      {logs.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-gray-800 bg-gray-900/50 py-16">
          <AlertCircle className="h-8 w-8 text-gray-600" />
          <p className="mt-3 text-sm text-gray-500">No actions logged yet.</p>
          <p className="text-xs text-gray-600">Actions from the developer panel will appear here.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {logs.map((log, i) => (
            <motion.div
              key={log.id}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.02, 0.5) }}
              className="rounded-lg border border-gray-800 bg-gray-900/50 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-green-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-green-400">
                      {log.action}
                    </span>
                    {log.entity && (
                      <span className="text-xs text-gray-500">
                        {log.entity}{log.entity_id ? `: ${log.entity_id}` : ''}
                      </span>
                    )}
                  </div>
                  {log.new_value !== null && log.new_value !== undefined && (
                    <p className="mt-1.5 font-mono text-xs text-gray-400">
                      {typeof log.new_value === 'object'
                        ? JSON.stringify(log.new_value).slice(0, 200)
                        : String(log.new_value).slice(0, 200)}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-[10px] text-gray-500">
                    {new Date(log.created_at).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                  <p className="text-[10px] text-gray-600">{log.actor || 'developer'}</p>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
