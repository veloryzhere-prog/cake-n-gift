import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { formatPrice } from '@/lib/utils';
import { AlertTriangle, Archive, Download, ImagePlus, Loader2, Plus, Pencil, Search, Upload, X } from 'lucide-react';
import type { Product, Category } from '@/lib/types';
import BarcodeScanner from '@/components/BarcodeScanner2';
import { getAdminCatalog, getProductByBarcode, getProductMedia, getProductVariants, replaceProductMedia, saveProduct, saveProductVariants, setProductCatalogueStatus, setProductsActive, type ProductVariantInput } from '@/lib/commerce';
import { getFunctionErrorMessage, supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import SavedViewsBar from '@/components/admin/SavedViewsBar';
import ProductVariantsEditor from '@/components/admin/ProductVariantsEditor';
import ProductCsvImportDialog from '@/components/admin/ProductCsvImportDialog';

type ProductImageSelection = { id: string; url: string; file?: File; storagePath?: string | null; mimeType?: string | null; fileSizeBytes?: number | null; width?: number | null; height?: number | null; altText?: string };
type PreparedProductImage = { file: File; width: number | null; height: number | null };

async function prepareProductImage(file: File): Promise<PreparedProductImage> {
  if (typeof createImageBitmap !== 'function') return { file, width: null, height: null };
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { return { file, width: null, height: null }; }
  try {
    const width = bitmap.width;
    const height = bitmap.height;
    if (width < 1 || height < 1 || width * height > 80_000_000) throw new Error(`${file.name}: image dimensions are too large to process safely.`);
    const scale = Math.min(1, 1800 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) return { file, width, height };
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const webp = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.84));
    if (!webp || webp.size >= file.size) return { file, width, height };
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'product-image';
    return { file: new File([webp], `${baseName}.webp`, { type: 'image/webp', lastModified: Date.now() }), width, height };
  } finally { bitmap.close(); }
}

type MarketplaceMetadata = {
  source_url: string;
  platform: string;
  title: string | null;
  brand: string | null;
  category: string | null;
  sku: string | null;
  barcode: string | null;
  description?: string | null;
  images?: string[];
  price: number | null;
  price_currency: string | null;
};

const MAX_PRODUCT_IMAGES = 8;
const MAX_IMAGE_FILE_SIZE = 5 * 1024 * 1024;
const PRODUCT_PAGE_SIZE = 25;
type ProductStatusFilter = 'all' | 'published' | 'draft' | 'archived' | 'active' | 'inactive' | 'low_stock' | 'bestseller';
type ProductSort = 'name_asc' | 'name_desc' | 'price_asc' | 'price_desc' | 'stock_asc' | 'stock_desc' | 'newest';

