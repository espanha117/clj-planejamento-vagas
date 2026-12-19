/* =========================================================================
 * storage.js — Modelo de dados, persistência (LocalStorage) e backup (JSON).
 * ========================================================================= */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'clj-planejamento-vagas';
  const APP_ID = 'clj-planejamento-vagas';
  const SCHEMA_VERSION = 1;
  const toInt = global.Calc ? global.Calc.toNonNegInt : (v => Math.max(0, parseInt(v, 10) || 0));
  const toWeight = global.Calc ? global.Calc.toWeight : (v => Math.max(0, parseFloat(v) || 0));

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function nowIso() { return new Date().toISOString(); }

  function emptyState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      parishes: [],
      courses: [],
      selectedCourseId: null,
      meta: { lastSavedAt: null, lastBackupAt: null, seedsApplied: [] }
    };
  }

  /* ---------- Estrutura da montagem do curso ---------- */

  /**
   * Grupos distribuídos por paróquia (como na planilha "Montagem").
   * "cursistas" fica em scenario.allocations; os demais em scenario.groups[key].
   * m/f: rótulos das colunas masculina e feminina.
   */
  const GROUPS = [
    { key: 'cursistas', label: 'Cursistas', short: 'Cursistas', area: 'interna', m: 'Meninos', f: 'Meninas' },
    { key: 'tiosNovos', label: 'Tios novos', short: 'Tios novos', area: 'interna', m: 'Homens', f: 'Mulheres' },
    { key: 'monitoresInterna', label: 'Monitores da interna', short: 'Mon. interna', area: 'interna', m: 'Meninos', f: 'Meninas' },
    { key: 'tiosExterna', label: 'Tios da externa', short: 'Tios externa', area: 'externa', m: 'Homens', f: 'Mulheres' },
    { key: 'monitoresExterna', label: 'Monitores da externa', short: 'Mon. externa', area: 'externa', m: 'Meninos', f: 'Meninas' }
  ];
  const EXTRA_GROUP_KEYS = GROUPS.slice(1).map(g => g.key);

  /** Funções da organização (não são por paróquia). Valores iniciais iguais aos da montagem do 111º CLJ. */
  const DEFAULT_ORGANIZATION = [
    ['Coordenadores', 'interna', 1, 1],
    ['Tios Bem-Estar', 'interna', 2, 2],
    ['Liturgia', 'interna', 3, 3],
    ['Folclore', 'interna', 3, 3],
    ['Diretores Espirituais', 'interna', 2, 0],
    ['Outros(as)', 'interna', 0, 0],
    ['Coordenação Externa', 'externa', 1, 1],
    ['Tios Coord. Externa', 'externa', 2, 2]
  ];

  function defaultOrganization() {
    return DEFAULT_ORGANIZATION.map(([name, area, m, f]) => ({ id: uid('org'), name, area, boys: m, girls: f }));
  }

  /** Cargos da equipe do curso (cargo e nome, tudo opcional). */
  const TEAM_TEMPLATE = [
    ['Direção espiritual', ['Bispo Diocesano', 'Diretor Espiritual', 'Diretor Espiritual Auxiliar', 'Diretor Espiritual Auxiliar']],
    ['Interna', ['Coordenador(a) do Curso', 'Monitor(a)-Base', 'Casal Bem-Estar', 'Casal Sombra']],
    ['Externa', ['Coordenador(a) Espiritual', 'Monitor(a)-Base Espiritual', 'Casal Coordenador da Cozinha', 'Casal Auxiliar da Cozinha']],
    ['Liturgia', ['Coordenador(a) da Liturgia', 'Liturgia']],
    ['Folclore', ['Coordenador(a) do Folclore', 'Folclore']],
    ['Palestrantes monitores', []],
    ['Convidados externos ao curso', ['Jesus', 'Palestrante Convidado(a)']]
  ];
  const COORDINATOR_ROLE = 'Coordenador(a) do Curso';

  function defaultTeam() {
    const out = [];
    TEAM_TEMPLATE.forEach(([section, roles]) => roles.forEach(role => out.push({ id: uid('eq'), section, role, name: '' })));
    return out;
  }

  /* ---------- Fábricas ---------- */

  function newParish(data) {
    return {
      id: uid('par'),
      name: String(data.name || '').trim(),
      city: String(data.city || '').trim(),
      diocese: String(data.diocese || '').trim(),
      notes: String(data.notes || '').trim(),
      active: data.active !== false,
      demo: !!data.demo,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
  }

  function newScenario(data) {
    return {
      id: uid('cen'),
      name: String(data.name || 'Cenário principal').trim(),
      goal: toInt(data.goal),
      boys: toInt(data.boys),
      girls: toInt(data.girls),
      notes: String(data.notes || '').trim(),
      allocations: {},
      groups: Object.fromEntries(EXTRA_GROUP_KEYS.map(k => [k, {}])),
      organization: data.organization || defaultOrganization(),
      weights: {},
      createdAt: nowIso()
    };
  }

  function newCourse(data) {
    const scenario = newScenario({ name: 'Cenário principal', goal: data.goal, boys: data.boys, girls: data.girls });
    return {
      id: uid('cur'),
      name: String(data.name || '').trim(),
      edition: String(data.edition || '').trim(),
      date: String(data.date || ''),
      goal: toInt(data.goal),
      boys: toInt(data.boys),
      girls: toInt(data.girls),
      notes: String(data.notes || '').trim(),
      participantIds: Array.isArray(data.participantIds) ? data.participantIds.slice() : [],
      team: [],
      scenarios: [scenario],
      activeScenarioId: scenario.id,
      demo: !!data.demo,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
  }

  /* ---------- Validação / normalização ---------- */

  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));

  /**
   * Valida e normaliza um estado. Nunca lança exceção: retorna {ok, errors, warnings, state}.
   * Erros impedem o uso; avisos indicam correções automáticas aplicadas.
   */
  function validate(raw) {
    const errors = [];
    const warnings = [];

    if (!isObj(raw)) return { ok: false, errors: ['O conteúdo não é um objeto JSON válido.'], warnings, state: null };

    // Aceita o formato de backup ({app, data}) ou o estado puro.
    let data = raw;
    if (raw.app !== undefined || raw.data !== undefined) {
      if (raw.app !== APP_ID) errors.push('O arquivo não foi gerado por este sistema.');
      data = raw.data;
    }
    if (!isObj(data)) return { ok: false, errors: errors.concat('Estrutura de dados ausente.'), warnings, state: null };
    if (!Array.isArray(data.parishes)) errors.push('Lista de paróquias ausente ou inválida.');
    if (!Array.isArray(data.courses)) errors.push('Lista de cursos ausente ou inválida.');
    if (typeof data.schemaVersion === 'number' && data.schemaVersion > SCHEMA_VERSION) {
      errors.push('O arquivo foi gerado por uma versão mais nova do sistema.');
    }
    if (errors.length) return { ok: false, errors, warnings, state: null };

    const state = emptyState();
    const parishIds = new Set();

    data.parishes.forEach((p, i) => {
      if (!isObj(p) || !str(p.id) || !str(p.name).trim()) {
        errors.push(`Paróquia na posição ${i + 1} sem identificador ou nome.`);
        return;
      }
      if (parishIds.has(p.id)) { errors.push(`Paróquia duplicada: "${p.name}".`); return; }
      parishIds.add(p.id);
      state.parishes.push({
        id: str(p.id),
        name: str(p.name).trim(),
        city: str(p.city).trim(),
        diocese: str(p.diocese).trim(),
        notes: str(p.notes).trim(),
        active: p.active !== false,
        demo: !!p.demo,
        createdAt: str(p.createdAt) || nowIso(),
        updatedAt: str(p.updatedAt) || nowIso()
      });
    });

    const courseIds = new Set();
    data.courses.forEach((c, i) => {
      if (!isObj(c) || !str(c.id) || !str(c.name).trim()) {
        errors.push(`Curso na posição ${i + 1} sem identificador ou nome.`);
        return;
      }
      if (courseIds.has(c.id)) { errors.push(`Curso duplicado: "${c.name}".`); return; }
      courseIds.add(c.id);
      if (!Array.isArray(c.scenarios) || c.scenarios.length === 0) {
        errors.push(`O curso "${c.name}" não possui cenários.`);
        return;
      }

      const scenarioIds = new Set();
      const scenarios = [];
      c.scenarios.forEach((s, j) => {
        if (!isObj(s) || !str(s.id)) { errors.push(`Cenário ${j + 1} do curso "${c.name}" é inválido.`); return; }
        if (scenarioIds.has(s.id)) { errors.push(`Cenário duplicado no curso "${c.name}".`); return; }
        scenarioIds.add(s.id);

        /** Lê um mapa {paróquia: {boys, girls}} validando as quantidades. */
        const readPairs = (src, label) => {
          const out = {};
          if (!isObj(src)) return out;
          Object.keys(src).forEach(pid => {
            const a = src[pid];
            if (!parishIds.has(pid)) { warnings.push(`Quantidades de uma paróquia inexistente foram ignoradas (curso "${c.name}").`); return; }
            if (!isObj(a)) return;
            const b = Number(a.boys), g = Number(a.girls);
            if ([b, g].some(n => !Number.isInteger(n) || n < 0)) {
              errors.push(`Quantidade inválida (${label}) no cenário "${str(s.name)}" do curso "${c.name}".`);
              return;
            }
            if (b + g > 0) out[pid] = { boys: b, girls: g };
          });
          return out;
        };
        const allocations = readPairs(s.allocations, 'cursistas');
        const groups = {};
        EXTRA_GROUP_KEYS.forEach(k => { groups[k] = readPairs(isObj(s.groups) ? s.groups[k] : null, k); });

        // Organização: cursos antigos recebem as funções padrão zeradas (nada é inventado).
        let organization;
        if (Array.isArray(s.organization)) {
          organization = s.organization.filter(isObj).map(o => ({
            id: str(o.id) || uid('org'),
            name: str(o.name).trim() || 'Função',
            area: o.area === 'externa' ? 'externa' : 'interna',
            boys: toInt(o.boys),
            girls: toInt(o.girls)
          }));
        } else {
          organization = defaultOrganization().map(o => Object.assign(o, { boys: 0, girls: 0 }));
        }

        const weights = {};
        if (isObj(s.weights)) {
          Object.keys(s.weights).forEach(pid => { if (parishIds.has(pid)) weights[pid] = toWeight(s.weights[pid]); });
        }
        scenarios.push({
          id: str(s.id),
          name: str(s.name).trim() || `Cenário ${j + 1}`,
          goal: toInt(s.goal),
          boys: toInt(s.boys),
          girls: toInt(s.girls),
          notes: str(s.notes).trim(),
          allocations,
          groups,
          organization,
          weights,
          createdAt: str(s.createdAt) || nowIso()
        });
      });
      if (scenarios.length === 0) return;

      // Paróquias selecionadas para o curso. Versões antigas guardavam as "excluídas":
      // nesse caso, participam as ativas não excluídas e as que já têm quantidades.
      let participants;
      if (Array.isArray(c.participantIds)) {
        participants = c.participantIds.filter(id => parishIds.has(id));
      } else {
        const excluded = new Set(Array.isArray(c.excludedParishIds) ? c.excludedParishIds : []);
        participants = state.parishes.filter(p => p.active && !excluded.has(p.id)).map(p => p.id);
      }
      scenarios.forEach(s => [s.allocations].concat(EXTRA_GROUP_KEYS.map(k => s.groups[k]))
        .forEach(map => Object.keys(map).forEach(pid => { if (!participants.includes(pid)) participants.push(pid); })));

      const team = Array.isArray(c.team) ? c.team.filter(isObj).map(t => ({
        id: str(t.id) || uid('eq'),
        section: str(t.section).trim(),
        role: str(t.role).trim(),
        name: str(t.name).trim()
      })) : [];

      state.courses.push({
        id: str(c.id),
        name: str(c.name).trim(),
        edition: str(c.edition).trim(),
        date: str(c.date),
        goal: toInt(c.goal),
        boys: toInt(c.boys),
        girls: toInt(c.girls),
        notes: str(c.notes).trim(),
        participantIds: Array.from(new Set(participants)),
        team,
        scenarios,
        activeScenarioId: scenarios.some(s => s.id === c.activeScenarioId) ? c.activeScenarioId : scenarios[0].id,
        demo: !!c.demo,
        createdAt: str(c.createdAt) || nowIso(),
        updatedAt: str(c.updatedAt) || nowIso()
      });
    });

    state.selectedCourseId = state.courses.some(c => c.id === data.selectedCourseId)
      ? data.selectedCourseId
      : (state.courses[0] ? state.courses[0].id : null);
    if (isObj(data.meta)) {
      state.meta.lastSavedAt = str(data.meta.lastSavedAt) || null;
      state.meta.lastBackupAt = str(data.meta.lastBackupAt) || null;
      if (Array.isArray(data.meta.seedsApplied)) state.meta.seedsApplied = data.meta.seedsApplied.map(str);
    }

    return { ok: errors.length === 0, errors, warnings: Array.from(new Set(warnings)), state: errors.length ? null : state };
  }

  /* ---------- LocalStorage ---------- */

  function load() {
    let raw;
    try {
      raw = global.localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return { state: emptyState(), error: 'O navegador bloqueou o armazenamento local. Os dados não serão salvos automaticamente; use o backup em JSON.' };
    }
    if (!raw) return { state: emptyState(), error: null };
    try {
      const result = validate(JSON.parse(raw));
      if (result.ok) return { state: result.state, error: null };
      // Preserva a cópia corrompida para eventual recuperação manual.
      try { global.localStorage.setItem(STORAGE_KEY + '-corrompido-' + Date.now(), raw); } catch (e) { /* ignora */ }
      return { state: emptyState(), error: 'Os dados salvos estavam inconsistentes e não puderam ser carregados. Uma cópia foi preservada. Restaure um backup em Configurações.' };
    } catch (e) {
      return { state: emptyState(), error: 'Não foi possível ler os dados salvos. Restaure um backup em Configurações.' };
    }
  }

  function save(state) {
    try {
      state.meta.lastSavedAt = nowIso();
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return null;
    } catch (e) {
      return 'Não foi possível salvar no navegador (armazenamento cheio ou bloqueado). Faça um backup em JSON.';
    }
  }

  /* ---------- Backup ---------- */

  function buildBackup(state) {
    return {
      app: APP_ID,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: nowIso(),
      data: state
    };
  }

  // "Storage" já é um nome nativo do navegador, por isso o módulo se chama "Store".
  global.Store = {
    STORAGE_KEY, SCHEMA_VERSION,
    uid, nowIso, emptyState,
    newParish, newCourse, newScenario,
    GROUPS, EXTRA_GROUP_KEYS, TEAM_TEMPLATE, COORDINATOR_ROLE, defaultOrganization, defaultTeam,
    validate, load, save, buildBackup
  };
})(window);
