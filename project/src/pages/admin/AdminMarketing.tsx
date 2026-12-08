import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarClock,
  Eye,
  EyeOff,
  Megaphone,
  MonitorPlay,
  PencilLine,
  Plus,
  Save,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { isCampaignCurrent, isCampaignReadyForStorefront, safeCampaignUrl } from '@/lib/campaigns';
import { isCampaignTitlePublishable } from '@/lib/campaignTitle';
import type { Offer } from '@/lib/types';
import { useStore } from '@/store/StoreContext';

type CampaignType = NonNullable<Offer['campaign_type']>;
type PopupFrequency = NonNullable<Offer['popup_frequency']>;
type AudiencePreset = 'all_visitors' | 'new_visitors' | 'existing_customers' | 'first_order_shoppers';
type CampaignForm = {
  title: string;
  description: string;
  discount: string;
  badge: string;
  image: string;
  campaign_type: CampaignType;
  placement: NonNullable<Offer['placement']>;
  objective: string;
  audience_preset: AudiencePreset;
  creative_alt_text: string;
  mobile_image: string;
  is_active: boolean;
  popup_enabled: boolean;
  popup_frequency: PopupFrequency;
  starts_at: string;
  ends_at: string;
  cta_label: string;
  cta_url: string;
  priority: string;
};

const EMPTY_FORM: CampaignForm = {
  title: '',
  description: '',
  discount: '',
  badge: '',
  image: '',
  campaign_type: 'offer',
  placement: 'homepage_hero',
  objective: 'feature_products',
  audience_preset: 'all_visitors',
  creative_alt_text: '',
  mobile_image: '',
  is_active: true,
  popup_enabled: false,
  popup_frequency: 'session',
  starts_at: '',
  ends_at: '',
  cta_label: '',
  cta_url: '/offers',
  priority: '0',
};

const CAMPAIGN_PLACEMENTS = [
  { value: 'homepage_hero', label: 'Homepage hero', hint: 'Primary homepage campaign slider · 16:9' },
  { value: 'homepage_secondary', label: 'Secondary banner', hint: 'Supporting homepage promotion · 3:1' },
] as const;

const CAMPAIGN_OBJECTIVES = [
  { value: 'feature_products', label: 'Feature products' },
  { value: 'first_orders', label: 'Encourage first orders' },
  { value: 'seasonal_event', label: 'Seasonal / festival campaign' },
  { value: 'collection_traffic', label: 'Drive collection discovery' },
  { value: 'service_notice', label: 'Share a store service notice' },
] as const;

const AUDIENCE_PRESETS: { value: AudiencePreset; label: string; description: string }[] = [
  { value: 'all_visitors', label: 'All storefront visitors', description: 'Default on-site audience.' },
  { value: 'new_visitors', label: 'New visitors', description: 'Visitors without a recognised previous session.' },
  { value: 'existing_customers', label: 'Existing customers', description: 'Signed-in customers with a customer profile.' },
  { value: 'first_order_shoppers', label: 'First-order shoppers', description: 'Customers with no completed order.' },
];

const CAMPAIGN_TYPES: { value: CampaignType; label: string; description: string }[] = [
  { value: 'offer', label: 'Offer', description: 'A featured promotion; optionally show it in a popup.' },
  { value: 'announcement', label: 'Announcement', description: 'A dismissible message bar shown across the storefront.' },
  { value: 'ad', label: 'Homepage ad', description: 'A premium feature banner displayed above the homepage hero.' },
];

