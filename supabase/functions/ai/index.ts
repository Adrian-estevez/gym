// Mi gym · función "ai": intermediario seguro entre la app y el proveedor de IA.
//
// Quién puede usarla:
//  · Usuarios con su propia clave (tabla user_ai_keys): usan SU clave, sin límite de la app.
//  · Usuarios cuyo email está en el secreto AI_ALLOWED_EMAILS: usan la clave del dueño
//    (ANTHROPIC_API_KEY o GEMINI_API_KEY) con un máximo de AI_DAILY_LIMIT peticiones al día.
//  · El resto: sin acceso.
// Las claves viven en el servidor; nunca llegan al navegador.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Llamadas directas a la API de Supabase (sin librerías: arranque y consumo mínimos)
const SB_URL = (Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '');
const SRV = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') || SRV;
const srvHeaders = { apikey: SRV, Authorization: `Bearer ${SRV}`, 'Content-Type': 'application/json' };

async function getUser(token: string) {
  if (!token) return null;
  const r = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: ANON, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? u : null;
}
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { ...init, headers: { ...srvHeaders, ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`DB ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

async function callAnthropic(key: string, system: string, msgs: any[], max: number) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: AbortSignal.timeout(100000),
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: Deno.env.get('AI_MODEL_ANTHROPIC') || 'claude-sonnet-5-5', max_tokens: max, ...(system ? { system } : {}), messages: msgs }),
  });
  const d = await r.json();
  if (!r.ok) throw { status: r.status, message: d?.error?.message || 'Error del proveedor de IA' };
  return (d.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Si un modelo está saturado (429/500/503), prueba con el siguiente.
const GEMINI_MODELS = (Deno.env.get('AI_MODEL_GEMINI') || 'gemini-3.5-flash-lite,gemini-3.5-flash,gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-flash-latest')
  .split(',').map((s) => s.trim()).filter(Boolean);

const START = () => Date.now();
async function callGemini(key: string, system: string, msgs: any[], json: boolean) {
  let last: any = null;
  const tried: string[] = [];
  const t0 = START();
  for (let i = 0; i < GEMINI_MODELS.length; i++) {
    const left = 120000 - (Date.now() - t0);   // margen bajo el límite de Supabase
    if (left < 8000) break;
    try { return await callGeminiModel(GEMINI_MODELS[i], key, system, msgs, json, Math.min(55000, left)); }
    catch (e: any) {
      last = e;
      tried.push(`${GEMINI_MODELS[i]}: ${e?.status || '?'} ${String(e?.message || '').slice(0, 160)}`);
      console.error('Gemini', GEMINI_MODELS[i], e?.status, e?.message);
      // Cupo agotado de la clave (no saturación): no sirve probar más modelos en bucle
      if (e?.status === 429 && /quota|exceeded|rate.?limit|per minute|per day|RESOURCE_EXHAUSTED/i.test(e?.message || '')) {
        const daily = /per day|PerDay|daily/i.test(e?.message || '');
        throw { status: 429, message: daily ? 'Tu clave de Gemini ha agotado el cupo gratuito de hoy. Se renueva mañana (o usa otra clave).' : 'Tu clave de Gemini ha superado el límite gratuito por minuto. Espera 1 minuto y pulsa Reintentar.', detail: tried.join(' | ') };
      }
      const busy = [408, 429, 500, 503, 504].includes(e?.status) || /overload|high demand|unavailable|exhausted|timeout|abort/i.test(e?.message || '');
      const gone = e?.status === 404 || /not found|not supported/i.test(e?.message || '');
      if (!busy && !gone) throw e;
      if (busy) await sleep(800 * (i + 1));
    }
  }
  if (last && ([408, 429, 500, 503, 504].includes(last.status) || /high demand|overload|timeout/i.test(last.message || ''))) {
    throw { status: 503, message: 'Gemini no responde ahora mismo. Espera un minuto y pulsa Reintentar.', detail: tried.join(' | ') };
  }
  if (last) last.detail = tried.join(' | ');
  throw last || { status: 502, message: 'No se pudo contactar con Gemini' };
}

async function callGeminiModel(model: string, key: string, system: string, msgs: any[], json: boolean, timeoutMs: number) {
  // Flash-Lite piensa lo mínimo por defecto; a 3.5 Flash le pedimos poco "pensamiento" para que sea rápido.
  const thinking = model === 'gemini-3.5-flash' ? { thinkingConfig: { thinkingLevel: 'low' } } : {};
  let r: Response;
  try {
  r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: msgs.map((m: any) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: 6000, ...thinking, ...(json ? { responseMimeType: 'application/json' } : {}) },
    }),
  });
  } catch (e: any) { throw { status: 504, message: 'timeout ' + model }; }
  const d = await r.json();
  if (!r.ok) throw { status: r.status, message: d?.error?.message || 'Error del proveedor de IA' };
  return (d.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return j({ error: 'Método no permitido' }, 405);

  // Usuario que llama (el token lo envía la app al tener sesión iniciada)
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const user = await getUser(token);
  if (!user) return j({ error: 'Sesión no válida. Vuelve a iniciar sesión.', code: 'auth' }, 401);

  let b: any;
  try { b = await req.json(); } catch { return j({ error: 'Petición no válida' }, 400); }

  const ownerAnthropic = Deno.env.get('ANTHROPIC_API_KEY') || '';
  const ownerGemini = Deno.env.get('GEMINI_API_KEY') || '';
  const allowed = (Deno.env.get('AI_ALLOWED_EMAILS') || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  const admins = (Deno.env.get('ADMIN_EMAILS') || allowed.filter((x) => x !== '*')[0] || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  const envLimit = Math.max(1, Number(Deno.env.get('AI_DAILY_LIMIT')) || 30);
  const email = (user.email || '').toLowerCase();
  const isAdmin = email !== '' && admins.includes(email);
  const hasOwnerKey = !!(ownerAnthropic || ownerGemini);

  // Ajustes del panel de administración (tabla app_settings) y permiso de cada usuario (tabla ai_access)
  let settings: any = { default_access: 'list', default_limit: envLimit };
  try { const s = (await rest('app_settings?select=value&key=eq.ai&limit=1'))?.[0]?.value; if (s) settings = { ...settings, ...s }; } catch { /* tablas aún no creadas */ }
  let accessRow: any = null;
  try { accessRow = (await rest(`ai_access?select=allowed,daily_limit&user_id=eq.${user.id}&limit=1`))?.[0] || null; } catch { accessRow = null; }
  const defaultAllowed = settings.default_access === 'all' ? true : settings.default_access === 'none' ? false : (allowed.includes('*') || (email !== '' && allowed.includes(email)));
  const allowedNow = isAdmin || (accessRow ? !!accessRow.allowed : defaultAllowed);
  const limit = Math.max(1, Number(accessRow?.daily_limit) || Number(settings.default_limit) || envLimit);
  const shared = allowedNow && hasOwnerKey;

  // ---------- Acciones del administrador ----------
  if (typeof b?.action === 'string' && b.action.startsWith('admin_')) {
    const today = new Date().toISOString().slice(0, 10);
    if (!isAdmin) return j({ error: 'Solo el administrador puede hacer esto.' }, 403);
    try {
      if (b.action === 'admin_list') {
        const users: any[] = [];
        for (let page = 1; page <= 20; page++) {
          const r = await fetch(`${SB_URL}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: srvHeaders });
          if (!r.ok) throw new Error('No se pudo leer la lista de usuarios');
          const d = await r.json();
          const list = d.users || [];
          users.push(...list);
          if (list.length < 200) break;
        }
        const since = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
        const [rows, usage, keys] = await Promise.all([
          rest('ai_access?select=user_id,allowed,daily_limit,updated_at').catch(() => []),
          rest(`ai_usage?select=user_id,day,count&day=gte.${since}`).catch(() => []),
          rest('user_ai_keys?select=user_id,provider').catch(() => []),
        ]);
        const out = users.map((u: any) => {
          const em = (u.email || '').toLowerCase();
          const row = (rows || []).find((x: any) => x.user_id === u.id) || null;
          const adm = admins.includes(em);
          const def = settings.default_access === 'all' ? true : settings.default_access === 'none' ? false : (allowed.includes('*') || allowed.includes(em));
          const us = (usage || []).filter((x: any) => x.user_id === u.id);
          return {
            id: u.id, email: u.email || '', name: u.user_metadata?.name || '', created_at: u.created_at, last_sign_in_at: u.last_sign_in_at || null,
            confirmed: !!(u.email_confirmed_at || u.confirmed_at), admin: adm,
            mode: row ? (row.allowed ? 'allow' : 'block') : 'default', allowed: adm || (row ? !!row.allowed : def),
            limit: Number(row?.daily_limit) || null,
            used_today: us.filter((x: any) => x.day === today).reduce((a: number, x: any) => a + (x.count || 0), 0),
            used_7d: us.reduce((a: number, x: any) => a + (x.count || 0), 0),
            own_key: (keys || []).some((k: any) => k.user_id === u.id),
          };
        });
        return j({ users: out, settings: { default_access: settings.default_access, default_limit: Number(settings.default_limit) || envLimit }, has_owner_key: hasOwnerKey });
      }
      if (b.action === 'admin_set') {
        const uid = String(b.user_id || '');
        if (!/^[0-9a-f-]{36}$/i.test(uid)) return j({ error: 'Usuario no válido' }, 400);
        if (b.mode === 'default') {
          await rest(`ai_access?user_id=eq.${uid}`, { method: 'DELETE' });
        } else {
          const lim = b.daily_limit == null || b.daily_limit === '' ? null : Math.max(1, Math.min(1000, Math.round(Number(b.daily_limit)) || 1));
          await rest('ai_access', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ user_id: uid, allowed: b.mode === 'allow', daily_limit: lim, updated_at: new Date().toISOString() }) });
        }
        return j({ ok: true });
      }
      if (b.action === 'admin_settings') {
        const da = ['list', 'all', 'none'].includes(b.default_access) ? b.default_access : 'list';
        const dl = Math.max(1, Math.min(1000, Math.round(Number(b.default_limit)) || envLimit));
        await rest('app_settings', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ key: 'ai', value: { default_access: da, default_limit: dl }, updated_at: new Date().toISOString() }) });
        return j({ ok: true });
      }
      if (b.action === 'admin_reset_usage') {
        const uid = String(b.user_id || '');
        if (!/^[0-9a-f-]{36}$/i.test(uid)) return j({ error: 'Usuario no válido' }, 400);
        await rest(`ai_usage?user_id=eq.${uid}&day=eq.${today}`, { method: 'DELETE' });
        return j({ ok: true });
      }
      return j({ error: 'Acción desconocida' }, 400);
    } catch (e: any) {
      const m = String(e?.message || e);
      return j({ error: /ai_access|app_settings|relation|does not exist|PGRST/i.test(m) ? 'Faltan las tablas del panel. Ejecuta una vez node setup.mjs.' : m.slice(0, 200) }, 500);
    }
  }

  let own: any = null;
  try { own = (await rest(`user_ai_keys?select=provider,api_key&user_id=eq.${user.id}&limit=1`))?.[0] || null; } catch { own = null; }
  const today = new Date().toISOString().slice(0, 10);

  if (b.action === 'status') {
    let used = 0;
    if (!own && shared) {
      try { used = (await rest(`ai_usage?select=count&user_id=eq.${user.id}&day=eq.${today}&limit=1`))?.[0]?.count || 0; } catch { used = 0; }
    }
    return j({ access: own ? 'own' : shared ? 'shared' : 'none', provider: own?.provider || null, used, limit, is_admin: isAdmin, blocked: !!accessRow && !accessRow.allowed });
  }

  if (!own && !shared) {
    return j({ error: accessRow && !accessRow.allowed ? 'El administrador ha desactivado tu acceso a la IA de la app. Puedes usar tu propia clave gratuita de Gemini en Perfil.' : 'No tienes acceso a la IA de la app. Pídeselo al administrador o añade tu propia clave gratuita de Gemini en Perfil.', code: 'no_access' }, 403);
  }

  const system = String(b.system || '').slice(0, 20000);
  let msgs = Array.isArray(b.messages) ? b.messages : [{ role: 'user', content: String(b.prompt || '') }];
  msgs = msgs
    .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content)
    .slice(-16)
    .map((m: any) => ({ role: m.role, content: m.content.slice(0, 30000) }));
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return j({ error: 'Falta el mensaje' }, 400);
  const max = Math.min(Number(b.max_tokens) || 2000, 4000);

  // Cupo diario solo cuando se usa la clave del dueño
  if (!own) {
    let count = 0;
    try { count = Number(await rest('rpc/ai_bump', { method: 'POST', body: JSON.stringify({ p_user: user.id }) })); }
    catch { return j({ error: 'No se pudo comprobar tu cupo de IA. ¿Ejecutaste schema.sql con setup.mjs?' }, 500); }
    if (Number(count) > limit) {
      return j({ error: `Has llegado al límite de ${limit} usos de IA por hoy. Mañana se renueva, o añade tu propia clave de Gemini en Perfil.`, code: 'quota' }, 429);
    }
  }

  try {
    let text: string;
    if (own) {
      text = own.provider === 'anthropic'
        ? await callAnthropic(own.api_key, system, msgs, max)
        : await callGemini(own.api_key, system, msgs, !!b.json);
    } else {
      text = ownerAnthropic ? await callAnthropic(ownerAnthropic, system, msgs, max) : await callGemini(ownerGemini, system, msgs, !!b.json);
    }
    return j({ text });
  } catch (e: any) {
    const bad = e?.status === 400 || e?.status === 401 || e?.status === 403;
    const msg = own && bad ? 'Tu clave de IA no es válida o no tiene permisos. Revísala en Perfil.' : e?.message || 'No se pudo contactar con el proveedor de IA';
    return j({ error: msg, detail: e?.detail || '' }, e?.status === 429 ? 429 : e?.status === 503 ? 503 : 502);
  }
});
