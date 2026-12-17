// Boss Battles: tarjetas, detalle con barra de vida y editor.
import { h, icon, fmtNum, openSheet, field, chipGroup, choose, confirmDialog, haptic } from './dom.js';
import { taskRow, emptyState } from './components.js';
import * as B from '../core/bosses.js';
import { fmtShort, diffDays } from '../core/dates.js';
import * as E from '../core/engine.js';
import { bossArt } from './bossArt.js';

export function hpBar(st, { big = false } = {}) {
  const pct = st.hpMax ? (st.hp / st.hpMax) * 100 : 0;
  return h('div', { class: `hpbar ${big ? 'hpbar-big' : ''} ${pct <= 25 ? 'low' : ''}`, role: 'progressbar', 'aria-label': 'Vida del Boss', 'aria-valuenow': String(st.hp), 'aria-valuemax': String(st.hpMax) },
    h('div', { class: 'hpbar-fill', style: { width: `${pct}%` } }),
    big ? h('span', { class: 'hpbar-text' }, `${fmtNum(st.hp)} / ${fmtNum(st.hpMax)} HP`) : null);
}

const isRecurringT = (t) => t.recurrence && t.recurrence.type !== 'none';
const STATUS_LABEL = { defeated: ' · DERROTADO', fled: ' · RETIRADO', escaped: ' · ESCAPÓ' };
const footText = (b, st) => st.ready ? '⚔️ ¡Listo para el golpe final!'
  : st.source === 'goal' ? `Objetivo: ${Math.round(st.pct * 100)}%`
  : st.source === 'hp' ? (b.scope === 'all' ? `${fmtNum(st.damage)} daño · todas tus misiones le golpean` : `${fmtNum(st.damage)} daño · ${st.linked.length} ${st.linked.length === 1 ? 'misión vinculada' : 'misiones vinculadas'}`)
  : `${st.linked.length - st.pending.length}/${st.linked.length} ataques`;

export function bossCard(ctx, b) {
  const st = B.bossStatus(ctx.state, b);
  const left = b.deadline ? diffDays(b.deadline, ctx.today) : null;
  return h('button', { class: `boss-card t-${b.tier} s-${b.status} ${st.ready ? 'is-ready' : ''}`, style: { '--aura': st.tier.aura }, onClick: () => openBossDetail(ctx, b.id) },
    h('div', { class: 'boss-card-bg' }),
    h('div', { class: 'boss-card-top' },
      h('div', { class: 'boss-avatar' }, bossArt(b, { size: 76, hpPct: st.hp / st.hpMax, defeated: b.status === 'defeated' })),
      h('div', { class: 'boss-card-main' },
        h('div', { class: 'boss-tier' }, b.auto ? 'BOSS SEMANAL · ' : '', st.tier.label.toUpperCase(), STATUS_LABEL[b.status] || ''),
        h('div', { class: 'boss-name' }, b.name),
        b.epithet ? h('div', { class: 'boss-epithet' }, b.epithet) : null),
      h('div', { class: 'boss-reward' }, h('b', null, fmtNum(b.xp)), h('small', null, 'XP'))),
    b.status === 'defeated' ? h('div', { class: 'boss-defeated-label' }, icon('check', 14), `Derrotado el ${fmtShort(b.defeatedAt.slice(0, 10))}`) : hpBar(st, { big: b.status === 'active' }),
    b.status === 'active' ? h('div', { class: 'boss-card-foot' },
      h('span', null, footText(b, st)),
      left != null ? h('span', { class: left < 0 ? 'meta-late' : left <= 3 ? 'meta-warn' : '' }, left < 0 ? `Plazo superado` : left === 0 ? 'Hoy termina el plazo' : `${left} d`) : null) : null);
}

export function bossesSection(ctx) {
  const list = ctx.state.bosses || [];
  if (!list.length) {
    return [emptyState({ iconName: 'sword', title: 'Ningún Boss a la vista', text: 'Cada semana aparece un Boss nuevo que recibe daño de todas tus misiones. También puedes convertir un reto grande (un examen, una mudanza, un proyecto) en tu propio Boss y vincularle misiones.', action: { label: 'Invocar Boss', fn: () => openBossEditor(ctx, null) } })];
  }
  const active = list.filter((b) => b.status === 'active');
  const defeated = list.filter((b) => b.status === 'defeated').sort((a, b) => (b.defeatedAt || '').localeCompare(a.defeatedAt || ''));
  const fled = list.filter((b) => b.status === 'fled' || b.status === 'escaped');
  return [
    active.length ? h('div', { class: 'boss-list' }, active.map((b) => bossCard(ctx, b))) : h('div', { class: 'day-card-empty center' }, 'No hay Bosses activos. ', h('button', { class: 'link-btn', onClick: () => openBossEditor(ctx, null) }, 'Invocar uno')),
    defeated.length ? h('div', { class: 'section-label' }, h('span', null, `Derrotados · ${defeated.length}`)) : null,
    defeated.length ? h('div', { class: 'boss-list' }, defeated.map((b) => bossCard(ctx, b))) : null,
    fled.length ? h('div', { class: 'section-label' }, h('span', null, `Retirados o escapados · ${fled.length}`)) : null,
    fled.length ? h('div', { class: 'boss-list' }, fled.map((b) => bossCard(ctx, b))) : null,
  ];
}

