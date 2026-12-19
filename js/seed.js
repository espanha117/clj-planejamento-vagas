/* =========================================================================
 * seed.js — Cadastro inicial das paróquias reais (aplicado uma única vez).
 *
 * Ao abrir o sistema, as paróquias abaixo são adicionadas aos dados do
 * navegador, sem apagar nem substituir nada. Paróquias que já existam
 * (mesmo nome e cidade) não são duplicadas. Depois de aplicado, o cadastro
 * não é repetido, então paróquias excluídas pelo usuário não voltam.
 * ========================================================================= */
(function (global) {
  'use strict';

  const SEED_ID = 'paroquias-2026-12';

  // [cidade, nome da paróquia]
  const PARISHES = [
    ['Frederico Westphalen', 'Paróquia Santo Antônio'],
    ['Castelinho', 'Paróquia Santo Antônio (SA-C)'],
    ['Ametista do Sul', 'Paróquia São Gabriel'],
    ['Planalto', 'Paróquia Nossa Senhora das Graças'],
    ['Alpestre', 'Paróquia São Francisco de Assis'],
    ['Nonoai', 'Paróquia Nossa Senhora da Luz'],
    ['Trindade do Sul', 'Paróquia Nossa Senhora Aparecida'],
    ['Três Palmeiras', 'Paróquia Imaculado Coração de Maria'],
    ['Constantina', 'Paróquia São José'],
    ['Seberi', 'Paróquia Nossa Senhora da Paz'],
    ['Pinhal', 'Paróquia Nossa Senhora da Imaculada Conceição'],
    ['Vista Alegre', 'Paróquia Sagrado Coração de Jesus'],
    ['Taquaruçu do Sul', 'Paróquia São Roque'],
    ['Palmitinho', 'Paróquia Santa Teresinha'],
    ['Pinheirinho do Vale', 'Paróquia Cristo Rei'],
    ['Novo Barreiro', 'Paróquia São João Batista'],
    ['Palmeira das Missões', 'Paróquia Santo Antônio (SA-P)']
  ];

  const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  /** Aplica o cadastro inicial ao estado. Retorna quantas paróquias foram adicionadas. */
  function apply(state) {
    const applied = state.meta.seedsApplied || [];
    if (applied.includes(SEED_ID)) return 0;
    let added = 0;
    PARISHES.forEach(([city, name]) => {
      const exists = state.parishes.some(p => norm(p.name) === norm(name) && norm(p.city) === norm(city));
      if (!exists) { state.parishes.push(global.Store.newParish({ name, city })); added++; }
    });
    state.meta.seedsApplied = applied.concat(SEED_ID);
    return added;
  }

  global.Seed = { apply };
})(window);
