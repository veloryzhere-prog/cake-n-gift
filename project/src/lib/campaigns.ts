import type { Offer } from '@/lib/types';
import { isCampaignTitlePublishable } from '@/lib/campaignTitle';

export function isCampaignCurrent(campaign: Offer, now = Date.now()): boolean {
  const startsAt = campaign.starts_at ? Date.parse(campaign.starts_at) : null;
  const endsAt = campaign.ends_at ? Date.parse(campaign.ends_at) : null;

  if (startsAt !== null && (!Number.isFinite(startsAt) || startsAt > now)) return false;
  if (endsAt !== null && (!Number.isFinite(endsAt) || endsAt < now)) return false;
  return campaign.is_active;
}

export function isCampaignReadyForStorefront(campaign: Offer): boolean {
  return isCampaignTitlePublishable(campaign.title);
}

export function safeCampaignUrl(value: string | null | undefined): string | null {
  const url = value?.trim();
  if (!url) return null;
  if (url.startsWith('/') && !url.startsWith('//')) return url;

  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export function shouldShowCampaignPopup(campaign: Offer): boolean {
  const frequency = campaign.popup_frequency ?? 'session';
  if (frequency === 'every_visit') return true;

  try {
    const storage = frequency === 'daily' ? window.localStorage : window.sessionStorage;
    const key = `campaign-popup:${campaign.id}:${campaign.updated_at ?? campaign.created_at ?? '1'}`;
    const date = new Date();
    const localDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const marker = frequency === 'daily' ? localDate : 'seen';
    if (storage.getItem(key) === marker) return false;
    storage.setItem(key, marker);
    return true;
  } catch (error) {
    console.warn('Could not persist campaign popup frequency preference', error);
    return true;
  }
}
