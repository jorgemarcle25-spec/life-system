import { openShop } from '../shopSheets.js';
import { openJournal } from '../journalSheets.js';
import { openReviewHistory } from '../reviewFlow.js';
import { openReminderSettings } from '../reminders.js';
import { openLockSettings, getLock } from '../lock.js';
import { openGlance } from '../glance.js';
import { openAssistant, openAISettings } from '../assistantView.js';
import { getAI } from '../ai.js';
import { journalStats } from '../../core/journal.js';
import { ACHIEVEMENTS } from '../../core/achievements.js';
import { exportBackup, lastExportLabel } from '../backup.js';
import { openOnboarding } from '../onboarding.js';
import { h, icon, fmtNum, openSheet, field, confirmDialog, choose, haptic, download, pickFile } from '../dom.js';
import { card, rankBadge, xpBar } from '../components.js';
import { DIFFICULTIES, DEFAULT_PROGRESSION, validateProgression, totalXpForLevel } from '../../core/progression.js';
import { parseImport } from '../../core/model.js';
import { addDays } from '../../core/dates.js';
import * as E from '../../core/engine.js';

const RANK_RANGES = (ranks) => ranks.map((r, i) => ({ ...r, max: ranks[i + 1] ? ranks[i + 1].min - 1 : null }));

