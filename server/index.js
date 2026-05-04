require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const { verifyAppProxySignature } = require('./proxy-verify');
const { createCodOrder, getShopDomain } = require('./shopify');

const PORT = process.env.PORT || 3000;
const APP_PROXY_PATH = (process.env.APP_PROXY_PATH || '/proxy').replace(/\/$/, '') || '/proxy';

const app = express();

function logDebug(label, data) {
  const line = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  console.log(`[${new Date().toISOString()}] ${label}\n${line}\n`);
}

app.use(
  cors({
    origin: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

const frontendDir = path.join(__dirname, '..', 'frontend');
app.use(express.static(frontendDir));

function readOrderBody(req) {
  const b = req.body || {};
  return {
    fullName: b.fullName ?? b.full_name,
    phone: b.phone,
    address1: b.address1 ?? b.address ?? b.address_line,
    city: b.city,
    province: b.province ?? b.state,
    zip: b.zip ?? b.postal_code,
    country: b.country,
    variantId: b.variantId ?? b.variant_id,
    quantity: b.quantity ?? 1,
    productId: b.productId ?? b.product_id,
  };
}

function validateOrderInput(fields) {
  const errors = [];
  if (!fields.fullName || !String(fields.fullName).trim()) errors.push('Full name is required');
  if (!fields.phone || !String(fields.phone).trim()) errors.push('Phone is required');
  else if (!isValidPhone(fields.phone)) errors.push('Phone format looks invalid');
  if (!fields.address1 || !String(fields.address1).trim()) errors.push('Address is required');
  const hasVariant = fields.variantId && String(fields.variantId).trim();
  const hasProduct = fields.productId && String(fields.productId).trim();
  if (!hasVariant && !hasProduct) errors.push('Product (variant_id or product_id) is required');
  const q = parseInt(String(fields.quantity), 10);
  if (Number.isNaN(q) || q < 1) errors.push('Quantity must be at least 1');
  return errors;
}

function isValidPhone(phone) {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return false;
  return /^[\d\s\-+().]+$/.test(String(phone).trim());
}

async function handleCreateOrder(req, res) {
  const shop = process.env.SHOP;
  const token = process.env.SHOPIFY_ACCESS_TOKEN;

  const fields = readOrderBody(req);
  logDebug('Incoming order request', { body: req.body, fields });

  const validationErrors = validateOrderInput(fields);
  if (validationErrors.length) {
    logDebug('Validation failed', validationErrors);
    return res.status(400).json({ ok: false, errors: validationErrors });
  }

  if (!shop || !token) {
    logDebug('Server config error', 'Missing SHOP or SHOPIFY_ACCESS_TOKEN');
    return res.status(500).json({ ok: false, errors: ['Server is not configured'] });
  }

  try {
    const result = await createCodOrder({
      accessToken: token,
      shop,
      fullName: fields.fullName,
      phone: fields.phone,
      address1: fields.address1,
      city: fields.city,
      province: fields.province,
      zip: fields.zip,
      country: fields.country,
      variantId: fields.variantId,
      quantity: fields.quantity,
      productId: fields.productId,
    });

    logDebug('Shopify order created', {
      orderId: result.order && result.order.id,
      orderName: result.order && result.order.name,
    });

    return res.status(201).json({
      ok: true,
      message: 'Order placed successfully',
      order: {
        id: result.order.id,
        name: result.order.name,
        financial_status: result.order.financial_status,
      },
    });
  } catch (err) {
    logDebug('Order creation error', {
      message: err.message,
      status: err.status,
      body: err.body,
    });
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 502;
    return res.status(status).json({
      ok: false,
      errors: [err.message || 'Failed to create order'],
    });
  }
}

app.post('/api/orders', handleCreateOrder);

/**
 * App proxy: same order handler with Shopify signature check.
 * Configure in Partner Dashboard: Proxy URL https://YOUR_HOST/proxy (subpath e.g. cod)
 */
function appProxyRouter(req, res, next) {
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!verifyAppProxySignature(req.query, secret)) {
    logDebug('App proxy signature invalid', { query: req.query });
    return res.status(403).send('Forbidden');
  }
  next();
}

app.post(APP_PROXY_PATH, appProxyRouter, handleCreateOrder);

// App proxy root: HTML. Subpaths (e.g. /proxy/styles.css) are static assets with the same HMAC query.
app.get([APP_PROXY_PATH, `${APP_PROXY_PATH}/`], appProxyRouter, (req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

app.use(APP_PROXY_PATH, appProxyRouter, express.static(frontendDir, { index: false }));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    shop: process.env.SHOP ? getShopDomain(process.env.SHOP) : null,
    vercel: process.env.VERCEL === '1',
  });
});

module.exports = app;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`COD app listening on http://localhost:${PORT}`);
    console.log(`Form: http://localhost:${PORT}/`);
    console.log(`API:  POST http://localhost:${PORT}/api/orders`);
    if (process.env.SHOPIFY_API_SECRET) {
      console.log(`App proxy (if configured): GET/POST http://localhost:${PORT}${APP_PROXY_PATH}`);
    }
  });
}
