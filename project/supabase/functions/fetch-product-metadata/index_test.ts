import { isSupportedUrl, marketplaceAccessError, parsePage } from "./index.ts";

Deno.test("marketplace importer accepts only approved HTTPS hostnames", () => {
  if (!isSupportedUrl(new URL("https://www.amazon.in/dp/B000000001"))) {
    throw new Error("Amazon India should be supported.");
  }
  if (!isSupportedUrl(new URL("https://amzn.to/example"))) {
    throw new Error("Amazon short links should be supported.");
  }
  if (!isSupportedUrl(new URL("https://dl.flipkart.com/s/example"))) {
    throw new Error("Flipkart subdomains should be supported.");
  }
  if (isSupportedUrl(new URL("http://www.blinkit.com/prn/item"))) {
    throw new Error("Plain HTTP should not be supported.");
  }
  if (isSupportedUrl(new URL("https://amazon.in.example.org/dp/B000000001"))) {
    throw new Error("Lookalike domains should not be supported.");
  }
});

Deno.test("marketplace access failures identify blocks and rate limits without suggesting bypasses", () => {
  const forbidden = marketplaceAccessError(403);
  if (!forbidden.includes("HTTP 403") || !forbidden.includes("cannot bypass")) {
    throw new Error("Access-denied responses should clearly explain the restriction.");
  }
  if (!marketplaceAccessError(429).includes("rate-limiting")) {
    throw new Error("Rate-limited responses should explain when to retry.");
  }
  if (!marketplaceAccessError(404).includes("link is current")) {
    throw new Error("Missing products should prompt the user to check the link.");
  }
});

Deno.test("metadata parser requires explicit permission to include descriptions and HTTPS images", () => {
  const html = `
    <html><head>
      <meta property="og:image" content="https://cdn.example.com/alternate.jpg">
      <script type="application/ld+json">
        {
          "@type": "Product",
          "name": "Daily Basket &amp; More",
          "description": "A useful pantry product.",
          "brand": { "@type": "Brand", "name": "Example Brand" },
          "category": "Pantry",
          "sku": "SKU-123",
          "gtin13": "1234567890123",
          "image": ["https://cdn.example.com/product.jpg", "javascript:alert(1)", "http://cdn.example.com/insecure.jpg"],
          "offers": { "@type": "Offer", "price": 129.5, "priceCurrency": "INR" }
        }
      </script>
    </head></html>`;

  const result = parsePage(html, "https://www.amazon.in/dp/B000000001", "Amazon");
  if (result.title !== "Daily Basket & More") throw new Error("Product title was not parsed.");
  if (result.brand !== "Example Brand") throw new Error("Product brand was not parsed.");
  if (result.sku !== "SKU-123" || result.barcode !== "1234567890123") {
    throw new Error("Product SKU or barcode was not parsed.");
  }
  if (result.price !== 129.5 || result.price_currency !== "INR") throw new Error("Reference price was not parsed.");
  if ("images" in result || "description" in result) throw new Error("Marketplace creative content must not be copied.");

  const authorizedResult = parsePage(html, "https://www.amazon.in/dp/B000000001", "Amazon", true);
  if (authorizedResult.description !== "A useful pantry product.") {
    throw new Error("The authorized listing description was not parsed.");
  }
  if (authorizedResult.images?.length !== 2 || authorizedResult.images.some((image) => !image.startsWith("https://"))) {
    throw new Error("Only unique HTTPS image URLs should be returned.");
  }
});
