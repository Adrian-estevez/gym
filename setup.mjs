#!/usr/bin/env node
// Mi gym · configuración automática
// Crea (o reutiliza) un proyecto de Supabase, crea la tabla con RLS, configura las URLs de acceso,
// rellena config.js, lo sube a GitHub y activa GitHub Pages.
//
// Uso (desde la carpeta del repositorio):   node setup.mjs
// Requisitos: Node 18 o superior y git. Opcional: GitHub CLI (gh) con sesión iniciada.
//
// Variables opcionales para no tener que escribir nada:
//   SUPABASE_ACCESS_TOKEN  token personal de Supabase (sbp_...)
//   GITHUB_TOKEN           token de GitHub con permiso de Pages (si no usas gh)

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin, stdout, exit } from 'node:process';

const API = 'https://api.supabase.com/v1';
const rl = readline.createInterface({ input: stdin, output: stdout });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const c = { ok: s => `\x1b[32m✔\x1b[0m ${s}`, err: s => `\x1b[31m✖\x1b[0m ${s}`, step: s => `\n\x1b[1m${s}\x1b[0m`, dim: s => `\x1b[2m${s}\x1b[0m` };
let rlClosed = false; rl.on('close', () => { rlClosed = true; });
const ask = async (q, def = '') => {
  if (rlClosed) { console.log(`${q}: ${def}`); return def; }
  try { return (await rl.question(def ? `${q} [${def}]: ` : `${q}: `)).trim() || def; } catch { return def; }
};
const fail = (msg) => { console.error(c.err(msg)); rl.close(); exit(1); };
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const has = cmd => { try { run(cmd, ['--version']); return true; } catch { return false; } };

if (Number(process.versions.node.split('.')[0]) < 18) fail('Necesitas Node 18 o superior (https://nodejs.org).');
if (!existsSync('index.html') || !existsSync('schema.sql')) fail('Ejecuta el script dentro de la carpeta del repositorio "gym" (donde están index.html y schema.sql).');
if (!has('git')) fail('Necesitas git instalado (https://git-scm.com).');

// ---------- GitHub: dueño y repo desde el remoto ----------
let owner = 'Adrian-estevez', repo = 'gym';
try {
  const url = run('git', ['remote', 'get-url', 'origin']);
  const m = url.match(/github\.com[:/]([^/]+)\/([^/.]+)(\.git)?$/);
  if (m) { owner = m[1]; repo = m[2]; }
} catch {}
const siteUrl = `https://${owner.toLowerCase()}.github.io/${repo}/`;

console.log(c.step('Mi gym · configuración automática'));
console.log(c.dim(`Repositorio: ${owner}/${repo}\nWeb: ${siteUrl}`));

// ---------- Supabase ----------
console.log(c.step('1/7 · Cuenta de Supabase'));
let token = process.env.SUPABASE_ACCESS_TOKEN || '';
if (!token) {
  console.log('Necesito un token personal de Supabase. Créalo aquí (gratis):');
  console.log('  https://supabase.com/dashboard/account/tokens  → "Generate new token"');
  token = await ask('Pega el token (empieza por sbp_)');
}
if (!token) fail('Sin token no puedo continuar.');

async function sb(path, { method = 'GET', body } = {}) {
  const r = await fetch(API + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) { const e = new Error((data && (data.message || data.error)) || `HTTP ${r.status}`); e.status = r.status; e.data = data; throw e; }
  return data;
}

let projects;
try { projects = await sb('/projects'); } catch (e) { fail(e.status === 401 ? 'El token de Supabase no es válido.' : `No pude conectar con Supabase: ${e.message}`); }
console.log(c.ok('Token correcto'));

