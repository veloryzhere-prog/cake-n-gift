export type Category = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  image: string | null;
  sort_order: number;
  is_active: boolean;
  parent_id?: string | null;
};

export type CatalogueStatus = 'draft' | 'published' | 'archived';

export type ProductVariant = {
  id: string;
  product_id: string;
  variant_name: string;
  sku: string | null;
  barcode: string | null;
  attributes: Record<string, string>;
  price_override: number | null;
  mrp_override: number | null;
  unit: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type ProductCollection = {
  id: string;
  title: string;
  slug: string;
  description: string;
  image_url: string | null;
  collection_type: 'manual' | 'rule';
  rule_definition: {
    category_id?: string;
    brand?: string;
    min_price?: number;
    max_price?: number;
    in_stock?: boolean;
    bestseller?: boolean;
    keywords?: string[];
  };
  catalogue_status: CatalogueStatus;
  sort_order: number;
  published_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ProductMedia = {
  id: string;
  product_id: string;
  image_url: string;
  storage_path: string | null;
  alt_text: string;
  mime_type: string | null;
  file_size_bytes: number | null;
  width: number | null;
  height: number | null;
  sort_order: number;
  is_primary: boolean;
  created_at: string;
};

export type Product = {
  id: string;
  name: string;
  brand: string | null;
  category_id: string | null;
  description: string | null;
  image: string | null;
  images?: string[];
  source_url?: string | null;
  unit: string | null;
  mrp: number;
  price: number;
  stock: number;
  low_stock_threshold: number;
  sku: string | null;
  barcode?: string | null;
  cost_price?: number;
  is_active: boolean;
  catalogue_status?: CatalogueStatus;
  published_at?: string | null;
  archived_at?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  search_keywords?: string[];
  option_group?: string | null;
  option_label?: string | null;
  is_bestseller: boolean;
  rating: number;
  created_at: string;
};

export type Offer = {
  id: string;
  title: string;
  description: string | null;
  discount: string | null;
  badge: string | null;
  image: string | null;
  mobile_image?: string | null;
  is_active: boolean;
  campaign_type?: 'offer' | 'announcement' | 'ad';
  placement?: 'homepage_hero' | 'homepage_secondary' | 'category_header' | 'product_sponsored' | 'collection_promo' | 'announcement_bar' | 'popup' | 'homepage_video';
  objective?: string;
  audience_rules?: Record<string, unknown>;
  creative_alt_text?: string | null;
  timezone?: string;
  popup_enabled?: boolean;
  popup_frequency?: 'every_visit' | 'session' | 'daily';
  starts_at?: string | null;
  ends_at?: string | null;
  cta_label?: string | null;
  cta_url?: string | null;
  priority?: number;
  created_at?: string;
  updated_at?: string;
};

export type Coupon = {
  id: string;
  code: string;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  min_order: number;
  max_discount: number;
  expiry: string | null;
  usage_limit: number;
  used_count: number;
  is_active: boolean;
};

export type Review = {
  id: string;
  product_id: string;
  customer_name: string;
  rating: number;
  comment: string | null;
  is_demo: boolean;
  created_at: string;
};

export type Address = {
  id: string;
  user_id: string;
  label: string;
  name: string;
  phone: string;
  address: string;
  city: string | null;
  state: string | null;
  pincode: string | null;
  landmark: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Preparing'
  | 'Ready for Delivery'
  | 'Packed'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Rejected';

export type Order = {
  id: string;
  order_number: string;
  user_id: string;
  status: OrderStatus;
  subtotal: number;
  discount: number;
  delivery_fee: number;
  tax: number;
  total: number;
  payment_method: string;
  payment_status: string;
  address: Address | null;
  created_at: string;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  delivery_boy_id?: string | null;
  delivered_at?: string | null;
  courier?: string | null;
  tracking_number?: string | null;
  tracking_url?: string | null;
  shipped_at?: string | null;
};

export type RefundRequest = {
  id: string;
  order_id: string;
  user_id: string;
  product_name: string;
  reason: string;
  description: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'processing' | 'completed';
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
};

export type OrderItem = {
  id: string;
  order_id: string;
  product_id: string | null;
  name: string;
  image: string | null;
  unit: string | null;
  price: number;
  quantity: number;
};

export type CartItem = {
  product: Product;
  quantity: number;
};

export type StoreSettings = {
  id: number;
  store_name: string;
  phone: string;
  whatsapp: string;
  address: string;
  opening_hours: string;
  opening_time?: string | null;
  closing_time?: string | null;
  delivery_radius_km: number;
  store_lat: number | null;
  store_lng: number | null;
  about_text: string;
  trust_statement: string;
  hero_image: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  secondary_phone?: string | null;
  swiggy_url?: string | null;
  zomato_url?: string | null;
  email?: string | null;
};

export type LegalPage = {
  id: string;
  title: string;
  content: string;
  version: string;
  last_updated: string;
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

export type DeveloperLinks = {
  id: number;
  developer_name: string | null;
  developer_url: string | null;
  designer_name: string | null;
  designer_url: string | null;
  official_website: string | null;
  portfolio_url: string | null;
  github_url: string | null;
  linkedin_url: string | null;
  twitter_url: string | null;
  company_name: string | null;
  company_tagline: string | null;
  experience_text: string | null;
  company_location: string | null;
  ceo_name: string | null;
  ceo_title: string | null;
  dev_team_name: string | null;
  dev_description: string | null;
  design_team_name: string | null;
  design_description: string | null;
  expert1_name: string | null;
  expert1_role: string | null;
  expert2_name: string | null;
  expert2_role: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  delivery_credit: string | null;
  cta_text: string | null;
};
