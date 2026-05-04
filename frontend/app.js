(function () {
  const form = document.getElementById('cod-form');
  const alertEl = document.getElementById('alert');
  const submitBtn = document.getElementById('submit-btn');
  const variantInput = form.querySelector('[name="variantId"]');
  const productHidden = document.getElementById('productId-hidden');

  function orderEndpoint() {
    const path = window.location.pathname || '';
    if (path.includes('/apps/')) {
      return path.split('?')[0].replace(/\/?$/, '') || path;
    }
    return '/api/orders';
  }

  function params() {
    return new URLSearchParams(window.location.search);
  }

  function prefillFromUrl() {
    const p = params();
    const productId = p.get('product_id') || p.get('productId');
    const variantId = p.get('variant_id') || p.get('variantId');

    if (variantId) {
      variantInput.value = variantId;
      variantInput.required = true;
      productHidden.value = '';
    } else if (productId) {
      productHidden.value = productId;
      variantInput.required = false;
      variantInput.placeholder = 'Optional if product_id is in URL';
      variantInput.value = '';
    }
  }

  function showAlert(message, type) {
    alertEl.textContent = message;
    alertEl.classList.remove('hidden', 'error', 'success');
    alertEl.classList.add(type === 'success' ? 'success' : 'error');
  }

  function hideAlert() {
    alertEl.classList.add('hidden');
    alertEl.textContent = '';
  }

  function formToJson(formEl) {
    const data = new FormData(formEl);
    const country = (data.get('country') || '').toString().trim();
    const payload = {
      fullName: data.get('fullName'),
      phone: data.get('phone'),
      address1: data.get('address1'),
      city: data.get('city'),
      province: data.get('province'),
      zip: data.get('zip'),
      quantity: data.get('quantity'),
    };
    if (country) payload.country = country;

    const vid = data.get('variantId') && data.get('variantId').toString().trim();
    const pid = data.get('productId') && data.get('productId').toString().trim();
    if (vid) payload.variantId = vid;
    if (pid) payload.productId = pid;

    return payload;
  }

  prefillFromUrl();

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    hideAlert();

    const payload = formToJson(form);
    if (!payload.variantId && !payload.productId) {
      showAlert('Please enter a variant ID, or open this page with ?product_id=… in the URL.', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting…';

    const url = orderEndpoint();
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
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
          (body.errors && Array.isArray(body.errors) && body.errors.join(' ')) ||
          body.errors ||
          body.message ||
          text ||
          'Request failed';
        showAlert(String(msg), 'error');
        return;
      }

      const name = body.order && body.order.name ? body.order.name : '';
      showAlert((body.message || 'Order placed.') + (name ? ` Order ${name}.` : ''), 'success');
      form.reset();
      prefillFromUrl();
    } catch (err) {
      showAlert(err.message || 'Network error', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Place COD order';
    }
  });
})();
