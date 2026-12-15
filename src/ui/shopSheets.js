// Tienda de recompensas con Gold.
import { h, icon, fmtNum, openSheet, field, confirmDialog, haptic, choose } from './dom.js';
import * as S from '../core/shop.js';
import * as E from '../core/engine.js';
import { fmtShort } from '../core/dates.js';

export function openShop(ctx) {
  let unsub;
  let tab = 'shop';
  openSheet({
    title: 'Tienda',
    className: 'sheet-tall sheet-shop',
    onClose: () => unsub && unsub(),
    render(body, sheet) {
      const paint = () => {
        const state = ctx.store.get();
        const p = E.playerSummary(state);
        const rewards = state.rewards.filter((r) => !r.archived);
        const pendingUse = state.purchases.filter((x) => !x.used);
        const head = h('div', { class: 'shop-head' },
          h('div', { class: 'shop-coin' }, icon('coin', 30)),
          h('div', null,
            h('div', { class: 'shop-gold' }, fmtNum(p.gold), h('small', null, ' Gold')),
            h('div', { class: 'muted small' }, `Ganado ${fmtNum(p.goldTotal + p.goldBonus)} · gastado ${fmtNum(p.goldSpent)}`)),
          h('div', { class: 'shop-rate muted small' }, `1 Gold cada ${state.settings.progression.xpPerGold} XP`));
        const seg = h('div', { class: 'segmented segmented-sm' },
          [['shop', 'Recompensas'], ['bag', `Conseguidas${pendingUse.length ? ` · ${pendingUse.length}` : ''}`]].map(([id, label]) =>
            h('button', { class: tab === id ? 'on' : '', onClick: () => { tab = id; haptic(); paint(); } }, label)));
        let content;
        if (tab === 'shop') {
          const names = new Set(state.rewards.map((r) => r.name));
          const ideas = S.REWARD_PRESETS.filter((pr) => !names.has(pr.name));
          content = h('div', { class: 'form' },
            rewards.length
              ? h('div', { class: 'reward-grid' }, rewards.map((r) => rewardCard(ctx, r, state)),
                  h('button', { class: 'reward-card reward-new', onClick: () => openRewardEditor(ctx, null) }, icon('plus', 26), h('span', null, 'Nueva recompensa')))
              : h('p', { class: 'muted' }, 'Define premios reales que te apetezcan y cómpralos con el Gold que ganas al completar misiones. Empieza con alguna idea o crea la tuya.'),
            ideas.length ? h('div', { class: 'section-label' }, h('span', null, 'Ideas')) : null,
            ideas.length ? h('div', { class: 'preset-list' }, ideas.map((pr) => h('button', { class: 'preset', onClick: () => { ctx.store.commit('Añadir recompensa', (s) => S.addReward(s, pr)); haptic('success'); } },
              h('span', { class: 'preset-icon' }, pr.icon), h('span', { class: 'preset-name' }, pr.name), h('span', { class: 'preset-cost' }, icon('coin', 13), fmtNum(pr.cost)), icon('plus', 16)))) : null,
            !rewards.length ? h('button', { class: 'btn btn-primary btn-block', onClick: () => openRewardEditor(ctx, null) }, icon('plus', 18), 'Crear la mía') : null);
        } else {
          const list = state.purchases.slice().reverse();
          content = list.length ? h('div', { class: 'bag' }, list.map((x) => h('div', { class: `bag-row ${x.used ? 'used' : ''}` },
            h('span', { class: 'bag-icon' }, x.icon),
            h('div', { class: 'bag-main' }, h('b', null, x.name), h('span', { class: 'muted small' }, `${fmtShort(x.day)} · ${fmtNum(x.cost)} Gold${x.used ? ' · disfrutada' : ''}`)),
            h('button', { class: `btn btn-sm ${x.used ? 'btn-ghost' : 'btn-primary'}`, onClick: () => { ctx.store.commit('Usar recompensa', (s) => S.toggleUsed(s, x.id)); haptic(x.used ? 'light' : 'success'); } }, x.used ? 'Pendiente' : 'Disfrutar'))))
            : h('p', { class: 'muted center' }, 'Aún no has comprado ninguna recompensa.');
        }
        const scroll = sheet.body.scrollTop;
        body.replaceChildren(h('div', { class: 'form' }, head, seg, content, h('p', { class: 'hint center' }, 'Las compras se pueden deshacer desde el aviso. Tu Gold nunca baja por no completar misiones.')));
        sheet.body.scrollTop = scroll;
      };
      paint();
      unsub = ctx.store.subscribe(paint);
    },
  });
}

