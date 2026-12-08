import { Link } from 'react-router-dom';
import { useManagedImage } from '@/lib/useImageSlots';

type BrandLogoProps = {
  variant?: 'wordmark' | 'mark';
  href?: string | null;
  className?: string;
  imageClassName?: string;
  label?: string;
};

const logoAssets = {
  wordmark: '/cng/wordmark.svg',
  mark: '/cng/logo.webp',
};

export default function BrandLogo({
  variant = 'wordmark',
  href = '/',
  className = '',
  imageClassName = '',
  label = 'Cake n Gifts home',
}: BrandLogoProps) {
  const slotKey = variant === 'wordmark' ? 'BRAND_WORDMARK' : 'BRAND_MARK';
  const { url } = useManagedImage(slotKey, logoAssets[variant]);
  const image = (
    <img
      src={url || logoAssets[variant]}
      alt={label}
      aria-label={label}
      className={`brand-logo brand-logo-${variant} ${imageClassName}`}
    />
  );

  return href ? (
    <Link to={href} aria-label={label} className={`brand-logo-link ${className}`}>
      {image}
    </Link>
  ) : (
    <span className={`brand-logo-link ${className}`} aria-label={label}>
      {image}
    </span>
  );
}
