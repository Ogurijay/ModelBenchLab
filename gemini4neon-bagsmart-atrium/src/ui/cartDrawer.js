export class CartDrawerController {
  constructor() {
    this.items = [];
    this.backdrop = document.getElementById('cart-backdrop');
    this.drawer = document.getElementById('cart-drawer');
    this.listEl = document.getElementById('cart-items');
    this.subtotalEl = document.getElementById('cart-subtotal');
    this.badgeEl = document.getElementById('cart-count-badge');
    this.toastEl = document.getElementById('cart-toast');

    document.getElementById('cart-open-btn').addEventListener('click', () => this.open());
    document.getElementById('cart-close-btn').addEventListener('click', () => this.close());
    this.backdrop.addEventListener('click', () => this.close());
    document.getElementById('cart-checkout-btn').addEventListener('click', () => {
      if (!this.items.length) {
        this.toastEl.textContent = 'YOUR BAG IS EMPTY — SELECT A SERIES FIRST';
        return;
      }
      this.toastEl.textContent = 'ATELIER RESERVATION CONFIRMED · DEMO CHECKOUT COMPLETE';
      setTimeout(() => {
        this.toastEl.textContent = '';
      }, 3200);
    });

    this.render();
  }

  open() {
    this.backdrop.classList.remove('is-hidden');
    this.drawer.classList.remove('is-hidden');
    this.drawer.setAttribute('aria-hidden', 'false');
  }

  close() {
    this.backdrop.classList.add('is-hidden');
    this.drawer.classList.add('is-hidden');
    this.drawer.setAttribute('aria-hidden', 'true');
  }

  addItem(product, colorway) {
    const key = `${product.id}:${colorway.id}`;
    const existing = this.items.find((it) => it.key === key);
    if (existing) {
      existing.qty += 1;
    } else {
      this.items.push({
        key,
        product,
        colorway,
        qty: 1,
        thumb: product.gallery[0]?.src || `./media/${product.id}/ref-front.jpg`,
        fallback: product.gallery[0]?.fallback || `./media/${product.id}/ref-front.jpg`,
      });
    }
    this.render();
    this.open();
  }

  updateQty(key, delta) {
    const idx = this.items.findIndex((it) => it.key === key);
    if (idx === -1) return;
    this.items[idx].qty += delta;
    if (this.items[idx].qty <= 0) {
      this.items.splice(idx, 1);
    }
    this.render();
  }

  render() {
    const totalCount = this.items.reduce((acc, it) => acc + it.qty, 0);
    const subtotal = this.items.reduce((acc, it) => acc + it.product.price * it.qty, 0);

    this.badgeEl.textContent = String(totalCount).padStart(2, '0');
    this.subtotalEl.textContent = `$${subtotal.toFixed(2)}`;

    if (!this.items.length) {
      this.listEl.innerHTML = `
        <div class="cart-empty font-mono">
          YOUR ATELIER BAG IS EMPTY.<br/>
          INSPECT ANY 3D SERIES &amp; SELECT YOUR COLORWAY.
        </div>
      `;
      return;
    }

    this.listEl.innerHTML = '';
    this.items.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'cart-item';
      row.innerHTML = `
        <img src="${it.thumb}" alt="${it.product.fullName}" />
        <div>
          <div class="cart-item-title">${it.product.fullName}</div>
          <div class="cart-item-meta font-mono">${it.colorway.name.toUpperCase()} · $${it.product.price.toFixed(2)}</div>
          <div class="cart-item-controls font-mono">
            <div class="qty-box">
              <button class="qty-btn" data-d="-1" type="button">−</button>
              <span class="qty-val">${it.qty}</span>
              <button class="qty-btn" data-d="1" type="button">+</button>
            </div>
            <span>$${(it.product.price * it.qty).toFixed(2)}</span>
          </div>
        </div>
      `;
      const img = row.querySelector('img');
      img.addEventListener('error', () => {
        if (!img.dataset.fb) {
          img.dataset.fb = '1';
          img.src = it.fallback;
        }
      });
      row.querySelectorAll('.qty-btn').forEach((btn) => {
        btn.addEventListener('click', () => this.updateQty(it.key, Number(btn.dataset.d)));
      });
      this.listEl.appendChild(row);
    });
  }
}
