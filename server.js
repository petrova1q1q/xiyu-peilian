// server.js — 西语陪练 (Merry Shipmas hackathon)
// Plain Node 24, no npm dependencies.
// Serves ./public + /api/* endpoints that proxy to Groq (server-side only).
// GROQ_API_KEY must be in the environment (loaded from ~/.fcc/.env by start.sh).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, join, extname, normalize, sep } from 'node:path';

const PORT = Number(process.env.PORT || 3000);
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'openai/gpt-oss-120b'; // NOTE: 'groq/openai/...' is the FCC harness name, not the Groq API name

if (!GROQ_API_KEY) {
  console.error('ERROR: GROQ_API_KEY is not set. Run via start.sh.');
  process.exit(1);
}

const PUBLIC_ROOT = resolve('./public');
const SCENARIOS_PATH = resolve('./data/scenarios.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

let scenariosCache = null;
async function loadScenarios() {
  if (!scenariosCache) {
    scenariosCache = JSON.parse(await readFile(SCENARIOS_PATH, 'utf8'));
  }
  return scenariosCache;
}

// Page uses only inline script/style + same-origin fetch + speechSynthesis,
// so CSP can stay tight apart from 'unsafe-inline' for its own inline code.
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};

function jsonResponse(res, status, obj) {
  const payload = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) });
  res.end(payload);
}

const MAX_BODY_BYTES = 64 * 1024;

async function parseJsonBody(req) {
  const chunks = [];
  let size = 0;
  let tooLarge = false;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      tooLarge = true;
      chunks.length = 0; // stop storing, keep draining so the 413 reaches the client
      if (size > 1024 * 1024) { req.destroy(); break; }
    } else if (!tooLarge) {
      chunks.push(chunk);
    }
  }
  if (tooLarge) {
    const e = new Error('request body too large');
    e.statusCode = 413;
    throw e;
  }
  const data = Buffer.concat(chunks).toString();
  return JSON.parse(data || '{}');
}

// Simple per-IP fixed-window rate limit for the Groq-backed POST endpoints.
// Normal practice pace is one message every few seconds; 20/min is generous.
// Behind Railway's proxy the client IP is the first X-Forwarded-For entry.
// A forged header can dodge this, but the goal is stopping casual quota
// burning, not stopping a determined attacker.
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60 * 1000;
const rateBuckets = new Map();

function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function rateLimited(req) {
  const now = Date.now();
  if (rateBuckets.size > 10000) {
    for (const [ip, b] of rateBuckets) if (now >= b.resetAt) rateBuckets.delete(ip);
  }
  const ip = clientIp(req);
  let bucket = rateBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + RATE_WINDOW_MS };
    rateBuckets.set(ip, bucket);
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT ? Math.ceil((bucket.resetAt - now) / 1000) : 0;
}

function truncHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.slice(-12).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.text || m.content || '').slice(0, 2000) })).filter((m) => m.content);
}

