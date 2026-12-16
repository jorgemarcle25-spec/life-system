// Asistente del Sistema: lenguaje natural, sugerencias aplicables y (opcional) IA.
// Ningún cambio se aplica sin que toques «Aplicar».
import { h, icon, fmtNum, openSheet, field, haptic, toast } from './dom.js';
import * as A from '../core/assistant.js';
import { fmtShort, addDays } from '../core/dates.js';
import { getAI, setAI, aiReady, askSystem, testKey, MODEL } from './ai.js';

const dismissed = new Set();
let chat = { history: [], turns: [] };

function applyWithUndo(ctx, label, ops) {
  let n = 0;
  try { n = ctx.store.commit(label, (s) => A.applyOps(s, ops)); }
  catch (e) { toast(e.message, { tone: 'error' }); haptic('error'); return 0; }
  if (!n) { toast('Esa propuesta ya no es aplicable', { tone: 'error' }); return 0; }
  haptic('success');
  ctx.notify(`✨ ${n} ${n === 1 ? 'cambio aplicado' : 'cambios aplicados'}`, true);
  return n;
}

/** Botón de Inicio: muestra cuántas sugerencias hay. */
// Las sugerencias sólo cambian con los datos o con el paso del tiempo: se cachean
// por versión del almacén y por franja de 5 minutos.
let badgeCache = { key: null, list: [] };
export function assistantButton(ctx) {
  const now = new Date();
  const key = `${ctx.store.rev()}|${ctx.today}|${Math.floor((now.getHours() * 60 + now.getMinutes()) / 5)}`;
  if (badgeCache.key !== key) badgeCache = { key, list: A.analyze(ctx.state, ctx.today, now) };
  const n = badgeCache.list.filter((x) => !dismissed.has(x.id)).length;
  return h('button', { class: 'icon-btn glance-btn assist-btn', 'aria-label': `Asistente del Sistema${n ? `, ${n} sugerencias` : ''}`, onClick: () => openAssistant(ctx) },
    icon('sparkle', 22), n ? h('span', { class: 'assist-badge' }, String(n)) : null);
}

