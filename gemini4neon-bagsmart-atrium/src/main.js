import { PRODUCTS } from './data/products.js';
import { StageEngine } from './scene/stageEngine.js';
import { PreloaderController } from './ui/preloader.js';
import { HudController } from './ui/hud.js';
import { ProductViewController } from './ui/productView.js';
import { AtelierViewController } from './ui/atelierView.js';
import { CartDrawerController } from './ui/cartDrawer.js';

const RENDER_MODES = ['hologram', 'hybrid', 'solid'];

class BagsmartAtelierApp {
  constructor() {
    this.route = 'preloader'; // 'preloader' | 'home' | 'product' | 'atelier'
    this.activeIndex = 0;
    this.selectedColors = PRODUCTS.map(() => 0);
    this.renderMode = 'hologram';
    this.wheelCooldown = 0;

    this.cart = new CartDrawerController();

    this.hud = new HudController(PRODUCTS, {
      onSelectProduct: (idx) => this.selectProduct(idx),
      onStep: (delta) => this.stepProduct(delta),
      onOpenProduct: () => this.navigate('product'),
      onNavigate: (r) => this.navigate(r),
      onSelectColor: (prodIdx, colorIdx) => this.selectColor(prodIdx, colorIdx),
      onToggleMaterialize: () => this.cycleRenderMode(),
      onSetRenderMode: (mode) => this.setRenderMode(mode),
    });

    this.productView = new ProductViewController(PRODUCTS, {
      onClose: () => this.navigate('home'),
      onSelectColor: (prodIdx, colorIdx) => this.selectColor(prodIdx, colorIdx),
      onAddToBag: (prod, color) => this.cart.addItem(prod, color),
      onOpenNext: (nextIdx) => {
        this.selectProduct(nextIdx);
        this.productView.open(nextIdx, this.selectedColors[nextIdx]);
      },
      onScroll: (norm) => this.hud.setScrollProgress(norm),
    });

    this.atelierView = new AtelierViewController({
      onClose: () => this.navigate('home'),
      onScroll: (norm) => {
        this.hud.setScrollProgress(norm);
        this.stage.setAtelierScroll(norm);
      },
    });

    this.stage = new StageEngine(document.getElementById('canvas-root'), PRODUCTS, {
      onAnchorProject: (sx, sy) => this.hud.updateAnchorPosition(sx, sy),
      onPointerCoords: (nx, ny) => this.hud.updatePointerCoords(nx, ny),
    });

    this.preloader = new PreloaderController({
      onCharge: (val) => this.stage.setHoldCharge(val),
      onEnter: () => this.enterAtelier(),
    });

    this._bindGlobalInputs();
    this._boot();
  }

  async _boot() {
    this.hud.updateProduct(0, 0);
    this.hud.updateRenderMode(this.renderMode);

    await this.stage.preloadAll((p) => {
      this.preloader.setProgress(p);
    });
    this.preloader.markReady();

    // Auto-allow URL hash deep-link for quick testing (#home, #atelier, #solid)
    const hash = window.location.hash.toLowerCase();
    if (hash.includes('skip') || hash.includes('home') || hash.includes('atelier')) {
      this.preloader._completeEntry();
      if (hash.includes('atelier')) this.navigate('atelier');
      if (hash.includes('solid')) this.setRenderMode('solid');
    }
  }

  enterAtelier() {
    this.stage.setHoldCharge(0);
    this.hud.show();
    this.navigate('home');
  }

  navigate(targetRoute) {
    if (this.route === targetRoute) return;
    this.route = targetRoute;

    document.body.classList.remove('mode-home', 'mode-product', 'mode-atelier');
    document.body.classList.add(`mode-${targetRoute}`);

    this.stage.setRoute(targetRoute);
    this.hud.setActiveRoute(targetRoute);

    if (targetRoute === 'product') {
      this.atelierView.close();
      this.productView.open(this.activeIndex, this.selectedColors[this.activeIndex]);
      // Materialize the 3D bag behind the frosted product sheet for richer backdrop
      this.stage.setRenderMode('solid');
    } else if (targetRoute === 'atelier') {
      this.productView.close();
      this.atelierView.open();
    } else {
      this.productView.close();
      this.atelierView.close();
      this.stage.setRenderMode(this.renderMode);
    }
  }

  selectProduct(index) {
    const normalized = ((index % PRODUCTS.length) + PRODUCTS.length) % PRODUCTS.length;
    this.activeIndex = normalized;
    const color = PRODUCTS[normalized].colors[this.selectedColors[normalized]];
    this.stage.setActiveProduct(normalized, color);
    this.hud.updateProduct(normalized, this.selectedColors[normalized]);
  }

  stepProduct(delta) {
    this.selectProduct(this.activeIndex + delta);
  }

  selectColor(prodIdx, colorIdx) {
    this.selectedColors[prodIdx] = colorIdx;
    const color = PRODUCTS[prodIdx].colors[colorIdx];
    this.stage.setColorway(prodIdx, color);
    if (prodIdx === this.activeIndex) {
      this.hud.updateProduct(prodIdx, colorIdx);
    }
  }

  setRenderMode(mode) {
    if (!RENDER_MODES.includes(mode)) return;
    this.renderMode = mode;
    this.hud.updateRenderMode(mode);
    if (this.route === 'home') {
      this.stage.setRenderMode(mode);
    }
  }

  cycleRenderMode() {
    const next = RENDER_MODES[(RENDER_MODES.indexOf(this.renderMode) + 1) % RENDER_MODES.length];
    this.setRenderMode(next);
  }

  _bindGlobalInputs() {
    // Discrete wheel slide navigation on Home (matching Bricelab)
    window.addEventListener(
      'wheel',
      (e) => {
        if (this.route !== 'home') return;
        const now = performance.now();
        if (now < this.wheelCooldown || Math.abs(e.deltaY) < 18) return;
        this.wheelCooldown = now + 540;
        this.stepProduct(e.deltaY > 0 ? 1 : -1);
      },
      { passive: true }
    );

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (this.route === 'preloader') return;

      if (e.code === 'Escape') {
        this.cart.close();
        if (this.route === 'product' || this.route === 'atelier') {
          this.navigate('home');
        }
        return;
      }

      if (this.route === 'home') {
        if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
          e.preventDefault();
          this.stepProduct(1);
        } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
          e.preventDefault();
          this.stepProduct(-1);
        } else if (e.code === 'Space') {
          e.preventDefault();
          this.cycleRenderMode();
        } else if (e.code === 'Enter') {
          e.preventDefault();
          this.navigate('product');
        }
      }
    });
  }
}

window.__BAGSMART_ATELIER__ = new BagsmartAtelierApp();