export function profileView(ctx) {
  const { state } = ctx;
  const p = E.playerSummary(state);
  const st = E.streak(state, ctx.today);
  const completions = Object.keys(state.completions).length;
  const prog = state.settings.progression;

  const player = h('section', { class: `card player-card rank-tone-${p.rank.id}` },
    rankBadge(p.rank.id, 'xl'),
    h('button', { class: 'player-name', onClick: () => editName(ctx) }, state.player.name, icon('chevronR', 16)),
    h('div', { class: 'player-sub' }, `Nivel ${p.level} · Rango ${p.rank.id}`),
    xpBar(p.progress, { height: 8 }),
    h('div', { class: 'player-stats' },
      stat(fmtNum(p.total), 'XP total'),
      stat(fmtNum(completions), 'Misiones'),
      stat(fmtNum(p.gold), 'Gold'),
      stat(String(st.best), 'Mejor racha')));

  const ladder = card('Rangos', p.rank.next ? h('span', { class: 'card-sub' }, `Rango ${p.rank.next.id} en nivel ${p.rank.next.min}`) : null,
    h('div', { class: 'rank-ladder' }, RANK_RANGES(prog.ranks).map((r) => h('div', { class: `rank-step ${r.id === p.rank.id ? 'current' : ''} ${p.level >= r.min ? 'reached' : ''}` },
      rankBadge(r.id, 'sm'),
      h('div', { class: 'rank-step-main' }, h('b', null, r.id === 'LEGEND' ? 'LEGEND' : `Rango ${r.id}`), h('span', { class: 'muted small' }, r.max ? `Niveles ${r.min}–${r.max}` : `Nivel ${r.min}+`)),
      h('span', { class: 'muted small' }, p.level >= r.min ? (r.id === p.rank.id ? 'Actual' : 'Superado') : `${fmtNum(Math.max(0, totalXpForLevel(r.min, prog.xpBase, prog.xpExponent) - p.total))} XP`)))));

  const row = (ic, label, sub, fn) => h('button', { class: 'list-row', onClick: fn },
    h('span', { class: 'list-row-icon' }, icon(ic, 18)),
    h('div', { class: 'list-row-main' }, h('div', null, label), sub ? h('div', { class: 'muted small' }, sub) : null),
    icon('chevronR', 16));

  const p3 = E.playerSummary(state);
  const game = card('Recompensas', null, h('div', { class: 'list' },
    row('shop', 'Tienda', `${fmtNum(p3.gold)} Gold disponibles · ${state.rewards.length} recompensas`, () => openShop(ctx)),
    row('trophy', 'Logros', `${Object.keys(state.achievements || {}).length} de ${ACHIEVEMENTS.length} desbloqueados`, () => { ctx.ui.progress.view = 'achievements'; ctx.go('progress'); }),
    row('sword', 'Boss Battles', `${(state.bosses || []).filter((b) => b.status === 'active').length} activos · ${(state.bosses || []).filter((b) => b.status === 'defeated').length} derrotados`, () => { ctx.ui.board.section = 'bosses'; ctx.go('goals'); })));

  const js = journalStats(state, ctx.today);
  const reviews = Object.values(state.reviews || {});
  const rem = state.settings.reminders;
  const lock = getLock();
  const ritual = card('Reflexión y rituales', null, h('div', { class: 'list' },
    row('book', 'Diario', js.total ? `${js.total} ${js.total === 1 ? 'entrada' : 'entradas'} · racha ${js.current} d` : `Escribe cada día · +${prog.journalXp} XP`, () => openJournal(ctx)),
    row('chart', 'Revisiones semanales', reviews.length ? `${reviews.length} hechas · última nota ${reviews.sort((a, b) => b.weekStart.localeCompare(a.weekStart))[0].grade}` : `Informe con nota S–D · +${prog.reviewXp} XP`, () => openReviewHistory(ctx)),
    row('widget', 'Vista rápida', 'Tu día de un vistazo, estilo widget', () => openGlance(ctx)),
    row('sparkle', 'Asistente del Sistema', 'Sugerencias y misiones en lenguaje natural · sin internet', () => openAssistant(ctx)),
    row('sparkle', 'Asistente con IA (opcional)', getAI().enabled && getAI().apiKey ? 'Activado · Claude' : 'Desactivado · no se envía nada', () => openAISettings(ctx))));

  const device = card('iPhone', null, h('div', { class: 'list' },
    row('bell', 'Recordatorios', rem.enabled ? `Activados · ${rem.before} min antes · cierre ${rem.dailyTime}` : 'Desactivados · exportar al Calendario', () => openReminderSettings(ctx)),
    row('faceid', 'Bloqueo con Face ID', lock && lock.enabled ? `Activado${lock.credId ? ' · Face ID' : ' · código'}` : 'Desactivado', () => openLockSettings(ctx))));

  const settings = card('Ajustes', null, h('div', { class: 'list' },
    row('tag', 'Categorías y atributos', `${state.categories.length} categorías`, () => manageCategories(ctx)),
    row('bolt', 'Progresión y experiencia', `Base ${prog.xpBase} · exponente ${prog.xpExponent} · ${prog.xpPerGold} XP = 1 Gold`, () => progressionSettings(ctx)),
    row('calendar', 'Agenda', `Semana desde el ${state.settings.weekStart === 1 ? 'lunes' : 'domingo'} · atrasadas: ${state.settings.rollover === 'auto' ? 'automático' : 'manual'}`, () => agendaSettings(ctx)),
    row('sparkle', 'Experiencia de uso', `Sonidos ${state.settings.sounds !== false ? 'activados' : 'desactivados'} · animaciones ${state.settings.animations ? 'activadas' : 'reducidas'} · retos ${state.settings.challenges !== false ? 'activados' : 'desactivados'}`, () => uxSettings(ctx)),
    row('database', 'Datos y copias de seguridad', (() => { const u = ctx.store.usage(); const pct = Math.round((u.total / u.budget) * 100); return `${(u.total / 1024).toFixed(0)} KB en el dispositivo${pct >= 70 ? ` · ${pct}% del espacio: exporta una copia` : ''} · exportar, importar, restaurar`; })(), () => dataSettings(ctx)),
    row('book', 'Guía del Sistema', 'Vuelve a ver la introducción', () => openOnboarding(ctx)),
    row('phone', 'Instalar en el iPhone', 'Pantalla de inicio y uso sin conexión', () => installInfo(ctx))));

  return h('div', { class: 'view view-profile' },
    h('header', { class: 'view-header' }, h('h1', { class: 'view-title' }, 'Perfil')),
    player, game, ritual, device, ladder, settings,
    h('p', { class: 'hint center' }, 'LIFE SYSTEM · tus datos sólo se guardan en este dispositivo.'));
}

const stat = (v, l) => h('div', { class: 'pstat' }, h('b', null, v), h('span', null, l));

function editName(ctx) {
  openSheet({
    title: 'Nombre del jugador',
    className: 'sheet-compact',
    render(body, sheet) {
      const err = h('div', { class: 'form-errors' });
      const input = h('input', { class: 'input input-lg', value: ctx.state.player.name, maxlength: '30', enterkeyhint: 'done', onKeydown: (e) => e.key === 'Enter' && save() });
      const save = () => {
        const v = input.value.trim();
        if (!v) { err.textContent = 'El nombre no puede estar vacío.'; err.classList.add('show'); haptic('error'); return; }
        ctx.store.commit('Cambiar nombre', (s) => { s.player.name = v; });
        sheet.close();
      };
      body.append(h('div', { class: 'form' }, err, input, h('button', { class: 'btn btn-primary btn-block', onClick: save }, 'Guardar')));
      setTimeout(() => input.select(), 300);
    },
  });
}