export function openAssistant(ctx, { focus = false } = {}) {
  let unsub;
  let parsed = null;
  let draft = '';
  openSheet({
    title: 'Asistente del Sistema',
    className: 'sheet-tall sheet-assist',
    onClose: () => unsub && unsub(),
    render(body, sheet) {
      const input = h('input', { class: 'input assist-input', type: 'text', placeholder: 'Ej.: correr 30 min mañana a las 7 difícil', autocomplete: 'off', enterkeyhint: 'done', value: draft,
        onInput: (e) => { draft = e.target.value; paintPreview(); },
        onKeydown: (e) => { if (e.key === 'Enter' && parsed) addParsed(); } });
      const preview = h('div', { class: 'assist-preview' });
      const sugBox = h('div', { class: 'assist-list' });
      const aiBox = h('div');

      function paintPreview() {
        parsed = draft.trim() ? A.parseMission(draft, ctx.today, ctx.store.get()) : null;
        if (!parsed) { preview.replaceChildren(draft.trim() ? h('div', { class: 'muted small' }, 'Escribe también qué hay que hacer.') : h('div', { class: 'hint' }, 'Entiendo fechas («mañana», «el viernes», «el 3/1»), horas, duración, dificultad, prioridad, «cada día» y #categoría.')); return; }
        const p = parsed.input;
        preview.replaceChildren(h('div', { class: 'assist-parsed' },
          h('div', { class: 'assist-parsed-title' }, p.title),
          h('div', { class: 'assist-chips' }, [p.date === ctx.today ? '📅 hoy' : null, ...parsed.chips].filter(Boolean).map((c) => h('span', { class: 'assist-chip' }, c))),
          h('div', { class: 'assist-row' },
            h('button', { class: 'btn btn-primary', onClick: addParsed }, icon('plus', 16), 'Añadir misión'),
            h('button', { class: 'btn btn-ghost', onClick: () => { const pre = parsed.input; draft = ''; sheet.close(); ctx.actions.openEditor(null, { date: pre.date, preset: pre }); } }, 'Editar antes'))));
      }
      function addParsed() {
        if (!parsed) return;
        const t = parsed.input;
        try { ctx.store.commit('Misión del asistente', (s) => A.applyOp(s, { type: 'create', input: t })); }
        catch (e) { toast(e.message, { tone: 'error' }); return; }
        haptic('success');
        ctx.notify(`⚔️ «${t.title}» añadida${t.date === ctx.today ? ' a hoy' : ` · ${fmtShort(t.date)}`}`, true);
        draft = ''; input.value = ''; paintPreview();
      }

      function paintSuggestions() {
        const list = A.analyze(ctx.store.get(), ctx.today).filter((x) => !dismissed.has(x.id));
        sugBox.replaceChildren(...(list.length ? list.map((sug, i) => h('div', { class: `assist-card tone-${sug.tone}`, style: { animationDelay: `${i * 60}ms` } },
          h('div', { class: 'assist-card-head' }, h('span', { class: 'assist-card-icon' }, sug.icon), h('b', null, sug.title)),
          h('div', { class: 'muted small' }, sug.text),
          sug.preview && sug.preview.length ? h('ul', { class: 'assist-ops' }, sug.preview.slice(0, 6).map((t) => h('li', null, t)), sug.preview.length > 6 ? h('li', { class: 'muted' }, `y ${sug.preview.length - 6} más…`) : null) : null,
          h('div', { class: 'assist-row' },
            sug.ops.length ? h('button', { class: 'btn btn-primary btn-sm', onClick: () => {
              const op = sug.ops[0];
              if (op.edit) { sheet.close(); ctx.actions.openEditor(null, { date: op.input.date, preset: op.input }); return; }
              applyWithUndo(ctx, 'Asistente', sug.ops);
            } }, sug.cta || 'Aplicar') : null,
            h('button', { class: 'btn btn-ghost btn-sm', onClick: () => { dismissed.add(sug.id); paintSuggestions(); } }, sug.ops.length ? 'Ahora no' : 'Entendido'))))
          : [h('div', { class: 'assist-empty' }, h('span', null, '✨'), h('b', null, 'Todo en orden'), h('span', { class: 'muted small' }, 'No veo nada que mejorar en tu agenda ahora mismo.'))]));
      }

      function paintAI() {
        if (!aiReady()) {
          aiBox.replaceChildren(h('button', { class: 'assist-ai-off', onClick: () => { sheet.close(); openAISettings(ctx); } },
            h('span', { class: 'assist-ai-orb' }, '✦'),
            h('div', null, h('b', null, 'Pregunta al Sistema con IA'), h('div', { class: 'muted small' }, 'Opcional y desactivado. Usa tu propia clave de Claude; nada se envía sin activarlo.')),
            icon('chevronR', 16)));
          return;
        }
        const q = h('textarea', { class: 'input assist-q', rows: '2', placeholder: '¿Cómo organizo mi semana? · Tengo poco tiempo hoy, ¿qué priorizo?' });
        const send = h('button', { class: 'btn btn-primary', onClick: ask }, 'Preguntar');
        const log = h('div', { class: 'assist-chat' }, chat.turns.map(turnEl));
        aiBox.replaceChildren(h('div', { class: 'section-label' }, h('span', null, '✦ Pregunta al Sistema'), h('span', { class: 'muted small' }, 'Claude · IA')),
          log, h('div', { class: 'assist-ask' }, q, send),
          h('div', { class: 'assist-row' },
            ['Organiza mi semana', 'Planifica mi día', '¿Qué priorizo hoy?'].map((t) => h('button', { class: 'chip', onClick: () => { q.value = t; ask(); } }, t)),
            chat.turns.length ? h('button', { class: 'link-btn', onClick: () => { chat = { history: [], turns: [] }; paintAI(); } }, 'Nueva conversación') : null));
        async function ask() {
          const text = q.value.trim();
          if (!text) return;
          q.value = '';
          chat.turns.push({ role: 'user', text });
          const thinking = { role: 'ai', loading: true };
          chat.turns.push(thinking);
          paintAI();
          try {
            const r = await askSystem(ctx.store.get(), ctx.today, chat.history, text);
            chat.history = r.history;
            Object.assign(thinking, { loading: false, text: r.reply, proposals: r.proposals });
          } catch (e) {
            Object.assign(thinking, { loading: false, error: e.message });
          }
          paintAI();
        }
      }
      function turnEl(t) {
        if (t.role === 'user') return h('div', { class: 'bubble me' }, t.text);
        if (t.loading) return h('div', { class: 'bubble ai loading' }, h('span', { class: 'dots' }, h('i'), h('i'), h('i')), 'El Sistema está pensando…');
        if (t.error) return h('div', { class: 'bubble ai error' }, `⚠️ ${t.error}`);
        return h('div', { class: 'bubble ai' }, h('div', null, t.text),
          t.proposals && t.proposals.length ? h('div', { class: 'assist-props' },
            t.proposals.map((p) => h('div', { class: `assist-prop ${p.applied ? 'done' : ''}` }, h('span', null, p.summary),
              p.applied ? h('span', { class: 'muted small' }, '✓ aplicado') : h('button', { class: 'btn btn-primary btn-sm', onClick: () => { if (applyWithUndo(ctx, 'Propuesta del Sistema', [p.op])) { p.applied = true; paintAI(); } } }, 'Aplicar'))),
            t.proposals.filter((p) => !p.applied).length > 1 ? h('button', { class: 'btn btn-ghost btn-sm', onClick: () => { const rest = t.proposals.filter((p) => !p.applied); if (applyWithUndo(ctx, 'Propuestas del Sistema', rest.map((p) => p.op))) { rest.forEach((p) => (p.applied = true)); paintAI(); } } }, 'Aplicar todas') : null) : null);
      }

      body.append(h('div', { class: 'form' },
        h('div', { class: 'assist-hero' }, h('div', { class: 'assist-hero-orb' }, '✦'), h('div', null, h('b', null, 'El Sistema propone, tú decides.'), h('div', { class: 'muted small' }, 'Nada cambia en tu agenda hasta que pulses «Aplicar», y todo se puede deshacer.'))),
        h('div', { class: 'section-label' }, h('span', null, 'Nueva misión en lenguaje natural')),
        input, preview,
        h('div', { class: 'section-label' }, h('span', null, 'Sugerencias'), h('button', { class: 'link-btn', onClick: () => { dismissed.clear(); paintSuggestions(); } }, 'Recalcular')),
        sugBox,
        h('button', { class: 'btn btn-ghost btn-block', onClick: () => {
          const plan = A.planDay(ctx.store.get(), addDays(ctx.today, 1), { now: new Date() });
          if (!plan.ops.length) { toast('Mañana no hay misiones sin hora que organizar'); return; }
          applyWithUndo(ctx, 'Planificar mañana', plan.ops);
        } }, '🗓️ Poner horas a las misiones de mañana'),
        aiBox));
      paintPreview(); paintSuggestions(); paintAI();
      if (focus) setTimeout(() => input.focus(), 350);
      unsub = ctx.store.subscribe(() => paintSuggestions());
    },
  });
}

