/* =========================================================================
 * Acesso pela internet (GitHub Pages)
 *
 * Quando o sistema é aberto por um endereço http(s), pede usuário e senha.
 * Os dados publicados ficam em "dados.enc.json", criptografados com AES-GCM;
 * a chave é derivada do usuário + senha (PBKDF2). Sem a senha certa, o
 * arquivo não pode ser lido — nem por quem baixar o repositório.
 *
 * Aberto direto do computador (file://), este módulo não faz nada.
 * ========================================================================= */
(function (global) {
  'use strict';

  const DATA_URL = 'dados.enc.json';
  const SESSION_KEY = 'clj-acesso-sessao';
  const MARKER_KEY = 'clj-planejamento-vagas-publicado';

  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  async function decrypt(pkg, user, pass) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey('raw', enc.encode(user.trim().toLowerCase() + '\n' + pass), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: b64(pkg.salt), iterations: pkg.iter },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(pkg.iv) }, key, b64(pkg.ct));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dt = iso => { try { return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return iso; } };

  function lsGet(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { global.localStorage.setItem(k, v); } catch (e) { /* ignora */ } }

  function screen(html) {
    let host = document.getElementById('gate');
    if (!host) {
      host = document.createElement('div');
      host.id = 'gate';
      host.className = 'gate';
      document.body.appendChild(host);
    }
    host.innerHTML = `<div class="gate-card">
        <div class="gate-brand"><div class="brand-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 7h12M6 12h12M6 17h7"/></svg></div>
        <div><div class="brand-name">Planejamento de Vagas</div><div class="brand-sub">CLJ · Curso de Liderança Juvenil</div></div></div>
        ${html}</div>`;
    return host;
  }

  /** Decide entre os dados publicados e os deste navegador, sem apagar nada sem perguntar. */
  function applyPublished(published) {
    return new Promise(resolve => {
      const result = global.Store.validate(published);
      if (!result.ok) { resolve('Os dados publicados estão inválidos; usando os dados deste navegador.'); return; }
      const pubState = result.state;
      const pubSaved = pubState.meta.lastSavedAt || published.exportedAt;
      const marker = lsGet(MARKER_KEY);

      let local = null;
      try { local = JSON.parse(lsGet(global.Store.STORAGE_KEY) || 'null'); } catch (e) { local = null; }
      const localEmpty = !local || !((local.parishes || []).length || (local.courses || []).length);
      const localSaved = local && local.meta ? local.meta.lastSavedAt : null;

      const usePublished = () => {
        lsSet(global.Store.STORAGE_KEY, JSON.stringify(pubState));
        lsSet(MARKER_KEY, pubSaved);
        resolve(null);
      };

      if (localEmpty) return usePublished();
      if (pubSaved === marker || pubSaved === localSaved) { lsSet(MARKER_KEY, pubSaved); return resolve(null); } // nada novo publicado
      if (marker && localSaved === marker) return usePublished();       // navegador sem alterações próprias

      // Os dois lados mudaram: pergunta.
      const host = screen(`
        <h2>Há uma versão publicada diferente</h2>
        <p>Os dados publicados (alterados em <strong>${esc(dt(pubSaved))}</strong>) são diferentes dos dados
        salvos neste navegador (alterados em <strong>${esc(dt(localSaved))}</strong>).</p>
        <p>Usar a versão publicada <strong>substitui</strong> os dados deste navegador.</p>
        <div class="gate-actions">
          <button class="btn" data-keep>Manter dados deste navegador</button>
          <button class="btn btn-danger" data-pub>Usar versão publicada</button>
        </div>`);
      host.querySelector('[data-pub]').addEventListener('click', usePublished);
      host.querySelector('[data-keep]').addEventListener('click', () => { lsSet(MARKER_KEY, pubSaved); resolve(null); });
    });
  }

  async function fetchPackage() {
    const res = await fetch(DATA_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  function ready() {
    if (location.protocol === 'file:') return Promise.resolve();
    document.documentElement.classList.add('gated');

    return new Promise(resolve => {
      let pkgPromise = fetchPackage().catch(() => null);

      const finish = async (published) => {
        const msg = published ? await applyPublished(published) : null;
        const host = document.getElementById('gate');
        if (host) host.remove();
        document.documentElement.classList.remove('gated');
        resolve();
        if (msg) setTimeout(() => global.UI && global.UI.toast(msg, 'warning'), 300);
      };

      const tryLogin = async (user, pass, silent) => {
        const pkg = await pkgPromise;
        if (!pkg) return 'Não foi possível baixar os dados publicados. Verifique a internet e recarregue a página.';
        try {
          const published = await decrypt(pkg, user, pass);
          try { global.sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user, pass })); } catch (e) { /* ignora */ }
          await finish(published);
          return null;
        } catch (e) {
          return silent ? 'silent' : 'Usuário ou senha incorretos.';
        }
      };

      const showForm = (error) => {
        const host = screen(`
          <form class="gate-form" autocomplete="on">
            <label class="field"><span>Usuário</span><input name="user" autocomplete="username" required autofocus></label>
            <label class="field"><span>Senha</span><input name="pass" type="password" autocomplete="current-password" required></label>
            <p class="gate-error" ${error ? '' : 'hidden'}>${esc(error || '')}</p>
            <button class="btn btn-primary" type="submit">Entrar</button>
          </form>`);
        const form = host.querySelector('form');
        form.addEventListener('submit', async e => {
          e.preventDefault();
          const btn = form.querySelector('button');
          btn.disabled = true; btn.textContent = 'Entrando…';
          const err = await tryLogin(form.user.value, form.pass.value, false);
          if (err) {
            if (err.startsWith('Não foi possível')) pkgPromise = fetchPackage().catch(() => null);
            showForm(err);
          }
        });
      };

      // Mesma aba já autenticada: entra direto.
      let saved = null;
      try { saved = JSON.parse(global.sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { saved = null; }
      if (saved) {
        screen('<p class="gate-wait">Carregando…</p>');
        tryLogin(saved.user, saved.pass, true).then(err => { if (err) showForm(err === 'silent' ? null : err); });
      } else {
        showForm(null);
      }
    });
  }

  function logout() {
    try { global.sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignora */ }
    location.reload();
  }

  global.Gate = { ready, logout, decrypt, isOnline: () => location.protocol !== 'file:' };
})(window);
