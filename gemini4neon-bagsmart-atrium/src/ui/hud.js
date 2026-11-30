import { decodeText } from './textFx.js';

export class HudController {
  constructor(products, handlers) {
    this.products = products;
    this.handlers = handlers;

    this.root = document.getElementById('global-hud');
    this.indexList = document.getElementById('index-list');
    this.railSegments = document.getElementById('rail-segments');
    this.railFill = document.getElementById('rail-continuous-fill');
    this.mobileSegments = document.getElementById('mobile-segments');

    this.calloutSvg = document.getElementById('callout-svg');
    this.calloutLine = document.getElementById('callout-line');
    this.calloutDot = document.getElementById('callout-anchor-dot');
    this.calloutPulse = document.getElementById('callout-pulse-ring');
    this.calloutCard = document.getElementById('callout-card');

    this.elCategory = document.getElementById('callout-category');
    this.elSku = document.getElementById('callout-sku');
    this.elTitle = document.getElementById('callout-title');
    this.elSubtitle = document.getElementById('callout-subtitle');
    this.elPrice = document.getElementById('callout-price');
    this.elSwatches = document.getElementById('callout-swatches');
    this.elMatBtn = document.getElementById('materialize-toggle-btn');
    this.elMatLabel = document.getElementById('materialize-label');
    this.elSpecReadout = document.getElementById('hud-spec-readout');
    this.elCoords = document.getElementById('hud-coords');
    this.elClock = document.getElementById('hud-clock');

    // Mobile controls
    this.elMobileMeta = document.getElementById('mobile-meta');
    this.elMobileTitle = document.getElementById('mobile-title');
    this.elMobilePrice = document.getElementById('mobile-price');
    this.elMobileSwatches = document.getElementById('mobile-swatches');
    this.elMobileMatBtn = document.getElementById('mobile-materialize-btn');

    this.navLinks = Array.from(document.querySelectorAll('.nav-link'));
    this.statePills = Array.from(document.querySelectorAll('.state-pill'));

    this.smoothAnchor = { x: window.innerWidth * 0.54, y: window.innerHeight * 0.48 };

    this._buildIndexAndRails();
    this._bindEvents();
    this._startClock();
  }

  show() {
    this.root.classList.remove('is-hidden');
  }

