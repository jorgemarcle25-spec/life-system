// Diario: tarjeta de hoy, editor y vista completa con calendario de ánimo.
import { h, icon, fmtNum, openSheet, field, haptic, choose } from './dom.js';
import { card } from './components.js';
import * as J from '../core/journal.js';
import { fmtLong, fmtShort, fmtMonth, addMonths, monthGrid, fromISO, WEEKDAY_LETTERS } from '../core/dates.js';

const ENERGY = ['🪫', '🔋', '🔋', '⚡', '⚡'];

export function moodPicker(value, onPick, { size = 'md' } = {}) {
  return h('div', { class: `mood-picker mood-${size}`, role: 'radiogroup', 'aria-label': '¿Cómo te sientes?' }, J.MOODS.map((m) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(value === m.v), 'aria-label': m.label, class: `mood-btn ${value === m.v ? 'on' : ''}`, style: { '--mc': m.color },
      onClick: (e) => { haptic(); onPick(m.v, e.currentTarget); } },
    h('span', { class: 'mood-emoji' }, m.emoji), size !== 'sm' ? h('span', { class: 'mood-label' }, m.label) : null)));
}

/** Tarjeta de Inicio: ánimo de un toque y acceso al diario. */
export function journalCard(ctx) {
  const { state, today } = ctx;
  const e = state.journal[today];
  const st = J.journalStats(state, today);
  const mood = e && J.moodOf(e.mood);
  const xp = state.settings.progression.journalXp;
  return card('Diario', h('button', { class: 'link-btn', onClick: () => openJournal(ctx) }, st.total ? `${st.total} ${st.total === 1 ? 'entrada' : 'entradas'}` : 'Abrir', icon('chevronR', 14)),
    e && J.isRewarded(e)
      ? h('button', { class: 'journal-today', style: mood ? { '--mc': mood.color } : null, onClick: () => openJournalEditor(ctx, today) },
          h('span', { class: 'journal-today-mood' }, mood ? mood.emoji : '📓'),
          h('div', { class: 'journal-today-main' },
            h('b', null, mood ? `Hoy: ${mood.label.toLowerCase()}` : 'Entrada de hoy'),
            h('span', { class: 'muted small clamp-2' }, e.text || e.gratitude.map((g) => `🙏 ${g}`).join(' · '))),
          st.current > 1 ? h('span', { class: 'journal-streak' }, `📓 ${st.current}`) : null)
      : h('div', { class: 'journal-prompt' },
          h('div', { class: 'journal-q' }, e && e.mood ? J.promptFor(today) : '¿Cómo te sientes hoy?'),
          moodPicker(e ? e.mood : null, (v) => {
            // El ánimo se guarda al momento; luego se abre el diario por si quieres escribir.
            const cur = ctx.store.get().journal[today];
            try { ctx.store.commit('Ánimo del día', (s) => J.saveEntry(s, today, { ...(cur || {}), mood: v }, today)); } catch {}
            openJournalEditor(ctx, today);
          }, { size: 'sm' }),
          h('div', { class: 'muted small' }, `Escribe unas líneas y gana +${xp} XP`)));
}

