import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

type JsonObject = Record<string, unknown>;
type DevSettingRow = { key: string; value: string | null };

export type HomepageSection = {
  id: string;
  name: string;
  type: string;
  title: string | null;
  subtitle: string | null;
  description: string | null;
  cta_label: string | null;
  cta_url: string | null;
  image_url: string | null;
  is_enabled: boolean;
  sort_order: number;
  config: JsonObject;
  created_at: string;
  updated_at: string;
};

export type FeatureFlag = {
  id: string;
  name: string;
  description: string | null;
  is_enabled: boolean;
  config: JsonObject;
  status: string;
  version: string;
  category: string;
  updated_at: string;
};

export type ImageSlot = {
  id: string;
  slot_key: string;
  image_url: string | null;
  fallback_url: string | null;
  alt_text: string | null;
  description: string | null;
  section: string;
  page: string | null;
  storage_path: string | null;
  file_name: string | null;
  file_size: number | null;
  mime_type: string | null;
  width: number | null;
  height: number | null;
  is_active: boolean;
  previous_url: string | null;
  created_at: string;
  updated_at: string;
};

export type AuditLogEntry = {
  id: string;
  actor: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  previous_value: unknown;
  new_value: unknown;
  severity: string;
  created_at: string;
};

export function useHomepageSections() {
  const [sections, setSections] = useState<HomepageSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: loadError } = await supabase
        .from('homepage_sections')
        .select('*')
        .order('sort_order');
      if (loadError) throw loadError;
      setSections((data as HomepageSection[]) || []);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not load homepage sections.';
      setError(message);
      throw cause;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data, error: loadError } = await supabase
          .from('homepage_sections')
          .select('*')
          .order('sort_order');
        if (!active) return;
        if (loadError) throw loadError;
        setSections((data as HomepageSection[]) || []);
        setError(null);
      } catch (cause) {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : 'Could not load homepage sections.';
        setError(message);
        console.error('Failed to load homepage sections', cause);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  const updateSection = async (id: string, updates: Partial<HomepageSection>) => {
    const { data, error } = await supabase
      .from('homepage_sections')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    const previous = sections.find((section) => section.id === id) ?? null;
    setSections((prev) => prev.map((s) => (s.id === id ? (data as HomepageSection) : s)));
    await logAudit('update', 'homepage_section', id, previous, data);
    return data;
  };

  const reorderSections = async (orderedIds: string[]) => {
    const updates = orderedIds.map((id, idx) =>
      supabase.from('homepage_sections').update({ sort_order: idx + 1 }).eq('id', id)
    );
    const results = await Promise.all(updates);
    const failedUpdate = results.find(({ error }) => error);
    if (failedUpdate?.error) throw failedUpdate.error;
    setSections((prev) => {
      const sorted = [...prev].sort((a, b) => orderedIds.indexOf(a.id) - orderedIds.indexOf(b.id));
      return sorted.map((s, i) => ({ ...s, sort_order: i + 1 }));
    });
    await logAudit('reorder', 'homepage_sections', null, null, { order: orderedIds });
  };

  return { sections, loading, error, refresh, updateSection, reorderSections, setSections };
}