export function openBossEditor(ctx, boss) {
  const isNew = !boss;
  const state = ctx.store.get();
  const d = boss ? { ...boss } : { name: '', epithet: '', icon: '🐉', tier: 'boss', xp: B.tierOf('boss').xp, xpManual: false, categoryId: null, deadline: null, description: '', hpMax: B.tierOf('boss').hp, seed: Math.floor(Math.random() * 2 ** 31) };
  let xpTouched = !isNew && d.xp !== B.tierOf(d.tier).xp;
  let hpTouched = !isNew;
  openSheet({
    title: isNew ? 'Invocar Boss' : 'Editar Boss',
    className: 'sheet-tall',
    render(body, sheet) {
      const err = h('div', { class: 'form-errors', role: 'alert' });
      const xpInput = h('input', { class: 'input input-num', type: 'number', inputmode: 'numeric', min: '0', step: '1', value: String(d.xp), onInput: (e) => { d.xp = e.target.value === '' ? NaN : Number(e.target.value); xpTouched = true; } });
      const preview = h('div', { class: 'boss-forge-art' });
      const paintArt = () => preview.replaceChildren(bossArt(d, { size: 150 }));
      paintArt();
      const icons = h('div', { class: 'boss-forge' }, preview,
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => { d.seed = Math.floor(Math.random() * 2 ** 31); haptic(); paintArt(); } }, '🎲 Otra forma'));
      const hpInput = h('input', { class: 'input input-num', type: 'number', inputmode: 'numeric', min: '50', step: '50', value: String(d.hpMax || B.tierOf(d.tier).hp), onInput: (e) => { d.hpMax = e.target.value === '' ? NaN : Number(e.target.value); hpTouched = true; } });
      const cats = state.categories.map((c) => ({ id: c.id, label: c.name, icon: c.icon, color: c.color }));
      body.append(h('div', { class: 'form' }, err,
        h('input', { class: 'input input-lg', value: d.name, maxlength: '80', placeholder: 'Nombre del Boss (p. ej. Examen final)', onInput: (e) => (d.name = e.target.value) }),
        field('Título (opcional)', h('input', { class: 'input', value: d.epithet, maxlength: '60', placeholder: 'El Devorador de Tardes', onInput: (e) => (d.epithet = e.target.value) })),
        field('Aspecto', icons),
        field('Nivel de amenaza', chipGroup(B.BOSS_TIERS.map((t) => ({ id: t.id, label: `${t.label} · ${fmtNum(t.hp)} HP` })), d.tier, (v) => {
          d.tier = v;
          if (!xpTouched) { d.xp = B.tierOf(v).xp; xpInput.value = String(d.xp); }
          if (!hpTouched && !d.goalId) { d.hpMax = B.tierOf(v).hp; hpInput.value = String(d.hpMax); }
          paintArt();
        }, { className: 'chips-scroll' })),
        d.goalId || (boss && !boss.hpMax) ? null : field('Vida (HP)', hpInput, 'Cada misión vinculada le quita tanta vida como XP da (también cada día de una misión que se repite).'),
        h('div', { class: 'grid-2' },
          field('Recompensa (XP)', xpInput),
          field('Plazo (opcional)', h('input', { class: 'input', type: 'date', value: d.deadline || '', onInput: (e) => (d.deadline = e.target.value || null) }))),
        field('Atributo', chipGroup(cats, d.categoryId, (v) => (d.categoryId = v), { allowNone: true, className: 'chips-scroll' })),
        field('Descripción', h('textarea', { class: 'input', rows: '2', maxlength: '1000', placeholder: '¿Qué hay que vencer?', onInput: (e) => (d.description = e.target.value) }, d.description)),
        h('p', { class: 'hint' }, 'Después vincula misiones al Boss desde su ficha o al crear una misión («Atacar a un Boss»).'),
        h('div', { class: 'form-actions' }, h('button', { class: 'btn btn-primary btn-block btn-lg', onClick: save }, isNew ? 'Invocar Boss' : 'Guardar cambios'))));
      function save() {
        let b;
        try {
          if (!d.goalId && d.hpMax != null && !Number.isInteger(d.hpMax)) throw new Error('La vida debe ser un número entero.');
          b = isNew ? ctx.store.commit('Invocar Boss', (s) => B.addBoss(s, d)) : ctx.store.commit('Editar Boss', (s) => B.updateBoss(s, boss.id, d));
        } catch (e) {
          err.replaceChildren(...(e.errors || [e.message]).map((x) => h('div', null, x))); err.classList.add('show'); haptic('error'); return;
        }
        haptic('success');
        sheet.close();
        ctx.notify(isNew ? `¡${b.name} ha aparecido!` : 'Cambios guardados', true);
        if (isNew) setTimeout(() => openBossDetail(ctx, b.id), 350);
      }
    },
  });
}