// ───────────── Categorías ─────────────
const EMOJIS = ['📚', '💪', '💰', '🎯', '🤝', '🚀', '🎨', '🧠', '🏃', '🧘', '🍎', '😴', '💼', '🎓', '🗣️', '✍️', '🎵', '🎮', '🌱', '🏠', '❤️', '⚡', '🔬', '💻', '📈', '🌍', '🛠️', '⭐'];
const COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

function manageCategories(ctx) {
  openSheet({
    title: 'Categorías',
    render(body, sheet) {
      const paint = () => {
        const s = ctx.store.get();
        const xp = E.categorySummaries(s);
        body.replaceChildren(
          h('p', { class: 'hint' }, 'Cada categoría es un atributo con su propio nivel. Al eliminarla, sus misiones quedan sin categoría y tu XP general se conserva.'),
          h('div', { class: 'list' }, xp.map((c) => h('button', { class: 'list-row', onClick: () => editCategory(ctx, c, paint) },
            h('span', { class: 'cat-swatch', style: { '--c': c.color } }, c.icon),
            h('div', { class: 'list-row-main' }, h('div', null, c.name), h('div', { class: 'muted small' }, `Nivel ${c.level} · ${fmtNum(c.xp)} XP`)),
            icon('chevronR', 16)))),
          h('button', { class: 'btn btn-primary btn-block', onClick: () => editCategory(ctx, null, paint) }, icon('plus', 16), 'Nueva categoría'));
      };
      paint();
    },
  });
}

function editCategory(ctx, cat, onDone) {
  const d = cat ? { ...cat } : { name: '', icon: '⭐', color: COLORS[ctx.store.get().categories.length % COLORS.length] };
  openSheet({
    title: cat ? 'Editar categoría' : 'Nueva categoría',
    render(body, sheet) {
      const err = h('div', { class: 'form-errors', role: 'alert' });
      const preview = h('span', { class: 'cat-swatch lg' });
      const paintPreview = () => { preview.textContent = d.icon; preview.style.setProperty('--c', d.color); };
      paintPreview();
      const emojiGrid = h('div', { class: 'emoji-grid' }, EMOJIS.map((e) => h('button', { type: 'button', class: `emoji ${e === d.icon ? 'on' : ''}`, onClick: (ev) => {
        d.icon = e; emojiGrid.querySelectorAll('.emoji').forEach((x) => x.classList.remove('on')); ev.currentTarget.classList.add('on'); paintPreview(); haptic();
      } }, e)));
      const customEmoji = h('input', { class: 'input', maxlength: '4', placeholder: 'Otro emoji', onInput: (e) => { const v = e.target.value.trim(); if (v) { d.icon = v; paintPreview(); } } });
      const colorRow = h('div', { class: 'color-row' }, COLORS.map((c) => h('button', { type: 'button', class: `color-dot ${c === d.color ? 'on' : ''}`, style: { background: c }, 'aria-label': `Color ${c}`, onClick: (ev) => {
        d.color = c; colorRow.querySelectorAll('.color-dot').forEach((x) => x.classList.remove('on')); ev.currentTarget.classList.add('on'); colorPicker.value = c; paintPreview(); haptic();
      } })));
      const colorPicker = h('input', { type: 'color', class: 'color-picker', value: d.color, onInput: (e) => { d.color = e.target.value; paintPreview(); } });
      colorRow.append(colorPicker);

      body.append(h('div', { class: 'form' }, err,
        h('div', { class: 'cat-edit-top' }, preview, h('input', { class: 'input input-lg', value: d.name, maxlength: '40', placeholder: 'Nombre', onInput: (e) => (d.name = e.target.value) })),
        field('Icono', h('div', null, emojiGrid, customEmoji)),
        field('Color', colorRow),
        h('button', { class: 'btn btn-primary btn-block', onClick: () => {
          try { ctx.store.commit(cat ? 'Editar categoría' : 'Crear categoría', (s) => E.saveCategory(s, d)); }
          catch (e) { err.textContent = e.message; err.classList.add('show'); haptic('error'); return; }
          sheet.close(); onDone(); ctx.notify(cat ? 'Categoría actualizada' : 'Categoría creada', true);
        } }, 'Guardar'),
        cat && h('button', { class: 'btn btn-ghost btn-danger-text btn-block', onClick: async () => {
          if (!(await confirmDialog({ title: `Eliminar «${cat.name}»`, message: 'Sus misiones quedarán sin categoría. Tu XP general se conserva.', confirmLabel: 'Eliminar', danger: true }))) return;
          ctx.store.commit('Eliminar categoría', (s) => E.deleteCategory(s, cat.id));
          sheet.close(); onDone(); ctx.notify('Categoría eliminada', true);
        } }, icon('trash', 16), 'Eliminar categoría')));
    },
  });
}

