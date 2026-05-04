/**
 * Verify Shopify App Proxy requests (HMAC with API secret).
 * @see https://shopify.dev/docs/apps/online-store/app-proxies
 */
const crypto = require('crypto');

function buildSortedQueryString(query) {
  const pairs = Object.keys(query)
    .filter((key) => key !== 'signature')
    .sort()
    .map((key) => {
      const value = query[key];
      const str = Array.isArray(value) ? value.join(',') : String(value);
      return `${key}=${str}`;
    });
  return pairs.join('');
}

function verifyAppProxySignature(query, apiSecret) {
  const signature = query.signature;
  if (!signature || !apiSecret) return false;

  const message = buildSortedQueryString(query);
  const digest = crypto.createHmac('sha256', apiSecret).update(message).digest('hex');

  try {
    const a = Buffer.from(digest, 'utf8');
    const b = Buffer.from(String(signature), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

module.exports = { verifyAppProxySignature, buildSortedQueryString };