export function openBossDetail(ctx, bossId) {
  let unsub;
  openSheet({
    title: 'Boss Battle',
    className: 'sheet-tall sheet-boss',
    onClose: () => unsub && unsub(),
    render(body, sheet) {
      const paint = () => {
        const state = ctx.store.get();
        const b = B.findBoss(state, bossId);
        if (!b) { sheet.close(); return; }
        const st = B.bossStatus(state, b);
        const cat = state.categories.find((c) => c.id === b.categoryId);
        const hero = h('section', { class: `boss-hero t-${b.tier} s-${b.status} ${st.ready ? 'is-ready' : ''}`, style: { '--aura': st.tier.aura } },
          h('div', { class: 'boss-hero-aura' }),
          h('div', { class: 'boss-hero-avatar' }, bossArt(b, { size: 190, hpPct: st.hp / st.hpMax, defeated: b.status === 'defeated' })),
          h('div', { class: 'boss-tier center' }, `${b.auto ? 'BOSS SEMANAL · ' : ''}${st.tier.label.toUpperCase()}${cat ? ` · ${cat.icon} ${cat.name}` : ''}${STATUS_LABEL[b.status] || ''}`),
          h('h2', { class: 'boss-hero-name' }, b.name),
          b.epithet ? h('div', { class: 'boss-epithet center' }, `«${b.epithet}»`) : null,
          b.status === 'defeated' ? h('div', { class: 'boss-defeated-stamp' }, 'DERROTADO') : hpBar(st, { big: true }),
          h('div', { class: 'boss-hero-meta' },
            h('span', null, '🏆 ', h('b', null, `${fmtNum(b.xp)} XP`)),
            b.deadline ? h('span', null, `⏳ ${fmtShort(b.deadline)}`) : null,
            h('span', null, `⚔️ ${st.hits.length} ${st.hits.length === 1 ? 'golpe' : 'golpes'}`)));

        let attacks;
        if (st.source === 'goal') {
          attacks = h('section', { class: 'card' }, h('h3', { class: 'card-title' }, 'Cómo dañarlo'),
            h('p', { class: 'muted' }, `Este Boss protege el objetivo «${st.goal ? st.goal.name : '—'}». Cada avance que registres en el objetivo le quita vida (${Math.round(st.pct * 100)}% hecho).`));
        } else if (st.source === 'hp' && b.scope === 'all') {
          const days = b.endDate ? diffDays(b.endDate, ctx.today) : null;
          attacks = h('section', { class: 'card' }, h('h3', { class: 'card-title' }, 'Cómo dañarlo'),
            h('p', { class: 'muted' }, `Cada misión y cada hábito que completes ${b.startDate ? `del ${fmtShort(b.startDate)} al ${fmtShort(b.endDate)}` : 'esta semana'} le quita tanta vida como XP te da. Su vida se ha ajustado a tu ritmo de las últimas semanas.`),
            b.status === 'active' ? h('p', { class: 'muted small' }, days != null && days >= 0 ? `Si sigue en pie cuando acabe la semana (${days === 0 ? 'hoy' : `quedan ${days} d`}), escapará. Si llega a 0 HP, cae solo aunque no le des el golpe final.` : '') : null,
            b.status === 'active' ? h('button', { class: 'btn btn-ghost btn-block', onClick: () => ctx.actions.openEditor(null, { date: ctx.today }) }, icon('plus', 16), 'Nueva misión') : null);
        } else if (st.source === 'hp') {
          const items = st.linked.map((t) => { const date = isRecurringT(t) ? ctx.today : t.date; return { task: t, date, key: E.occKey(t, date), done: E.isDone(state, t, date), subDone: state.subDone[E.occKey(t, date)] || [] }; })
            .sort((a, b2) => Number(a.done) - Number(b2.done) || a.date.localeCompare(b2.date));
          attacks = h('section', { class: 'card' },
            h('div', { class: 'card-head' }, h('h3', { class: 'card-title' }, 'Ataques'),
              b.status === 'active' ? h('button', { class: 'link-btn', onClick: () => ctx.actions.openEditor(null, { date: ctx.today, bossId: b.id, categoryId: b.categoryId }) }, icon('plus', 14), 'Nuevo ataque') : null),
            items.length
              ? h('div', { class: 'task-list' }, items.map((it) => h('div', { class: 'attack' }, taskRow(ctx, it, { showDate: !isRecurringT(it.task) }),
                  h('span', { class: 'attack-dmg' }, `${fmtNum(Math.max(0, it.task.xp))} dmg${isRecurringT(it.task) ? ' / día' : ''}`))))
              : h('p', { class: 'muted' }, 'Vincula misiones a este Boss: cada una le quita tanta vida como XP da. Las que se repiten le golpean cada día que las completes.'));
        } else {
          const items = st.linked.map((t) => ({ task: t, date: t.date, key: E.occKey(t, t.date), done: E.isDone(state, t, t.date), subDone: state.subDone[E.occKey(t, t.date)] || [] }))
            .sort((a, b2) => Number(a.done) - Number(b2.done) || a.date.localeCompare(b2.date));
          const totalXp = st.linked.filter((t) => t.recurrence.type === 'none').reduce((a, t) => a + Math.max(1, t.xp), 0) || 1;
          attacks = h('section', { class: 'card' },
            h('div', { class: 'card-head' }, h('h3', { class: 'card-title' }, 'Ataques'),
              b.status === 'active' ? h('button', { class: 'link-btn', onClick: () => ctx.actions.openEditor(null, { date: ctx.today, type: 'boss', bossId: b.id, categoryId: b.categoryId }) }, icon('plus', 14), 'Nuevo ataque') : null),
            items.length
              ? h('div', { class: 'task-list' }, items.map((it) => h('div', { class: 'attack' }, taskRow(ctx, it, { showDate: true }),
                  h('span', { class: 'attack-dmg' }, `${Math.round((Math.max(1, it.task.xp) / totalXp) * st.hpMax).toLocaleString('es-ES')} dmg`))))
              : h('p', { class: 'muted' }, 'Divide el reto en misiones. Cada misión vinculada es un ataque: su daño es proporcional a su XP.'));
        }

        const log = st.hits.length ? h('section', { class: 'card' }, h('h3', { class: 'card-title' }, 'Registro de combate'),
          h('div', { class: 'history' }, st.hits.slice().reverse().slice(0, 20).map((c) => h('div', { class: 'history-row' },
            h('span', { class: 'history-dot hit' }),
            h('div', { class: 'history-main' }, h('div', null, `⚔️ ${c.title}`), h('div', { class: 'muted small' }, fmtShort(c.day))))))) : null;

        const actions = h('div', { class: 'form-actions' },
          b.status === 'active' && st.ready ? h('button', { class: 'btn btn-boss btn-block btn-lg', onClick: () => { sheet.close(); ctx.actions.defeatBoss(b.id); } }, '⚔️ Asestar el golpe final') : null,
          b.status === 'defeated' ? h('button', { class: 'btn btn-ghost btn-block', onClick: async () => {
            if (await confirmDialog({ title: 'Revivir Boss', message: `Se retirarán los ${fmtNum(b.xp)} XP de la recompensa.`, confirmLabel: 'Revivir' })) ctx.actions.reviveBoss(b.id);
          } }, 'Revivir Boss') : null,
          h('div', { class: 'form-actions-row' },
            b.status !== 'defeated' ? h('button', { class: 'btn btn-ghost', onClick: () => openBossEditor(ctx, b) }, 'Editar') : null,
            h('button', { class: 'btn btn-ghost', onClick: async () => {
              const opts = [];
              if (b.status === 'active') opts.push({ id: 'fled', label: 'Retirarse (sin recompensa)' });
              if (b.status === 'fled' || b.status === 'escaped') opts.push({ id: 'active', label: 'Volver al combate' });
              opts.push({ id: 'delete', label: 'Eliminar Boss', danger: true });
              const c = await choose({ title: b.name, message: 'La XP de las misiones ya completadas se conserva siempre.', options: opts });
              if (!c) return;
              if (c === 'delete') {
                ctx.store.commit('Eliminar Boss', (s) => B.deleteBoss(s, b.id));
                ctx.notify('Boss eliminado', true);
                return;
              }
              ctx.store.commit('Estado del Boss', (s) => B.setBossStatus(s, b.id, c));
              ctx.notify(c === 'fled' ? 'Te has retirado del combate' : '¡De vuelta al combate!', true);
            } }, 'Opciones…')));

        const scroll = sheet.body.scrollTop;
        body.replaceChildren(h('div', { class: 'form' }, hero, b.description ? h('p', { class: 'pre muted' }, b.description) : null, attacks, log, actions));
        sheet.body.scrollTop = scroll;
      };
      paint();
      unsub = ctx.store.subscribe(paint);
    },
  });
}
