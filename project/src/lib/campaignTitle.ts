export function isCampaignTitlePublishable(title: string | null | undefined): boolean {
  return (title?.trim().length ?? 0) >= 4;
}