// ───────────── Progresión ─────────────
function progressionSettings(ctx) {
  const d = JSON.parse(JSON.stringify(ctx.store.get().settings.progression));
  openSheet({
    title: 'Progresión',
    className: 'sheet-tall',
    render(body, sheet) {
      const err = h('div', { class: 'form-errors', role: 'alert' });
      const num = (obj, key, attrs = {}) => h('input', { class: 'input input-num', type: 'number', inputmode: 'decimal', value: String(obj[key]), ...attrs, onInput: (e) => (obj[key] = e.target.value === '' ? NaN : Number(e.target.value)) });
      const preview = h('div', { class: 'formula-preview' });
      const paintPreview = () => {
        const xs = [1, 2, 5, 10, 25, 50, 100].map((l) => `Nv ${l}: ${Number.isFinite(d.xpBase) && Number.isFinite(d.xpExponent) ? fmtNum(Math.round(d.xpBase * Math.pow(l, d.xpExponent))) : '—'}`);
        preview.textContent = `XP para subir · ${xs.join(' · ')}`;
      };
      paintPreview();
      body.append(h('div', { class: 'form' }, err,
        h('div', { class: 'section-label' }, 'Nivel general'),
        h('p', { class: 'hint' }, 'XP para el siguiente nivel = redondear(base × nivel^exponente)'),
        h('div', { class: 'grid-2' }, field('Base', num(d, 'xpBase', { min: '1', onChange: paintPreview })), field('Exponente', num(d, 'xpExponent', { step: '0.01', min: '0.01', max: '3', onChange: paintPreview }))),
        preview,
        h('div', { class: 'section-label' }, 'Niveles de atributos'),
        h('div', { class: 'grid-2' }, field('Base', num(d, 'categoryXpBase', { min: '1' })), field('Exponente', num(d, 'categoryXpExponent', { step: '0.01', min: '0.01', max: '3' }))),
        h('div', { class: 'section-label' }, 'Experiencia por dificultad'),
        h('div', { class: 'grid-2' }, DIFFICULTIES.map((x) => field(x.label, num(d.difficultyXp, x.id, { min: '0', step: '1' })))),
        h('p', { class: 'hint' }, 'Se aplica a las misiones con XP automática. La experiencia ya ganada no cambia.'),
        h('div', { class: 'section-label' }, 'Gold'),
        field('XP necesaria por cada Gold', num(d, 'xpPerGold', { min: '1', step: '1' })),
        h('div', { class: 'section-label' }, 'Racha perfecta'),
        h('div', { class: 'grid-2' }, field('XP por día de diario', num(d, 'journalXp', { min: '0', step: '1' })), field('XP por revisión semanal', num(d, 'reviewXp', { min: '0', step: '1' }))),
        h('div', { class: 'grid-2' }, field('XP extra por día seguido', num(d, 'streakPerDay', { min: '0', step: '1' })), field('Tope diario', num(d, 'streakMax', { min: '0', step: '1' }))),
        h('p', { class: 'hint' }, 'Bonificación al completar todas las misiones del día varios días seguidos. Los hitos (7, 14, 30, 60, 100 y 365 días) suman aparte.'),
        h('div', { class: 'section-label' }, 'Nivel inicial de cada rango'),
        h('div', { class: 'grid-3' }, d.ranks.map((r) => field(r.id === 'LEGEND' ? 'LEGEND' : `Rango ${r.id}`, num(r, 'min', { min: '1', step: '1' })))),
        h('div', { class: 'form-actions' },
          h('button', { class: 'btn btn-primary btn-block btn-lg', onClick: () => {
            const errors = validateProgression(d);
            if (errors.length) { err.replaceChildren(...errors.map((e) => h('div', null, e))); err.classList.add('show'); sheet.body.scrollTo({ top: 0, behavior: 'smooth' }); haptic('error'); return; }
            ctx.store.commit('Ajustes de progresión', (s) => { s.settings.progression = d; E.applyDifficultyTable(s); });
            sheet.close(); ctx.notify('Progresión actualizada', true);
          } }, 'Guardar'),
          h('button', { class: 'btn btn-ghost btn-block', onClick: async () => {
            if (!(await confirmDialog({ title: 'Restablecer valores', message: 'Se recuperarán la fórmula, la tabla de XP, los rangos y la conversión a Gold originales.', confirmLabel: 'Restablecer' }))) return;
            ctx.store.commit('Restablecer progresión', (s) => { s.settings.progression = JSON.parse(JSON.stringify(DEFAULT_PROGRESSION)); E.applyDifficultyTable(s); });
            sheet.close(); ctx.notify('Valores originales restablecidos', true);
          } }, 'Restablecer valores originales'))));
    },
  });
}

