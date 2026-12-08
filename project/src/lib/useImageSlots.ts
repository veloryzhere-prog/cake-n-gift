import { useEffect, useId, useState } from 'react';
import { supabase } from '@/lib/supabase';

type SlotMap = Record<string, { image_url: string | null; fallback_url: string | null; alt_text: string | null }>;
type SlotRow = {
  slot_key: string;
  image_url: string | null;
  fallback_url: string | null;
  alt_text: string | null;
};

async function fetchSlots(): Promise<SlotMap> {
  const { data, error } = await supabase
    .from('image_slots')
    .select('slot_key, image_url, fallback_url, alt_text, is_active')
    .eq('is_active', true)
  if (error) throw error;
  const map: SlotMap = {};
  ((data || []) as SlotRow[]).forEach((row) => {
    map[row.slot_key] = {
      image_url: row.image_url,
      fallback_url: row.fallback_url,
      alt_text: row.alt_text,
    };
  });
  return map;
}

export function invalidateImageCache() {
  // Kept as a public invalidation point for media management callers. Image data
  // is fetched per mounted consumer, so no stale process-wide cache survives a save.
}

export function useManagedImage(slotKey: string, defaultUrl?: string) {
  const subscriptionId = useId().replace(/:/g, '');
  const [url, setUrl] = useState<string | null>(null);
  const [alt, setAlt] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchSlots().then((map) => {
      if (!active) return;
      const slot = map[slotKey];
      if (slot) {
        setUrl(slot.image_url || slot.fallback_url || defaultUrl || null);
        setAlt(slot.alt_text || '');
      } else {
        setUrl(defaultUrl || null);
      }
      setLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      console.error('Failed to load managed image slots', error);
      setUrl(defaultUrl || null);
      setLoading(false);
    });
    const channel = supabase
      .channel(`image-slot-${slotKey}-${subscriptionId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'image_slots' }, () => {
        void fetchSlots().then((map) => {
          if (!active) return;
          const slot = map[slotKey];
          setUrl(slot?.image_url || slot?.fallback_url || defaultUrl || null);
          setAlt(slot?.alt_text || '');
        }).catch((error: unknown) => console.error('Failed to refresh managed image slots', error));
      })
      .subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [slotKey, defaultUrl, subscriptionId]);

  return { url, alt, loading };
}