export function openJournalEditor(ctx, date, preset = {}) {
  const state = ctx.store.get();
  const prev = state.journal[date];
  const d = { mood: null, energy: null, text: '', gratitude: ['', '', ''], tags: [], ...(prev ? JSON.parse(JSON.stringify(prev)) : {}), ...preset };
  while (d.gratitude.length < 3) d.gratitude.push('');
  openSheet({
    title: date === ctx.today ? 'Diario de hoy' : fmtLong(date),
    className: 'sheet-tall sheet-journal',
    render(body, sheet) {
      const err = h('div', { class: 'form-errors', role: 'alert' });
      // El selector se actualiza en su sitio (sin reconstruirlo) para que el toque no se pierda.
      const paintMood = () => {
        const m = J.moodOf(d.mood);
        sheet.panel && sheet.panel.style.setProperty('--mc', m ? m.color : 'var(--accent)');
        moodBox.querySelectorAll('.mood-btn').forEach((b, i) => {
          const on = J.MOODS[i].v === d.mood;
          b.classList.toggle('on', on);
          b.setAttribute('aria-checked', String(on));
        });
      };
      const moodBox = moodPicker(d.mood, (v) => { d.mood = v; paintMood(); });
      paintMood();
      const energy = h('div', { class: 'energy' }, [1, 2, 3, 4, 5].map((v) => h('button', { type: 'button', class: `energy-dot ${d.energy && v <= d.energy ? 'on' : ''}`, 'aria-label': `Energía ${v} de 5`, onClick: () => {
        d.energy = d.energy === v ? null : v; haptic();
        energy.querySelectorAll('.energy-dot').forEach((b, i) => b.classList.toggle('on', !!d.energy && i < d.energy));
        energyLabel.textContent = d.energy ? `${ENERGY[d.energy - 1]} ${d.energy}/5` : '—';
      } })));
      const energyLabel = h('span', { class: 'muted small' }, d.energy ? `${ENERGY[d.energy - 1]} ${d.energy}/5` : '—');
      const text = h('textarea', { class: 'input journal-text', rows: '7', maxlength: '20000', placeholder: J.promptFor(date), onInput: (e) => (d.text = e.target.value) }, d.text);
      const tagsInput = h('input', { class: 'input', value: d.tags.map((t) => '#' + t).join(' '), placeholder: '#trabajo #gym', onInput: (e) => (d.tags = e.target.value.split(/[\s,]+/).filter(Boolean)) });
      body.append(h('div', { class: 'form' }, err,
        h('div', { class: 'journal-date' }, fmtLong(date)),
        field('¿Cómo te sientes?', moodBox),
        field('Energía', h('div', { class: 'energy-row' }, energy, energyLabel)),
        field(J.promptFor(date), text),
        field('Tres cosas por las que dar gracias', h('div', { class: 'gratitude' }, d.gratitude.slice(0, 3).map((g, i) => h('div', { class: 'gratitude-row' }, h('span', null, '🙏'),
          h('input', { class: 'input input-bare', value: g, maxlength: '200', placeholder: ['Algo pequeño…', 'Alguien…', 'Algo de ti…'][i], onInput: (e) => (d.gratitude[i] = e.target.value) }))))),
        field('Etiquetas', tagsInput),
        h('div', { class: 'form-actions' },
          h('button', { class: 'btn btn-primary btn-block btn-lg', onClick: save }, prev && J.isRewarded(prev) ? 'Guardar' : 'Guardar entrada'),
          prev ? h('button', { class: 'btn btn-ghost btn-danger-text btn-block', onClick: async () => {
            const ok = await choose({ title: 'Eliminar entrada', message: 'Se retirará la XP de esta entrada. Puedes deshacerlo.', options: [{ id: 'ok', label: 'Eliminar', danger: true }] });
            if (!ok) return;
            ctx.store.commit('Eliminar entrada del diario', (s) => J.deleteEntry(s, date));
            sheet.close(); ctx.notify('Entrada eliminada', true);
          } }, icon('trash', 16), 'Eliminar entrada') : null)));
      function save() {
        let r;
        try { r = ctx.store.commit('Diario', (s) => J.saveEntry(s, date, d, ctx.today)); }
        catch (e) { err.textContent = e.message; err.classList.add('show'); haptic('error'); return; }
        haptic('success');
        sheet.close();
        if (r && r.xpDelta > 0) ctx.actions.reward(`📓 Diario guardado · +${fmtNum(r.xpDelta)} XP`, r);
        else ctx.notify('Diario guardado', true);
      }
    },
  });
}