function agendaSettings(ctx) {
  openSheet({
    title: 'Agenda',
    className: 'sheet-compact',
    render(body) {
      const s = ctx.store.get().settings;
      const sel = (value, opts, onChange) => h('select', { class: 'input', onChange: (e) => onChange(e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) ? true : null }, l)));
      body.append(h('div', { class: 'form' },
        field('La semana empieza el', sel(s.weekStart, [[1, 'Lunes'], [0, 'Domingo']], (v) => ctx.store.commit('Ajustes', (st) => { st.settings.weekStart = Number(v); }))),
        field('Misiones atrasadas', sel(s.rollover, [['manual', 'Las muevo yo'], ['auto', 'Trasladar automáticamente a hoy']], (v) => ctx.store.commit('Ajustes', (st) => { st.settings.rollover = v; })),
          'Las misiones no completadas nunca restan experiencia.')));
    },
  });
}

function uxSettings(ctx) {
  openSheet({
    title: 'Experiencia de uso',
    className: 'sheet-compact',
    render(body) {
      const s = ctx.store.get().settings;
      const sw = (label, key, hint) => h('label', { class: 'switch-row' },
        h('div', null, h('div', null, label), hint ? h('div', { class: 'muted small' }, hint) : null),
        h('input', { type: 'checkbox', class: 'switch', checked: s[key], onChange: (e) => ctx.store.commit('Ajustes', (st) => { st.settings[key] = e.target.checked; }) }));
      body.append(h('div', { class: 'form' },
        sw('Vibración háptica', 'haptics', 'En iPhone requiere iOS 18 o posterior.'),
        sw('Animaciones y celebraciones', 'animations', 'Desactívalas para una interfaz más sobria.'),
        sw('Sonidos', 'sounds', 'Efectos breves al completar misiones, subir de nivel o lograr algo. Respetan el modo silencio del iPhone.'),
        sw('Retos diarios del Sistema', 'challenges', 'Tres retos nuevos cada día con XP extra.')));
    },
  });
}

