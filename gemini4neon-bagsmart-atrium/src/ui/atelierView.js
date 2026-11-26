export class AtelierViewController {
  constructor(handlers) {
    this.handlers = handlers;
    this.overlay = document.getElementById('atelier-overlay');
    this.copyBtn = document.getElementById('copy-email-btn');
    this.copyHint = document.getElementById('copy-email-hint');

    this._bindEvents();
  }

  _bindEvents() {
    this.overlay.addEventListener('scroll', () => {
      const max = this.overlay.scrollHeight - this.overlay.clientHeight;
      const norm = max > 0 ? this.overlay.scrollTop / max : 0;
      if (this.handlers.onScroll) this.handlers.onScroll(norm);
    });

    document.getElementById('atelier-back-collection').addEventListener('click', () => {
      this.handlers.onClose();
    });

    this.copyBtn.addEventListener('click', async () => {
      const text = this.copyBtn.dataset.copy || 'atelier@bagsmart.com';
      try {
        await navigator.clipboard.writeText(text);
        this.copyHint.textContent = 'COPIED TO CLIPBOARD ✓';
      } catch {
        this.copyHint.textContent = text;
      }
      setTimeout(() => {
        this.copyHint.textContent = 'CLICK TO COPY';
      }, 2200);
    });
  }

  open() {
    this.overlay.scrollTop = 0;
    this.overlay.classList.remove('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'false');
    if (this.handlers.onScroll) this.handlers.onScroll(0);
  }

  close() {
    this.overlay.classList.add('is-hidden');
    this.overlay.setAttribute('aria-hidden', 'true');
  }
}
