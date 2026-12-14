// Mi gym · función "ai": intermediario seguro entre la app y el proveedor de IA.
// La clave del proveedor vive en los secretos de Supabase (ANTHROPIC_API_KEY o GEMINI_API_KEY),
// nunca en el navegador. Solo responde a usuarios con sesión iniciada (verify_jwt).
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const j = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return j({ error: 'Método no permitido' }, 405);
  let b: any;
  try { b = await req.json(); } catch { return j({ error: 'Petición no válida' }, 400); }

  const system = String(b.system || '').slice(0, 20000);
  let msgs = Array.isArray(b.messages) ? b.messages : [{ role: 'user', content: String(b.prompt || '') }];
  msgs = msgs
    .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content)
    .slice(-16)
    .map((m: any) => ({ role: m.role, content: m.content.slice(0, 30000) }));
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return j({ error: 'Falta el mensaje' }, 400);
  const max = Math.min(Number(b.max_tokens) || 2000, 4000);

  const ak = Deno.env.get('ANTHROPIC_API_KEY');
  const gk = Deno.env.get('GEMINI_API_KEY');
  try {
    if (ak) {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': ak, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: Deno.env.get('AI_MODEL') || 'claude-sonnet-5-5', max_tokens: max, ...(system ? { system } : {}), messages: msgs }),
      });
      const d = await r.json();
      if (!r.ok) return j({ error: d?.error?.message || 'Error del proveedor de IA', status: r.status }, r.status === 429 ? 429 : 502);
      return j({ text: (d.content || []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('') });
    }
    if (gk) {
      const model = Deno.env.get('AI_MODEL') || 'gemini-flash-latest';
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': gk, 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents: msgs.map((m: any) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          generationConfig: { maxOutputTokens: 8192, ...(b.json ? { responseMimeType: 'application/json' } : {}) },
        }),
      });
      const d = await r.json();
      if (!r.ok) return j({ error: d?.error?.message || 'Error del proveedor de IA', status: r.status }, r.status === 429 ? 429 : 502);
      return j({ text: (d.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('') });
    }
    return j({ error: 'La IA no está configurada en el servidor. Ejecuta setup.mjs y elige un proveedor.' }, 503);
  } catch {
    return j({ error: 'No se pudo contactar con el proveedor de IA' }, 502);
  }
});