function rewardCard(ctx, r, state) {
  const check = S.canBuy(state, r);
  const n = S.timesBought(state, r.id);
  const gold = E.playerSummary(state).gold;
  const btn = h('button', { class: `btn btn-sm btn-block ${check.ok ? 'btn-gold' : 'btn-ghost'}`, disabled: check.ok ? null : true, onClick: async (e) => {
    e.stopPropagation();
    if (r.cost >= 200 && !(await confirmDialog({ title: `${r.icon} ${r.name}`, message: `¿Gastar ${fmtNum(r.cost)} Gold?`, confirmLabel: 'Comprar' }))) return;
    ctx.actions.buyReward(r.id, btn);
  } }, check.ok ? 'Comprar' : check.reason);
  return h('div', { class: `reward-card ${check.ok ? 'can' : ''}` },
    h('button', { class: 'reward-edit', 'aria-label': `Editar ${r.name}`, onClick: () => openRewardEditor(ctx, r) }, icon('more', 16)),
    h('div', { class: 'reward-icon' }, r.icon),
    h('div', { class: 'reward-name' }, r.name),
    h('div', { class: 'reward-cost' }, icon('coin', 14), fmtNum(r.cost)),
    !check.ok && check.missing ? h('div', { class: 'reward-progress' }, h('i', { style: { width: `${Math.max(0, Math.min(1, gold / r.cost)) * 100}%` } })) : null,
    n ? h('div', { class: 'muted small' }, r.repeatable ? `×${n}` : 'Conseguida') : null,
    btn);
}

export function openRewardEditor(ctx, reward) {
  const isNew = !reward;
  const d = reward ? { ...reward } : { name: '', icon: '🎁', cost: 50, repeatable: true, description: '' };
  openSheet({
    title: isNew ? 'Nueva recompensa' : 'Editar recompensa',
    render(body, sheet) {
      const err = h('div', { class: 'form-errors', role: 'alert' });
      const icons = h('div', { class: 'emoji-grid' }, S.REWARD_ICONS.map((e) => h('button', { type: 'button', class: `emoji ${e === d.icon ? 'on' : ''}`, onClick: (ev) => {
        d.icon = e; icons.querySelectorAll('.emoji').forEach((x) => x.classList.remove('on')); ev.currentTarget.classList.add('on'); haptic();
      } }, e)));
      body.append(h('div', { class: 'form' }, err,
        h('input', { class: 'input input-lg', value: d.name, maxlength: '80', placeholder: '¿Con qué te premias?', onInput: (e) => (d.name = e.target.value) }),
        field('Icono', icons),
        field('Precio (Gold)', h('input', { class: 'input input-num', type: 'number', inputmode: 'numeric', min: '1', step: '1', value: String(d.cost), onInput: (e) => (d.cost = Number(e.target.value)) }), 'Referencia: una misión normal da 50 XP = 5 Gold.'),
        h('label', { class: 'switch-label switch-row' }, h('span', null, 'Se puede comprar varias veces'), h('input', { type: 'checkbox', class: 'switch', checked: d.repeatable, onChange: (e) => (d.repeatable = e.target.checked) })),
        h('div', { class: 'form-actions' },
          h('button', { class: 'btn btn-primary btn-block btn-lg', onClick: save }, isNew ? 'Añadir a la tienda' : 'Guardar'),
          !isNew && h('button', { class: 'btn btn-ghost btn-danger-text btn-block', onClick: async () => {
            const ok = await choose({ title: 'Eliminar recompensa', message: 'Las compras que ya hiciste se conservan.', options: [{ id: 'ok', label: 'Eliminar', danger: true }] });
            if (!ok) return;
            ctx.store.commit('Eliminar recompensa', (s) => S.deleteReward(s, reward.id));
            sheet.close(); ctx.notify('Recompensa eliminada', true);
          } }, icon('trash', 16), 'Eliminar'))));
      function save() {
        try {
          if (isNew) ctx.store.commit('Añadir recompensa', (s) => S.addReward(s, d));
          else ctx.store.commit('Editar recompensa', (s) => S.updateReward(s, reward.id, d));
        } catch (e) { err.replaceChildren(...(e.errors || [e.message]).map((x) => h('div', null, x))); err.classList.add('show'); haptic('error'); return; }
        haptic('success');
        sheet.close();
        ctx.notify(isNew ? 'Recompensa añadida a la tienda' : 'Recompensa guardada', true);
      }
    },
  });
}
