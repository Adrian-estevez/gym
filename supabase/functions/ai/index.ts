// Mi gym · función "ai": intermediario seguro entre la app y el proveedor de IA.
//
// Quién puede usarla:
//  · Usuarios con su propia clave (tabla user_ai_keys): usan SU clave, sin límite de la app.
//  · Usuarios cuyo email está en el secreto AI_ALLOWED_EMAILS: usan la clave del dueño
//    (ANTHROPIC_API_KEY o GEMINI_API_KEY) con un máximo de AI_DAILY_LIMIT peticiones al día.
//  · El resto: sin acceso.
// Las claves viven en el servidor; nunca llegan al navegador.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function callAnthropic(key: string, system: string, msgs: any[], max: number) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: Deno.env.get('AI_MODEL_ANTHROPIC') || 'claude-sonnet-5-5', max_tokens: max, ...(system ? { system } : {}), messages: msgs }),
  });
  const d = await r.json();
  if (!r.ok) throw { status: r.status, message: d?.error?.message || 'Error del proveedor de IA' };
  return (d.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Si un modelo está saturado (429/500/503), prueba con el siguiente.
const GEMINI_MODELS = (Deno.env.get('AI_MODEL_GEMINI') || 'gemini-flash-latest,gemini-2.5-flash,gemini-flash-lite-latest,gemini-2.5-flash-lite')
  .split(',').map((s) => s.trim()).filter(Boolean);

async function callGemini(key: string, system: string, msgs: any[], json: boolean) {
  let last: any = null;
  for (let i = 0; i < GEMINI_MODELS.length; i++) {
    try { return await callGeminiModel(GEMINI_MODELS[i], key, system, msgs, json); }
    catch (e: any) {
      last = e;
      const busy = [429, 500, 503, 504].includes(e?.status) || /overload|high demand|unavailable|exhausted/i.test(e?.message || '');
      const gone = e?.status === 404 || /not found|not supported/i.test(e?.message || '');
      if (!busy && !gone) throw e;
      if (busy) await sleep(800 * (i + 1));
    }
  }
  if (last && ([429, 500, 503, 504].includes(last.status) || /high demand|overload/i.test(last.message || ''))) {
    throw { status: 503, message: 'Gemini está saturado ahora mismo. Espera un minuto y pulsa Reintentar.' };
  }
  throw last || { status: 502, message: 'No se pudo contactar con Gemini' };
}

async function callGeminiModel(model: string, key: string, system: string, msgs: any[], json: boolean) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: msgs.map((m: any) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: 8192, ...(json ? { responseMimeType: 'application/json' } : {}) },
    }),
  });
  const d = await r.json();
  if (!r.ok) throw { status: r.status, message: d?.error?.message || 'Error del proveedor de IA' };
  return (d.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return j({ error: 'Método no permitido' }, 405);

  // Usuario que llama (el token lo envía la app al tener sesión iniciada)
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: ud, error: ue } = await admin.auth.getUser(token);
  const user = ud?.user;
  if (ue || !user) return j({ error: 'Sesión no válida. Vuelve a iniciar sesión.', code: 'auth' }, 401);

  let b: any;
  try { b = await req.json(); } catch { return j({ error: 'Petición no válida' }, 400); }

  const ownerAnthropic = Deno.env.get('ANTHROPIC_API_KEY') || '';
  const ownerGemini = Deno.env.get('GEMINI_API_KEY') || '';
  const allowed = (Deno.env.get('AI_ALLOWED_EMAILS') || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  const limit = Math.max(1, Number(Deno.env.get('AI_DAILY_LIMIT')) || 30);
  const email = (user.email || '').toLowerCase();
  const shared = (allowed.includes('*') || (email !== '' && allowed.includes(email))) && !!(ownerAnthropic || ownerGemini);

  const { data: own } = await admin.from('user_ai_keys').select('provider, api_key').eq('user_id', user.id).maybeSingle();
  const today = new Date().toISOString().slice(0, 10);

  if (b.action === 'status') {
    let used = 0;
    if (!own && shared) {
      const { data } = await admin.from('ai_usage').select('count').eq('user_id', user.id).eq('day', today).maybeSingle();
      used = data?.count || 0;
    }
    return j({ access: own ? 'own' : shared ? 'shared' : 'none', provider: own?.provider || null, used, limit });
  }

  if (!own && !shared) {
    return j({ error: 'No tienes acceso a la IA de la app. Puedes añadir tu propia clave gratuita de Gemini en Perfil.', code: 'no_access' }, 403);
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
    const { data: count, error: qe } = await admin.rpc('ai_bump', { p_user: user.id });
    if (qe) return j({ error: 'No se pudo comprobar tu cupo de IA.' }, 500);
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
    return j({ error: msg }, e?.status === 429 ? 429 : e?.status === 503 ? 503 : 502);
  }
});
