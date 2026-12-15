// Vitrina de logros por rarezas.
import { h, fmtNum, openSheet } from './dom.js';
import { card } from './components.js';
import { achievementList, RARITIES } from '../core/achievements.js';
import { fmtShort } from '../core/dates.js';

export function achievementsPanel(ctx) {
  const list = achievementList(ctx.state, ctx.today);
  const unlocked = list.filter((a) => a.unlocked);
  const filter = ctx.ui.progress.achFilter || 'all';
  const goldWon = unlocked.reduce((a, x) => a + (x.unlocked.gold || 0), 0);
  const next = list.filter((a) => !a.unlocked && !a.secret).sort((a, b) => b.pct - a.pct).slice(0, 3);

  const summary = h('section', { class: 'ach-summary' },
    h('div', { class: 'ach-ring', style: { '--p': String(unlocked.length / list.length) } },
      h('b', null, String(unlocked.length)), h('small', null, `de ${list.length}`)),
    h('div', { class: 'ach-summary-main' },
      h('div', { class: 'ach-summary-title' }, 'Vitrina de logros'),
      h('div', { class: 'muted small' }, `${fmtNum(goldWon)} Gold conseguido con logros`),
      h('div', { class: 'rarity-row' }, RARITIES.map((r) => {
        const n = unlocked.filter((a) => a.rarity === r.id).length;
        const total = list.filter((a) => a.rarity === r.id).length;
        return h('span', { class: 'rarity-pill', style: { '--rc': r.color } }, h('i'), `${n}/${total}`);
      }))));

  const nextCard = next.length ? card('Más cerca', null, h('div', { class: 'ach-next' }, next.map((a) => h('div', { class: 'ach-next-row', style: { '--rc': a.rarityInfo.color } },
    h('span', { class: 'ach-next-icon' }, a.icon),
    h('div', { class: 'ach-next-main' },
      h('div', { class: 'ach-next-top' }, h('b', null, a.name), h('span', { class: 'muted small' }, `${fmtNum(a.value)}/${fmtNum(a.target)}`)),
      h('div', { class: 'ach-next-bar' }, h('i', { style: { width: `${a.pct * 100}%` } }))))))) : null;

  const chips = h('div', { class: 'chips chips-scroll ach-filter' }, [{ id: 'all', label: 'Todos' }, { id: 'unlocked', label: 'Conseguidos' }, ...RARITIES.map((r) => ({ id: r.id, label: r.label, color: r.color }))].map((o) =>
    h('button', { class: `chip ${filter === o.id ? 'on' : ''}`, style: o.color ? { '--chip-color': o.color } : null, onClick: () => ctx.setUI('progress', { achFilter: o.id }) }, o.label)));

  const shown = list.filter((a) => filter === 'all' ? true : filter === 'unlocked' ? !!a.unlocked : a.rarity === filter);
  const grid = h('div', { class: 'ach-grid' }, shown.map((a) => {
    const hidden = a.secret && !a.unlocked;
    return h('button', { class: `ach r-${a.rarity} ${a.unlocked ? 'on' : 'off'}`, style: { '--rc': a.rarityInfo.color }, onClick: () => openAchievement(a) },
      h('div', { class: 'ach-medal' }, h('span', null, hidden ? '?' : a.icon)),
      h('div', { class: 'ach-name' }, hidden ? 'Logro secreto' : a.name),
      a.unlocked ? h('div', { class: 'ach-rarity' }, a.rarityInfo.label) : h('div', { class: 'ach-bar' }, h('i', { style: { width: `${hidden ? 0 : a.pct * 100}%` } })));
  }));
  return [summary, nextCard, chips, grid];
}

function openAchievement(a) {
  const hidden = a.secret && !a.unlocked;
  openSheet({
    title: 'Logro',
    className: 'sheet-compact',
    render(body) {
      body.append(h('div', { class: `ach-detail r-${a.rarity} ${a.unlocked ? 'on' : 'off'}`, style: { '--rc': a.rarityInfo.color } },
        h('div', { class: 'ach-medal xl' }, h('span', null, hidden ? '?' : a.icon)),
        h('div', { class: 'ach-rarity' }, a.rarityInfo.label.toUpperCase()),
        h('h2', null, hidden ? 'Logro secreto' : a.name),
        h('p', { class: 'muted' }, hidden ? 'Sigue jugando para descubrirlo.' : a.desc),
        a.unlocked
          ? h('div', { class: 'ach-detail-foot' }, `Conseguido el ${fmtShort(a.unlocked.day)} · +${a.unlocked.gold} Gold`)
          : h('div', { class: 'ach-detail-foot' }, hidden ? `Recompensa: ${a.rarityInfo.gold} Gold` : `Progreso: ${fmtNum(a.value)} / ${fmtNum(a.target)} · recompensa ${a.rarityInfo.gold} Gold`)));
    },
  });
}
