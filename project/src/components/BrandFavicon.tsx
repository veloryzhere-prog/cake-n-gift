import { useEffect } from 'react';
import { useManagedImage } from '@/lib/useImageSlots';

export default function BrandFavicon() {
  const { url: faviconUrl } = useManagedImage('BRAND_FAVICON', '/favicon.png');
  const { url: touchIconUrl } = useManagedImage(
    'BRAND_MARK',
    '/cng/logo.webp',
  );

  useEffect(() => {
    if (!faviconUrl) return;
    let icon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    if (!icon) {
      icon = document.createElement('link');
      icon.rel = 'icon';
      document.head.appendChild(icon);
    }
    icon.href = faviconUrl;
    icon.removeAttribute('type');
  }, [faviconUrl]);

  useEffect(() => {
    if (!touchIconUrl) return;
    let icon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (!icon) {
      icon = document.createElement('link');
      icon.rel = 'apple-touch-icon';
      document.head.appendChild(icon);
    }
    icon.href = touchIconUrl;
  }, [touchIconUrl]);

  return null;
}
