/* =========================================================================
 * calc.js — Lógica de cálculo pura (sem acesso à interface ou ao armazenamento).
 * Pode ser testada isoladamente no Node.js.
 * ========================================================================= */
(function (global) {
  'use strict';

  const EPS = 1e-9;

  /** Converte qualquer valor em inteiro não negativo (vagas). Valores inválidos viram 0. */
  function toNonNegInt(value) {
    if (typeof value === 'number') {
      return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    }
    const digits = String(value == null ? '' : value).replace(/\D/g, '');
    if (!digits) return 0;
    const n = parseInt(digits, 10);
    return Number.isFinite(n) ? n : 0;
  }

  /** Converte um peso em número não negativo (aceita decimais com vírgula ou ponto). */
  function toWeight(value) {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : 0;
    const n = parseFloat(String(value == null ? '' : value).replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  /**
   * Método do maior resto (Hamilton).
   * Distribui `total` unidades inteiras entre `items` ({id, weight}) proporcionalmente ao peso.
   * A soma do resultado é SEMPRE igual a `total` (quando existe ao menos um peso > 0).
   *
   * Desempate dos restos (frações iguais): menor `priority(id)` primeiro e, depois,
   * a ordem original da lista. Isso torna o resultado determinístico.
   */
  function largestRemainder(total, items, priority) {
    total = toNonNegInt(total);
    const result = {};
    items.forEach(it => { result[it.id] = 0; });

    const valid = items.filter(it => it.weight > 0);
    if (total === 0) return result;
    const sumW = valid.reduce((s, it) => s + it.weight, 0);
    if (valid.length === 0 || sumW <= 0) {
      throw new Error('Nenhuma paróquia possui peso maior que zero.');
    }

    const prio = typeof priority === 'function' ? priority : () => 0;
    let assigned = 0;
    const parts = valid.map((it, index) => {
      const quota = (total * it.weight) / sumW;
      const floor = Math.floor(quota + EPS);
      assigned += floor;
      return { id: it.id, floor, frac: quota - floor, index };
    });

    let remainder = total - assigned;
    parts.sort((a, b) => {
      if (Math.abs(b.frac - a.frac) > EPS) return b.frac - a.frac;
      const pa = prio(a.id), pb = prio(b.id);
      if (pa !== pb) return pa - pb;
      return a.index - b.index;
    });

    parts.forEach(p => { result[p.id] = p.floor; });
    // O resto é sempre menor que a quantidade de paróquias; o laço é apenas uma garantia.
    let i = 0;
    while (remainder > 0) {
      result[parts[i % parts.length].id] += 1;
      remainder--;
      i++;
    }
    return result;
  }

  /**
   * Calcula uma distribuição automática para meninos e meninas.
   * @param {Object} opts
   *   method: 'equal' | 'proportional'
   *   parishIds: ids na ordem de exibição
   *   weights: {id: peso} (usado no método proporcional)
   *   boys, girls: quantidade de vagas a distribuir
   * @returns {Object} {id: {boys, girls}}
   */
  function autoDistribute(opts) {
    const ids = opts.parishIds || [];
    if (ids.length === 0) throw new Error('Não há paróquias participantes para distribuir.');
    const items = ids.map(id => ({
      id,
      weight: opts.method === 'proportional' ? toWeight((opts.weights || {})[id]) : 1
    }));

    const boys = largestRemainder(opts.boys, items);
    // No desempate das meninas, priorizamos quem recebeu menos meninos,
    // para equilibrar o total de cada paróquia.
    const girls = largestRemainder(opts.girls, items, id => boys[id]);

    const out = {};
    ids.forEach(id => { out[id] = { boys: boys[id] || 0, girls: girls[id] || 0 }; });
    return out;
  }

  /**
   * Resume uma distribuição.
   * @param {Array} rows   [{id, boys, girls}]
   * @param {Object} target {goal, boys, girls}
   */
  function summarize(rows, target) {
    const t = {
      goal: toNonNegInt(target.goal),
      boys: toNonNegInt(target.boys),
      girls: toNonNegInt(target.girls)
    };
    let boys = 0, girls = 0;
    const empty = [];
    rows.forEach(r => {
      const b = toNonNegInt(r.boys), g = toNonNegInt(r.girls);
      boys += b; girls += g;
      if (b + g === 0) empty.push(r.id);
    });
    const total = boys + girls;
    const status = (value, goal) => (value === goal ? 'ok' : value > goal ? 'over' : 'under');
    return {
      target: t,
      boys, girls, total,
      remainingBoys: t.boys - boys,
      remainingGirls: t.girls - girls,
      remaining: t.goal - total,
      statusBoys: status(boys, t.boys),
      statusGirls: status(girls, t.girls),
      statusTotal: status(total, t.goal),
      progress: t.goal > 0 ? total / t.goal : 0,
      emptyIds: empty
    };
  }

  /**
   * Compara cenários.
   * @param {Array} scenarios [{id, name, rows: {parishId: {boys, girls}}}]
   * @param {Array} parishIds ids a exibir (união das paróquias)
   * @param {String} baseId cenário de referência
   */
  function compareScenarios(scenarios, parishIds, baseId) {
    const base = scenarios.find(s => s.id === baseId) || scenarios[0];
    const get = (s, pid) => {
      const a = s.rows[pid] || {};
      const b = toNonNegInt(a.boys), g = toNonNegInt(a.girls);
      return { boys: b, girls: g, total: b + g };
    };
    const perParish = parishIds.map(pid => {
      const values = {};
      scenarios.forEach(s => { values[s.id] = get(s, pid); });
      const diffs = {};
      scenarios.forEach(s => {
        if (s.id === base.id) return;
        diffs[s.id] = {
          boys: values[s.id].boys - values[base.id].boys,
          girls: values[s.id].girls - values[base.id].girls,
          total: values[s.id].total - values[base.id].total
        };
      });
      return { parishId: pid, values, diffs };
    });

    const totals = {};
    scenarios.forEach(s => {
      totals[s.id] = perParish.reduce((acc, p) => ({
        boys: acc.boys + p.values[s.id].boys,
        girls: acc.girls + p.values[s.id].girls,
        total: acc.total + p.values[s.id].total
      }), { boys: 0, girls: 0, total: 0 });
    });

    const changes = {};
    scenarios.forEach(s => {
      if (s.id === base.id) return;
      changes[s.id] = {
        gained: perParish.filter(p => p.diffs[s.id].total > 0).map(p => ({ parishId: p.parishId, diff: p.diffs[s.id].total })),
        lost: perParish.filter(p => p.diffs[s.id].total < 0).map(p => ({ parishId: p.parishId, diff: p.diffs[s.id].total })),
        totalDiff: {
          boys: totals[s.id].boys - totals[base.id].boys,
          girls: totals[s.id].girls - totals[base.id].girls,
          total: totals[s.id].total - totals[base.id].total
        }
      };
    });

    return { baseId: base.id, perParish, totals, changes };
  }

  const Calc = { toNonNegInt, toWeight, largestRemainder, autoDistribute, summarize, compareScenarios };

  if (typeof module !== 'undefined' && module.exports) module.exports = Calc;
  else global.Calc = Calc;
})(typeof window !== 'undefined' ? window : globalThis);
