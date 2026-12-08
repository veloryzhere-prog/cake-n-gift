import { useManagedImage } from '@/lib/useImageSlots';

type ManagedImageProps = {
  slotKey: string;
  defaultUrl?: string;
  alt?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
};

export default function ManagedImage({
  slotKey,
  defaultUrl,
  alt: altOverride,
  className,
  loading = 'lazy',
}: ManagedImageProps) {
  const { url, alt, loading: isLoading } = useManagedImage(slotKey, defaultUrl);

  if (isLoading || !url) {
    return <div className={`${className} animate-pulse bg-gray-100`} />;
  }

  return (
    <img
      src={url}
      alt={altOverride || alt || ''}
      className={className}
      loading={loading}
      onError={(e) => {
        const target = e.currentTarget;
        if (defaultUrl && target.src !== defaultUrl) {
          target.src = defaultUrl;
        }
      }}
    />
  );
}
