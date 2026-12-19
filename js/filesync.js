/* =========================================================================
 * filesync.js — Arquivo de dados vinculado (JSON).
 *
 * Usa a "File System Access API" (Chrome e Edge) para gravar automaticamente
 * cada alteração em um arquivo .json escolhido pelo usuário, por exemplo
 * "dados-clj.json" na pasta do sistema. O LocalStorage continua sendo usado
 * como cópia rápida; o arquivo é a cópia durável.
 *
 * O navegador guarda a referência ao arquivo (IndexedDB). Por segurança,
 * a cada nova sessão ele pode pedir um clique para liberar o acesso.
 * ========================================================================= */
(function (global) {
  'use strict';

  const DB_NAME = 'clj-vagas-arquivo';
  const STORE = 'handles';
  const KEY = 'data-file';
  const MARKER_KEY = 'clj-planejamento-vagas-arquivo-sync';
  const PICKER_TYPES = [{ description: 'Arquivo de dados do CLJ (JSON)', accept: { 'application/json': ['.json'] } }];

  let handle = null;
  let status = 'none';       // none | connected | needs-permission | error
  let lastWriteAt = null;
  let lastError = null;
  let timer = null;
  let pending = null;        // função que gera {json, savedAt}
  let writing = Promise.resolve();
  const listeners = [];

  const supported = () => typeof global.showSaveFilePicker === 'function' && typeof global.indexedDB !== 'undefined';

  /* ---------- IndexedDB (guarda a referência ao arquivo) ---------- */
  function idb(mode, fn) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction(STORE, mode);
        const r = fn(tx.objectStore(STORE));
        tx.oncomplete = () => { resolve(r && r.result); req.result.close(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }
  const saveHandle = h => idb('readwrite', s => s.put(h, KEY));
  const loadHandle = () => idb('readonly', s => s.get(KEY));
  const clearHandle = () => idb('readwrite', s => s.delete(KEY));

  /* ---------- Marcador de sincronização ---------- */
  // Guarda o "lastSavedAt" da última versão gravada no arquivo por este navegador.
  function getMarker() { try { return localStorage.getItem(MARKER_KEY); } catch (e) { return null; } }
  function setMarker(v) { try { if (v) localStorage.setItem(MARKER_KEY, v); else localStorage.removeItem(MARKER_KEY); } catch (e) { /* ignora */ } }

  function setStatus(s, err) {
    status = s;
    lastError = err || null;
    listeners.forEach(fn => fn());
  }

  /* ---------- API ---------- */

  /** Recupera o arquivo vinculado anteriormente (sem pedir nada ao usuário). */
  async function init() {
    if (!supported()) return status;
    try {
      handle = await loadHandle();
      if (!handle) return status;
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      setStatus(perm === 'granted' ? 'connected' : 'needs-permission');
    } catch (e) {
      handle = null;
      setStatus('none');
    }
    return status;
  }

  /** Pede permissão de novo (precisa ser chamado a partir de um clique). */
  async function reconnect() {
    if (!handle) return false;
    const perm = await handle.requestPermission({ mode: 'readwrite' });
    setStatus(perm === 'granted' ? 'connected' : 'needs-permission');
    return perm === 'granted';
  }

  /** Cria um arquivo novo. Retorna true se o usuário escolheu um arquivo. */
  async function create(suggestedName) {
    try {
      const h = await global.showSaveFilePicker({ suggestedName, types: PICKER_TYPES });
      await adopt(h);
      return true;
    } catch (e) {
      if (e && e.name === 'AbortError') return false;
      throw e;
    }
  }

  /** Escolhe um arquivo existente. Retorna o texto do arquivo, ou null se cancelado. */
  async function open() {
    try {
      const [h] = await global.showOpenFilePicker({ types: PICKER_TYPES, multiple: false });
      const perm = await h.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') throw new Error('Permissão de gravação negada para o arquivo.');
      await adopt(h);
      return await read();
    } catch (e) {
      if (e && e.name === 'AbortError') return null;
      throw e;
    }
  }

  async function adopt(h) {
    handle = h;
    setMarker(null);
    // Se o navegador não conseguir lembrar o arquivo, ele funciona só nesta sessão.
    try { await saveHandle(h); } catch (e) { console.warn('Não foi possível lembrar o arquivo vinculado.', e); }
    setStatus('connected');
  }

  async function unlink() {
    clearTimeout(timer);
    pending = null;
    handle = null;
    setMarker(null);
    await clearHandle();
    setStatus('none');
  }

  /** Suspende a gravação nesta sessão (o usuário poderá reconectar depois). */
  function pause() {
    clearTimeout(timer);
    pending = null;
    if (handle) setStatus('needs-permission');
  }

  async function read() {
    const file = await handle.getFile();
    return await file.text();
  }

  /** Agenda a gravação (agrupa alterações seguidas). `producer` retorna {json, savedAt}. */
  function schedule(producer) {
    if (status !== 'connected') return;
    pending = producer;
    clearTimeout(timer);
    timer = setTimeout(flush, 500);
  }

  /** Grava imediatamente o que estiver pendente. */
  function flush() {
    clearTimeout(timer);
    if (!pending || status !== 'connected') return writing;
    const { json, savedAt } = pending();
    pending = null;
    writing = writing.then(async () => {
      try {
        const w = await handle.createWritable();
        await w.write(json);
        await w.close();
        lastWriteAt = new Date().toISOString();
        setMarker(savedAt);
        setStatus('connected');
      } catch (e) {
        const perm = handle ? await handle.queryPermission({ mode: 'readwrite' }).catch(() => 'denied') : 'denied';
        setStatus(perm === 'granted' ? 'error' : 'needs-permission', e && e.message);
      }
    });
    return writing;
  }

  global.FileSync = {
    supported, init, reconnect, create, open, unlink, pause, read, schedule, flush,
    getMarker,
    onChange: fn => listeners.push(fn),
    get status() { return status; },
    get fileName() { return handle ? handle.name : null; },
    get lastWriteAt() { return lastWriteAt; },
    get lastError() { return lastError; }
  };
})(window);