console.log(c.step('2/7 · Proyecto'));
let project = projects.find(p => /gym/i.test(p.name));
if (project) {
  const reuse = await ask(`Ya existe el proyecto "${project.name}". ¿Usarlo? (s/n)`, 's');
  if (!/^s/i.test(reuse)) project = null;
}
if (!project) {
  let orgs;
  try { orgs = await sb('/organizations'); } catch (e) { fail(`Para crear un proyecto nuevo el token necesita acceso a la organización (${e.message}).\n  Crea un token sin limitarlo a un proyecto, con "Full access".`); }
  if (!orgs.length) fail('Tu cuenta de Supabase no tiene ninguna organización. Entra en supabase.com y crea una.');
  let org = orgs[0];
  if (orgs.length > 1) {
    orgs.forEach((o, i) => console.log(`  ${i + 1}. ${o.name}`));
    org = orgs[Math.max(0, Math.min(orgs.length - 1, Number(await ask('Elige organización', '1')) - 1))];
  }
  const region = await ask('Región (eu-west-1 Irlanda, eu-west-3 París, eu-central-1 Fráncfort)', 'eu-west-1');
  const dbPass = randomBytes(18).toString('base64url');
  try {
    project = await sb('/projects', { method: 'POST', body: { name: 'mi-gym', organization_id: org.id, db_pass: dbPass, region } });
  } catch (e) {
    fail(`No se pudo crear el proyecto: ${e.message}\n  (El plan gratis permite 2 proyectos activos; pausa o borra uno si estás al límite.)`);
  }
  writeFileSync('.supabase-db-password.txt', `Contraseña de la base de datos del proyecto ${project.id}:\n${dbPass}\n`);
  console.log(c.ok(`Proyecto creado: ${project.name} (${project.id})`));
  console.log(c.dim('  La contraseña de la base de datos está en .supabase-db-password.txt (no se sube a GitHub).'));
}
const ref = project.id || project.ref;

process.stdout.write('Esperando a que el proyecto esté listo');
for (let i = 0; ; i++) {
  const p = await sb(`/projects/${ref}`);
  if (p.status === 'ACTIVE_HEALTHY') break;
  if (/INACTIVE|PAUSED/.test(p.status)) fail(`\nEl proyecto está en pausa (${p.status}). Reactívalo en supabase.com y vuelve a ejecutar el script.`);
  if (i > 90) fail('\nEl proyecto tarda demasiado en arrancar. Espera unos minutos y vuelve a ejecutar el script.');
  process.stdout.write('.'); await sleep(5000);
}
console.log('\n' + c.ok('Proyecto listo'));

console.log(c.step('3/7 · Tabla y seguridad (RLS)'));
const schema = readFileSync('schema.sql', 'utf8');
for (let i = 0; ; i++) {
  try { await sb(`/projects/${ref}/database/query`, { method: 'POST', body: { query: schema } }); break; }
  catch (e) { if (i >= 5) fail(`No se pudo crear la tabla: ${e.message}`); await sleep(5000); }
}
console.log(c.ok('Tablas creadas con sus políticas de seguridad'));

console.log(c.step('4/7 · Inicio de sesión'));
const confirm = await ask('¿Pedir confirmación por email al registrarse? (s/n)', 's');
try {
  await sb(`/projects/${ref}/config/auth`, { method: 'PATCH', body: { site_url: siteUrl, uri_allow_list: `${siteUrl},${siteUrl}**`, mailer_autoconfirm: !/^s/i.test(confirm), password_min_length: 8 } });
  console.log(c.ok(`URLs de acceso configuradas para ${siteUrl}`));
} catch (e) { fail(`No se pudo configurar Auth: ${e.message}`); }

