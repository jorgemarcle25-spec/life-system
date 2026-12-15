// IA opcional (Claude). Desactivada por defecto: sólo se usa con tu propia clave,
// que se guarda en este dispositivo y nunca se exporta. El SDK se carga bajo demanda.
import { contextForAI } from '../core/assistant.js';
import { isValidISO, isValidTime } from '../core/dates.js';

const KEY = 'lifesystem.ai.v1';
export const MODEL = 'claude-opus-5-5';
export const getAI = () => { try { return { enabled: false, apiKey: '', includeJournal: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { enabled: false, apiKey: '', includeJournal: false }; } };
export const setAI = (v) => localStorage.setItem(KEY, JSON.stringify(v));
export const aiReady = () => { const a = getAI(); return a.enabled && !!a.apiKey; };

let sdk;
async function client() {
  const { apiKey } = getAI();
  if (!sdk) sdk = (await import('../../vendor/anthropic-sdk.js')).default;
  return { Anthropic: sdk, c: new sdk({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 }) };
}

const SYSTEM = `Eres «el Sistema», el asistente de LIFE SYSTEM, una app personal que convierte la vida del usuario en un RPG de desarrollo personal (misiones, XP, atributos, objetivos).
Responde siempre en español, con tono cercano, motivador y conciso (máximo 120 palabras en "reply"), como la voz de un sistema de videojuego, sin exagerar.
Recibirás un resumen JSON de su agenda de los próximos 7 días, misiones atrasadas, objetivos y hábitos.
Si te pide reorganizar o planificar, propón cambios concretos en "proposals". Nunca afirmes que has cambiado nada: el usuario decide si aplica cada propuesta.
Tipos de propuesta:
- "move": mover una misión existente (taskId y from tomados del resumen, to = fecha destino YYYY-MM-DD).
- "setTime": poner hora HH:MM a una misión NO recurrente existente (taskId, from = su fecha, time).
- "create": crear una misión nueva (mission con title, date, y opcionalmente time, minutes, priority low|medium|high|critical, difficulty very_easy|easy|normal|hard|very_hard, category = nombre exacto de una categoría).
Usa sólo ids que aparezcan en el resumen. Si no hace falta ningún cambio, devuelve "proposals": []. Los campos que no apliquen van a null.`;

const nul = (t) => ({ type: [t, 'null'] });
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['reply', 'proposals'],
  properties: {
    reply: { type: 'string' },
    proposals: { type: 'array', items: {
      type: 'object', additionalProperties: false,
      required: ['kind', 'summary', 'taskId', 'from', 'to', 'time', 'mission'],
      properties: {
        kind: { type: 'string', enum: ['move', 'setTime', 'create'] },
        summary: { type: 'string' },
        taskId: nul('string'), from: nul('string'), to: nul('string'), time: nul('string'),
        mission: { anyOf: [{ type: 'null' }, { type: 'object', additionalProperties: false,
          required: ['title', 'date', 'time', 'minutes', 'priority', 'difficulty', 'category'],
          properties: { title: { type: 'string' }, date: { type: 'string' }, time: nul('string'), minutes: nul('integer'), priority: nul('string'), difficulty: nul('string'), category: nul('string') } }] },
      },
    } },
  },
};

/** Convierte una propuesta de la IA en una operación local validada (o null). */
export function toOp(state, p) {
  const task = p.taskId ? state.tasks.find((t) => t.id === p.taskId) : null;
  if (p.kind === 'move' && task && isValidISO(p.from) && isValidISO(p.to)) return { type: 'move', taskId: task.id, from: p.from, to: p.to, title: task.title };
  if (p.kind === 'setTime' && task && isValidTime(p.time)) return { type: 'setTime', taskId: task.id, date: p.from, time: p.time, title: task.title };
  if (p.kind === 'create' && p.mission && p.mission.title && isValidISO(p.mission.date)) {
    const m = p.mission;
    const cat = m.category ? state.categories.find((c) => c.name.toLowerCase() === String(m.category).toLowerCase()) : null;
    const input = { title: String(m.title).slice(0, 140), date: m.date };
    if (isValidTime(m.time)) input.time = m.time;
    if (Number.isInteger(m.minutes) && m.minutes > 0 && m.minutes <= 1440) input.duration = m.minutes;
    if (['low', 'medium', 'high', 'critical'].includes(m.priority)) input.priority = m.priority;
    if (['very_easy', 'easy', 'normal', 'hard', 'very_hard'].includes(m.difficulty)) input.difficulty = m.difficulty;
    if (cat) input.categoryId = cat.id;
    return { type: 'create', input, title: input.title };
  }
  return null;
}

/**
 * Pregunta a Claude. `history` son los turnos previos ({role, content}).
 * Devuelve { reply, proposals, history }.
 */
export async function askSystem(state, today, history, question) {
  const { Anthropic, c } = await client();
  const ctx = contextForAI(state, today, { includeJournal: getAI().includeJournal });
  const userTurn = { role: 'user', content: history.length ? question : `Resumen de mi situación (JSON):\n${JSON.stringify(ctx)}\n\nMi petición: ${question}` };
  const messages = [...history, userTurn];
  let res;
  try {
    res = await c.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages,
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('La clave de API no es válida. Revísala en Perfil → Asistente con IA.');
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error('Tu clave no tiene permiso para usar este modelo.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Demasiadas peticiones seguidas. Prueba en un minuto.');
    if (e instanceof Anthropic.BadRequestError) throw new Error(`Petición rechazada: ${e.message}`);
    if (e instanceof Anthropic.APIError) throw new Error(`Error del servicio (${e.status ?? 'sin conexión'}). Inténtalo más tarde.`);
    throw new Error('No hay conexión. El asistente local sigue funcionando sin internet.');
  }
  if (res.stop_reason === 'refusal') throw new Error('El Sistema no puede ayudar con esa petición.');
  if (res.stop_reason === 'max_tokens') throw new Error('La respuesta se cortó. Prueba con una pregunta más concreta.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let data;
  try { data = JSON.parse(text); } catch { data = { reply: text || 'Sin respuesta.', proposals: [] }; }
  const ops = (data.proposals || []).map((p) => ({ summary: p.summary, op: toOp(state, p) })).filter((x) => x.op);
  return { reply: data.reply || '', proposals: ops, history: [...messages, { role: 'assistant', content: res.content }] };
}

/** Comprueba la clave con una petición mínima. */
export async function testKey() {
  const { c } = await client();
  await c.models.retrieve(MODEL);
  return true;
}
