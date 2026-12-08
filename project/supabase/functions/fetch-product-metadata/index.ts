import { createClient } from "@supabase/supabase-js";
import { hasPermission } from "../_shared/permissions.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const allowedDomains = [
  "amazon.in",
  "amazon.com",
  "amzn.in",
  "amzn.to",
  "amzn.eu",
  "flipkart.com",
  "blinkit.com",
];
const maxPageBytes = 2 * 1024 * 1024;
const maxRedirects = 4;

type JsonRecord = Record<string, unknown>;
type ProductMetadata = {
  source_url: string;
  platform: string;
  title: string | null;
  brand: string | null;
  category: string | null;
  sku: string | null;
  barcode: string | null;
  price: number | null;
  price_currency: string | null;
  description?: string | null;
  images?: string[];
};

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function isSupportedUrl(url: URL): boolean {
  return url.protocol === "https:"
    && !url.username
    && !url.password
    && (!url.port || url.port === "443")
    && allowedDomains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
}

export function marketplaceAccessError(status: number): string {
  if (status === 403) {
    return "The marketplace denied automated access (HTTP 403). Use its approved product API/feed or enter the details manually; this importer cannot bypass that restriction.";
  }
  if (status === 404) {
    return "The marketplace says this product page was not found (HTTP 404). Check that the product link is current.";
  }
  if (status === 429) {
    return "The marketplace is rate-limiting product lookups (HTTP 429). Wait and try again later, or use its approved product API/feed.";
  }
  if (status === 503) {
    return "The marketplace is temporarily unavailable or refusing automated requests (HTTP 503). Try later or use its approved product API/feed.";
  }
  return `The marketplace did not provide a readable product page (HTTP ${status}). It may require approved API access; enter the details manually if needed.`;
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (entity, code: string) => {
    if (code[0] === "#") {
      const number = code[1]?.toLowerCase() === "x"
        ? Number.parseInt(code.slice(2), 16)
        : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(number) && number >= 0 && number <= 0x10ffff
        ? String.fromCodePoint(number)
        : entity;
    }
    const entities: Record<string, string> = {
      amp: "&",
      quot: "\"",
      apos: "'",
      lt: "<",
      gt: ">",
      nbsp: " ",
    };
    return entities[code.toLowerCase()] ?? entity;
  });
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = decodeEntities(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
  return text || null;
}

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  const attributePattern = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  for (const match of tag.matchAll(attributePattern)) {
    result[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return result;
}

function findProduct(value: unknown, depth = 0): JsonRecord | null {
  if (depth > 8) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findProduct(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as JsonRecord;
  const types = Array.isArray(record["@type"]) ? record["@type"] : [record["@type"]];
  if (types.some((type) => typeof type === "string" && type.toLowerCase() === "product")) return record;
  return findProduct(record["@graph"], depth + 1)
    ?? findProduct(record["mainEntity"], depth + 1);
}

async function readHtmlLimited(body: ReadableStream<Uint8Array> | null): Promise<string> {
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxPageBytes) {
        await reader.cancel();
        throw new Error("The product page is too large to import.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function collectImageUrls(value: unknown, baseUrl: string, images: string[]) {
  if (typeof value === "string") {
    try {
      const url = new URL(value, baseUrl);
      if (url.protocol === "https:" && !images.includes(url.href)) images.push(url.href);
    } catch {
      // Ignore malformed image URLs in marketplace metadata.
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectImageUrls(item, baseUrl, images);
    return;
  }
  if (value && typeof value === "object") {
    const record = value as JsonRecord;
    collectImageUrls(record.url ?? record.contentUrl, baseUrl, images);
  }
}

export function parsePage(html: string, sourceUrl: string, platform: string, includeCreative = false) {
  const meta: Record<string, string> = {};
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(match[0]);
    const key = attrs.property ?? attrs.name ?? attrs.itemprop;
    if (key && attrs.content) meta[key.toLowerCase()] = attrs.content;
  }

  let product: JsonRecord | null = null;
  for (const match of html.matchAll(/<script\b(?=[^>]*type=["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    try {
      product = findProduct(JSON.parse(match[1]));
      if (product) break;
    } catch {
      // Some marketplace pages contain non-JSON text in structured-data blocks.
    }
  }

  const offersValue = product?.offers;
  const offers = Array.isArray(offersValue) ? offersValue[0] : offersValue;
  const offer = offers && typeof offers === "object" ? offers as JsonRecord : {};
  const brandValue = product?.brand;
  const brand = brandValue && typeof brandValue === "object"
    ? (brandValue as JsonRecord).name
    : brandValue;
  const rawPrice = offer.price ?? offer.lowPrice ?? meta["product:price:amount"] ?? meta["og:price:amount"];
  const priceText = cleanText(rawPrice);
  const priceNumber = typeof rawPrice === "number"
    ? rawPrice
    : priceText
      ? Number(priceText.replace(/[^\d.]/g, ""))
      : Number.NaN;
  const title = cleanText(product?.name)
    ?? cleanText(meta["og:title"])
    ?? cleanText(meta["twitter:title"])
    ?? cleanText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1]);

  const metadata: ProductMetadata = {
    source_url: sourceUrl,
    platform,
    title,
    brand: cleanText(brand) ?? cleanText(meta["product:brand"]),
    category: cleanText(product?.category) ?? cleanText(meta["product:category"]),
    sku: cleanText(product?.sku) ?? cleanText(product?.mpn),
    barcode: cleanText(product?.gtin13)
      ?? cleanText(product?.gtin14)
      ?? cleanText(product?.gtin12)
      ?? cleanText(product?.gtin8)
      ?? cleanText(product?.gtin),
    price: Number.isFinite(priceNumber) ? priceNumber : null,
    price_currency: cleanText(offer.priceCurrency)
      ?? cleanText(meta["product:price:currency"])
      ?? cleanText(meta["og:price:currency"]),
  };

  if (includeCreative) {
    const images: string[] = [];
    collectImageUrls(product?.image, sourceUrl, images);
    collectImageUrls(meta["og:image"] ?? meta["og:image:url"] ?? meta["twitter:image"], sourceUrl, images);
    metadata.description = (cleanText(product?.description)
      ?? cleanText(meta["og:description"])
      ?? cleanText(meta["twitter:description"])
      ?? cleanText(meta.description))?.slice(0, 5000) ?? null;
    metadata.images = images.slice(0, 8);
  }

  return metadata;
}

if (import.meta.main) Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Use POST to import product metadata." }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const authorization = req.headers.get("Authorization");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      console.error("Product metadata import is missing Supabase configuration.");
      return jsonResponse({ error: "Product import is not configured on the server." }, 500);
    }
    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Sign in with an administrator account to import products." }, 401);
    }

    const token = authorization.slice("Bearer ".length);
    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return jsonResponse({ error: "Your session is invalid. Sign in again." }, 401);

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: staff, error: staffError } = await adminClient
      .from("staff")
      .select("role, is_active")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (staffError) {
      console.error("Could not verify product importer permissions.", staffError);
      return jsonResponse({ error: "Administrator access could not be verified." }, 500);
    }
    if (!staff || !staff.is_active || !await hasPermission(userClient, "catalogue.update")) {
      return jsonResponse({ error: "You do not have permission to import product details." }, 403);
    }

    let body: { url?: unknown; includeCreative?: unknown };
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Send a valid product link." }, 400);
    }
    if (typeof body.url !== "string" || body.url.length > 2048) {
      return jsonResponse({ error: "Enter a product link up to 2,048 characters long." }, 400);
    }

    let target: URL;
    try {
      target = new URL(body.url);
    } catch {
      return jsonResponse({ error: "Enter a valid Amazon, Flipkart, or Blinkit product link." }, 400);
    }
    if (!isSupportedUrl(target)) {
      return jsonResponse({ error: "Only HTTPS product links from Amazon, Flipkart, or Blinkit are supported." }, 400);
    }
    const platform = target.hostname.includes("amazon") || target.hostname.startsWith("amzn.")
      ? "Amazon"
      : target.hostname.includes("flipkart")
        ? "Flipkart"
        : "Blinkit";

    let response: Response | null = null;
    for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount += 1) {
      response = await fetch(target, {
        redirect: "manual",
        headers: { Accept: "text/html,application/xhtml+xml" },
        signal: AbortSignal.timeout(8_000),
      });
      if (response.status < 300 || response.status >= 400) break;
      const location = response.headers.get("location");
      if (!location || redirectCount === maxRedirects) {
        return jsonResponse({ error: "The marketplace link redirected too many times to import." }, 422);
      }
      target = new URL(location, target);
      if (!isSupportedUrl(target)) {
        return jsonResponse({ error: "The marketplace redirected to an unsupported website." }, 422);
      }
    }

    if (!response?.ok) {
      return jsonResponse({
        error: marketplaceAccessError(response?.status ?? 502),
      }, 422);
    }
    if (!response.headers.get("content-type")?.toLowerCase().includes("html")) {
      return jsonResponse({ error: "The link did not return a product page." }, 422);
    }

    const html = await readHtmlLimited(response.body);
    if (/captcha|robot check|verify (?:that )?you(?:'|’)re (?:a )?human|automated requests/i.test(html)) {
      return jsonResponse({
        error: "The marketplace returned an automated-access challenge. Use its approved product API/feed or enter the details manually; this importer cannot bypass the challenge.",
      }, 422);
    }
    const metadata = parsePage(html, target.href, platform, body.includeCreative === true);
    if (!metadata.title && !metadata.brand && !metadata.category && metadata.price === null) {
      return jsonResponse({
        error: "The page loaded, but it did not expose product metadata to this importer. Use the marketplace's approved product API/feed or complete the form manually.",
      }, 422);
    }
    return jsonResponse(metadata, 200);
  } catch (error) {
    console.error("Product metadata import failed.", error);
    if (error instanceof Error && error.name === "TimeoutError") {
      return jsonResponse({ error: "The marketplace took too long to respond. Try again or enter details manually." }, 504);
    }
    if (error instanceof Error && error.message === "The product page is too large to import.") {
      return jsonResponse({ error: error.message }, 413);
    }
    return jsonResponse({ error: "Could not read that marketplace page. Enter product details manually if it remains unavailable." }, 502);
  }
});
