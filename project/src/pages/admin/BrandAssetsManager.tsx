import { useEffect, useState } from 'react';
import { ImageUp, RotateCcw, Loader2, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';

const ASSET_CONFIG = {
  BRAND_WORDMARK: {
    label: 'Store wordmark',
    description: 'Full logo used in the desktop header, footer, and sign-in pages.',
    altText: 'Cake n Gifts',
    defaultUrl: '/ChatGPT_Image_Aug_15,_2026,_12_18_07_AM.png',
    shape: 'wide',
  },
  BRAND_MARK: {
    label: 'Compact logo',
    description: 'Square logo used in the mobile header and compact brand placements.',
    altText: 'Cake n Gifts',
    defaultUrl: '/ChatGPT_Image_Aug_15,_2026,_12_09_41_AM.png',
    shape: 'square',
  },
  BRAND_FAVICON: {
    label: 'Browser favicon',
    description: 'Small icon shown in browser tabs and bookmarks. A square PNG or ICO works best.',
    altText: 'Cake n Gifts favicon',
    defaultUrl: '/favicon.svg',
    shape: 'favicon',
  },
} as const;

type BrandAssetKey = keyof typeof ASSET_CONFIG;
type BrandAssetState = { imageUrl: string | null; fallbackUrl: string };
type BrandAssetsState = Record<BrandAssetKey, BrandAssetState>;

const ASSET_KEYS = Object.keys(ASSET_CONFIG) as BrandAssetKey[];

function initialAssets(): BrandAssetsState {
  return Object.fromEntries(
    ASSET_KEYS.map((key) => [key, { imageUrl: null, fallbackUrl: ASSET_CONFIG[key].defaultUrl }]),
  ) as BrandAssetsState;
}

export default function BrandAssetsManager() {
  const { showToast } = useStore();
  const [assets, setAssets] = useState<BrandAssetsState>(initialAssets);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<BrandAssetKey | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadAssets = async () => {
      const { data, error: loadError } = await supabase
        .from('image_slots')
        .select('slot_key, image_url, fallback_url')
        .in('slot_key', ASSET_KEYS);

      if (!active) return;
      if (loadError) {
        setError(`Brand assets could not be loaded: ${loadError.message}`);
      } else {
        const next = initialAssets();
        (data || []).forEach((row) => {
          const key = row.slot_key as BrandAssetKey;
          if (key in ASSET_CONFIG) {
            next[key] = {
              imageUrl: row.image_url,
              fallbackUrl: row.fallback_url || ASSET_CONFIG[key].defaultUrl,
            };
          }
        });
        setAssets(next);
      }
      setLoading(false);
    };

    void loadAssets();
    return () => { active = false; };
  }, []);

  const saveAsset = async (key: BrandAssetKey, imageUrl: string | null, metadata?: {
    path: string;
    file: File;
  }) => {
    setSavingKey(key);
    setError('');
    const uploadedPath = metadata?.path ?? null;
    try {
      const config = ASSET_CONFIG[key];
      const payload = {
        id: `brand_${key.toLowerCase()}`,
        slot_key: key,
        image_url: imageUrl,
        fallback_url: config.defaultUrl,
        alt_text: config.altText,
        description: config.description,
        section: 'general',
        page: 'global',
        storage_path: metadata?.path ?? null,
        file_name: metadata?.file.name ?? null,
        file_size: metadata?.file.size ?? null,
        mime_type: metadata?.file.type ?? null,
        is_active: true,
        updated_at: new Date().toISOString(),
      };
      const { error: saveError } = await supabase
        .from('image_slots')
        .upsert(payload, { onConflict: 'slot_key' });
      if (saveError) throw saveError;

      setAssets((current) => ({
        ...current,
        [key]: { ...current[key], imageUrl },
      }));
      showToast(imageUrl ? `${config.label} published across the storefront.` : `${config.label} restored to default.`);
    } catch (saveError) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from('media').remove([uploadedPath]);
        if (cleanupError) console.error('Could not clean up an unpublished brand asset', cleanupError);
      }
      const message = saveError instanceof Error ? saveError.message : 'Unknown error';
      setError(`${ASSET_CONFIG[key].label} could not be saved: ${message}`);
      showToast(`${ASSET_CONFIG[key].label} could not be saved.`, 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const uploadAsset = async (key: BrandAssetKey, file?: File) => {
    if (!file) return;
    const isImage = file.type.startsWith('image/') || file.name.toLowerCase().endsWith('.ico');
    if (!isImage) {
      setError('Choose a supported image file (PNG, JPG, WebP, SVG, or ICO).');
      return;
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setError('Image files must be larger than 0 bytes and no more than 5 MB.');
      return;
    }

    const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'img';
    const path = `branding/${key.toLowerCase()}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
    setSavingKey(key);
    setError('');
    try {
      const { error: uploadError } = await supabase.storage
        .from('media')
        .upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('media').getPublicUrl(path);
      await saveAsset(key, data.publicUrl, { path, file });
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : 'Unknown error';
      setError(`${ASSET_CONFIG[key].label} upload failed: ${message}`);
      showToast(`${ASSET_CONFIG[key].label} upload failed.`, 'error');
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) {
    return <div className="flex items-center gap-2 rounded-xl bg-white p-5 text-sm text-gray-500 ring-1 ring-gray-100"><Loader2 className="h-4 w-4 animate-spin" />Loading brand assets…</div>;
  }

  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-100">
      <div className="mb-5">
        <h2 className="flex items-center gap-2 font-bold text-gray-900"><ImageUp className="h-5 w-5 text-green-600" />Brand identity</h2>
        <p className="mt-1 text-sm text-gray-500">Manage the storefront logos and browser favicon. Uploads publish immediately to the website.</p>
      </div>
      {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        {ASSET_KEYS.map((key) => {
          const config = ASSET_CONFIG[key];
          const asset = assets[key];
          const previewUrl = asset.imageUrl || asset.fallbackUrl;
          return (
            <article key={key} className="rounded-xl border border-gray-100 bg-gray-50/70 p-4">
              <div className="flex min-h-24 items-center justify-center rounded-lg border border-dashed border-gray-200 bg-white p-3">
                <img
                  src={previewUrl}
                  alt={`${config.label} preview`}
                  className={config.shape === 'wide' ? 'h-16 max-w-full object-contain' : 'h-16 w-16 object-contain'}
                />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-gray-900">{config.label}</h3>
              <p className="mt-1 min-h-10 text-xs leading-5 text-gray-500">{config.description}</p>
              {asset.imageUrl && (
                <p className="mt-2 flex items-center gap-1 text-xs font-medium text-green-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Custom asset active
                </p>
              )}
              <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-green-700 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-green-800 has-[:disabled]:cursor-wait has-[:disabled]:opacity-60">
                {savingKey === key ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageUp className="h-4 w-4" />}
                {asset.imageUrl ? 'Replace image' : 'Upload image'}
                <input
                  type="file"
                  accept="image/*,.ico"
                  className="sr-only"
                  disabled={savingKey !== null}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.currentTarget.value = '';
                    void uploadAsset(key, file);
                  }}
                />
              </label>
              {asset.imageUrl && (
                <button
                  type="button"
                  disabled={savingKey !== null}
                  onClick={() => void saveAsset(key, null)}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-white disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restore default
                </button>
              )}
            </article>
          );
        })}
      </div>
      <p className="mt-4 text-xs leading-5 text-gray-500">Use transparent PNG or SVG files for logos. The browser may cache favicons; refresh the tab after replacing one.</p>
    </section>
  );
}