function toLocalDateTime(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function formatSchedule(value: string | null | undefined): string {
  if (!value) return 'No end date';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'Invalid schedule';
}

function campaignLabel(type: CampaignType | undefined): string {
  return CAMPAIGN_TYPES.find((item) => item.value === type)?.label || 'Offer';
}

function getWeeklyIdeas(date: Date) {
  const weekStart = new Date(date);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const month = date.getMonth();
  const seasonalTitle = month >= 10 || month <= 1
    ? 'Winter pantry comforts'
    : month >= 2 && month <= 3
      ? 'Fresh-start staples'
      : month >= 4 && month <= 5
        ? 'Summer hydration picks'
        : month >= 6 && month <= 8
          ? 'Monsoon-ready essentials'
          : 'Festive pantry favorites';
  const seasonalDescription = month >= 10 || month <= 1
    ? 'If stocked, spotlight warm beverages, breakfast staples, and pantry essentials for cooler days.'
    : month >= 2 && month <= 3
      ? 'Feature lighter breakfasts and everyday staples that fit a fresh seasonal reset.'
      : month >= 4 && month <= 5
        ? 'If available, feature hydration essentials and easy, warm-weather meal staples.'
        : month >= 6 && month <= 8
          ? 'Highlight shelf-stable pantry items and convenient meal basics for rainy days.'
          : 'Build a seasonal collection from products and ingredients customers can actually find in store.';

  return {
    weekLabel: `${weekStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${weekEnd.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`,
    ideas: [
      {
        title: seasonalTitle,
        badge: 'SEASONAL PICKS',
        description: seasonalDescription,
        cta_label: 'Explore products',
        cta_url: '/products',
      },
      {
        title: 'Weekend basket builder',
        badge: 'WEEKEND READY',
        description: 'Bring together complementary, in-stock essentials. Keep it as a product spotlight unless a matching offer is active.',
        cta_label: 'Shop essentials',
        cta_url: '/products',
      },
      {
        title: 'Fresh arrivals spotlight',
        badge: 'JUST IN',
        description: 'Feature recently added products that are available now, and remove items from the campaign when stock runs out.',
        cta_label: 'See what’s new',
        cta_url: '/products',
      },
    ],
  };
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold text-slate-600">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{hint}</p>}
    </div>
  );
}

