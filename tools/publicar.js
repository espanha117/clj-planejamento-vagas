#!/usr/bin/env node
/* Publica os dados no site (GitHub Pages), criptografados com usuário + senha.
 *
 * Uso:  node tools/publicar.js [caminho-do-json]
 *   - Sem caminho, usa ../dados-clj.json (o arquivo de dados vinculado ao sistema).
 *   - Usuário e senha vêm de tools/.credenciais.json (não vai para o GitHub).
 *   - Gera dados.enc.json, faz commit e envia (git push).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { webcrypto: crypto } = require('crypto');

const ROOT = path.join(__dirname, '..');
const argFile = process.argv.slice(2).find(a => !a.startsWith('--'));
const src = path.resolve(argFile ||path.join(ROOT, '..', 'dados-clj.json'));
const credFile = path.join(__dirname, '.credenciais.json');
const ITER = 250000;

async function main() {
  if (!fs.existsSync(credFile)) {
    console.error('Crie tools/.credenciais.json com {"usuario":"...","senha":"..."}');
    process.exit(1);
  }
  const { usuario, senha } = JSON.parse(fs.readFileSync(credFile, 'utf8'));
  const raw = fs.readFileSync(src, 'utf8');
  const parsed = JSON.parse(raw);
  if (parsed.app !== 'clj-planejamento-vagas' || !parsed.data) throw new Error('O arquivo não é um backup/arquivo de dados deste sistema: ' + src);

  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey('raw', enc.encode(usuario.trim().toLowerCase() + '\n' + senha), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(raw)));
  const b64 = u => Buffer.from(u).toString('base64');
  const out = { v: 1, alg: 'AES-GCM/PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
  fs.writeFileSync(path.join(ROOT, 'dados.enc.json'), JSON.stringify(out));
  console.log('Dados criptografados em dados.enc.json (de ' + src + ').');

  if (process.argv.includes('--sem-push')) return;
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, stdio: 'inherit' });
  git('add', '-A');
  try { git('commit', '-m', 'Atualiza dados publicados'); } catch (e) { console.log('Nada novo para enviar.'); return; }
  git('push');
  console.log('Enviado. O site atualiza em 1–2 minutos.');
}
main().catch(e => { console.error('Erro:', e.message); process.exit(1); });