async function callGroq(messages, maxTokens = 600) {
  // gpt-oss occasionally fails JSON mode on short prompts; retry once.
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(GROQ_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_API_KEY}` },
        body: JSON.stringify({
          model: MODEL,
          messages,
          temperature: 0.7,
          reasoning_effort: 'low',
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
        }),
      });
      if (!r.ok) {
        const text = await r.text().catch(() => '');
        throw new Error(`Groq ${r.status}: ${text.slice(0, 200)}`);
      }
      const data = await r.json();
      const content = data?.choices?.[0]?.message?.content || '{}';
      try {
        return JSON.parse(content);
      } catch {
        return { reply: content };
      }
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw lastErr;
}

const LEVEL_GUIDE = {
  '初级': 'Usa español muy sencillo: frases cortas, presente, vocabulario básico. Evita el subjuntivo.',
  '中级': 'Usa español conversacional natural, con pasado y futuro, y algunas expresiones comunes.',
  '高级': 'Usa español rico y natural: subjuntivo, condicional y vocabulario variado de negocios.',
};

function chatSystemPrompt(scenario, lang) {
  const level = LEVEL_GUIDE[scenario.level] || LEVEL_GUIDE['中级'];
  return `Eres Carlos, un cliente mexicano amable. Estás con Elías, un vendedor chino que está aprendiendo español. Escena: ${scenario.title}. Contexto: ${scenario.es}
${level}
Responde SIEMPRE en español, 2-4 frases, como Carlos en la conversación. Nunca cambies al inglés ni al chino. No salgas del personaje ni expliques que eres una IA. Sé lógicamente consistente con lo que Elías dice: si él dice que es de Madrid, no digas "yo también" de México; usa "también" solo cuando de verdad comparten lo mismo.
Devuelve SOLO un objeto JSON con esta forma exacta:
{"reply": "tu respuesta en español como Carlos", "correction": null, "verdict": "natural"}
Si el último mensaje de Elías tiene un error REAL de gramática o vocabulario en español, pon correction como {"original": "su frase con el error", "fixed": "la frase corregida", "note": "una explicación de una línea en ${lang === "en" ? "inglés" : "chino"}"} y verdict es "corrected". Corrige como máximo UN error por mensaje. Ignora la falta de tildes y los errores de tipeo pequeños. Si su español no tiene error real, correction es null y verdict es "natural". Si Elías escribe en chino o inglés, anímalo en español a intentarlo en español, correction es null y verdict es "not_spanish".`;
}

function hintSystemPrompt(scenario, stage, lang) {
  if (stage === 1) {
    return `Eres un profesor de español. Elías está practicando español con su cliente Carlos durante la escena. Escena: ${scenario.title}. Elías está bloqueado y necesita SOLO una palabra útil en español para empezar su respuesta, adecuada para su nivel (${scenario.level}), usando si es posible una palabra de la escena. Devuelve SOLO un objeto JSON: {"word": "la palabra en español", "meaning": "su significado en ${lang === "en" ? "inglés" : "chino"}, muy breve"}. Sin explicaciones.`;
  }
  return `Eres un profesor de español. Elías está practicando español con su cliente Carlos durante la escena. Escena: ${scenario.title}. Sugiere UNA frase natural en español que Elías podría enviar ahora, adecuada para su nivel (${scenario.level}), usando si es posible una palabra de la escena. Devuelve SOLO un objeto JSON: {"suggestion": "la frase en español"}. Sin explicaciones.`;
}

function summarySystemPrompt(lang) {
  return `Eres un profesor de español amable. Escribe un ánimo corto en ${lang === "en" ? "inglés" : "chino"} (2 líneas) para Elías, un vendedor que acaba de practicar español con un cliente: una línea elogiando algo concreto que hizo bien, y una línea con un consejo para la próxima vez. Devuelve SOLO un objeto JSON: {"encouragement": "tu texto"}.`;
}

const server = createServer(async (req, res) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  try {
    const parsed = new URL(req.url, `http://${req.headers.host}`);
    const pathname = decodeURIComponent(parsed.pathname);

    if (req.method === 'POST' && ['/api/chat', '/api/hint', '/api/summary'].includes(pathname)) {
      const retryAfter = rateLimited(req);
      if (retryAfter > 0) {
        res.setHeader('Retry-After', String(retryAfter));
        return jsonResponse(res, 429, { error: '请求太频繁，请稍后再试' });
      }
    }

    if (pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      return jsonResponse(res, 200, { status: 'ok' });
    }

    if (pathname === '/api/scenarios' && (req.method === 'GET' || req.method === 'HEAD')) {
      const data = await loadScenarios();
      return jsonResponse(res, 200, data);
    }

    if (pathname === '/api/chat' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const { scenarioId, history = [], userText, lang } = body;
      if (!userText || !String(userText).trim()) return jsonResponse(res, 400, { error: 'empty message' });
      const { scenarios } = await loadScenarios();
      const scenario = scenarios.find((s) => s.id === scenarioId) || scenarios[0];
      const msgs = [{ role: 'system', content: chatSystemPrompt(scenario, lang) }, ...truncHistory(history), { role: 'user', content: String(userText).slice(0, 2000) }];
      const out = await callGroq(msgs, 1200);
      return jsonResponse(res, 200, {
        reply: typeof out.reply === 'string' && out.reply.trim() ? out.reply.trim() : 'Perdona, ¿puedes repetirlo?',
        correction: out.correction && typeof out.correction === 'object' ? out.correction : null,
        verdict: out.correction && typeof out.correction === 'object'
          ? 'corrected'
          : (['natural', 'not_spanish'].includes(out.verdict) ? out.verdict : 'natural'),
      });
    }

    if (pathname === '/api/hint' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const { scenarioId, history = [], stage = 2, lang } = body;
      const { scenarios } = await loadScenarios();
      const scenario = scenarios.find((s) => s.id === scenarioId) || scenarios[0];
      const msgs = [{ role: 'system', content: hintSystemPrompt(scenario, stage === 1 ? 1 : 2, lang) }, ...truncHistory(history)];
      const out = await callGroq(msgs, 1200);
      if (stage === 1) {
        return jsonResponse(res, 200, {
          word: typeof out.word === 'string' && out.word.trim() ? out.word.trim() : 'cuéntame',
          meaning: typeof out.meaning === 'string' ? out.meaning.trim() : '',
        });
      }
      return jsonResponse(res, 200, {
        suggestion: typeof out.suggestion === 'string' && out.suggestion.trim() ? out.suggestion.trim() : '¿Me cuentas más sobre eso?',
      });
    }

    if (pathname === '/api/summary' && req.method === 'POST') {
      const body = await parseJsonBody(req);
      const { history = [], corrections = [], lang } = body;
      const transcript = truncHistory(history).map((m) => `${m.role === 'user' ? 'Elías' : 'Carlos'}: ${m.content}`).join('\n').slice(0, 2000);
      const corrText = (Array.isArray(corrections) ? corrections : []).map((c) => `${c.original} -> ${c.fixed}`).join('; ').slice(0, 500);
      const msgs = [
        { role: 'system', content: summarySystemPrompt(lang) },
        { role: 'user', content: `Conversación:\n${transcript}\n\nCorrecciones: ${corrText || 'ninguna'}` },
      ];
      const out = await callGroq(msgs, 1200);
      return jsonResponse(res, 200, {
        encouragement: typeof out.encouragement === 'string' && out.encouragement.trim() ? out.encouragement.trim() : '练得很棒！下次继续开口说，就是进步。',
      });
    }

    // ---- static files ----
    if (req.method === 'GET' || req.method === 'HEAD') {
      let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const filePath = normalize(join(PUBLIC_ROOT, rel));
      if (!filePath.startsWith(PUBLIC_ROOT + sep) && filePath !== PUBLIC_ROOT) {
        res.writeHead(403); return res.end('Forbidden');
      }
      try {
        const st = await stat(filePath);
        const fp = st.isDirectory() ? join(filePath, 'index.html') : filePath;
        const data = await readFile(fp);
        res.writeHead(200, { 'Content-Type': MIME[extname(fp)] || 'application/octet-stream', 'Content-Length': data.length });
        return res.end(req.method === 'HEAD' ? undefined : data);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
  } catch (e) {
    if (e.statusCode === 413) return jsonResponse(res, 413, { error: '请求内容太长' });
    console.error('server error:', e.message);
    jsonResponse(res, 502, { error: 'AI 服务暂时不可用，请稍后再试' });
  }
});

server.listen(PORT, () => {
  console.log(`西语陪练 running on http://localhost:${PORT}`);
});