function csvCell(value: unknown) {
  const text = String(value ?? '');
  const safe = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadProductsCsv(products: Product[], categories: Category[]) {
  // Catalogue export is round-trip compatible with the import template. Stock is
  // intentionally excluded: inventory is changed only through movement workflows.
  const headers = ['Name', 'Brand', 'Category', 'SKU', 'Barcode', 'Unit', 'Selling Price', 'MRP', 'Cost Price', 'Description', 'Image URL', 'Bestseller', 'Status', 'SEO Title', 'SEO Description', 'Search Keywords'];
  const rows = products.map((product) => [
    product.name, product.brand, categories.find((category) => category.id === product.category_id)?.name || '', product.sku, product.barcode, product.unit,
    product.price, product.mrp, product.cost_price ?? '', product.description, product.image,
    product.is_bestseller ? 'Yes' : 'No', product.catalogue_status || (product.is_active ? 'published' : 'draft'),
    product.seo_title, product.seo_description, (product.search_keywords || []).join('; '),
  ]);
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `daily-shop-products-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function releaseLocalPreviews(images: ProductImageSelection[]) {
  images.forEach((image) => {
    if (image.file && image.url.startsWith('blob:')) URL.revokeObjectURL(image.url);
  });
}

export default function AdminProducts() {
  const [searchParams] = useSearchParams();
  const { showToast, userId } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<ProductStatusFilter>('all');
  const [sortBy, setSortBy] = useState<ProductSort>('name_asc');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState({
    name: '', brand: '', category_id: '', description: '', image: '', source_url: '',
    unit: '', mrp: '', price: '', sku: '', barcode: '', cost_price: '', is_bestseller: false,
    catalogue_status: 'draft' as 'draft' | 'published' | 'archived', seo_title: '', seo_description: '', search_keywords: '', option_group: '', option_label: '',
  });
  const [imageSelections, setImageSelections] = useState<ProductImageSelection[]>([]);
  const [variants, setVariants] = useState<ProductVariantInput[]>([]);
  const [variantsLoading, setVariantsLoading] = useState(false);
  const [variantsLoadError, setVariantsLoadError] = useState('');
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaLoadError, setMediaLoadError] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [selectedImageId, setSelectedImageId] = useState('');
  const [includeMarketplaceContent, setIncludeMarketplaceContent] = useState(false);
  const [importingMetadata, setImportingMetadata] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const [marketplaceReferencePrice, setMarketplaceReferencePrice] = useState<string | null>(null);
  const imageSelectionsRef = useRef<ProductImageSelection[]>([]);

  useEffect(() => {
    const query = searchParams.get('q') || '';
    setSearch(query);
    setCurrentPage(1);
  }, [searchParams]);

  // Barcode scanner states
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerBusy, setScannerBusy] = useState(false);
  const [scannerMessage, setScannerMessage] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  useEffect(() => {
    imageSelectionsRef.current = imageSelections;
  }, [imageSelections]);

  useEffect(() => () => releaseLocalPreviews(imageSelectionsRef.current), []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { products: prods, categories: cats } = await getAdminCatalog();
      setProducts(prods);
      setCategories(cats);
      setSelectedIds((current) => current.filter((id) => prods.some((product) => product.id === id)));
      setCurrentPage(1);
      setLoadError('');
    } catch (error) {
      console.error('Could not load the admin catalog', error);
      setLoadError('Products could not be loaded. Check the admin data connection and try again.');
      showToast(error instanceof Error ? error.message : 'Failed to load products.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { void load(); }, [load]);

  const resetProductImages = () => {
    releaseLocalPreviews(imageSelections);
    setImageSelections([]);
    setSelectedImageId('');
  };

  const populateProductForm = (product: Product) => {
    resetProductImages();
    const urls = [...(product.image ? [product.image] : []), ...(product.images || [])]
      .filter((url, index, list) => Boolean(url) && list.indexOf(url) === index);
    const selections = urls.map((url, index) => ({ id: `saved-${product.id}-${index}`, url }));
    setImageSelections(selections);
    setSelectedImageId(selections[0]?.id || '');
    setForm({
      name: product.name || '',
      brand: product.brand || '',
      category_id: product.category_id || '',
      description: product.description || '',
      image: product.image || '',
      source_url: product.source_url || '',
      unit: product.unit || '',
      mrp: String(product.mrp || ''),
      price: String(product.price || ''),
      sku: product.sku || '',
      barcode: product.barcode || '',
      cost_price: String(product.cost_price || 0),
      is_bestseller: product.is_bestseller || false,
      catalogue_status: product.catalogue_status || (product.is_active ? 'published' : 'draft'),
      seo_title: product.seo_title || '',
      seo_description: product.seo_description || '',
      search_keywords: (product.search_keywords || []).join(', '),
      option_group: product.option_group || '', option_label: product.option_label || '',
    });
    setImportMessage('');
    setMarketplaceReferencePrice(null);
    setIncludeMarketplaceContent(false);
  };

  const openAdd = () => {
    resetProductImages();
    setVariants([]);
    setVariantsLoadError('');
    setVariantsLoading(false);
    setMediaLoading(false);
    setMediaLoadError('');
    setEditing(null);
    setForm({ name: '', brand: '', category_id: '', description: '', image: '', source_url: '', unit: '', mrp: '', price: '', sku: '', barcode: '', cost_price: '', is_bestseller: false, catalogue_status: 'draft', seo_title: '', seo_description: '', search_keywords: '', option_group: '', option_label: '' });
    setImportMessage('');
    setMarketplaceReferencePrice(null);
    setIncludeMarketplaceContent(false);
    setShowForm(true);
  };

  const openEdit = async (p: Product) => {
    setEditing(p);
    populateProductForm(p);
    setVariants([]);
    setVariantsLoadError('');
    setMediaLoadError('');
    setVariantsLoading(true);
    setMediaLoading(true);
    setShowForm(true);
    try {
      const [existingVariants, existingMedia] = await Promise.all([getProductVariants(p.id), getProductMedia(p.id)]);
      setVariants(existingVariants.map((variant) => ({
        id: variant.id, variant_name: variant.variant_name, sku: variant.sku || '', barcode: variant.barcode || '',
        attributes: variant.attributes || {}, price_override: variant.price_override === null ? '' : String(variant.price_override),
        mrp_override: variant.mrp_override === null ? '' : String(variant.mrp_override), unit: variant.unit || '',
        sort_order: variant.sort_order, is_active: variant.is_active,
      })));
      if (existingMedia.length) {
        const selections: ProductImageSelection[] = existingMedia.map((image) => ({
          id: `media-${image.id}`, url: image.image_url, storagePath: image.storage_path,
          mimeType: image.mime_type, fileSizeBytes: image.file_size_bytes,
          width: image.width, height: image.height, altText: image.alt_text,
        }));
        setImageSelections(selections);
        const primary = existingMedia.find((image) => image.is_primary) || existingMedia[0];
        const primarySelection = selections.find((image) => image.id === `media-${primary.id}`);
        setSelectedImageId(primarySelection?.id || '');
        if (primarySelection) setForm((current) => ({ ...current, image: primarySelection.url }));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load product catalogue details.';
      setVariantsLoadError(message);
      setMediaLoadError(message);
      showToast(message, 'error');
    } finally {
      setVariantsLoading(false);
      setMediaLoading(false);
    }
  };

  const closeForm = () => {
    if (savingProduct || importingMetadata || variantsLoading || mediaLoading) return;
    resetProductImages();
    setVariants([]);
    setVariantsLoadError('');
    setVariantsLoading(false);
    setMediaLoading(false);
    setMediaLoadError('');
    setShowForm(false);
    setImportMessage('');
    setMarketplaceReferencePrice(null);
    setIncludeMarketplaceContent(false);
  };

  const handleDetectedBarcode = async (code: string) => {
    if (scannerBusy) return;
    setScannerBusy(true);
    setScanError(null);
    setScannerMessage('Validating barcode…');

    const barcode = String(code).trim();
    // Basic validation: allow digits and alnum for code128, length 8-13+
    const valid = /^[0-9A-Za-z-]{8,30}$/.test(barcode);
    if (!valid) {
      setScanError('Scanned code appears invalid');
      setScannerMessage(null);
      setScannerBusy(false);
      return;
    }

    try {
      // Check if product with this SKU/barcode exists
      const { product: existing } = await getProductByBarcode(barcode);
      if (existing) {
        // Reuse the full edit loader so existing variants are not accidentally cleared.
        await openEdit(existing);
        setScannerMessage('Product already exists — opened for update');
      } else {
        // Not found — populate sku and stay on add form
        setEditing(null);
        setForm((f) => ({ ...f, sku: f.sku || barcode, barcode }));
        setScannerMessage('Barcode added to form');
      }
    } catch (err: unknown) {
      setScanError(err instanceof Error ? err.message : String(err));
    } finally {
      setScannerBusy(false);
      // Close scanner after brief delay to allow admin to see message
      setTimeout(() => {
        setScannerOpen(false);
        setScannerMessage(null);
      }, 900);
    }
  };

  const handleStartScanner = () => {
    if (scannerOpen) return;
    setScanError(null);
    setScannerMessage(null);
    setScannerOpen(true);
  };

  const handleCloseScanner = () => {
    setScannerOpen(false);
    setScannerBusy(false);
    setScannerMessage(null);
    setScanError(null);
  };

  const importMarketplaceMetadata = async () => {
    const url = form.source_url.trim();
    if (!url) {
      setImportMessage('Paste an Amazon, Flipkart, or Blinkit product link first.');
      return;
    }

    setImportingMetadata(true);
    setImportMessage('');
    setMarketplaceReferencePrice(null);
    try {
      const { data, error } = await supabase.functions.invoke<MarketplaceMetadata>('fetch-product-metadata', {
        body: { url, includeCreative: includeMarketplaceContent },
      });
      if (error) {
        throw new Error(await getFunctionErrorMessage(
          error,
          'Could not import product details. You can continue entering them manually.',
          'The product import function is unreachable. Confirm fetch-product-metadata is deployed in Supabase, then try again.',
        ));
      }
      if (!data) throw new Error('The marketplace did not return product details.');

      const knownUrls = new Set(imageSelections.map((image) => image.url));
      const importedImageUrls = includeMarketplaceContent
        ? (data.images || []).filter((image) => {
          try {
            return new URL(image).protocol === 'https:';
          } catch {
            return false;
          }
        })
        : [];
      const imports = importedImageUrls
        .filter((image) => !knownUrls.has(image))
        .slice(0, Math.max(0, MAX_PRODUCT_IMAGES - imageSelections.length))
        .map((url) => ({ id: crypto.randomUUID(), url }));
      const firstImportedUrl = importedImageUrls.find((image) => !knownUrls.has(image)) || importedImageUrls[0];
      const importedPrimary = firstImportedUrl
        ? imageSelections.find((image) => image.url === firstImportedUrl) || imports.find((image) => image.url === firstImportedUrl)
        : undefined;
      setImageSelections((current) => [...current, ...imports]);
      if (importedPrimary) setSelectedImageId(importedPrimary.id);

      const matchingCategory = categories.find(
        (category) => category.name.toLowerCase() === (data.category || '').toLowerCase()
      );
      setForm((current) => ({
        ...current,
        name: data.title || current.name,
        brand: data.brand || current.brand,
        sku: data.sku || current.sku,
        barcode: data.barcode || current.barcode,
        description: includeMarketplaceContent ? data.description || current.description : current.description,
        category_id: matchingCategory?.id || current.category_id,
        image: importedPrimary?.url || current.image,
        source_url: data.source_url || url,
      }));
      setMarketplaceReferencePrice(
        data.price === null
          ? null
          : `${data.price_currency || ''} ${data.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}`.trim()
      );
      setImportMessage(`Imported available details from ${data.platform}. Review them before saving.`);
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : 'Product details could not be imported.');
    } finally {
      setImportingMetadata(false);
    }
  };

  const addProductImages = (files: FileList | null) => {
    if (!files?.length) return;
    const remaining = MAX_PRODUCT_IMAGES - imageSelections.length;
    if (remaining <= 0) {
      showToast(`A product can have up to ${MAX_PRODUCT_IMAGES} images.`, 'error');
      return;
    }
    const selectedFiles = Array.from(files);
    const acceptedFiles = selectedFiles.slice(0, remaining).filter((file) => {
      const supportedType = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type);
      if (!supportedType || file.size === 0 || file.size > MAX_IMAGE_FILE_SIZE) {
        showToast(`${file.name}: choose a JPG, PNG, WebP, or AVIF image no larger than 5 MB.`, 'error');
        return false;
      }
      return true;
    });
    if (selectedFiles.length > remaining) {
      showToast(`Only the first ${remaining} selected image(s) were added; products support up to ${MAX_PRODUCT_IMAGES} images.`, 'info');
    }
    const added = acceptedFiles.map((file) => ({
      id: crypto.randomUUID(),
      url: URL.createObjectURL(file),
      file,
    }));
    setImageSelections((current) => [...current, ...added]);
    if (!selectedImageId && added[0]) {
      setSelectedImageId(added[0].id);
      setForm((current) => ({ ...current, image: added[0].url }));
    }
  };

  const removeProductImage = (imageId: string) => {
    const image = imageSelections.find((item) => item.id === imageId);
    if (image?.file && image.url.startsWith('blob:')) URL.revokeObjectURL(image.url);
    const remaining = imageSelections.filter((item) => item.id !== imageId);
    setImageSelections(remaining);
    if (selectedImageId === imageId) {
      const next = remaining[0];
      setSelectedImageId(next?.id || '');
      setForm((current) => ({ ...current, image: next?.url || '' }));
    }
  };

  const chooseProductImage = (image: ProductImageSelection) => {
    setSelectedImageId(image.id);
    setForm((current) => ({ ...current, image: image.url }));
  };

  const save = async () => {
    if (savingProduct || importingMetadata || variantsLoading || variantsLoadError || mediaLoading || mediaLoadError) return;
    const mrp = Number(form.mrp);
    const price = Number(form.price);
    const costPrice = form.cost_price.trim() ? Number(form.cost_price) : 0;
    if (!form.name.trim()) {
      showToast('Product name is required.', 'error');
      return;
    }
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(mrp) || mrp <= 0 || mrp < price) {
      showToast('Enter a selling price greater than zero and an MRP at least as high as the selling price.', 'error');
      return;
    }
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      showToast('Cost price must be zero or greater.', 'error');
      return;
    }
    const enteredImage = form.image.trim();
    const enteredImageIsLocal = imageSelections.some((image) => image.file && image.url === enteredImage);
    if (enteredImage && !enteredImageIsLocal) {
      try { if (new URL(enteredImage).protocol !== 'https:') throw new Error(); }
      catch { showToast('Product image URL must be a valid HTTPS URL.', 'error'); return; }
    }
    const invalidSavedImage = imageSelections.find((image) => !image.file && (() => {
      try { return new URL(image.url).protocol !== 'https:'; } catch { return true; }
    })());
    if (invalidSavedImage) {
      showToast('Every existing product image must use a valid HTTPS URL.', 'error');
      return;
    }
    setSavingProduct(true);
    const uploadedPaths: string[] = [];
    let savedProductId: string | null = null;
    try {
      const savedImages: { id: string; url: string; storagePath: string | null; file: File | null; width: number | null; height: number | null; mimeType: string | null; fileSizeBytes: number | null; altText: string }[] = [];
      for (const image of imageSelections) {
        if (!image.file) {
          savedImages.push({ id: image.id, url: image.url, storagePath: image.storagePath || null, file: null, width: image.width ?? null, height: image.height ?? null, mimeType: image.mimeType || null, fileSizeBytes: image.fileSizeBytes ?? null, altText: image.altText || `${form.name.trim()} product image` });
          continue;
        }
        const prepared = await prepareProductImage(image.file);
        const extension = prepared.file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        const path = `products/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from('media')
          .upload(path, prepared.file, { contentType: prepared.file.type, upsert: false });
        if (uploadError) throw uploadError;
        uploadedPaths.push(path);
        const { data } = supabase.storage.from('media').getPublicUrl(path);
        savedImages.push({ id: image.id, url: data.publicUrl, storagePath: path, file: prepared.file, width: prepared.width, height: prepared.height, mimeType: prepared.file.type, fileSizeBytes: prepared.file.size, altText: `${form.name.trim()} product image` });
      }

      const galleryImages = savedImages.map((image) => image.url);
      const primaryImage = (savedImages.find((image) => image.id === selectedImageId)?.url || enteredImage || galleryImages[0] || '').trim();
      const images = [
        ...(primaryImage ? [primaryImage] : []),
        ...galleryImages.filter((image) => image !== primaryImage),
      ].filter((image, index, list) => list.indexOf(image) === index);
      savedProductId = await saveProduct({
        name: form.name,
        brand: form.brand || null,
        category_id: form.category_id || null,
        description: form.description || null,
        image: primaryImage || null,
        images,
        source_url: form.source_url.trim() || null,
        unit: form.unit || null,
        mrp,
        price,
        sku: form.sku || null,
        barcode: form.barcode || null,
        cost_price: costPrice,
        is_bestseller: form.is_bestseller,
        catalogue_status: form.catalogue_status,
        option_group: form.option_group, option_label: form.option_label,
        seo_title: form.seo_title,
        seo_description: form.seo_description,
        search_keywords: form.search_keywords.split(',').map((keyword) => keyword.trim()).filter(Boolean).slice(0, 30),
        is_active: form.catalogue_status === 'published',
        id: editing?.id,
      });
      if (!editing) {
        setEditing({ id: savedProductId, name: form.name, brand: form.brand || null, category_id: form.category_id || null, description: form.description || null, image: primaryImage || null, images, source_url: form.source_url || null, unit: form.unit || null, mrp, price, stock: 0, low_stock_threshold: 10, sku: form.sku || null, barcode: form.barcode || null, cost_price: costPrice, is_active: form.catalogue_status === 'published', catalogue_status: form.catalogue_status, is_bestseller: form.is_bestseller, rating: 0, created_at: new Date().toISOString() });
      }
      await saveProductVariants(savedProductId, variants);
      await replaceProductMedia(savedProductId, savedImages.map((image, index) => ({
        image_url: image.url, storage_path: image.storagePath, alt_text: image.altText || `${form.name.trim()} product image ${index + 1}`,
        mime_type: image.mimeType || null, file_size_bytes: image.fileSizeBytes ?? null, width: image.width, height: image.height,
        is_primary: image.url === primaryImage, sort_order: index * 10,
      })));
    } catch (error) {
      if (uploadedPaths.length && !savedProductId) {
        try {
          const { error: cleanupError } = await supabase.storage.from('media').remove(uploadedPaths);
          if (cleanupError) console.error('Could not clean up product images after a failed save.', cleanupError);
        } catch (cleanupError) {
          console.error('Could not clean up product images after a failed save.', cleanupError);
        }
      }
      setSavingProduct(false);
      showToast(error instanceof Error ? error.message : 'Failed to save product', 'error');
      return;
    }
    releaseLocalPreviews(imageSelections);
    setImageSelections([]);
    setSelectedImageId('');
    setShowForm(false);
    await load();
    setSavingProduct(false);
  };

  const del = async (id: string) => {
    if (!confirm('Archive this product? It will be hidden from the customer catalogue while retaining historical order references.')) return;
    try {
      await setProductCatalogueStatus(id, 'archived');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to archive product.', 'error');
    }
  };

  const filtered = products.filter((product) => {
    const query = search.trim().toLowerCase();
    const categoryName = categories.find((category) => category.id === product.category_id)?.name || '';
    const matchesSearch = !query || [product.name, product.brand, product.sku, product.barcode, product.description, categoryName]
      .some((value) => (value || '').toLowerCase().includes(query));
    const matchesCategory = categoryFilter === 'all' || product.category_id === categoryFilter;
    const status = product.catalogue_status || (product.is_active ? 'published' : 'draft');
    const matchesStatus = statusFilter === 'all'
      || (statusFilter === 'active' && product.is_active)
      || (statusFilter === 'inactive' && !product.is_active)
      || (statusFilter === 'published' && status === 'published')
      || (statusFilter === 'draft' && status === 'draft')
      || (statusFilter === 'archived' && status === 'archived')
      || (statusFilter === 'low_stock' && product.is_active && product.stock <= product.low_stock_threshold)
      || (statusFilter === 'bestseller' && product.is_bestseller);
    return matchesSearch && matchesCategory && matchesStatus;
  }).sort((a, b) => {
    switch (sortBy) {
      case 'name_desc': return b.name.localeCompare(a.name);
      case 'price_asc': return a.price - b.price;
      case 'price_desc': return b.price - a.price;
      case 'stock_asc': return a.stock - b.stock;
      case 'stock_desc': return b.stock - a.stock;
      case 'newest': return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      default: return a.name.localeCompare(b.name);
    }
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PRODUCT_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageProducts = filtered.slice((safePage - 1) * PRODUCT_PAGE_SIZE, safePage * PRODUCT_PAGE_SIZE);
  const activeCount = products.filter((product) => product.is_active).length;
  const inactiveCount = products.length - activeCount;
  const lowStockCount = products.filter((product) => product.is_active && product.stock <= product.low_stock_threshold).length;
  const missingSkuCount = products.filter((product) => !product.sku?.trim()).length;
  const missingImageCount = products.filter((product) => !product.image?.trim()).length;
  const uncategorisedCount = products.filter((product) => !product.category_id).length;
  const selectedVisibleCount = pageProducts.filter((product) => selectedIds.includes(product.id)).length;

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((selected) => selected !== id) : [...current, id]);
  };

  const toggleSelectVisible = () => {
    const visibleIds = pageProducts.map((product) => product.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    setSelectedIds((current) => allSelected
      ? current.filter((id) => !visibleIds.includes(id))
      : [...new Set([...current, ...visibleIds])]);
  };

  const runBulkStatus = async (isActive: boolean) => {
    const targets = products.filter((product) => selectedIds.includes(product.id) && product.is_active !== isActive);
    if (!targets.length) {
      showToast(`Selected products are already ${isActive ? 'active' : 'inactive'}.`, 'info');
      return;
    }
    const action = isActive ? 'activate' : 'deactivate';
    if (!confirm(`${isActive ? 'Activate' : 'Deactivate'} ${targets.length} selected product(s)?`)) return;
    setBulkSaving(true);
    try {
      await setProductsActive(targets.map((product) => product.id), isActive);
      setSelectedIds([]);
      showToast(`${targets.length} product(s) ${isActive ? 'activated' : 'deactivated'}.`);
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : `Could not ${action} selected products.`, 'error');
    } finally {
      setBulkSaving(false);
    }
  };

  const exportProducts = () => {
    const exportRows = selectedIds.length
      ? filtered.filter((product) => selectedIds.includes(product.id))
      : filtered;
    if (!exportRows.length) {
      showToast('There are no products to export.', 'info');
      return;
    }
    downloadProductsCsv(exportRows, categories);
    showToast(`Exported ${exportRows.length} product(s).`);
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#899188]">Catalogue management</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Products</h1>
          <p className="mt-1 text-sm text-gray-500">Manage product information, pricing, visibility and catalogue quality.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowImport(true)} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            <Upload className="h-4 w-4" /> Import CSV
          </button>
          <button type="button" onClick={exportProducts} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <button onClick={openAdd} className="flex items-center gap-2 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800">
            <Plus className="h-4 w-4" /> Add Product
          </button>
        </div>
      </div>

      <SavedViewsBar scope="products" userId={userId} currentValue={{ search, categoryFilter, statusFilter, sortBy }} onApply={(view) => { setSearch(view.search || ''); setCategoryFilter(view.categoryFilter || 'all'); setStatusFilter((view.statusFilter as ProductStatusFilter) || 'all'); setSortBy((view.sortBy as ProductSort) || 'name_asc'); setCurrentPage(1); setSelectedIds([]); }} />

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="rounded-2xl border border-gray-100 bg-white p-4"><div className="text-xs font-medium text-gray-500">Total products</div><div className="mt-1 text-2xl font-bold text-gray-900">{products.length}</div><div className="mt-1 text-xs text-gray-400">All catalogue records</div></div>
        <div className="rounded-2xl border border-gray-100 bg-white p-4"><div className="text-xs font-medium text-gray-500">Active</div><div className="mt-1 text-2xl font-bold text-emerald-700">{activeCount}</div><div className="mt-1 text-xs text-gray-400">Visible in active catalogue</div></div>
        <div className="rounded-2xl border border-gray-100 bg-white p-4"><div className="text-xs font-medium text-gray-500">Low stock</div><div className="mt-1 text-2xl font-bold text-amber-700">{lowStockCount}</div><div className="mt-1 text-xs text-gray-400">At or below product threshold</div></div>
        <div className="rounded-2xl border border-gray-100 bg-white p-4"><div className="text-xs font-medium text-gray-500">Inactive</div><div className="mt-1 text-2xl font-bold text-gray-700">{inactiveCount}</div><div className="mt-1 text-xs text-gray-400">Hidden from customer catalogue</div></div>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2.5">
          <span className="text-xs font-medium text-amber-900">Missing SKU</span>
          <span className="text-sm font-bold tabular-nums text-amber-900">{missingSkuCount}</span>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-3 py-2.5">
          <span className="text-xs font-medium text-gray-700">Missing primary image</span>
          <span className="text-sm font-bold tabular-nums text-gray-900">{missingImageCount}</span>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-3 py-2.5">
          <span className="text-xs font-medium text-gray-700">Uncategorised</span>
          <span className="text-sm font-bold tabular-nums text-gray-900">{uncategorisedCount}</span>
        </div>
      </div>

      <div className="mb-4 rounded-2xl border border-gray-100 bg-white p-3">
        <div className="grid gap-2 lg:grid-cols-[minmax(220px,1.7fr)_minmax(160px,1fr)_minmax(150px,0.9fr)_minmax(150px,0.9fr)]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input aria-label="Search catalogue" placeholder="Search name, brand, SKU, barcode or category..." value={search} onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); setSelectedIds([]); }} className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-green-600" />
          </div>
          <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setCurrentPage(1); setSelectedIds([]); }} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-green-600">
            <option value="all">All categories</option>
            {categories.filter((category) => category.is_active).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <select aria-label="Filter product status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as ProductStatusFilter); setCurrentPage(1); setSelectedIds([]); }} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-green-600">
            <option value="all">All statuses</option><option value="published">Published</option><option value="draft">Draft</option><option value="archived">Archived</option><option value="low_stock">Low stock</option><option value="bestseller">Bestsellers</option>
          </select>
          <select aria-label="Sort products" value={sortBy} onChange={(event) => setSortBy(event.target.value as ProductSort)} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-green-600">
            <option value="name_asc">Name: A to Z</option><option value="name_desc">Name: Z to A</option><option value="price_asc">Price: Low to high</option><option value="price_desc">Price: High to low</option><option value="stock_asc">Stock: Low to high</option><option value="stock_desc">Stock: High to low</option><option value="newest">Recently added</option>
          </select>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
          <div className="flex items-center gap-2 text-xs text-gray-500"><span className="font-semibold text-gray-800">{filtered.length}</span> matching products <span aria-hidden="true">·</span> Page {safePage} of {totalPages}</div>
          <div className="flex flex-wrap items-center gap-2">
            {(search || categoryFilter !== 'all' || statusFilter !== 'all') && <button type="button" onClick={() => { setSearch(''); setCategoryFilter('all'); setStatusFilter('all'); setCurrentPage(1); setSelectedIds([]); }} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-gray-500 hover:bg-gray-100 hover:text-gray-900">Clear filters</button>}
            {selectedIds.length > 0 && <><span className="text-xs font-semibold text-gray-600">{selectedIds.length} selected</span><button type="button" disabled={bulkSaving} onClick={() => void runBulkStatus(true)} className="rounded-lg border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">Activate</button><button type="button" disabled={bulkSaving} onClick={() => void runBulkStatus(false)} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">Deactivate</button><button type="button" onClick={() => setSelectedIds([])} className="px-2 py-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900">Clear selection</button></>}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-gray-100" />)}
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">
          <p>{loadError}</p>
          <button onClick={() => void load()} className="mt-3 font-semibold underline">Try again</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-white py-16 text-center text-sm text-gray-500 ring-1 ring-gray-100">
          {products.length === 0 ? (
            <>
              <p>No products have been added yet. Add your first real product to start building the catalog.</p>
              <button
                type="button"
                onClick={openAdd}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700"
              >
                <Plus className="h-4 w-4" /> Add first product
              </button>
            </>
          ) : 'No products match this search.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-gray-100 shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs font-semibold text-gray-500 uppercase">
                <th className="w-10 px-4 py-3"><input aria-label="Select visible products" type="checkbox" checked={pageProducts.length > 0 && selectedVisibleCount === pageProducts.length} ref={(element) => { if (element) element.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < pageProducts.length; }} onChange={toggleSelectVisible} /></th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">SKU / Barcode</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Stock</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pageProducts.map((p) => (
                <tr key={p.id} className={`border-b border-gray-50 hover:bg-gray-50 ${selectedIds.includes(p.id) ? 'bg-green-50/50' : ''}`}>
                  <td className="px-4 py-3"><input aria-label={`Select ${p.name}`} type="checkbox" checked={selectedIds.includes(p.id)} onChange={() => toggleSelected(p.id)} /></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {p.image && <img src={p.image} alt="" className="h-10 w-10 rounded-lg object-cover" />}
                      <div>
                        <div className="font-semibold text-gray-900 line-clamp-1">{p.name}</div>
                        <div className="text-xs text-gray-500">{p.brand} · {p.unit}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{categories.find((category) => category.id === p.category_id)?.name || 'Uncategorised'}</td>
                  <td className="px-4 py-3 text-gray-600">{p.sku || p.barcode || '-'}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-900">{formatPrice(p.price)}</div>
                    <div className="text-xs text-gray-400 line-through">{formatPrice(p.mrp)}</div>
                  </td>
                  <td className="px-4 py-3">
                    {p.stock <= p.low_stock_threshold ? (
                      <span className="flex items-center gap-1 text-orange-600 font-medium">
                        <AlertTriangle className="h-3.5 w-3.5" /> {p.stock}
                      </span>
                    ) : (
                      <span className="text-gray-700">{p.stock}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => void setProductCatalogueStatus(p.id, p.catalogue_status === 'published' ? 'draft' : 'published').then(load).catch((error) => showToast(error instanceof Error ? error.message : 'Could not change publication status.', 'error'))} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${p.catalogue_status === 'published' || (!p.catalogue_status && p.is_active) ? 'bg-green-100 text-green-700' : p.catalogue_status === 'archived' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'}`}>
                      {p.catalogue_status || (p.is_active ? 'published' : 'draft')}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-1">
                      <button onClick={() => openEdit(p)} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-green-600">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button type="button" aria-label={`Archive ${p.name}`} title="Archive product" onClick={() => del(p.id)} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-amber-700">
                        <Archive className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && !loadError && filtered.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-4 py-3">
          <p className="text-xs text-gray-500">Showing {(safePage - 1) * PRODUCT_PAGE_SIZE + 1}–{Math.min(safePage * PRODUCT_PAGE_SIZE, filtered.length)} of {filtered.length} products</p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={safePage <= 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:cursor-not-allowed disabled:opacity-40">Previous</button>
            <span className="min-w-16 text-center text-xs font-semibold text-gray-600">{safePage} / {totalPages}</span>
            <button type="button" disabled={safePage >= totalPages} onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:cursor-not-allowed disabled:opacity-40">Next</button>
          </div>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={closeForm}>
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">{editing ? 'Edit Product' : 'Add Product'}</h2>
              <button type="button" onClick={closeForm} className="rounded-lg p-1 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>
            <fieldset disabled={savingProduct} className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4 sm:col-span-2">
                <label htmlFor="marketplace-product-link" className="mb-2 block text-sm font-semibold text-gray-800">
                  Import from Amazon, Flipkart, or Blinkit
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="marketplace-product-link"
                    type="url"
                    inputMode="url"
                    value={form.source_url}
                    onChange={(event) => setForm((current) => ({ ...current, source_url: event.target.value }))}
                    placeholder="Paste a product link"
                    className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => void importMarketplaceMetadata()}
                    disabled={importingMetadata || !form.source_url.trim()}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {importingMetadata ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    {importingMetadata ? 'Fetching…' : 'Fetch product details'}
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-gray-600">
                  Imports public product identifiers and a price reference. Marketplaces may block automated access or omit fields.
                </p>
                <label className="mt-2 flex items-start gap-2 text-xs leading-relaxed text-gray-700">
                  <input
                    type="checkbox"
                    checked={includeMarketplaceContent}
                    onChange={(event) => setIncludeMarketplaceContent(event.target.checked)}
                    className="mt-0.5 accent-blue-700"
                  />
                  <span>I own or have permission to reuse this listing's description and images; import them when publicly available.</span>
                </label>
                {importMessage && <p role="status" className="mt-2 text-xs font-medium text-gray-700">{importMessage}</p>}
                {marketplaceReferencePrice && (
                  <p className="mt-1 text-xs font-semibold text-gray-700">
                    Marketplace reference price: {marketplaceReferencePrice} — not copied to your store price.
                  </p>
                )}
              </div>
              <input placeholder="Product Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500 sm:col-span-2" />
              <input placeholder="Brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Size / unit (e.g. 500 g, 8 inch)" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500 sm:col-span-2">
                <option value="">Select Category</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input placeholder="MRP *" type="number" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Selling Price *" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Cost Price" type="number" min="0" value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="SKU" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <div className="flex gap-2">
                <input placeholder="Barcode" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className="flex-1 rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
                <button type="button" onClick={handleStartScanner} disabled={scannerOpen} className="whitespace-nowrap rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                  Scan Barcode
                </button>
              </div>
              {scannerMessage && <div className="text-sm text-gray-500">{scannerMessage}</div>}
              {scanError && <div className="text-sm text-red-600">{scanError}</div>}
              <input
                placeholder="Primary image URL (optional)"
                value={form.image}
                onChange={(event) => {
                  setSelectedImageId('');
                  setForm((current) => ({ ...current, image: event.target.value }));
                }}
                className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500 sm:col-span-2"
              />
              <section className="rounded-xl border border-gray-200 p-4 sm:col-span-2" aria-labelledby="product-images-heading">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 id="product-images-heading" className="text-sm font-semibold text-gray-800">Product images</h3>
                    <p className="mt-1 text-xs text-gray-500">Choose up to {MAX_PRODUCT_IMAGES} images. Select one as the main product photo.</p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50">
                    <ImagePlus className="h-4 w-4" /> Select images
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      multiple
                      className="sr-only"
                      onChange={(event) => {
                        addProductImages(event.currentTarget.files);
                        event.currentTarget.value = '';
                      }}
                    />
                  </label>
                </div>
                {imageSelections.length > 0 ? (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {imageSelections.map((image, index) => (
                      <div key={image.id} className="relative overflow-hidden rounded-lg border border-gray-200">
                        <button
                          type="button"
                          aria-pressed={selectedImageId === image.id}
                          onClick={() => chooseProductImage(image)}
                          className={`block w-full text-left ${selectedImageId === image.id ? 'ring-2 ring-inset ring-green-600' : ''}`}
                        >
                          <img src={image.url} alt={`Product image ${index + 1}`} className="aspect-square w-full object-cover" />
                          <span className="block truncate px-2 py-1.5 text-[11px] font-semibold text-gray-700">
                            {selectedImageId === image.id ? 'Main image' : 'Set as main'}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove product image ${index + 1}`}
                          onClick={() => removeProductImage(image.id)}
                          className="absolute right-1 top-1 rounded-full bg-white/95 p-1 text-gray-600 shadow hover:text-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 rounded-lg bg-gray-50 px-3 py-4 text-center text-xs text-gray-500">
                    No gallery images selected. Select product photos you own or have permission to publish.
                  </p>
                )}
              </section>
              <textarea placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500 sm:col-span-2" />
              <div className="sm:col-span-2 grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
                <div className="sm:col-span-2 rounded-xl border border-orange-200 bg-orange-50/50 p-3"><h3 className="font-semibold text-gray-900 text-sm">Purchasable size & flavour options</h3><p className="mt-1 text-xs text-gray-600">Create each purchasable option as its own product with unique SKU, price and stock. Use the same group slug to connect them on the menu.</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Group slug<input maxLength={80} value={form.option_group} onChange={e=>setForm(current=>({...current,option_group:e.target.value}))} placeholder="chocolate-cake" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label><label className="text-xs font-semibold">Customer option label<input maxLength={80} value={form.option_label} onChange={e=>setForm(current=>({...current,option_label:e.target.value}))} placeholder="500 g / chocolate" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label></div></div><div><label htmlFor="catalogue-status" className="mb-1 block text-xs font-semibold text-gray-600">Publication status</label><select id="catalogue-status" value={form.catalogue_status} onChange={(event) => setForm((current) => ({ ...current, catalogue_status: event.target.value as 'draft' | 'published' | 'archived' }))} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500"><option value="draft">Draft — hidden from customers</option><option value="published">Published — visible in catalogue</option><option value="archived">Archived — retained, not sellable</option></select></div>
                <div><label htmlFor="seo-title" className="mb-1 block text-xs font-semibold text-gray-600">SEO title</label><input id="seo-title" maxLength={70} value={form.seo_title} onChange={(event) => setForm((current) => ({ ...current, seo_title: event.target.value }))} placeholder="Search title (optional)" className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" /></div>
                <div className="sm:col-span-2"><label htmlFor="seo-description" className="mb-1 block text-xs font-semibold text-gray-600">SEO description</label><textarea id="seo-description" maxLength={180} rows={2} value={form.seo_description} onChange={(event) => setForm((current) => ({ ...current, seo_description: event.target.value }))} placeholder="Short search-result description" className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" /></div>
                <div className="sm:col-span-2"><label htmlFor="product-keywords" className="mb-1 block text-xs font-semibold text-gray-600">Search keywords</label><input id="product-keywords" value={form.search_keywords} onChange={(event) => setForm((current) => ({ ...current, search_keywords: event.target.value }))} placeholder="apple, fresh fruit, seasonal (comma-separated)" className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" /></div>
              </div>
              <div className="sm:col-span-2">
                {mediaLoading ? <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500" role="status">Loading saved image metadata…</div> : mediaLoadError ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800" role="alert">Saved image metadata could not be loaded. Saving is disabled to protect existing media records. {mediaLoadError}</div> : null}
                {variantsLoading ? <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500" role="status">Loading variant definitions…</div> : variantsLoadError ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800" role="alert">Variants could not be loaded. Close and reopen this editor after checking your connection. Saving is disabled to prevent accidental variant deletion. {variantsLoadError}</div> : <ProductVariantsEditor variants={variants} onChange={setVariants} disabled={savingProduct} />}
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={form.is_bestseller} onChange={(e) => setForm({ ...form, is_bestseller: e.target.checked })} className="accent-green-600" />
                Best Seller
              </label>
            </fieldset>
            <button
              type="button"
              onClick={() => void save()}
              disabled={savingProduct || importingMetadata || variantsLoading || Boolean(variantsLoadError) || mediaLoading || Boolean(mediaLoadError)}
              className="mt-4 w-full rounded-xl bg-green-600 py-3 text-sm font-semibold text-white hover:bg-green-700 disabled:cursor-wait disabled:opacity-60"
            >
              {savingProduct ? 'Saving product…' : editing ? 'Update Product' : 'Add Product'}
            </button>
          </div>
        </div>
      )}

      {showImport && <ProductCsvImportDialog categories={categories} existingProducts={products} onClose={() => setShowImport(false)} onImported={load} />}
      {scannerOpen && <BarcodeScanner onDetected={handleDetectedBarcode} onClose={handleCloseScanner} />}
    </div>
  );
}
