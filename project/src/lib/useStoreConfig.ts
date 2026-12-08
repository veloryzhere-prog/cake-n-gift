import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { StoreSettings, LegalPage, DeveloperLinks } from '@/lib/types';

export function useStoreSettings() {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const { data } = await supabase.from('store_settings').select('*').eq('id', 1).maybeSingle();
    setSettings(data as StoreSettings | null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    const channel = supabase.channel('store-settings').on('postgres_changes', { event: '*', schema: 'public', table: 'store_settings', filter: 'id=eq.1' }, () => void refresh()).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [refresh]);

  return { settings, loading, refresh };
}

export function useLegalPage(id: 'terms' | 'privacy' | 'cookies') {
  const [page, setPage] = useState<LegalPage | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const { data } = await supabase.from('legal_pages').select('*').eq('id', id).maybeSingle();
    setPage(data as LegalPage | null);
    setLoading(false);
  }, [id]);
  useEffect(() => { void refresh(); }, [refresh]);
  return { page, loading, refresh };
}

export function useDeveloperLinks() {
  const [links, setLinks] = useState<DeveloperLinks | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const { data } = await supabase.from('developer_links').select('*').eq('id', 1).maybeSingle();
    setLinks(data as DeveloperLinks | null);
    setLoading(false);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return { links, loading, refresh };
}

export function useDevSettings() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadSettings = async () => {
      try {
        const { data, error: queryError } = await supabase
          .from('dev_settings')
          .select('*');
        if (!active) return;
        if (queryError) {
          console.error('Could not load store checkout settings', queryError);
          setError('Store checkout settings could not be loaded.');
        } else {
          const numericKeys = ['delivery_fee', 'free_delivery_threshold', 'min_order_value', 'cod_min', 'cod_max'];
          const invalidSetting = (data || []).find((row) =>
            numericKeys.includes(row.key) &&
            row.value != null &&
            (!Number.isFinite(Number(row.value)) || Number(row.value) < 0)
          );
          if (invalidSetting) {
            console.error('Store checkout settings contain an invalid numeric value', invalidSetting.key);
            setError('Store checkout settings contain an invalid value.');
          } else {
            const map: Record<string, string> = {};
            (data || []).forEach((row) => {
              map[row.key] = row.value ?? '';
            });
            setSettings(map);
          }
        }
      } catch (cause) {
        if (!active) return;
        console.error('Could not load store checkout settings', cause);
        setError('Store checkout settings could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadSettings();
    return () => { active = false; };
  }, []);

  return { settings, loading, error };
}

