const API_VERSION = '2024-01';

function getShopDomain(shop) {
  let s = String(shop || '').trim().toLowerCase();
  s = s.replace(/^https?:\/\//, '');
  s = s.split('/')[0];
  if (!s.endsWith('.myshopify.com') && !s.includes('.')) {
    s = `${s}.myshopify.com`;
  }
  return s;
}

function adminUrl(shop) {
  const domain = getShopDomain(shop);
  return `https://${domain}/admin/api/${API_VERSION}`;
}

/**
 * Resolve product_id to first variant id (REST).
 */
async function getFirstVariantId(accessToken, shop, productId) {
  const base = adminUrl(shop);
  const pid = encodeURIComponent(String(productId).replace(/\D/g, ''));
  const url = `${base}/products/${pid}.json`;
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': accessToken,
    },
  });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(body.errors || body.error || res.statusText || 'Product fetch failed');
    err.status = res.status;
    err.body = body;
    throw err;
  }
  const product = body.product;
  if (!product || !product.variants || !product.variants.length) {
    const err = new Error('Product has no variants');
    err.status = 422;
    throw err;
  }
  return product.variants[0].id;
}

function splitFullName(fullName) {
  const t = String(fullName || '').trim();
  if (!t) return { first_name: 'Customer', last_name: '.' };
  const parts = t.split(/\s+/);
  if (parts.length === 1) return { first_name: parts[0], last_name: '.' };
  return {
    first_name: parts[0],
    last_name: parts.slice(1).join(' '),
  };
}

/**
 * Create a pending (COD) order via REST Admin API.
 */
async function createCodOrder({
  accessToken,
  shop,
  fullName,
  phone,
  address1,
  city,
  province,
  zip,
  country,
  variantId,
  quantity,
  productId,
}) {
  const base = adminUrl(shop);
  let resolvedVariantId = variantId ? Number(variantId) : null;
  if (!resolvedVariantId && productId) {
    resolvedVariantId = await getFirstVariantId(accessToken, shop, productId);
  }
  if (!resolvedVariantId || Number.isNaN(resolvedVariantId)) {
    const err = new Error('variant_id or valid product_id is required');
    err.status = 400;
    throw err;
  }

  const qty = Math.max(1, parseInt(String(quantity), 10) || 1);
  const { first_name, last_name } = splitFullName(fullName);
  const countryCode = (country || process.env.DEFAULT_COUNTRY || 'US').toUpperCase();

  const orderPayload = {
    order: {
      line_items: [{ variant_id: resolvedVariantId, quantity: qty }],
      customer: {
        first_name,
        last_name,
        phone: String(phone || '').trim(),
      },
      shipping_address: {
        first_name,
        last_name,
        address1: String(address1 || '').trim(),
        city: city ? String(city).trim() : '',
        province: province ? String(province).trim() : '',
        zip: zip ? String(zip).trim() : '',
        country: countryCode,
        phone: String(phone || '').trim(),
      },
      financial_status: 'pending',
      note: 'COD Order',
    },
  };

  const url = `${base}/orders.json`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': accessToken,
    },
    body: JSON.stringify(orderPayload),
  });

  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text };
  }

  if (!res.ok) {
    const msg =
      (body.errors && JSON.stringify(body.errors)) ||
      body.error ||
      text ||
      res.statusText;
    const err = new Error(typeof msg === 'string' ? msg : 'Order creation failed');
    err.status = res.status;
    err.body = body;
    throw err;
  }

  return { order: body.order, requestPayload: orderPayload };
}

module.exports = {
  API_VERSION,
  getShopDomain,
  adminUrl,
  createCodOrder,
  getFirstVariantId,
};