  _buildIndexAndRails() {
    this.indexButtons = [];
    this.railEls = [];
    this.mobileSegEls = [];

    this.products.forEach((prod, idx) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'index-item-btn';
      btn.innerHTML = `<span class="index-dot"></span><span>${prod.name}</span>`;
      btn.addEventListener('click', () => this.handlers.onSelectProduct(idx));
      li.appendChild(btn);
      this.indexList.appendChild(li);
      this.indexButtons.push(btn);

      const seg = document.createElement('div');
      seg.className = 'rail-seg';
      this.railSegments.appendChild(seg);
      this.railEls.push(seg);

      const mseg = document.createElement('div');
      mseg.className = 'mobile-seg';
      this.mobileSegments.appendChild(mseg);
      this.mobileSegEls.push(mseg);
    });
  }

  _bindEvents() {
    document.querySelectorAll('[data-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const route = btn.getAttribute('data-route');
        if (route) this.handlers.onNavigate(route);
      });
    });

    document.getElementById('prev-btn').addEventListener('click', () => this.handlers.onStep(-1));
    document.getElementById('next-btn').addEventListener('click', () => this.handlers.onStep(1));
    document.getElementById('mobile-prev-btn').addEventListener('click', () => this.handlers.onStep(-1));
    document.getElementById('mobile-next-btn').addEventListener('click', () => this.handlers.onStep(1));

    document.getElementById('view-product-btn').addEventListener('click', () => this.handlers.onOpenProduct());
    document.getElementById('mobile-view-btn').addEventListener('click', () => this.handlers.onOpenProduct());

    this.elMatBtn.addEventListener('click', () => this.handlers.onToggleMaterialize());
    this.elMobileMatBtn.addEventListener('click', () => this.handlers.onToggleMaterialize());

    this.statePills.forEach((pill) => {
      pill.addEventListener('click', () => {
        this.handlers.onSetRenderMode(pill.dataset.state);
      });
    });
  }

  setActiveRoute(route) {
    this.navLinks.forEach((el) => {
      const r = el.getAttribute('data-route');
      el.classList.toggle('is-active', r === route || (route === 'product' && r === 'home'));
    });
  }

  setScrollProgress(norm) {
    if (this.railFill) {
      this.railFill.style.height = `${Math.max(0, Math.min(1, norm)) * 100}%`;
    }
  }

  updateRenderMode(mode) {
    this.statePills.forEach((p) => {
      p.classList.toggle('is-active', p.dataset.state === mode);
    });

    const isSolid = mode === 'solid';
    const isHybrid = mode === 'hybrid';
    this.elMatBtn.classList.toggle('is-solid', isSolid || isHybrid);
    this.elMatLabel.textContent = isSolid ? '→ PARTICLE' : isHybrid ? '→ SOLID 3D' : 'MATERIALIZE 3D';
    this.elMobileMatBtn.textContent = isSolid ? 'SOLID 3D ↻' : isHybrid ? 'HYBRID ↻' : 'PARTICLE ↻';
  }

  updateProduct(index, activeColorIndex) {
    const prod = this.products[index];
    if (!prod) return;

    this.indexButtons.forEach((btn, i) => btn.classList.toggle('is-active', i === index));
    this.railEls.forEach((el, i) => el.classList.toggle('is-active', i === index));
    this.mobileSegEls.forEach((el, i) => el.classList.toggle('is-active', i === index));

    this.elCategory.textContent = prod.category;
    this.elSku.textContent = prod.sku;
    decodeText(this.elTitle, prod.name, 420);
    this.elSubtitle.textContent = prod.subtitle;
    this.elPrice.textContent = `$${prod.price.toFixed(2)}`;
    this.elSpecReadout.textContent = `${prod.dimensions} · ${prod.capacity}`;

    this.elMobileMeta.textContent = `${prod.category} · ${prod.sku}`;
    this.elMobileTitle.textContent = prod.name;
    if (this.elMobilePrice) this.elMobilePrice.textContent = `$${prod.price.toFixed(2)}`;

    // Color swatches directly in desktop callout & mobile bar
    const renderSwatches = (targetEl) => {
      if (!targetEl) return;
      targetEl.innerHTML = '';
      prod.colors.forEach((c, ci) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = `swatch-dot${ci === activeColorIndex ? ' is-active' : ''}`;
        dot.style.backgroundColor = c.swatch;
        dot.title = c.name;
        dot.setAttribute('aria-label', c.name);
        dot.addEventListener('click', () => this.handlers.onSelectColor(index, ci));
        targetEl.appendChild(dot);
      });
    };
    renderSwatches(this.elSwatches);
    renderSwatches(this.elMobileSwatches);
  }

  /**
   * Zero-jank frame-synced 3D anchor -> 2D 45-degree leader line projection
   */
  updateAnchorPosition(sx, sy) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w <= 768) return;

    this.smoothAnchor.x += (sx - this.smoothAnchor.x) * 0.22;
    this.smoothAnchor.y += (sy - this.smoothAnchor.y) * 0.22;

    const ax = Math.max(w * 0.42, Math.min(w * 0.58, this.smoothAnchor.x));
    const ay = Math.max(h * 0.32, Math.min(h * 0.64, this.smoothAnchor.y));

    const diag = Math.min(96, Math.max(58, w * 0.065));
    const elbowX = ax + diag;
    const elbowY = Math.max(150, ay - diag * 0.85);
    // Keep callout card cleanly in the right negative space — zero bag overlap & zero right-arrow collision
    const cardTargetX = Math.max(w * 0.66, elbowX + 58);
    const maxCardX = w - 356;
    const finalCardX = Math.min(maxCardX, cardTargetX);
    const endX = Math.max(elbowX + 24, finalCardX - 14);

    this.calloutSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.calloutLine.setAttribute('points', `${ax.toFixed(1)},${ay.toFixed(1)} ${elbowX.toFixed(1)},${elbowY.toFixed(1)} ${endX.toFixed(1)},${elbowY.toFixed(1)}`);
    this.calloutDot.setAttribute('x', (ax - 3).toFixed(1));
    this.calloutDot.setAttribute('y', (ay - 3).toFixed(1));
    this.calloutPulse.setAttribute('cx', ax.toFixed(1));
    this.calloutPulse.setAttribute('cy', ay.toFixed(1));

    const cardY = Math.max(112, Math.min(h - 270, elbowY - 34));
    this.calloutCard.style.transform = `translate3d(${finalCardX.toFixed(1)}px, ${cardY.toFixed(1)}px, 0)`;
  }

  updatePointerCoords(nx, ny) {
    if (!this.elCoords) return;
    const xStr = (nx >= 0 ? ' ' : '') + nx.toFixed(3);
    const yStr = (ny >= 0 ? ' ' : '') + ny.toFixed(3);
    this.elCoords.textContent = `X${xStr} · Y${yStr}`;
  }

  _startClock() {
    const update = () => {
      const now = new Date();
      const t = now.toTimeString().slice(0, 8);
      if (this.elClock) {
        this.elClock.textContent = `${t} BAGSMART ATELIER`;
      }
    };
    update();
    setInterval(update, 1000);
  }
}
