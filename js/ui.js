/* =========================================================================
 * ui.js — Componentes de interface reutilizáveis: ícones, notificações,
 * modais, confirmações e formatadores.
 * ========================================================================= */
(function (global) {
  'use strict';

  /* ---------- Ícones (SVG em linha, estilo traço) ---------- */
  const ICONS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    church: '<path d="M12 2v4M10 4h4"/><path d="M6 21V11l6-5 6 5v10"/><path d="M3 21h18"/><path d="M10 21v-4a2 2 0 0 1 4 0v4"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
    wand: '<path d="m15 4-1 2-2 1 2 1 1 2 1-2 2-1-2-1z"/><path d="M3 21 14 10"/><path d="m19 13-.5 1-1 .5 1 .5.5 1 .5-1 1-.5-1-.5z"/>',
    power: '<path d="M18.4 6.6a9 9 0 1 1-12.8 0"/><path d="M12 2v10"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    pie: '<path d="M21.2 15.9A10 10 0 1 1 8 2.8"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
    menu: '<path d="M3 12h18M3 6h18M3 18h18"/>',
    compare: '<path d="M16 3h5v5M8 21H3v-5M21 3l-7 7M3 21l7-7"/>',
    printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    sheet: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 12h8v6H8zM12 12v6M8 15h8"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.7-4 3-9 3s-9-1.3-9-3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
    star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
    eraser: '<path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21"/><path d="M22 21H7M5 11l9 9"/>'
  };

  function icon(name, cls) {
    return `<svg class="icon ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  /* ---------- Formatadores ---------- */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  const numberFmt = new Intl.NumberFormat('pt-BR');
  function num(n) { return numberFmt.format(n || 0); }
  function signed(n) { return n > 0 ? '+' + num(n) : n < 0 ? '−' + num(Math.abs(n)) : '0'; }
  function pct(ratio) { return new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 }).format(ratio || 0); }

  function dateBR(iso) {
    if (!iso) return '';
    // Datas "AAAA-MM-DD" são tratadas como data local, sem fuso.
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString('pt-BR');
  }
  function dateTimeBR(iso) {
    const d = iso ? new Date(iso) : new Date();
    return isNaN(d) ? '' : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  }

  /* ---------- Notificações ---------- */
  function toast(message, type) {
    const host = document.getElementById('toasts');
    const el = document.createElement('div');
    const kind = type || 'success';
    const ic = { success: 'check', error: 'alert', info: 'info', warning: 'alert' }[kind] || 'info';
    el.className = `toast toast-${kind}`;
    el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    el.innerHTML = `${icon(ic)}<span>${esc(message)}</span>`;
    host.appendChild(el);
    // Mantém no máximo 3 notificações visíveis.
    while (host.children.length > 3) host.firstElementChild.remove();
    const ttl = kind === 'error' ? 6000 : 3500;
    setTimeout(() => { el.classList.add('leaving'); setTimeout(() => el.remove(), 250); }, ttl);
  }

  /* ---------- Modal ---------- */
  /**
   * Abre um modal.
   * actions: [{label, variant, icon, onClick(close, root) — retorne false para manter aberto}]
   */
  function modal(opts) {
    const host = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal ${opts.size ? 'modal-' + opts.size : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header class="modal-header">
          <h2 id="modal-title">${esc(opts.title)}</h2>
          <button type="button" class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button>
        </header>
        <div class="modal-body">${opts.body || ''}</div>
        <footer class="modal-footer"></footer>
      </div>`;
    const footer = wrap.querySelector('.modal-footer');
    const previousFocus = document.activeElement;

    function close() {
      document.removeEventListener('keydown', onKey);
      wrap.remove();
      if (opts.onClose) opts.onClose();
      if (previousFocus && previousFocus.focus) previousFocus.focus();
    }
    function onKey(e) { if (e.key === 'Escape') close(); }

    (opts.actions || [{ label: 'Fechar', variant: 'secondary' }]).forEach(a => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn btn-${a.variant || 'secondary'}`;
      b.innerHTML = (a.icon ? icon(a.icon) : '') + `<span>${esc(a.label)}</span>`;
      b.addEventListener('click', () => {
        const r = a.onClick ? a.onClick(close, wrap) : undefined;
        if (r !== false) close();
      });
      footer.appendChild(b);
    });

    wrap.querySelector('[data-close]').addEventListener('click', close);
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
    document.addEventListener('keydown', onKey);
    host.appendChild(wrap);

    // Enter em formulários aciona a ação principal.
    const form = wrap.querySelector('form');
    if (form) {
      form.addEventListener('submit', e => {
        e.preventDefault();
        const primary = footer.querySelector('.btn-primary, .btn-danger');
        if (primary) primary.click();
      });
    }
    if (opts.onOpen) opts.onOpen(wrap, close);
    const first = wrap.querySelector('input:not([type=hidden]):not([disabled]), select, textarea');
    (first || footer.querySelector('.btn-primary') || footer.querySelector('button')).focus();
    return { root: wrap, close };
  }

  /** Confirmação. Retorna Promise<boolean>. */
  function confirm(opts) {
    return new Promise(resolve => {
      let answered = false;
      modal({
        title: opts.title || 'Confirmar',
        body: `<div class="confirm-body ${opts.danger ? 'is-danger' : ''}">${icon(opts.danger ? 'alert' : 'info')}<div>${opts.message}</div></div>`,
        actions: [
          { label: opts.cancelLabel || 'Cancelar', variant: 'secondary', onClick: () => { answered = true; resolve(false); } },
          { label: opts.confirmLabel || 'Confirmar', variant: opts.danger ? 'danger' : 'primary', onClick: () => { answered = true; resolve(true); } }
        ],
        onClose: () => { if (!answered) resolve(false); }
      });
    });
  }

  /** Lê valores de um formulário como objeto {name: value}. */
  function formData(form) {
    const out = {};
    form.querySelectorAll('[name]').forEach(el => {
      out[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return out;
  }

  /** Marca campos com erro dentro de um formulário. errors: {campo: mensagem} */
  function showFieldErrors(form, errors) {
    form.querySelectorAll('.field-error').forEach(e => e.remove());
    form.querySelectorAll('.has-error').forEach(e => e.classList.remove('has-error'));
    let first = null;
    Object.keys(errors).forEach(name => {
      const input = form.querySelector(`[name="${name}"]`);
      if (!input) return;
      const field = input.closest('.field') || input.parentElement;
      field.classList.add('has-error');
      const msg = document.createElement('div');
      msg.className = 'field-error';
      msg.textContent = errors[name];
      field.appendChild(msg);
      if (!first) first = input;
    });
    if (first) first.focus();
    return Object.keys(errors).length === 0;
  }

  /** Faz o download de um Blob com o nome informado. */
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Gera um nome de arquivo seguro. */
  function safeFilename(...parts) {
    return parts.filter(Boolean).join('_')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  }

  global.UI = { icon, esc, num, signed, pct, dateBR, dateTimeBR, toast, modal, confirm, formData, showFieldErrors, downloadBlob, safeFilename };
})(window);