// ───────────── Datos ─────────────
function dataSettings(ctx) {
  openSheet({
    title: 'Datos y copias de seguridad',
    render(body, sheet) {
      const paint = () => {
        const backups = ctx.store.listBackups();
        const st = ctx.store.get();
        const stamp = new Date().toISOString().slice(0, 10);
        body.replaceChildren(h('div', { class: 'form' },
          h('p', { class: 'hint' }, 'Todo se guarda automáticamente en este dispositivo. Exporta una copia de vez en cuando y guárdala en Archivos o iCloud Drive.'),
          h('div', { class: 'list' },
            h('button', { class: 'list-row', onClick: () => { exportBackup(ctx); paint(); } },
              h('span', { class: 'list-row-icon' }, icon('download', 18)), h('div', { class: 'list-row-main' }, h('div', null, 'Exportar todo (JSON)'), h('div', { class: 'muted small' }, `${st.tasks.length} misiones · ${Object.keys(st.completions).length} registros · ${lastExportLabel(ctx.today).toLowerCase()}`))),
            h('button', { class: 'list-row', onClick: async () => {
              const text = await pickFile();
              if (text == null) return;
              let parsed;
              try { parsed = parseImport(text); } catch (e) { ctx.notify(e.message); haptic('error'); return; }
              if (!(await confirmDialog({ title: 'Importar copia', message: `Se sustituirán tus datos actuales por la copia (${parsed.tasks.length} misiones). Antes se creará una copia de seguridad automática.`, confirmLabel: 'Importar' }))) return;
              ctx.store.createBackup('antes de importar');
              ctx.store.replace(parsed, 'Importar');
              ctx.notify('Datos importados', true);
              paint();
            } }, h('span', { class: 'list-row-icon' }, icon('upload', 18)), h('div', { class: 'list-row-main' }, h('div', null, 'Importar copia (JSON)'), h('div', { class: 'muted small' }, 'Restaura una exportación anterior'))),
            h('button', { class: 'list-row', onClick: () => { const from = addDays(ctx.today, -364); download(`life-system-estadisticas-${stamp}.csv`, '﻿' + E.statsCSV(st, from, ctx.today), 'text/csv'); ctx.notify('CSV exportado (último año)'); } },
              h('span', { class: 'list-row-icon' }, icon('chart', 18)), h('div', { class: 'list-row-main' }, h('div', null, 'Exportar estadísticas (CSV)'), h('div', { class: 'muted small' }, 'XP, misiones y tiempo por día del último año')))),
          h('div', { class: 'section-label' }, h('span', null, 'Copias en el dispositivo'), h('button', { class: 'link-btn', onClick: () => { ctx.store.createBackup('manual') ? ctx.notify('Copia creada') : ctx.notify('No hay espacio para la copia'); paint(); } }, icon('plus', 14), 'Crear copia')),
          backups.length ? h('div', { class: 'list' }, backups.map((b) => h('div', { class: 'list-row' },
            h('div', { class: 'list-row-main' }, h('div', null, new Date(b.at).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })), h('div', { class: 'muted small' }, b.reason === 'auto' ? 'Automática (diaria)' : b.reason === 'manual' ? 'Manual' : b.reason)),
            h('button', { class: 'btn btn-ghost btn-xs', onClick: async () => {
              if (!(await confirmDialog({ title: 'Restaurar copia', message: 'Tus datos actuales se sustituirán por esta copia. Puedes deshacerlo justo después.', confirmLabel: 'Restaurar' }))) return;
              ctx.store.restoreBackup(b.id);
              ctx.notify('Copia restaurada', true);
              sheet.close();
            } }, 'Restaurar')))) : h('p', { class: 'muted small' }, 'Aún no hay copias. Se crea una automáticamente cada día que abres la app.'),
          h('div', { class: 'section-label danger' }, 'Zona peligrosa'),
          h('button', { class: 'btn btn-danger btn-block', onClick: async () => {
            const first = await confirmDialog({ title: '¿Eliminar todos los datos?', message: 'Se borrarán misiones, experiencia, niveles, categorías, plantillas y ajustes.', confirmLabel: 'Continuar', danger: true });
            if (!first) return;
            const second = await choose({ title: 'Confirmación final', message: 'Antes de borrar se guardará una copia en el dispositivo por si cambias de opinión.', options: [{ id: 'wipe', label: 'Eliminar todo definitivamente', danger: true }] });
            if (second !== 'wipe') return;
            ctx.store.createBackup('antes de borrar');
            ctx.store.reset(); try { localStorage.removeItem('lifesystem.ai.v1'); localStorage.removeItem('lifesystem.notified.v1'); } catch {}
            sheet.close();
            ctx.notify('Todos los datos se han eliminado', true);
          } }, icon('trash', 16), 'Eliminar todos los datos')));
      };
      paint();
    },
  });
}

function installInfo() {
  openSheet({
    title: 'Instalar en el iPhone',
    render(body) {
      const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
      body.append(h('div', { class: 'form' },
        standalone ? h('div', { class: 'status-strip done' }, h('div', null, h('div', { class: 'status-strip-title' }, 'Instalada'), h('div', { class: 'status-strip-sub' }, 'LIFE SYSTEM funciona como app y sin conexión.'))) : null,
        h('ol', { class: 'steps' },
          h('li', null, 'Abre esta página en ', h('b', null, 'Safari'), '.'),
          h('li', null, 'Pulsa el botón ', h('b', null, 'Compartir'), ' (cuadrado con flecha).'),
          h('li', null, 'Elige ', h('b', null, 'Añadir a pantalla de inicio'), '.'),
          h('li', null, 'Abre LIFE SYSTEM desde su icono: pantalla completa y funcionamiento sin conexión.')),
        h('p', { class: 'hint' }, 'Importante: iOS guarda los datos de la app instalada por separado de Safari. Usa siempre el icono de inicio y exporta copias periódicamente.')));
    },
  });
}
