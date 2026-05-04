# Shopify COD order form (custom app, MVP)

Minimal **Cash on Delivery** flow: a storefront form submits to your **Node/Express** server, which creates a **pending** order with the **Shopify Admin REST API** (`2024-01`). No third-party APIs.

## What you get

- `frontend/` — HTML/CSS/vanilla JS form (success + error messages, basic validation).
- `server/` — Express API + **App Proxy** route with HMAC verification.
- `api/index.js` + `vercel.json` — optional **Vercel** deployment (rewrites all routes to Express).
- `extensions/cod-order-form/` — **Theme App Extension** (app embed block) for modern storefront embedding.
- `.env` — API key, secret, Admin access token, shop domain.

## Prerequisites

- **Node.js 18+** (global `fetch`).
- A **Shopify store** and a **custom app** with **Admin API** access:
  - `read_products`, `write_orders` (read products is only needed if you use `product_id` and the server resolves the first variant).

## 1. Create a custom app in Shopify

1. In **Shopify Admin** → **Settings** → **Apps and sales channels** → **Develop apps** → create an app.
2. **Configuration** → Admin API → enable:
   - `read_products`
   - `write_orders`
3. **Install** the app on the store and copy the **Admin API access token**.
4. From the app’s **API credentials** page, copy **API key** and **API secret**.

## 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env`:

| Variable | Description |
|----------|-------------|
| `SHOPIFY_API_KEY` | Custom app API key |
| `SHOPIFY_API_SECRET` | Custom app secret (used for App Proxy verification) |
| `SHOPIFY_ACCESS_TOKEN` | Admin API access token (`shpat_…`) |
| `SHOP` | `your-store.myshopify.com` (no `https://`) |
| `PORT` | Local port (default `3000`) |
| `DEFAULT_COUNTRY` | ISO country for shipping if omitted (default `US`) |
| `APP_PROXY_PATH` | Express path for proxy (default `/proxy`) |

## 3. Install and run locally

```bash
npm install
npm start
```

- Form: [http://localhost:3000/](http://localhost:3000/)
- Health: [http://localhost:3000/health](http://localhost:3000/health)
- Create order: `POST http://localhost:3000/api/orders`

For Shopify to reach your machine, use **ngrok**, **Cloudflare Tunnel**, or similar:

```text
https://YOUR-TUNNEL.example.com  →  http://localhost:3000
```

### Deploy on Vercel

This repo is set up for Vercel’s **single Express function** pattern (`api/index.js` + `vercel.json` rewrites).

1. Push the project to GitHub and import it in [Vercel](https://vercel.com), or run `vercel` from the project folder with the Vercel CLI.
2. In the Vercel project **Settings → Environment Variables**, add the same keys as in `.env` (`SHOPIFY_*`, `SHOP`, `DEFAULT_COUNTRY`, `APP_PROXY_PATH` if not `/proxy`). Do **not** commit real secrets; Vercel injects these at runtime.
3. Deploy. Your app is available at `https://YOUR-PROJECT.vercel.app/` (form), `https://YOUR-PROJECT.vercel.app/api/orders`, `https://YOUR-PROJECT.vercel.app/proxy` (App Proxy target), and `https://YOUR-PROJECT.vercel.app/health`.

**Shopify App Proxy:** set the proxy URL to `https://YOUR-PROJECT.vercel.app/proxy` (must match `APP_PROXY_PATH`).

**Caveats:** Vercel functions are **serverless** (cold starts, request timeouts on long-running work). For a small COD form and one Admin API call per order, this is usually fine. `npm start` still runs the same app locally via `server/index.js`.

## 4. Put the form on the storefront (modern)

### Option A — App Proxy (recommended)

1. In **Partners** → your app → **App setup** → **App proxy**:
   - **Subpath prefix**: e.g. `cod` (store URL becomes `/apps/cod`).
   - **Proxy URL**: `https://YOUR-TUNNEL.example.com/proxy` (must match `APP_PROXY_PATH` in `.env`, default `/proxy`).
2. Save. Open: `https://YOUR-STORE.myshopify.com/apps/cod`  
   Shopify forwards to your server with a `signature` query param; the server verifies it with `SHOPIFY_API_SECRET`.

### Option B — Theme App Extension (app embed block)

This repo includes a basic app embed block at:

- `extensions/cod-order-form/blocks/cod-embed.liquid`

It can render:

- a **button** linking to your proxy path, or
- an **inline iframe** to your proxy path

And on product pages it can prefill:

- `product_id`
- `variant_id` (selected or first available variant)

To use it in a real Shopify app workflow:

1. Add this extension folder into a Shopify CLI app project (or scaffold a new app and copy it there).
2. Deploy/push extension changes with Shopify CLI.
3. In **Theme editor → App embeds**, enable **COD order form**.
4. Set **Storefront proxy path** to match your app proxy route (default `/apps/cod`).

## URL parameters (prefill)

| Param | Effect |
|--------|--------|
| `variant_id` | Prefills variant ID (and sends that to the API). |
| `product_id` | Stores product ID; server uses the **first variant** of that product if variant ID is left empty. |

Example:

`https://YOUR-HOST-or-/apps/cod?product_id=8123456789012`

## Example API request / response

**Request** — `POST /api/orders`  
`Content-Type: application/json`

```json
{
  "fullName": "Jane Doe",
  "phone": "+1 555 123 4567",
  "address1": "123 Main Street",
  "city": "Austin",
  "province": "TX",
  "zip": "78701",
  "country": "US",
  "variantId": "447654529",
  "quantity": 2
}
```

Snake_case aliases are accepted: `full_name`, `variant_id`, `product_id`, etc.

**Success** — `201 Created`

```json
{
  "ok": true,
  "message": "Order placed successfully",
  "order": {
    "id": 5678901234,
    "name": "#1001",
    "financial_status": "pending"
  }
}
```

**Validation error** — `400 Bad Request`

```json
{
  "ok": false,
  "errors": ["Phone format looks invalid"]
}
```

**Shopify / server error** — `4xx/5xx` with `ok: false` and an `errors` array. Check the server console for logged request/response details.

## Order payload (Shopify)

The server sends `POST /admin/api/2024-01/orders.json` with:

- `line_items`: `[{ "variant_id", "quantity" }]`
- `customer`: name + phone (name split from **Full name**)
- `shipping_address`: address lines + phone + country (and optional city/province/ZIP)
- `financial_status`: `"pending"`
- `note`: `"COD Order"`

## Debugging

- Server logs timestamped **incoming body**, **validation errors**, **Shopify success** (order id/name), and **errors** (message + Shopify body when available).
- Call `GET /health` to confirm the app is up and `SHOP` is set.

## Security notes (MVP)

- The Admin token lives only on the server; the browser never sees it.
- App Proxy requests should be verified (implemented). Public `POST /api/orders` is open if you expose it — for production, restrict by origin, rate limiting, or proxy-only routing.

## License

MIT