export function openJournal(ctx) {
  let month = ctx.today.slice(0, 8) + '01';
  let query = '';
  let unsub;
  openSheet({
    title: 'Diario',
    className: 'sheet-tall',
    onClose: () => unsub && unsub(),
    render(body, sheet) {
      const paint = () => {
        const state = ctx.store.get();
        const st = J.journalStats(state, ctx.today);
        const avgMood = st.moodAvg ? J.moodOf(Math.round(st.moodAvg)) : null;
        const grid = monthGrid(month, 1);
        const m = month.slice(0, 7);
        const cal = h('section', { class: 'card' },
          h('div', { class: 'date-nav' },
            h('button', { class: 'icon-btn', 'aria-label': 'Mes anterior', onClick: () => { month = addMonths(month, -1); paint(); } }, icon('chevronL', 18)),
            h('div', { class: 'date-nav-label' }, fmtMonth(month)),
            h('button', { class: 'icon-btn', 'aria-label': 'Mes siguiente', onClick: () => { month = addMonths(month, 1); paint(); } }, icon('chevronR', 18))),
          h('div', { class: 'mood-cal' },
            [1, 2, 3, 4, 5, 6, 0].map((i) => h('div', { class: 'month-head' }, WEEKDAY_LETTERS[i])),
            grid.flat().map((d) => {
              const e = state.journal[d];
              const mo = e && J.moodOf(e.mood);
              const future = d > ctx.today;
              return h('button', { class: `mc-day ${d.slice(0, 7) !== m ? 'out' : ''} ${e ? 'has' : ''} ${d === ctx.today ? 'is-today' : ''}`, disabled: future ? true : null,
                style: mo ? { '--mc': mo.color } : null, 'aria-label': `${fmtLong(d)}${mo ? ': ' + mo.label : e ? ': con entrada' : ''}`,
                onClick: () => openJournalEditor(ctx, d) }, mo ? mo.emoji : e ? '📝' : String(fromISO(d).getDate()));
            })),
          h('div', { class: 'mood-legend' }, J.MOODS.map((x) => h('span', { style: { '--mc': x.color } }, h('i'), x.label))));
        const stats = h('div', { class: 'kpis' },
          h('div', { class: 'kpi' }, h('div', { class: 'kpi-label' }, 'Entradas'), h('div', { class: 'kpi-value' }, fmtNum(st.total)), h('div', { class: 'kpi-sub' }, `Racha ${st.current} · mejor ${st.best}`)),
          h('div', { class: 'kpi' }, h('div', { class: 'kpi-label' }, 'Ánimo · 30 días'), h('div', { class: 'kpi-value' }, avgMood ? `${avgMood.emoji} ${st.moodAvg.toFixed(1)}` : '—'), h('div', { class: 'kpi-sub' }, avgMood ? avgMood.label : 'Sin datos')));
        const search = h('input', { class: 'input', type: 'search', placeholder: 'Buscar en el diario o por #etiqueta', value: query, onInput: (e) => { query = e.target.value; paintList(); } });
        const list = h('div', { class: 'journal-list' });
        const paintList = () => {
          const items = J.searchJournal(state, query).slice(0, 60);
          list.replaceChildren(...(items.length ? items.map((e) => {
            const mo = J.moodOf(e.mood);
            return h('button', { class: 'journal-entry', style: mo ? { '--mc': mo.color } : null, onClick: () => openJournalEditor(ctx, e.date) },
              h('div', { class: 'journal-entry-top' }, h('span', null, mo ? mo.emoji : '📝'), h('b', null, fmtShort(e.date)), e.energy ? h('span', { class: 'muted small' }, `${ENERGY[e.energy - 1]} ${e.energy}/5`) : null),
              e.text ? h('div', { class: 'clamp-3' }, e.text) : null,
              e.gratitude.length ? h('div', { class: 'muted small' }, e.gratitude.map((g) => `🙏 ${g}`).join('  ')) : null,
              (e.tags || []).length ? h('div', { class: 'tag-row' }, e.tags.map((t) => h('span', { class: 'tag' }, '#' + t))) : null);
          }) : [h('p', { class: 'muted center' }, query ? 'Sin resultados.' : 'Todavía no hay entradas.')]));
        };
        paintList();
        const scroll = sheet.body.scrollTop;
        body.replaceChildren(h('div', { class: 'form' },
          h('button', { class: 'btn btn-primary btn-block', onClick: () => openJournalEditor(ctx, ctx.today) }, icon('note', 18), state.journal[ctx.today] ? 'Editar el diario de hoy' : 'Escribir el diario de hoy'),
          stats, cal,
          st.topTags.length ? h('div', { class: 'tag-row' }, st.topTags.map(([t, n]) => h('button', { class: 'tag', onClick: () => { query = '#' + t; search.value = query; paintList(); } }, `#${t} · ${n}`))) : null,
          search, list));
        sheet.body.scrollTop = scroll;
      };
      paint();
      unsub = ctx.store.subscribe(paint);
    },
  });
}