export function openAISettings(ctx) {
  openSheet({
    title: 'Asistente con IA',
    render(body, sheet) {
      const a = getAI();
      const key = h('input', { class: 'input', type: 'password', autocomplete: 'off', placeholder: 'sk-ant-…', value: a.apiKey });
      const enabled = h('input', { type: 'checkbox', class: 'switch', checked: a.enabled || null });
      const journal = h('input', { type: 'checkbox', class: 'switch', checked: a.includeJournal || null });
      const status = h('div', { class: 'muted small' });
      const save = () => { setAI({ enabled: enabled.checked, apiKey: key.value.trim(), includeJournal: journal.checked }); };
      body.append(h('div', { class: 'form' },
        h('div', { class: 'notice' }, icon('shield', 16), h('span', null, 'Todo LIFE SYSTEM funciona sin IA. Si la activas, al preguntar se envía a Anthropic (Claude) un resumen de tu agenda de 7 días, objetivos y hábitos. Tu diario sólo se envía si lo permites abajo. La clave se guarda sólo en este iPhone y no se incluye en las copias de seguridad.')),
        h('label', { class: 'switch-label switch-row switch-hero' }, 'Activar el asistente con IA', enabled),
        field('Clave de API de Claude', key, 'Créala en console.anthropic.com → API Keys. El uso se cobra en tu cuenta de Anthropic.'),
        h('label', { class: 'switch-label switch-row' }, 'Incluir mi diario de los últimos 7 días', journal),
        h('div', { class: 'muted small' }, `Modelo: ${MODEL} · esfuerzo bajo para respuestas rápidas.`),
        status,
        h('div', { class: 'form-actions-row' },
          h('button', { class: 'btn btn-ghost', onClick: async () => {
            save(); status.textContent = 'Comprobando…';
            try { await testKey(); status.textContent = '✅ Clave correcta.'; haptic('success'); }
            catch (e) { status.textContent = `❌ ${e && e.status === 401 ? 'Clave no válida.' : 'No se pudo conectar.'}`; haptic('error'); }
          } }, 'Probar clave'),
          h('button', { class: 'btn btn-primary', onClick: () => { save(); sheet.close(); toast(enabled.checked && key.value.trim() ? '✦ Asistente con IA activado' : 'Ajustes guardados'); ctx.store.notify && ctx.store.notify(); } }, 'Guardar')),
        a.apiKey ? h('button', { class: 'btn btn-ghost btn-danger-text btn-block', onClick: () => { setAI({ enabled: false, apiKey: '', includeJournal: false }); chat = { history: [], turns: [] }; sheet.close(); toast('Clave eliminada de este dispositivo'); } }, icon('trash', 16), 'Borrar la clave') : null));
    },
  });
}