export function useFeatureFlags() {
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('feature_flags')
      .select('*')
      .order('category')
      .then(({ data, error }) => {
        if (error) console.error('Failed to load feature flags', error);
        setFlags((data as FeatureFlag[]) || []);
        setLoading(false);
      });
  }, []);

  const toggleFlag = async (id: string, enabled: boolean) => {
    const { data, error } = await supabase
      .from('feature_flags')
      .update({ is_enabled: enabled, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    setFlags((prev) => prev.map((f) => (f.id === id ? (data as FeatureFlag) : f)));
    await logAudit(enabled ? 'enable' : 'disable', 'feature_flag', id, null, { enabled });
    return data;
  };

  const updateFlag = async (id: string, updates: Partial<FeatureFlag>) => {
    const { data, error } = await supabase
      .from('feature_flags')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    setFlags((prev) => prev.map((f) => (f.id === id ? (data as FeatureFlag) : f)));
    await logAudit('update', 'feature_flag', id, null, updates);
    return data;
  };

  return { flags, loading, toggleFlag, updateFlag, setFlags };
}

export function useDevSettings() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('dev_settings')
      .select('*')
      .then(({ data, error }) => {
        if (error) console.error('Failed to load developer settings', error);
        const map: Record<string, string> = {};
        ((data || []) as unknown as DevSettingRow[]).forEach((row) => {
          map[row.key] = row.value ?? '';
        });
        setSettings(map);
        setLoading(false);
      });
  }, []);

  const updateSetting = async (key: string, value: string) => {
    const { error } = await supabase
      .from('dev_settings')
      .update({ value, updated_at: new Date().toISOString() })
      .eq('key', key);
    if (error) throw error;
    setSettings((prev) => ({ ...prev, [key]: value }));
    await logAudit('update', 'dev_setting', key, null, { value });
  };

  return { settings, loading, updateSetting, setSettings };
}

export function useAuditLog() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('audit_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data, error }) => {
        if (error) console.error('Failed to load audit log', error);
        setLogs((data as AuditLogEntry[]) || []);
        setLoading(false);
      });
  }, []);

  return { logs, loading, setLogs };
}

// ---------- Image Slots ----------

export function useImageSlots() {
  const [slots, setSlots] = useState<ImageSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: loadError } = await supabase
        .from('image_slots')
        .select('*')
        .order('section');
      if (loadError) throw loadError;
      setSlots((data as ImageSlot[]) || []);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not load image slots.';
      setError(message);
      throw cause;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data, error: loadError } = await supabase
          .from('image_slots')
          .select('*')
          .order('section');
        if (!active) return;
        if (loadError) throw loadError;
        setSlots((data as ImageSlot[]) || []);
        setError(null);
      } catch (cause) {
        if (!active) return;
        const message = cause instanceof Error ? cause.message : 'Could not load image slots.';
        setError(message);
        console.error('Failed to load image slots', cause);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  const updateSlot = async (id: string, updates: Partial<ImageSlot>) => {
    const { data, error } = await supabase
      .from('image_slots')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    const previous = slots.find((slot) => slot.id === id) ?? null;
    setSlots((prev) => prev.map((s) => (s.id === id ? (data as ImageSlot) : s)));
    await logAudit('image_update', 'image_slot', id, previous, data);
    return data;
  };

  const restoreSlot = async (id: string) => {
    const slot = slots.find((s) => s.id === id);
    if (!slot || !slot.previous_url) return;
    const { data, error } = await supabase
      .from('image_slots')
      .update({
        image_url: slot.previous_url,
        previous_url: slot.image_url,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    setSlots((prev) => prev.map((s) => (s.id === id ? (data as ImageSlot) : s)));
    await logAudit('image_restore', 'image_slot', id, slot, data);
    return data;
  };

  return { slots, loading, error, refresh, updateSlot, restoreSlot, setSlots };
}

export async function logAudit(
  action: string,
  entity: string | null,
  entity_id: string | null,
  previous_value: unknown,
  new_value: unknown
) {
  try {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    const actor = userData.user?.id;
    if (!actor) throw new Error('An authenticated actor is required for audit logging.');

    const { error } = await supabase.from('audit_log').insert({
      actor: userData.user.email ?? actor,
      action,
      entity,
      entity_id,
      previous_value: previous_value ?? null,
      new_value: new_value ?? null,
      severity: 'info',
    });
    if (error) throw error;
  } catch (cause) {
    // Audit write failures must be visible to developers without breaking the
    // business operation that was already persisted. Never invent an actor.
    console.error('Failed to write administrative audit event', cause);
  }
}
