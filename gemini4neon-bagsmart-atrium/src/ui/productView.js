import { decodeText } from './textFx.js';

export class ProductViewController {
  constructor(products, handlers) {
    this.products = products;
    this.handlers = handlers;

    this.overlay = document.getElementById('product-overlay');
    this.elCode = document.getElementById('pd-series-code');
    this.elTitle = document.getElementById('pd-title');
    this.elTagline = document.getElementById('pd-tagline');
    this.elDesc = document.getElementById('pd-description');
    this.elColorName = document.getElementById('pd-color-name');
    this.elSwatches = document.getElementById('pd-swatches');
    this.elSpecs = document.getElementById('pd-specs');
    this.elTags = document.getElementById('pd-tags');
    this.elPrice = document.getElementById('pd-price');
    this.elAddBtn = document.getElementById('pd-add-to-bag');
    this.elGallery = document.getElementById('pd-gallery');

    this.lightbox = document.getElementById('lightbox');
    this.lightboxImg = document.getElementById('lightbox-img');
    this.lightboxCaption = document.getElementById('lightbox-caption');

    this.currentIndex = 0;
    this.currentColorIndex = 0;

    this._bindEvents();
  }

  _bindEvents() {
    document.getElementById('product-back-btn').addEventListener('click', () => {
      this.handlers.onClose();
    });

    this.elAddBtn.addEventListener('click', () => {
      const prod = this.products[this.currentIndex];
      const color = prod.colors[this.currentColorIndex];
      this.handlers.onAddToBag(prod, color);
      const prev = this.elAddBtn.textContent;
      this.elAddBtn.textContent = 'ADDED TO BAG ✓';
      setTimeout(() => {
        this.elAddBtn.textContent = prev;
      }, 1100);
    });

    this.overlay.addEventListener('scroll', () => {
      const max = this.overlay.scrollHeight - this.overlay.clientHeight;
      const norm = max > 0 ? this.overlay.scrollTop / max : 0;
      if (this.handlers.onScroll) this.handlers.onScroll(norm);
    });

    document.getElementById('lightbox-close').addEventListener('click', () => this.closeLightbox());
    this.lightbox.addEventListener('click', (e) => {
      if (e.target === this.lightbox) this.closeLightbox();
    });
  }

  open(index, colorIndex) {
    this.currentIndex = index;
    this.currentColorIndex = colorIndex;
    this._render();
    this.overlay.scrollTop = 0;
    this.overlay.classList.remove('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'false');
    if (this.handlers.onScroll) this.handlers.onScroll(0);
  }

  close() {
    this.overlay.classList.add('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'true');
    this.closeLightbox();
  }

  openLightbox(src, caption) {
    this.lightboxImg.src = src;
    this.lightboxCaption.textContent = caption;
    this.lightbox.classList.remove('is-hidden');
    this.lightbox.setAttribute('aria-hidden', 'false');
  }

  closeLightbox() {
    this.lightbox.classList.add('is-hidden');
    this.lightbox.setAttribute('aria-hidden', 'true');
  }

  _render() {
    const prod = this.products[this.currentIndex];
    const activeColor = prod.colors[this.currentColorIndex] || prod.colors[0];

    this.elCode.textContent = `SERIES ${prod.indexLabel} // ${prod.sku}`;
    decodeText(this.elTitle, prod.fullName, 380);
    this.elTagline.textContent = prod.subtitle;
    this.elDesc.textContent = prod.description;
    this.elColorName.textContent = activeColor.name.toUpperCase();
    this.elPrice.textContent = `$${prod.price.toFixed(2)}`;

    // Swatches
    this.elSwatches.innerHTML = '';
    prod.colors.forEach((c, ci) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pd-swatch-btn font-mono${ci === this.currentColorIndex ? ' is-active' : ''}`;
      btn.innerHTML = `<span class="pd-swatch-chip" style="background:${c.swatch}"></span><span>${c.name.split(' ')[0].toUpperCase()}</span>`;
      btn.addEventListener('click', () => {
        this.currentColorIndex = ci;
        this.elColorName.textContent = c.name.toUpperCase();
        this.elSwatches.querySelectorAll('.pd-swatch-btn').forEach((b, j) => {
          b.classList.toggle('is-active', j === ci);
        });
        this.handlers.onSelectColor(this.currentIndex, ci);
      });
      this.elSwatches.appendChild(btn);
    });

    // Specs
    this.elSpecs.innerHTML = prod.specs
      .map((s) => `<div class="pd-spec-row"><dt>${s.label}</dt><dd>${s.value}</dd></div>`)
      .join('');

    // Tags
    this.elTags.innerHTML = prod.tags.map((t) => `<span class="pd-tag">${t}</span>`).join('');

    // Gallery 01-04
    this.elGallery.innerHTML = '';
    prod.gallery.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'gallery-card';
      const isLight = item.surface === 'light-spec';
      card.innerHTML = `
        <div class="gallery-card-head font-mono">
          <span>${item.title}</span>
          <span class="gallery-card-num">${item.num}</span>
        </div>
        <div class="gallery-media-wrap ${isLight ? 'is-light-spec' : ''}">
          <img src="${item.src}" alt="${prod.fullName} — ${item.title}" loading="lazy" />
        </div>
        <div class="gallery-card-foot">${item.caption}</div>
      `;
      const img = card.querySelector('img');
      img.addEventListener('error', () => {
        if (item.fallback && !img.dataset.fellBack) {
          img.dataset.fellBack = '1';
          img.src = item.fallback;
        }
      });
      card.querySelector('.gallery-media-wrap').addEventListener('click', () => {
        this.openLightbox(img.currentSrc || img.src, `${item.num} · ${item.title} — ${item.caption}`);
      });
      this.elGallery.appendChild(card);
    });

    // Next collection card
    const nextIdx = (this.currentIndex + 1) % this.products.length;
    const nextProd = this.products[nextIdx];
    const nextCard = document.createElement('button');
    nextCard.type = 'button';
    nextCard.className = 'next-product-card';
    nextCard.innerHTML = `
      <div style="text-align:left">
        <div class="next-kicker font-mono">NEXT COLLECTION · ${nextProd.indexLabel}</div>
        <div class="next-title">${nextProd.fullName}</div>
      </div>
      <span class="font-mono" style="font-size:12px;letter-spacing:0.16em;color:var(--accent)">EXPLORE →</span>
    `;
    nextCard.addEventListener('click', () => this.handlers.onOpenNext(nextIdx));
    this.elGallery.appendChild(nextCard);
  }
}
