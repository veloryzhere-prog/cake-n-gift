import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Category, CatalogueStatus, Product, ProductCollection, ProductMedia, ProductVariant } from '@/lib/types';

export type Catalog = {
  products: Product[];
  categories: Category[];
};

function throwOnError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function getCatalog(): Promise<Catalog> {
  const [{ data: products, error: productError }, { data: categories, error: categoryError }] = await Promise.all([
    supabase.from('products').select('*').eq('is_active', true).order('name'),
    supabase.from('categories').select('*').eq('is_active', true).order('sort_order').order('name'),
  ]);
  throwOnError(productError);
  throwOnError(categoryError);
  return { products: (products || []) as Product[], categories: (categories || []) as Category[] };
}

export async function getAdminCatalog(): Promise<Catalog> {
  const [{ data: products, error: productError }, { data: categories, error: categoryError }] = await Promise.all([
    supabase.from('products').select('*').order('name'),
    supabase.from('categories').select('*').order('sort_order').order('name'),
  ]);
  throwOnError(productError);
  throwOnError(categoryError);
  return { products: (products || []) as Product[], categories: (categories || []) as Category[] };
}

export async function getCategories() {
  const { data, error } = await supabase.from('categories').select('*').eq('is_active', true).order('sort_order').order('name');
  throwOnError(error);
  return { categories: (data || []) as Category[] };
}

export async function getAdminCategories() {
  const { data, error } = await supabase.from('categories').select('*').order('sort_order').order('name');
  throwOnError(error);
  return { categories: (data || []) as Category[] };
}

export async function getProductByBarcode(code: string) {
  const barcode = code.trim();
  if (!/^[0-9A-Za-z-]{1,64}$/.test(barcode)) {
    throw new Error('Barcode must contain only letters, numbers, or hyphens.');
  }
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .or(`barcode.eq.${barcode},sku.eq.${barcode}`)
    .maybeSingle();
  throwOnError(error);
  return { product: data as Product | null };
}

export async function saveProduct(product: Partial<Product> & Pick<Product, 'name' | 'price' | 'mrp'>): Promise<string> {
  const payload = {
    name: product.name.trim(),
    brand: product.brand || null,
    category_id: product.category_id || null,
    description: product.description || null,
    image: product.image || null,
    images: (product.images ?? (product.image ? [product.image] : [])).filter(Boolean),
    source_url: product.source_url?.trim() || null,
    unit: product.unit || null,
    mrp: Number(product.mrp),
    price: Number(product.price),
    sku: product.sku?.trim() || null,
    barcode: product.barcode?.trim() || null,
    cost_price: Number(product.cost_price || 0),
    is_bestseller: Boolean(product.is_bestseller),
    catalogue_status: product.catalogue_status ?? (product.is_active === false ? 'draft' : 'published'),
    is_active: product.catalogue_status ? product.catalogue_status === 'published' : (product.is_active ?? true),
    ...(product.option_group !== undefined || product.option_label !== undefined ? {option_group: product.option_group?.trim().toLowerCase() || null, option_label: product.option_label?.trim() || null} : {}),
    seo_title: product.seo_title?.trim() || null,
    seo_description: product.seo_description?.trim() || null,
    search_keywords: (product.search_keywords || []).map((keyword) => keyword.trim()).filter(Boolean).slice(0, 30),
  };
  if (product.option_group !== undefined || product.option_label !== undefined) {
    const group = product.option_group?.trim().toLowerCase() || '';
    const label = product.option_label?.trim() || '';
    if (Boolean(group) !== Boolean(label) || (group && !/^[a-z0-9][a-z0-9-]{0,79}$/.test(group)) || label.length > 80) throw new Error('Enter both an option group slug and an option label, or leave both blank.');
  }
  if (!payload.name || !Number.isFinite(payload.price) || payload.price < 0 ||
      !Number.isFinite(payload.mrp) || payload.mrp < payload.price ||
      !Number.isFinite(payload.cost_price) || payload.cost_price < 0) {
    throw new Error('Enter a product name and valid non-negative prices. MRP must be at least the selling price.');
  }

  const result = product.id
    ? await supabase.from('products').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', product.id).select('id').maybeSingle()
    : await supabase.from('products').insert(payload).select('id').single();
  if (result.error?.code === '23505') {
    throw new Error('That SKU or barcode is already assigned to another product.');
  }
  throwOnError(result.error);
  if (!result.data?.id) throw new Error('The product was not saved. Check your admin permissions and try again.');
  return result.data.id as string;
}