export default function AdminMarketing() {
  const { showToast } = useStore();
  const [campaigns, setCampaigns] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Offer | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<CampaignForm>(EMPTY_FORM);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | CampaignType>('all');
  const [eventMetrics, setEventMetrics] = useState<{ impressions: number; clicks: number }>({ impressions: 0, clicks: 0 });
  const [analyticsAvailable, setAnalyticsAvailable] = useState(false);
  const weeklyReport = useMemo(() => getWeeklyIdeas(new Date()), []);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('offers')
        .select('*')
        .order('priority', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      setCampaigns((data || []) as Offer[]);
      setLoadError('');
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const [impressions, clicks] = await Promise.all([
        supabase.from('marketing_campaign_events').select('id', { count: 'exact', head: true }).eq('event_type', 'impression').gte('occurred_at', since),
        supabase.from('marketing_campaign_events').select('id', { count: 'exact', head: true }).eq('event_type', 'click').gte('occurred_at', since),
      ]);
      if (!impressions.error && !clicks.error) {
        setEventMetrics({ impressions: impressions.count ?? 0, clicks: clicks.count ?? 0 });
        setAnalyticsAvailable(true);
      } else {
        setAnalyticsAvailable(false);
      }
    } catch (cause) {
      console.error('Could not load marketing campaigns', cause);
      setLoadError('Marketing campaigns could not be loaded. Check the admin data connection and try again.');
      showToast('Marketing campaigns could not be loaded.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  const visibleCampaigns = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return campaigns.filter((campaign) => {
      const matchesType = filter === 'all' || (campaign.campaign_type || 'offer') === filter;
      const matchesQuery = !normalizedQuery
        || campaign.title.toLowerCase().includes(normalizedQuery)
        || campaign.description?.toLowerCase().includes(normalizedQuery);
      return matchesType && matchesQuery;
    });
  }, [campaigns, filter, query]);

  const openNewCampaign = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setEditorOpen(true);
  };

  const openEditCampaign = (campaign: Offer) => {
    setEditing(campaign);
    setEditorOpen(true);
    setForm({
      title: campaign.title,
      description: campaign.description || '',
      discount: campaign.discount || '',
      badge: campaign.badge || '',
      image: campaign.image || '',
      campaign_type: campaign.campaign_type || 'offer',
      placement: campaign.placement || 'homepage_hero',
      objective: campaign.objective || 'feature_products',
      audience_preset: (campaign.audience_rules?.preset as AudiencePreset) || 'all_visitors',
      creative_alt_text: campaign.creative_alt_text || '',
      mobile_image: campaign.mobile_image || '',
      is_active: campaign.is_active,
      popup_enabled: campaign.popup_enabled || false,
      popup_frequency: campaign.popup_frequency || 'session',
      starts_at: toLocalDateTime(campaign.starts_at),
      ends_at: toLocalDateTime(campaign.ends_at),
      cta_label: campaign.cta_label || '',
      cta_url: campaign.cta_url || '/offers',
      priority: String(campaign.priority ?? 0),
    });
  };

  const setField = <K extends keyof CampaignForm>(key: K, value: CampaignForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const saveCampaign = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isCampaignTitlePublishable(form.title)) {
      showToast('Campaign headline must contain at least 4 non-space characters.', 'error');
      return;
    }
    if (form.cta_url.trim() && !safeCampaignUrl(form.cta_url)) {
      showToast('Use a storefront path or a secure HTTPS link for the campaign button.', 'error');
      return;
    }
    if (form.image.trim() && !safeCampaignUrl(form.image)) {
      showToast('Campaign images must use a storefront path or secure HTTPS URL.', 'error');
      return;
    }
    if (form.mobile_image.trim() && !safeCampaignUrl(form.mobile_image)) {
      showToast('Mobile campaign images must use a storefront path or secure HTTPS URL.', 'error');
      return;
    }

    const startsAt = form.starts_at ? new Date(form.starts_at) : null;
    const endsAt = form.ends_at ? new Date(form.ends_at) : null;
    if (startsAt && !Number.isFinite(startsAt.getTime())) {
      showToast('The campaign start date is invalid.', 'error');
      return;
    }
    if (endsAt && !Number.isFinite(endsAt.getTime())) {
      showToast('The campaign end date is invalid.', 'error');
      return;
    }
    if (startsAt && endsAt && endsAt <= startsAt) {
      showToast('The campaign end must be after its start.', 'error');
      return;
    }

    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      discount: form.discount.trim() || null,
      badge: form.badge.trim() || null,
      image: form.image.trim() || null,
      campaign_type: form.campaign_type,
      placement: form.campaign_type === 'announcement' ? 'announcement_bar' : form.campaign_type === 'offer' && form.popup_enabled ? 'popup' : form.placement,
      objective: form.objective,
      audience_rules: { preset: form.audience_preset },
      creative_alt_text: form.creative_alt_text.trim() || null,
      timezone: 'Asia/Kolkata',
      mobile_image: form.mobile_image.trim() || null,
      is_active: form.is_active,
      popup_enabled: form.campaign_type === 'offer' && form.popup_enabled,
      popup_frequency: form.popup_frequency,
      starts_at: startsAt?.toISOString() || null,
      ends_at: endsAt?.toISOString() || null,
      cta_label: form.cta_label.trim() || null,
      cta_url: form.cta_url.trim() || null,
      priority: Number.parseInt(form.priority, 10) || 0,
    };

    setSaving(true);
    const result = editing
      ? await supabase.from('offers').update(payload).eq('id', editing.id)
      : await supabase.from('offers').insert(payload);
    setSaving(false);
    if (result.error) {
      showToast(`Campaign could not be saved: ${result.error.message}`, 'error');
      return;
    }

    showToast(
      editing
        ? 'Campaign updated and audited.'
        : payload.is_active
          ? 'Campaign published and audited.'
          : 'Campaign saved as a draft and audited.'
    );
    setEditing(null);
    setEditorOpen(false);
    setForm({ ...EMPTY_FORM });
    await loadCampaigns();
  };

  const toggleCampaign = async (campaign: Offer) => {
    const { error } = await supabase
      .from('offers')
      .update({ is_active: !campaign.is_active })
      .eq('id', campaign.id);
    if (error) {
      showToast(`Campaign could not be updated: ${error.message}`, 'error');
      return;
    }
    showToast(campaign.is_active ? 'Campaign paused.' : 'Campaign published.');
    await loadCampaigns();
  };

  const deleteCampaign = async (campaign: Offer) => {
    if (!window.confirm(`Delete “${campaign.title}”? This cannot be undone.`)) return;
    const { error } = await supabase.from('offers').delete().eq('id', campaign.id);
    if (error) {
      showToast(`Campaign could not be deleted: ${error.message}`, 'error');
      return;
    }
    showToast('Campaign deleted and audit logged.');
    await loadCampaigns();
  };

  const closeEditor = () => {
    if (saving) return;
    setEditing(null);
    setEditorOpen(false);
    setForm({ ...EMPTY_FORM });
  };

  const startIdeaDraft = (idea: (typeof weeklyReport.ideas)[number]) => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      title: idea.title,
      description: idea.description,
      badge: idea.badge,
      campaign_type: 'ad',
      placement: 'homepage_hero',
      is_active: false,
      cta_label: idea.cta_label,
      cta_url: idea.cta_url,
    });
    setEditorOpen(true);
  };

  const currentCount = campaigns.filter(
    (campaign) => isCampaignCurrent(campaign) && isCampaignReadyForStorefront(campaign)
  ).length;

  return (
    <div className="mx-auto max-w-7xl">
      <div className="relative mb-7 overflow-hidden rounded-3xl bg-gradient-to-br from-[#0d3325] via-[#14573a] to-[#bc692c] p-6 text-white shadow-xl sm:p-8">
        <div className="absolute -right-12 -top-20 h-64 w-64 rounded-full border-[32px] border-white/10" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-lime-100 ring-1 ring-white/15">
              <Sparkles className="h-3.5 w-3.5" /> Cake n Gifts campaign studio
            </span>
            <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">Storefront marketing</h1>
            <p className="mt-2 text-sm leading-relaxed text-white/75">
              Create scheduled announcements, premium homepage ads, and featured-offer popups. Publishing and edits are recorded in the store audit log.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewCampaign}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-[#12452f] shadow-lg transition hover:bg-lime-50"
          >
            <Plus className="h-4 w-4" /> New campaign
          </button>
        </div>
        <div className="relative mt-6 flex flex-wrap gap-3 text-xs font-semibold text-white/80">
          <span className="rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/10">{campaigns.length} total</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/10">{currentCount} currently live</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/10">Offers · Announcements · Ads</span>
        </div>
      </div>

      <section aria-label="Campaign performance over the last 30 days" className="mb-6 grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Qualified impressions</p><p className="mt-2 text-2xl font-black tabular-nums text-slate-900">{analyticsAvailable ? eventMetrics.impressions.toLocaleString() : '—'}</p><p className="mt-1 text-[10px] text-slate-500">Last 30 days</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Campaign clicks</p><p className="mt-2 text-2xl font-black tabular-nums text-slate-900">{analyticsAvailable ? eventMetrics.clicks.toLocaleString() : '—'}</p><p className="mt-1 text-[10px] text-slate-500">Last 30 days</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Click-through rate</p><p className="mt-2 text-2xl font-black tabular-nums text-slate-900">{analyticsAvailable && eventMetrics.impressions > 0 ? `${((eventMetrics.clicks / eventMetrics.impressions) * 100).toFixed(1)}%` : analyticsAvailable ? '0.0%' : '—'}</p><p className="mt-1 text-[10px] text-slate-500">Clicks ÷ qualified impressions</p></article>
        {!analyticsAvailable && <p className="sm:col-span-3 text-[10px] text-slate-400">Campaign analytics become available after the Part 09–10 database migration is applied and event access is granted.</p>}
      </section>

      <section aria-labelledby="weekly-ideas-heading" className="mb-6 rounded-2xl border border-orange-100 bg-gradient-to-br from-[#fffaf2] to-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-orange-700">
              <CalendarDays className="h-3.5 w-3.5" /> Weekly campaign-ideas report
            </p>
            <h2 id="weekly-ideas-heading" className="mt-1 text-lg font-extrabold text-slate-900">Ideas for {weeklyReport.weekLabel}</h2>
          </div>
          <span className="rounded-full bg-orange-100 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-orange-800">Planning suggestions</span>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {weeklyReport.ideas.map((idea) => (
            <article key={idea.title} className="rounded-xl border border-orange-100 bg-white p-4">
              <p className="text-[10px] font-bold uppercase tracking-wide text-green-700">{idea.badge}</p>
              <h3 className="mt-1 text-sm font-bold text-slate-900">{idea.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{idea.description}</p>
              <button
                type="button"
                onClick={() => startIdeaDraft(idea)}
                className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Create draft
              </button>
            </article>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-500">Confirm inventory and active offer terms before publishing. Suggestions do not create or change discounts.</p>
      </section>

      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-slate-400 shadow-sm">
          <Search className="h-4 w-4" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search campaigns"
            className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          {(['all', 'offer', 'announcement', 'ad'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold capitalize transition ${
                filter === item ? 'bg-[#155d3c] text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {item === 'all' ? 'All campaigns' : item === 'ad' ? 'Homepage ads' : `${item}s`}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => <div key={index} className="h-64 animate-pulse rounded-2xl bg-slate-100" />)}
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          <p>{loadError}</p>
          <button type="button" onClick={() => void loadCampaigns()} className="mt-3 font-semibold underline">Try again</button>
        </div>
      ) : visibleCampaigns.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <Megaphone className="mx-auto h-9 w-9 text-slate-300" />
          <h2 className="mt-3 font-bold text-slate-800">No campaigns to show</h2>
          <p className="mt-1 text-sm text-slate-500">Create a promotion or adjust your search and filters.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleCampaigns.map((campaign) => {
            const readyForStorefront = isCampaignReadyForStorefront(campaign);
            const live = isCampaignCurrent(campaign) && readyForStorefront;
            return (
              <article key={campaign.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg">
                {campaign.image && safeCampaignUrl(campaign.image) ? (
                  <img src={campaign.image} alt="" className="h-36 w-full object-cover" />
                ) : (
                  <div className="grid h-36 place-items-center bg-gradient-to-br from-[#103d2c] via-[#18804d] to-[#e48c3f] text-white">
                    {campaign.campaign_type === 'announcement' ? <Megaphone className="h-10 w-10" /> : campaign.campaign_type === 'ad' ? <MonitorPlay className="h-10 w-10" /> : <Tag className="h-10 w-10" />}
                  </div>
                )}
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-800">{campaignLabel(campaign.campaign_type)}</span>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${live ? 'bg-green-100 text-green-800' : campaign.is_active ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                          {live ? 'Live now' : campaign.is_active && !readyForStorefront ? 'Needs headline' : campaign.is_active ? 'Scheduled / ended' : 'Paused'}
                        </span>
                      </div>
                      <h2 className="mt-3 truncate text-lg font-bold text-slate-900">{campaign.title}</h2>
                      {campaign.campaign_type === 'ad' && (
                        <p className="mt-1 text-[11px] font-semibold text-slate-500">Placement: {CAMPAIGN_PLACEMENTS.find((item) => item.value === campaign.placement)?.label || 'Homepage hero'}</p>
                      )}
                    </div>
                    {campaign.discount && <span className="shrink-0 rounded-xl bg-orange-50 px-2.5 py-1.5 text-xs font-extrabold text-orange-800">{campaign.discount}</span>}
                  </div>
                  {campaign.description && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-500">{campaign.description}</p>}
                  {campaign.is_active && !readyForStorefront && (
                    <p className="mt-2 text-xs font-medium text-amber-700">
                      Hidden from the storefront until the headline has at least 4 non-space characters.
                    </p>
                  )}
                  <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
                    <CalendarClock className="h-3.5 w-3.5" />
                    <span>{formatSchedule(campaign.starts_at)} — {formatSchedule(campaign.ends_at)}</span>
                  </div>
                  {campaign.popup_enabled && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-violet-700">
                      <Sparkles className="h-3.5 w-3.5" /> Popup: {campaign.popup_frequency?.replace('_', ' ') || 'session'}
                    </p>
                  )}
                  <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4">
                    <button type="button" onClick={() => openEditCampaign(campaign)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      <PencilLine className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button type="button" onClick={() => void toggleCampaign(campaign)} aria-label={campaign.is_active ? 'Pause campaign' : 'Publish campaign'} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50">
                      {campaign.is_active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                    <button type="button" onClick={() => void deleteCampaign(campaign)} aria-label="Delete campaign" className="rounded-lg border border-red-100 p-2 text-red-600 hover:bg-red-50">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!loading && (
        <p className="mt-5 text-center text-xs text-slate-400">Campaign changes are attributed to the signed-in operator and audited automatically.</p>
      )}

      {editorOpen && (
        <div
          className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeEditor();
          }}
        >
          <form onSubmit={saveCampaign} className="my-auto w-full max-w-3xl overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-[#103d2c] to-[#18744a] px-5 py-4 text-white sm:px-7">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-lime-200">Veloryz campaign studio</p>
                <h2 className="mt-1 text-lg font-bold">{editing ? 'Edit campaign' : 'Create campaign'}</h2>
              </div>
              <button type="button" onClick={closeEditor} aria-label="Close campaign editor" className="rounded-full bg-white/10 p-2 hover:bg-white/20">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[75vh] space-y-5 overflow-y-auto p-5 sm:p-7">
              <Field label="Campaign placement">
                <div className="grid gap-2 sm:grid-cols-3">
                  {CAMPAIGN_TYPES.map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => setForm((current) => ({
                        ...current,
                        campaign_type: type.value,
                        popup_enabled: type.value === 'offer' && current.popup_enabled,
                      }))}
                      className={`rounded-xl border p-3 text-left transition ${form.campaign_type === type.value ? 'border-green-700 bg-green-50 ring-2 ring-green-700/10' : 'border-slate-200 hover:bg-slate-50'}`}
                    >
                      <span className="block text-sm font-bold text-slate-800">{type.label}</span>
                      <span className="mt-1 block text-[11px] leading-relaxed text-slate-500">{type.description}</span>
                    </button>
                  ))}
                </div>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Campaign goal">
                  <select value={form.objective} onChange={(event) => setField('objective', event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10">
                    {CAMPAIGN_OBJECTIVES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                  </select>
                </Field>
                <Field label="On-site audience" hint={AUDIENCE_PRESETS.find((item) => item.value === form.audience_preset)?.description}>
                  <select value={form.audience_preset} onChange={(event) => setField('audience_preset', event.target.value as AudiencePreset)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10">
                    {AUDIENCE_PRESETS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                  </select>
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Headline *" hint="Use at least 4 characters. Shorter headlines stay hidden from the storefront.">
                  <input required minLength={4} maxLength={120} value={form.title} onChange={(event) => setField('title', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" placeholder="e.g. Weekend basket savings" />
                </Field>
                <Field label="Badge / eyebrow">
                  <input maxLength={50} value={form.badge} onChange={(event) => setField('badge', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" placeholder="e.g. THIS WEEKEND" />
                </Field>
              </div>
              <Field label="Supporting message">
                <textarea maxLength={400} rows={3} value={form.description} onChange={(event) => setField('description', event.target.value)} className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" placeholder="Explain the offer clearly. Include important eligibility terms." />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Offer text" hint="Optional display text only. Discounts still need to be configured in Coupons or checkout rules.">
                  <input maxLength={60} value={form.discount} onChange={(event) => setField('discount', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" placeholder="e.g. 10% OFF" />
                </Field>
                <Field label="Priority" hint="Higher-priority campaigns appear first in their placement.">
                  <input type="number" step="1" value={form.priority} onChange={(event) => setField('priority', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Campaign image URL" hint="Use an HTTPS image URL or a path inside this storefront.">
                  <input type="text" inputMode="url" value={form.image} onChange={(event) => setField('image', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" placeholder="https://…" />
                </Field>
                <Field label="Mobile image URL" hint="Optional. Used on screens narrower than 640px.">
                  <input type="text" inputMode="url" value={form.mobile_image} onChange={(event) => setField('mobile_image', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" placeholder="https://…" />
                </Field>
                <Field label="Image alternative text" hint="Describe the campaign image for screen-reader users. Leave blank only when the image is decorative.">
                  <input maxLength={180} value={form.creative_alt_text} onChange={(event) => setField('creative_alt_text', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" placeholder="e.g. Fresh fruit and vegetables arranged on a counter" />
                </Field>
                <Field label="Button label">
                  <input maxLength={40} value={form.cta_label} onChange={(event) => setField('cta_label', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" placeholder="Shop this offer" />
                </Field>
              </div>
              {form.campaign_type === 'ad' && (
                <Field label="Placement" hint="Placement controls where the creative can appear. It does not create a discount or change product pricing.">
                  <select value={form.placement} onChange={(event) => setField('placement', event.target.value as CampaignForm['placement'])} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10">
                    {CAMPAIGN_PLACEMENTS.map((placement) => <option key={placement.value} value={placement.value}>{placement.label} — {placement.hint}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Button destination" hint="Only relative storefront paths and HTTPS links are accepted.">
                <input value={form.cta_url} onChange={(event) => setField('cta_url', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" placeholder="/offers" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Start time" hint="Leave blank to start as soon as it is published.">
                  <input type="datetime-local" value={form.starts_at} onChange={(event) => setField('starts_at', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" />
                </Field>
                <Field label="End time" hint="Leave blank for no scheduled end.">
                  <input type="datetime-local" value={form.ends_at} onChange={(event) => setField('ends_at', event.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-green-600 focus:ring-2 focus:ring-green-600/10" />
                </Field>
              </div>

              <div className="grid gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
                <label className="flex items-start gap-3">
                  <input type="checkbox" checked={form.is_active} onChange={(event) => setField('is_active', event.target.checked)} className="mt-0.5 h-4 w-4 accent-green-700" />
                  <span><span className="block text-sm font-bold text-slate-800">Publish campaign</span><span className="text-xs text-slate-500">Uncheck to save as a draft. Schedule dates still control when a published campaign appears.</span></span>
                </label>
                <label className={`flex items-start gap-3 ${form.campaign_type !== 'offer' ? 'opacity-50' : ''}`}>
                  <input type="checkbox" checked={form.popup_enabled} disabled={form.campaign_type !== 'offer'} onChange={(event) => setField('popup_enabled', event.target.checked)} className="mt-0.5 h-4 w-4 accent-green-700" />
                  <span><span className="block text-sm font-bold text-slate-800">Show premium offer popup</span><span className="text-xs text-slate-500">Shown on homepage visits only.</span></span>
                </label>
                <Field label="Popup frequency">
                  <select value={form.popup_frequency} disabled={form.campaign_type !== 'offer'} onChange={(event) => setField('popup_frequency', event.target.value as PopupFrequency)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-600 disabled:opacity-60">
                    <option value="session">Once per browser session</option>
                    <option value="daily">Once per day</option>
                    <option value="every_visit">Every homepage visit</option>
                  </select>
                </Field>
                <p className="self-end text-[11px] leading-relaxed text-slate-500">Popup offers respect the visitor’s selected frequency and can be closed at any time.</p>
              </div>
            </div>

            <div className="flex gap-3 border-t border-slate-100 bg-white px-5 py-4 sm:px-7">
              <button type="button" onClick={closeEditor} className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button type="submit" disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#155d3c] py-2.5 text-sm font-bold text-white transition hover:bg-[#104b30] disabled:opacity-60">
                <Save className="h-4 w-4" /> {saving ? 'Saving…' : editing ? 'Save changes' : form.is_active ? 'Publish campaign' : 'Save draft'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