console.log(c.step('5/7 · Inteligencia artificial'));
const prevCfg = existsSync('config.js') ? readFileSync('config.js', 'utf8') : '';
let aiOn = /ai:\s*true/.test(prevCfg);
console.log('La IA genera planes de entreno y de dieta, calcula comidas descritas y responde en el coach.');
console.log('  1. Gemini (Google): tiene nivel gratuito. Clave en https://aistudio.google.com/apikey');
console.log('  2. Claude (Anthropic): de pago, céntimos por plan. Clave en https://console.anthropic.com/settings/keys');
if (aiOn) console.log('  3. Actualizar la IA y el panel de administración (no vuelve a pedir la clave)');
console.log(`  n. ${aiOn ? 'Dejarla como está (ya configurada)' : 'Ahora no'}`);
const prov = (await ask('Elige', aiOn ? 'n' : '1')).toLowerCase();
let lastEmails = '';
async function askAdmin(def) {
  let admin = '';
  while (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(admin)) admin = (await ask('Email del administrador (el tuyo, con el que entras en la app)', def || '')).toLowerCase().trim();
  await sb(`/projects/${ref}/secrets`, { method: 'POST', body: [{ name: 'ADMIN_EMAILS', value: admin }] });
  console.log(c.ok(`Administrador: ${admin}. Verás "Administración" en el menú de la app.`));
}
async function askAccess() {
  console.log('\nTu clave de IA solo la podrán usar los emails que indiques (los demás pueden añadir su propia clave en Perfil).');
  let emails = '';
  while (!emails) emails = (await ask('Emails con acceso a tu IA, separados por comas (el tuyo primero)')).toLowerCase().replace(/\s+/g, '');
  lastEmails = emails;
  const lim = String(Math.max(1, parseInt(await ask('Límite de usos de IA por persona y día', '30')) || 30));
  await sb(`/projects/${ref}/secrets`, { method: 'POST', body: [{ name: 'AI_ALLOWED_EMAILS', value: emails }, { name: 'AI_DAILY_LIMIT', value: lim }] });
  console.log(c.ok(`Acceso a tu IA: ${emails.split(',').length} persona(s), ${lim} usos al día cada una`));
}
if (prov === '3' && aiOn) {
  try { await askAdmin(); await deployFn(readFileSync('supabase/functions/ai/index.ts', 'utf8')); console.log(c.ok('Función "ai" actualizada')); }
  catch (e) { console.log(c.err('No se pudo actualizar el acceso: ' + e.message)); }
}
if (prov === '1' || prov === '2') {
  const name = prov === '1' ? 'GEMINI_API_KEY' : 'ANTHROPIC_API_KEY', other = prov === '1' ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY';
  const key = await ask(prov === '1' ? 'Pega la clave de Gemini (empieza por AIza)' : 'Pega la clave de Anthropic (empieza por sk-ant-)');
  if (!key) console.log(c.err('Sin clave: me salto la IA.'));
  else {
    try {
      try { await sb(`/projects/${ref}/secrets`, { method: 'DELETE', body: [other] }); } catch {}
      await sb(`/projects/${ref}/secrets`, { method: 'POST', body: [{ name, value: key }] });
      console.log(c.ok('Clave guardada como secreto en Supabase (no se sube a GitHub)'));
      await askAccess();
      await askAdmin(lastEmails.split(',')[0]);
      const code = readFileSync('supabase/functions/ai/index.ts', 'utf8');
      await deployFn(code);
      console.log(c.ok('Función "ai" desplegada'));
      aiOn = true;
    } catch (e) {
      console.log(c.err('No se pudo activar la IA: ' + e.message));
      console.log('  Revisa que el token de Supabase tenga permiso sobre "Edge Functions" y "Secrets" (Full access).');
    }
  }
}
async function deployFn(code) {
  const fd = new FormData();
  fd.append('metadata', JSON.stringify({ entrypoint_path: 'index.ts', name: 'ai', verify_jwt: true }));
  fd.append('file', new Blob([code], { type: 'application/typescript' }), 'index.ts');
  const r = await fetch(`${API}/projects/${ref}/functions/deploy?slug=ai`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
  if (r.ok) return;
  const first = (await r.text()).slice(0, 200);
  try { await sb(`/projects/${ref}/functions/ai`, { method: 'PATCH', body: { name: 'ai', body: code, verify_jwt: true } }); return; } catch {}
  try { await sb(`/projects/${ref}/functions`, { method: 'POST', body: { slug: 'ai', name: 'ai', body: code, verify_jwt: true } }); return; }
  catch (e) { throw new Error(`${first} / ${e.message}`); }
}

console.log(c.step('6/7 · config.js'));
const keys = await sb(`/projects/${ref}/api-keys`);
const anon = (keys.find(k => k.name === 'anon') || keys.find(k => k.type === 'publishable') || {}).api_key;
if (!anon) fail('No encontré la clave pública (anon) del proyecto.');
writeFileSync('config.js', `// Configuración de Supabase para Mi gym (generado por setup.mjs).
// La clave "anon" es pública por diseño; la seguridad la ponen las políticas RLS de schema.sql.
window.MIGYM_CONFIG = {
  supabaseUrl: 'https://${ref}.supabase.co',
  supabaseAnonKey: '${anon}',
  ai: ${aiOn}
};
`);
console.log(c.ok('config.js rellenado'));

try {
  const ign = existsSync('.gitignore') ? readFileSync('.gitignore', 'utf8') : '';
  if (!ign.includes('.supabase-db-password.txt')) writeFileSync('.gitignore', ign + (ign && !ign.endsWith('\n') ? '\n' : '') + '.supabase-db-password.txt\n');
  run('git', ['add', 'config.js', '.gitignore']);
  const staged = run('git', ['diff', '--cached', '--name-only']);
  if (staged) { run('git', ['commit', '-m', 'Configurar Supabase (setup.mjs)']); }
  run('git', ['push', 'origin', 'HEAD:main'], { stdio: ['ignore', 'pipe', 'pipe'] });
  console.log(c.ok('Cambios subidos a GitHub'));
} catch (e) {
  console.log(c.err('No pude subir los cambios con git: ' + (e.stderr || e.message).toString().split('\n')[0]));
  console.log('  Súbelos a mano:  git add config.js .gitignore && git commit -m "Configurar Supabase" && git push');
}

console.log(c.step('7/7 · GitHub Pages'));
async function ghApi(method, path, body) {
  if (has('gh')) {
    try { run('gh', ['auth', 'status']); } catch { return { skip: true }; }
    const args = ['api', '-X', method, path, '-H', 'Accept: application/vnd.github+json'];
    if (body) args.push('--input', '-');
    try { return { data: JSON.parse(execFileSync('gh', args, { encoding: 'utf8', input: body ? JSON.stringify(body) : undefined, stdio: ['pipe', 'pipe', 'pipe'] }) || 'null') }; }
    catch (e) { return { error: (e.stdout || '') + (e.stderr || '') }; }
  }
  let gt = process.env.GITHUB_TOKEN || '';
  if (!gt) {
    console.log('Para activar Pages necesito GitHub CLI (gh) con sesión iniciada o un token de GitHub.');
    console.log('  Token: https://github.com/settings/personal-access-tokens/new  → repo "gym" → permiso "Pages: Read and write"');
    gt = await ask('Pega el token de GitHub (o deja vacío para saltar este paso)');
    if (!gt) return { skip: true };
    process.env.GITHUB_TOKEN = gt;
  }
  const r = await fetch('https://api.github.com/' + path, { method, headers: { Authorization: `Bearer ${gt}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  return r.ok ? { data: t ? JSON.parse(t) : null } : { error: `HTTP ${r.status} ${t}` };
}
const pg = await ghApi('POST', `repos/${owner}/${repo}/pages`, { build_type: 'legacy', source: { branch: 'main', path: '/' } });
if (pg.skip) console.log(`Si Pages ya está activado no hace falta nada más. Si no: https://github.com/${owner}/${repo}/settings/pages → rama main, carpeta / (root).`);
else if (pg.error && !/409|already/i.test(pg.error)) console.log(c.err('No se pudo activar Pages: ' + pg.error.split('\n')[0]) + `\n  Hazlo a mano: https://github.com/${owner}/${repo}/settings/pages`);
else console.log(c.ok('GitHub Pages activado'));

console.log(c.step('¡Listo!'));
console.log(`Tu app estará en ${siteUrl} en 1-2 minutos.`);
console.log('Ábrela, pulsa "Regístrate" y crea tu cuenta.');
rl.close();