export async function setProductActive(id: string, isActive: boolean) {
  const { data, error } = await supabase
    .from('products')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  throwOnError(error);
  if (!data?.id) throw new Error('The product status was not changed. It may no longer exist or your account may not have permission.');
}

export async function setProductsActive(ids: string[], isActive: boolean) {
  const uniqueIds = [...new Set(ids)].filter(Boolean);
  if (uniqueIds.length === 0) return;
  const { data, error } = await supabase
    .from('products')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .in('id', uniqueIds)
    .select('id');
  throwOnError(error);
  if ((data || []).length !== uniqueIds.length) {
    throw new Error(`Updated ${(data || []).length} of ${uniqueIds.length} selected products. Check permissions and refresh the catalogue before retrying.`);
  }
}

export async function setProductCatalogueStatus(id: string, status: CatalogueStatus) {
  const { data, error } = await supabase
    .from('products')
    .update({ catalogue_status: status, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  throwOnError(error);
  if (!data?.id) throw new Error('The catalogue status was not changed. Refresh the product and confirm your publish permission.');
}

export type ProductVariantInput = {
  id?: string;
  variant_name: string;
  sku: string;
  barcode: string;
  attributes: Record<string, string>;
  price_override: string;
  mrp_override: string;
  unit: string;
  sort_order: number;
  is_active: boolean;
};

export async function getProductVariants(productId: string): Promise<ProductVariant[]> {
  const { data, error } = await supabase
    .from('product_variants')
    .select('*')
    .eq('product_id', productId)
    .order('sort_order')
    .order('created_at');
  throwOnError(error);
  return (data || []) as ProductVariant[];
}

export async function saveProductVariants(productId: string, variants: ProductVariantInput[]) {
  if (variants.length > 30) throw new Error('A product can have at most 30 variants.');
  const payload = variants.map((variant, index) => {
    const price = variant.price_override.trim() ? Number(variant.price_override) : null;
    const mrp = variant.mrp_override.trim() ? Number(variant.mrp_override) : null;
    if (!variant.variant_name.trim()) throw new Error(`Variant ${index + 1}: enter an option name.`);
    if (variant.variant_name.trim().length > 120) throw new Error(`Variant ${index + 1}: name must be at most 120 characters.`);
    if (price !== null && (!Number.isFinite(price) || price < 0 || price > 99999999.99)) throw new Error(`Variant ${index + 1}: price must be between 0 and 99,999,999.99.`);
    if (mrp !== null && (!Number.isFinite(mrp) || mrp < 0 || mrp > 99999999.99)) throw new Error(`Variant ${index + 1}: MRP must be between 0 and 99,999,999.99.`);
    if (price !== null && mrp !== null && mrp < price) throw new Error(`Variant ${index + 1}: MRP must be at least its price.`);
    const attributes = Object.fromEntries(Object.entries(variant.attributes || {}).map(([key, value]) => [key.trim(), value.trim()]).filter(([key, value]) => key && value));
    if (JSON.stringify(attributes).length > 1800) throw new Error(`Variant ${index + 1}: attributes are too long.`);
    return {
      ...(variant.id ? { id: variant.id } : {}),
      variant_name: variant.variant_name.trim(),
      sku: variant.sku.trim() || null,
      barcode: variant.barcode.trim() || null,
      attributes,
      price_override: price,
      mrp_override: mrp,
      unit: variant.unit.trim() || null,
      sort_order: Number.isInteger(variant.sort_order) ? variant.sort_order : index * 10,
      is_active: variant.is_active,
    };
  });
  const { error } = await supabase.rpc('save_product_variants', {
    p_product_id: productId,
    p_variants: payload,
  });
  if (error?.code === '23505') throw new Error('A variant SKU or barcode is already assigned to another product or variant.');
  throwOnError(error);
}

export async function getProductMedia(productId: string): Promise<ProductMedia[]> {
  const { data, error } = await supabase
    .from('product_media')
    .select('*')
    .eq('product_id', productId)
    .order('sort_order')
    .order('created_at');
  throwOnError(error);
  return (data || []) as ProductMedia[];
}

export async function replaceProductMedia(productId: string, images: Array<{
  image_url: string;
  storage_path?: string | null;
  alt_text: string;
  mime_type?: string | null;
  file_size_bytes?: number | null;
  width?: number | null;
  height?: number | null;
  is_primary: boolean;
  sort_order: number;
}>) {
  if (images.length > 8) throw new Error('A product can have at most 8 media items.');
  const primaryCount = images.filter((image) => image.is_primary).length;
  if (primaryCount > 1) throw new Error('Only one primary product image is allowed.');
  const { error } = await supabase.rpc('replace_product_media', {
    p_product_id: productId,
    p_items: images,
  });
  throwOnError(error);
}

export async function getAdminCollections(): Promise<ProductCollection[]> {
  const { data, error } = await supabase.from('product_collections').select('*').order('sort_order').order('title');
  throwOnError(error);
  return (data || []) as ProductCollection[];
}

export async function getPublishedCollections(): Promise<ProductCollection[]> {
  const { data, error } = await supabase
    .from('product_collections')
    .select('*')
    .eq('catalogue_status', 'published')
    .order('sort_order')
    .order('title')
    .limit(12);
  throwOnError(error);
  return (data || []) as ProductCollection[];
}

export async function getPublishedCollection(slug: string): Promise<ProductCollection | null> {
  const { data, error } = await supabase
    .from('product_collections')
    .select('*')
    .eq('slug', slug)
    .eq('catalogue_status', 'published')
    .maybeSingle();
  throwOnError(error);
  return data as ProductCollection | null;
}

export async function getCollectionProductIds(collectionId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('product_collection_items')
    .select('product_id')
    .eq('collection_id', collectionId)
    .order('sort_order');
  throwOnError(error);
  return (data || []).map((row) => row.product_id as string);
}

export async function saveProductCollection(input: {
  id?: string;
  title: string;
  slug: string;
  description: string;
  image_url: string;
  collection_type: 'manual' | 'rule';
  rule_definition: ProductCollection['rule_definition'];
  catalogue_status: CatalogueStatus;
  sort_order: number;
  product_ids: string[];
}) {
  const title = input.title.trim();
  const slug = input.slug.trim().toLowerCase();
  if (!title) throw new Error('Collection title is required.');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('Use a URL-safe slug containing lowercase letters, numbers and hyphens.');
  if (input.product_ids.length > 200) throw new Error('A collection can contain at most 200 products.');
  const { data, error } = await supabase.rpc('save_product_collection', {
    p_id: input.id || null,
    p_title: title,
    p_slug: slug,
    p_description: input.description.trim(),
    p_image_url: input.image_url.trim() || null,
    p_collection_type: input.collection_type,
    p_rule_definition: input.collection_type === 'rule' ? input.rule_definition : {},
    p_catalogue_status: input.catalogue_status,
    p_sort_order: input.sort_order,
    p_product_ids: input.collection_type === 'manual' ? input.product_ids : [],
  });
  if (error?.code === '23505') throw new Error('That collection URL is already in use.');
  throwOnError(error);
  if (!data) throw new Error('The collection was not saved. Check your catalogue permissions.');
  return data as string;
}
export async function saveCategory(category: { id?: string; name: string; image?: string | null; sort_order?: number; parent_id?: string | null }) {
  const name = category.name.trim();
  if (!name) throw new Error('Category name is required.');
  const slug = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!category.id && !slug) throw new Error('Category name must contain at least one letter or number.');
  const commonPayload = {
    name,
    image: category.image?.trim() || null,
    ...(Number.isInteger(category.sort_order) ? { sort_order: category.sort_order } : {}),
    parent_id: category.parent_id || null,
  };
  // Keep an existing category slug stable so external links and saved routes do not break on rename.
  const result = category.id
    ? await supabase.from('categories').update(commonPayload).eq('id', category.id).select('id').maybeSingle()
    : await supabase.from('categories').insert({ ...commonPayload, slug }).select('id').single();
  if (result.error?.code === '23505') throw new Error('A category with this URL slug already exists. Choose a different name.');
  throwOnError(result.error);
  if (!result.data?.id) throw new Error('The category was not saved. Check your admin permissions and try again.');
}

export async function setCategoryActive(id: string, isActive: boolean) {
  const { data, error } = await supabase
    .from('categories')
    .update({ is_active: isActive })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  throwOnError(error);
  if (!data?.id) throw new Error('The category status was not changed. It may no longer exist or your account may not have permission.');
}

export function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog>({ products: [], categories: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getCatalog()
      .then((result) => {
        if (active) setCatalog(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Store catalog could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return { ...catalog, loading, error };
}
