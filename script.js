/* =========================================================================
 * script.js — Aplicação: estado, navegação e telas.
 * Depende de: js/calc.js (cálculos), js/storage.js (dados), js/ui.js
 * (componentes) e js/export.js (PDF/Excel).
 * ========================================================================= */
(function () {
  'use strict';

  const { icon, esc, num, signed, pct } = UI;
  const MAX_VAGAS = 9999;

  /* =======================================================================
   * Estado e persistência
   * ===================================================================== */
  let state;
  const ui = {
    ovOpen: new Set(),
    route: 'dashboard',
    parishSearch: '',
    parishFilter: 'todas',
    distSearch: '',
    distTab: 'cursistas',
    compareIds: [],
    compareBaseId: null,
    reportCourseId: null,
    reportScenarioId: null
  };

  let storageError = false;

  /** Salva o estado no navegador e agenda a gravação no arquivo de dados. Chamado após qualquer alteração. */
  function persist() {
    const err = Store.save(state);
    storageError = !!err;
    if (err) UI.toast(err, 'error');
    FileSync.schedule(fileSnapshot);
    updateSaveStatus();
  }

  /** Conteúdo gravado no arquivo de dados (mesmo formato do backup). */
  function fileSnapshot() {
    return { json: JSON.stringify(Store.buildBackup(state), null, 2), savedAt: state.meta.lastSavedAt };
  }

  function updateSaveStatus() {
    const el = document.getElementById('save-status');
    if (!el) return;
    const name = esc(FileSync.fileName || '');
    if (FileSync.status === 'connected') {
      el.innerHTML = `${icon('check')}<span>Salvo no navegador e em <strong>${name}</strong></span>`;
      el.className = 'save-status';
    } else if (FileSync.status === 'needs-permission' || FileSync.status === 'error') {
      el.innerHTML = `${icon('alert')}<span>Arquivo <strong>${name}</strong> desconectado. Salvo só no navegador.</span>`;
      el.className = 'save-status is-warning';
    } else if (storageError) {
      el.innerHTML = `${icon('alert')}<span>Erro ao salvar</span>`;
      el.className = 'save-status is-error';
    } else {
      el.innerHTML = `${icon('check')}<span>Salvo só neste navegador</span>`;
      el.className = 'save-status';
    }
  }

  /** Salva e redesenha a tela atual. */
  function commit(message, type) {
    persist();
    render();
    if (message) UI.toast(message, type);
  }

  /* =======================================================================
   * Consultas
   * ===================================================================== */
  const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
  const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;

  function getParish(id) { return state.parishes.find(p => p.id === id) || null; }
  function getCourse(id) {
    const cid = id === undefined ? state.selectedCourseId : id;
    return state.courses.find(c => c.id === cid) || null;
  }
  function getScenario(course, id) {
    if (!course) return null;
    const sid = id === undefined ? course.activeScenarioId : id;
    return course.scenarios.find(s => s.id === sid) || course.scenarios[0];
  }
  /* ---------- Grupos da montagem ---------- */
  // cursistas, tios novos, monitores interna, tios externa, monitores externa
  const GROUPS = Store.GROUPS;
  const getGroup = key => GROUPS.find(g => g.key === key) || GROUPS[0];

  /** Mapa {paróquia: {boys, girls}} de um grupo. Cursistas ficam em scenario.allocations. */
  function groupMap(scenario, key) {
    if (!key || key === 'cursistas') return scenario.allocations;
    scenario.groups = scenario.groups || {};
    return scenario.groups[key] || (scenario.groups[key] = {});
  }
  function allMaps(scenario) { return GROUPS.map(g => groupMap(scenario, g.key)); }

  function allocOf(scenario, pid, key) {
    const a = groupMap(scenario, key)[pid];
    return a ? { boys: a.boys, girls: a.girls } : { boys: 0, girls: 0 };
  }
  function setAlloc(scenario, pid, field, value, key) {
    const map = groupMap(scenario, key);
    const a = allocOf(scenario, pid, key);
    a[field] = Math.min(MAX_VAGAS, Calc.toNonNegInt(value));
    if (a.boys + a.girls === 0) delete map[pid];
    else map[pid] = a;
  }
  /** Remove a paróquia de todos os grupos de um cenário. */
  function clearParish(scenario, pid) { allMaps(scenario).forEach(m => { delete m[pid]; }); }
  function hasAnyValue(scenario, pid) { return allMaps(scenario).some(m => m[pid] && m[pid].boys + m[pid].girls > 0); }

  /** Paróquias selecionadas para o curso e ativas, em ordem alfabética. */
  function participants(course) {
    return course.participantIds.map(getParish).filter(p => p && p.active).sort(byName);
  }

  /**
   * Linhas da tabela de um grupo: as paróquias selecionadas para o curso e,
   * para preservar o histórico, as que já têm quantidades mesmo fora da seleção.
   */
  function distributionRows(course, scenario, key) {
    const selected = new Set(course.participantIds);
    const rows = [];
    state.parishes.forEach(p => {
      const a = allocOf(scenario, p.id, key);
      const isSelected = selected.has(p.id);
      if (isSelected || a.boys + a.girls > 0) {
        rows.push({
          id: p.id, parish: p, name: p.name, city: p.city,
          boys: a.boys, girls: a.girls, total: a.boys + a.girls,
          participates: isSelected && p.active, inactive: !p.active, excluded: !isSelected,
          flag: !p.active ? 'inativa' : !isSelected ? 'fora do curso' : ''
        });
      }
    });
    return rows.sort(byName);
  }

  /** Resumo das vagas de cursistas (meta x distribuído). */
  function summaryOf(course, scenario) {
    return Calc.summarize(distributionRows(course, scenario), scenario);
  }

  /**
   * Montagem geral, como na planilha: totais por grupo, organização,
   * equipe interna, equipe externa e total do CLJ.
   */
  function montagemOf(course, scenario) {
    const add = (a, b) => ({ boys: a.boys + b.boys, girls: a.girls + b.girls, total: a.total + b.total });
    const zero = { boys: 0, girls: 0, total: 0 };
    const groups = GROUPS.map(g => {
      const t = distributionRows(course, scenario, g.key).reduce((acc, r) => add(acc, r), zero);
      return Object.assign({}, g, t);
    });
    const orgOf = area => (scenario.organization || []).filter(o => o.area === area)
      .reduce((acc, o) => add(acc, { boys: o.boys, girls: o.girls, total: o.boys + o.girls }), zero);
    const org = { interna: orgOf('interna'), externa: orgOf('externa') };
    org.total = add(org.interna, org.externa);
    const areaOf = area => groups.filter(g => g.area === area).reduce((acc, g) => add(acc, g), org[area]);
    const interna = areaOf('interna'), externa = areaOf('externa');
    return { groups, org, interna, externa, total: add(interna, externa) };
  }

  /** Onde a paróquia tem quantidades registradas (para avisos de exclusão). */
  function parishUsage(pid) {
    const uses = [];
    state.courses.forEach(c => c.scenarios.forEach(s => {
      if (hasAnyValue(s, pid)) uses.push(`${c.name} — ${s.name}`);
    }));
    return uses;
  }

  /* ---------- Equipe do curso (cargo e nome) ---------- */
  function coordinatorOf(course) {
    const t = (course.team || []).find(x => x.role === Store.COORDINATOR_ROLE);
    return t ? t.name : '';
  }
  function setCoordinator(course, name) {
    if (!course.team || !course.team.length) {
      if (!name) return;
      course.team = Store.defaultTeam();
    }
    let t = course.team.find(x => x.role === Store.COORDINATOR_ROLE);
    if (!t) { t = { id: Store.uid('eq'), section: 'Interna', role: Store.COORDINATOR_ROLE, name: '' }; course.team.unshift(t); }
    t.name = name;
  }

  function courseLabel(c) { return c.name + (c.edition ? ` · ${c.edition}` : ''); }

  /* =======================================================================
   * Validação de formulários
   * ===================================================================== */

  /** Inteiro estrito (>= 0). Vazio = 0. Retorna NaN se inválido. */
  function strictInt(value) {
    const s = String(value == null ? '' : value).trim();
    if (s === '') return 0;
    if (!/^\d+$/.test(s)) return NaN;
    return parseInt(s, 10);
  }

  /** Lê e valida meta/meninos/meninas. Preenche `errors`. */
  function readTargets(d, errors) {
    const out = {};
    [['goal', 'A meta total'], ['boys', 'A quantidade de meninos'], ['girls', 'A quantidade de meninas']].forEach(([k, label]) => {
      const n = strictInt(d[k]);
      if (Number.isNaN(n)) errors[k] = `${label} deve ser um número inteiro, sem sinais ou casas decimais.`;
      else if (n > MAX_VAGAS) errors[k] = `Valor máximo: ${num(MAX_VAGAS)}.`;
      out[k] = n;
    });
    if (!errors.goal && out.goal === 0) errors.goal = 'Informe a meta total de cursistas.';
    if (!errors.goal && !errors.boys && !errors.girls && out.boys + out.girls !== out.goal) {
      errors.girls = `Meninos + meninas (${num(out.boys + out.girls)}) deve ser igual à meta total (${num(out.goal)}).`;
    }
    return out;
  }

  function targetFieldsHtml(v) {
    return `
      <div class="form-grid cols-3">
        <div class="field">
          <label for="f-goal">Meta total de cursistas *</label>
          <input id="f-goal" name="goal" type="number" min="0" step="1" inputmode="numeric" value="${esc(v.goal ?? '')}">
        </div>
        <div class="field">
          <label for="f-boys">Vagas masculinas</label>
          <input id="f-boys" name="boys" type="number" min="0" step="1" inputmode="numeric" value="${esc(v.boys ?? '')}">
        </div>
        <div class="field">
          <label for="f-girls">Vagas femininas</label>
          <input id="f-girls" name="girls" type="number" min="0" step="1" inputmode="numeric" value="${esc(v.girls ?? '')}">
        </div>
      </div>
      <div class="targets-helper">
        <span class="hint" data-sum-hint></span>
        <button type="button" class="btn btn-ghost btn-sm" data-split>${icon('users')}<span>Dividir meta igualmente</span></button>
      </div>`;
  }

  function bindTargetFields(root) {
    const goal = root.querySelector('[name=goal]');
    const boys = root.querySelector('[name=boys]');
    const girls = root.querySelector('[name=girls]');
    const hint = root.querySelector('[data-sum-hint]');
    const update = () => {
      const g = strictInt(goal.value), b = strictInt(boys.value), f = strictInt(girls.value);
      if ([g, b, f].some(Number.isNaN)) { hint.textContent = 'Use apenas números inteiros.'; hint.className = 'hint is-warning'; return; }
      const sum = b + f;
      if (sum === g) { hint.textContent = `Meninos + meninas = ${num(sum)} ✓`; hint.className = 'hint is-ok'; }
      else { hint.textContent = `Meninos + meninas = ${num(sum)} (meta: ${num(g)})`; hint.className = 'hint is-warning'; }
    };
    root.querySelector('[data-split]').addEventListener('click', () => {
      const g = strictInt(goal.value);
      if (Number.isNaN(g) || g === 0) { UI.toast('Informe primeiro a meta total.', 'warning'); goal.focus(); return; }
      boys.value = Math.ceil(g / 2);
      girls.value = g - Math.ceil(g / 2);
      update();
    });
    [goal, boys, girls].forEach(el => el.addEventListener('input', update));
    update();
  }

  /* =======================================================================
   * Navegação
   * ===================================================================== */
  const ROUTES = {
    dashboard: { title: 'Dashboard', icon: 'dashboard', render: renderDashboard },
    paroquias: { title: 'Paróquias', icon: 'church', render: renderParishes },
    cursos: { title: 'Cursos', icon: 'book', render: renderCourses },
    distribuicao: { title: 'Montagem', icon: 'grid', render: renderDistribution },
    cenarios: { title: 'Cenários', icon: 'layers', render: renderScenarios },
    relatorios: { title: 'Relatórios', icon: 'file', render: renderReports },
    configuracoes: { title: 'Configurações', icon: 'settings', render: renderSettings }
  };

  function go(route) { location.hash = '#/' + route; }

  function onHashChange() {
    const r = (location.hash || '').replace(/^#\/?/, '');
    ui.route = ROUTES[r] ? r : 'dashboard';
    document.body.classList.remove('nav-open');
    render();
    document.getElementById('view').scrollTop = 0;
    window.scrollTo(0, 0);
  }

  function renderNav() {
    const nav = document.getElementById('nav');
    nav.innerHTML = Object.keys(ROUTES).map(k => `
      <a href="#/${k}" class="nav-link ${ui.route === k ? 'is-active' : ''}" ${ui.route === k ? 'aria-current="page"' : ''}>
        ${icon(ROUTES[k].icon)}<span>${ROUTES[k].title}</span>
      </a>`).join('');
  }

  /** Seletores de curso e cenário no topo. */
  function renderContext() {
    const host = document.getElementById('context');
    const c = getCourse();
    if (!state.courses.length) {
      host.innerHTML = `<button class="btn btn-secondary btn-sm" data-go="cursos">${icon('plus')}<span>Criar um curso</span></button>`;
      host.querySelector('[data-go]').addEventListener('click', () => go('cursos'));
      return;
    }
    host.innerHTML = `
      <label class="ctx-select">
        <span>Curso</span>
        <select id="ctx-course" aria-label="Curso selecionado">
          ${state.courses.map(x => `<option value="${x.id}" ${c && x.id === c.id ? 'selected' : ''}>${esc(courseLabel(x))}</option>`).join('')}
        </select>
      </label>
      <label class="ctx-select">
        <span>Cenário</span>
        <select id="ctx-scenario" aria-label="Cenário selecionado">
          ${c ? c.scenarios.map(s => `<option value="${s.id}" ${s.id === c.activeScenarioId ? 'selected' : ''}>${esc(s.name)}</option>`).join('') : ''}
        </select>
      </label>`;
    host.querySelector('#ctx-course').addEventListener('change', e => selectCourse(e.target.value));
    host.querySelector('#ctx-scenario').addEventListener('change', e => selectScenario(e.target.value));
  }

  function selectCourse(id) {
    state.selectedCourseId = id;
    ui.compareIds = []; ui.compareBaseId = null;
    commit();
  }
  function selectScenario(id, message) {
    const c = getCourse();
    if (!c) return;
    c.activeScenarioId = id;
    commit(message);
  }

  function render() {
    renderNav();
    renderContext();
    const route = ROUTES[ui.route];
    document.getElementById('page-title').textContent = route.title;
    document.title = `${route.title} · Planejamento de Vagas CLJ`;
    route.render(document.getElementById('view'));
    renderFileBanner();
    updateSaveStatus();
  }

  /* =======================================================================
   * Arquivo de dados vinculado (gravação automática em .json)
   * ===================================================================== */

  /** Aviso no topo quando o arquivo precisa ser reconectado. */
  function renderFileBanner() {
    const host = document.getElementById('file-banner');
    const st = FileSync.status;
    if (st !== 'needs-permission' && st !== 'error') { host.innerHTML = ''; host.hidden = true; return; }
    host.hidden = false;
    host.innerHTML = `
      <div class="banner">
        ${icon('database')}
        <span>${st === 'error'
          ? `Não foi possível gravar no arquivo <strong>${esc(FileSync.fileName)}</strong>. As alterações estão salvas no navegador.`
          : `Clique em <strong>Reconectar</strong> para continuar gravando no arquivo <strong>${esc(FileSync.fileName)}</strong>. O navegador pede essa confirmação por segurança.`}</span>
        <button class="btn btn-primary btn-sm" data-reconnect>${icon('check')}<span>${st === 'error' ? 'Tentar novamente' : 'Reconectar'}</span></button>
      </div>`;
    host.querySelector('[data-reconnect]').addEventListener('click', reconnectFile);
  }

  function writeFileNow() {
    FileSync.schedule(fileSnapshot);
    return FileSync.flush();
  }

  function loadFromFileState(fileState) {
    state = fileState;
    ui.compareIds = []; ui.reportCourseId = null;
    if (!getCourse() && state.courses[0]) state.selectedCourseId = state.courses[0].id;
    persist();
  }

  function describe(s) {
    const date = s.meta.lastSavedAt ? UI.dateTimeBR(s.meta.lastSavedAt) : 'data desconhecida';
    return `${plural(s.parishes.length, 'paróquia', 'paróquias')}, ${plural(s.courses.length, 'curso', 'cursos')} · alterado em ${date}`;
  }

  /**
   * Compara os dados do navegador com os do arquivo e decide o que fazer.
   * Só substitui automaticamente quando é certo qual lado é o mais novo;
   * caso contrário, pergunta ao usuário.
   */
  async function syncWithFile() {
    let text;
    try { text = await FileSync.read(); }
    catch (e) { UI.toast('Não foi possível ler o arquivo de dados.', 'error'); FileSync.pause(); return; }

    // Arquivo vazio (recém-criado): grava os dados atuais.
    if (!text.trim()) { await writeFileNow(); return; }

    let result = null;
    try { result = Store.validate(JSON.parse(text)); } catch (e) { /* inválido */ }
    if (!result || !result.ok) {
      const ok = await UI.confirm({
        title: 'Arquivo de dados inválido',
        message: `<p>O arquivo <strong>${esc(FileSync.fileName)}</strong> não contém dados válidos deste sistema.</p><p class="mt">Deseja <strong>sobrescrevê-lo</strong> com os dados atuais do navegador?</p>`,
        confirmLabel: 'Sobrescrever arquivo', danger: true
      });
      if (ok) await writeFileNow(); else await FileSync.unlink();
      render();
      return;
    }

    const fileState = result.state;
    const fileSaved = fileState.meta.lastSavedAt;
    const localSaved = state.meta.lastSavedAt;
    const marker = FileSync.getMarker();
    const localEmpty = !state.parishes.length && !state.courses.length;

    if (fileSaved && fileSaved === localSaved) return;                    // já sincronizados
    if (fileSaved && fileSaved === marker) { await writeFileNow(); return; } // só o navegador mudou
    if (localEmpty || (localSaved && localSaved === marker)) {             // só o arquivo mudou
      loadFromFileState(fileState);
      render();
      UI.toast(`Dados carregados do arquivo ${FileSync.fileName}.`);
      return;
    }

    // Os dois lados têm alterações diferentes: o usuário decide.
    const choice = await new Promise(resolve => {
      let chosen = null;
      UI.modal({
        title: 'Qual versão dos dados usar?',
        body: `<p>Os dados deste navegador são diferentes dos dados do arquivo <strong>${esc(FileSync.fileName)}</strong>.</p>
          <ul class="list mt">
            <li><strong>Arquivo:</strong> ${describe(fileState)}</li>
            <li><strong>Navegador:</strong> ${describe(state)}</li>
          </ul>
          <p class="mt">A versão escolhida substituirá a outra. Se estiver em dúvida, feche esta janela e exporte um backup antes.</p>`,
        actions: [
          { label: 'Usar os dados do navegador', variant: 'secondary', onClick: () => { chosen = 'local'; } },
          { label: 'Usar os dados do arquivo', variant: 'primary', onClick: () => { chosen = 'file'; } }
        ],
        onClose: () => resolve(chosen)
      });
    });
    if (choice === 'file') { loadFromFileState(fileState); UI.toast('Dados carregados do arquivo.'); }
    else if (choice === 'local') { await writeFileNow(); UI.toast('Arquivo atualizado com os dados do navegador.'); }
    else FileSync.pause(); // decidir depois: não grava nada no arquivo
    render();
  }

  async function reconnectFile() {
    try {
      if (await FileSync.reconnect()) {
        await syncWithFile();
        await writeFileNow();
        render();
        if (FileSync.status === 'connected') UI.toast(`Arquivo ${FileSync.fileName} reconectado.`);
      } else {
        UI.toast('O acesso ao arquivo não foi liberado.', 'warning');
      }
    } catch (e) {
      UI.toast('Não foi possível reconectar o arquivo. Vincule-o novamente em Configurações.', 'error');
    }
  }

  async function linkNewFile() {
    try {
      if (!(await FileSync.create('dados-clj.json'))) return;
      await writeFileNow();
      render();
      if (FileSync.status === 'connected') UI.toast(`Pronto! Todas as alterações serão gravadas em ${FileSync.fileName}.`);
    } catch (e) {
      UI.toast('Não foi possível criar o arquivo: ' + e.message, 'error');
    }
  }

  async function linkExistingFile() {
    try {
      if ((await FileSync.open()) === null) return;
      await syncWithFile();
      render();
      if (FileSync.status === 'connected') UI.toast(`Arquivo ${FileSync.fileName} vinculado.`);
    } catch (e) {
      UI.toast('Não foi possível usar o arquivo: ' + e.message, 'error');
    }
  }

  async function unlinkFile() {
    const ok = await UI.confirm({
      title: 'Desvincular arquivo de dados',
      message: `<p>O sistema deixará de gravar em <strong>${esc(FileSync.fileName)}</strong>. O arquivo não será apagado, e os dados continuam no navegador.</p>`,
      confirmLabel: 'Desvincular'
    });
    if (!ok) return;
    await FileSync.unlink();
    render();
    UI.toast('Arquivo desvinculado.', 'info');
  }

  /* ---------- Blocos reutilizáveis ---------- */
  function emptyState(iconName, title, text, actionLabel, actionRoute) {
    return `
      <div class="empty">
        <div class="empty-icon">${icon(iconName)}</div>
        <h3>${esc(title)}</h3>
        <p>${text}</p>
        ${actionLabel ? `<button class="btn btn-primary" data-go="${actionRoute}">${icon('plus')}<span>${esc(actionLabel)}</span></button>` : ''}
      </div>`;
  }
  function bindGo(root) {
    root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
  }
  function requireCourse(el) {
    if (getCourse()) return true;
    el.innerHTML = emptyState('book', 'Nenhum curso selecionado',
      'Cadastre um curso para começar a planejar as vagas.', 'Ir para Cursos', 'cursos');
    bindGo(el);
    return false;
  }
  function statusPill(diff) {
    if (diff === 0) return `<span class="pill pill-ok">${icon('check')}Meta atingida</span>`;
    if (diff > 0) return `<span class="pill pill-warn">Faltam ${num(diff)}</span>`;
    return `<span class="pill pill-danger">${icon('alert')}Excedeu ${num(-diff)}</span>`;
  }

  /* =======================================================================
   * DASHBOARD
   * ===================================================================== */
  function renderDashboard(el) {
    const totalParishes = state.parishes.length;
    const active = state.parishes.filter(p => p.active).length;
    const c = getCourse();
    const s = getScenario(c);

    let html = backupReminderHtml();
    html += `
      <section class="stats">
        ${statCard('church', 'Paróquias cadastradas', num(totalParishes))}
        ${statCard('check', 'Paróquias ativas', num(active), totalParishes ? `${num(totalParishes - active)} inativa(s)` : '')}
        ${statCard('book', 'Cursos planejados', num(state.courses.length))}
        ${statCard('star', 'Curso selecionado', c ? esc(courseLabel(c)) : '—', s ? `Cenário: ${esc(s.name)}` : '', true)}
      </section>`;

    if (!totalParishes && !state.courses.length) {
      html += `
        <section class="panel welcome">
          <h2>Bem-vindo ao Planejamento de Vagas</h2>
          <p>Para começar, siga estes passos:</p>
          <ol class="steps">
            <li><strong>Cadastre as paróquias</strong> participantes.</li>
            <li><strong>Crie um curso</strong> com a meta de cursistas, meninos e meninas.</li>
            <li><strong>Distribua as vagas</strong> manualmente ou de forma automática.</li>
            <li><strong>Exporte</strong> o relatório em PDF ou Excel e faça <strong>backup</strong> dos dados.</li>
          </ol>
          <div class="btn-row">
            <button class="btn btn-primary" data-go="paroquias">${icon('church')}<span>Cadastrar paróquias</span></button>
            <button class="btn btn-secondary" data-go="configuracoes">${icon('database')}<span>Restaurar backup ou ver demonstração</span></button>
          </div>
        </section>`;
      el.innerHTML = html;
      bindGo(el);
      return;
    }

    if (!c) {
      html += `<section class="panel">${emptyState('book', 'Nenhum curso cadastrado', 'Crie um curso para visualizar os indicadores de distribuição.', 'Criar curso', 'cursos')}</section>`;
      el.innerHTML = html;
      bindGo(el);
      return;
    }

    const rows = distributionRows(c, s);
    const sum = Calc.summarize(rows, s);
    const mont = montagemOf(c, s);

    html += `
      <section class="stats">
        ${statCard('target', 'Meta de cursistas', num(sum.target.goal), `${num(sum.target.boys)} meninos · ${num(sum.target.girls)} meninas`)}
        ${statCard('grid', 'Cursistas distribuídos', num(sum.total), pct(sum.progress) + ' da meta')}
        ${statCard('alert', sum.remaining >= 0 ? 'Vagas restantes' : 'Vagas excedentes', num(Math.abs(sum.remaining)), '', false, sum.remaining < 0 ? 'is-danger' : sum.remaining === 0 ? 'is-ok' : '')}
        ${statCard('users', 'Total do CLJ', num(mont.total.total), `Interna ${num(mont.interna.total)} · Externa ${num(mont.externa.total)}`)}
      </section>

      <section class="panel">
        <div class="panel-head"><h2>${icon('users')} Montagem geral</h2>
          <button class="btn btn-secondary btn-sm" data-go="distribuicao">${icon('grid')}<span>Editar montagem</span></button></div>
        ${montagemTableHtml(mont)}
      </section>

      <section class="dash-grid">
        <div class="panel">
          <div class="panel-head"><h2>Progresso da distribuição</h2>${statusPill(sum.remaining)}</div>
          ${progressBlock('Total', sum.total, sum.target.goal, 'total')}
          ${progressBlock('Meninos', sum.boys, sum.target.boys, 'boys')}
          ${progressBlock('Meninas', sum.girls, sum.target.girls, 'girls')}
          ${alertsHtml(c, s, rows, sum, true)}
        </div>
        <div class="panel">
          <div class="panel-head"><h2>Meninos e meninas</h2></div>
          ${donutHtml(sum.boys, sum.girls)}
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2>Cursistas por paróquia</h2>
          <div class="legend"><span class="dot boys"></span>Meninos <span class="dot girls"></span>Meninas</div>
        </div>
        ${barsHtml(rows)}
        <div class="panel-foot"><button class="btn btn-secondary btn-sm" data-go="distribuicao">${icon('grid')}<span>Abrir montagem</span></button></div>
      </section>`;

    el.innerHTML = html;
    bindGo(el);
    bindBackupReminder(el);
  }

  /** Tabela-resumo da montagem: grupos, organização, interna, externa e total do CLJ. */
  function montagemTableHtml(m) {
    const line = (label, v, cls, sub) => `<tr class="${cls || ''}"><td>${label}${sub ? ` <span class="muted small">${sub}</span>` : ''}</td><td class="num">${num(v.boys)}</td><td class="num">${num(v.girls)}</td><td class="num"><strong>${num(v.total)}</strong></td></tr>`;
    const area = a => m.groups.filter(g => g.area === a).map(g => line(g.label, g, '', `(${g.m.toLowerCase()} / ${g.f.toLowerCase()})`)).join('')
      + line('Organização', m.org[a]) + line(a === 'interna' ? 'Total da interna' : 'Total da externa', m[a], 'subtotal-row');
    return `
      <div class="table-wrap">
        <table class="table table-compact montagem-table">
          <thead><tr><th>Grupo</th><th class="num">Masc.</th><th class="num">Fem.</th><th class="num">Total</th></tr></thead>
          <tbody>
            <tr class="section-row"><th colspan="4">Interna</th></tr>${area('interna')}
            <tr class="section-row"><th colspan="4">Externa</th></tr>${area('externa')}
          </tbody>
          <tfoot>${line('TOTAL DO CLJ', m.total, 'total-row')}</tfoot>
        </table>
      </div>`;
  }

  function statCard(ic, label, value, sub, small, cls) {
    return `
      <div class="stat ${cls || ''}">
        <div class="stat-icon">${icon(ic)}</div>
        <div class="stat-body">
          <div class="stat-label">${label}</div>
          <div class="stat-value ${small ? 'is-small' : ''}">${value}</div>
          ${sub ? `<div class="stat-sub">${sub}</div>` : ''}
        </div>
      </div>`;
  }

  function progressBlock(label, value, goal, kind) {
    const ratio = goal > 0 ? value / goal : 0;
    const over = value > goal;
    return `
      <div class="progress-block">
        <div class="progress-label"><span>${label}</span><span><strong>${num(value)}</strong> / ${num(goal)}</span></div>
        <div class="progress ${over ? 'is-over' : ''}" role="progressbar" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="${goal}" aria-label="${label}">
          <div class="progress-fill ${kind}" style="width:${Math.min(100, ratio * 100)}%"></div>
        </div>
      </div>`;
  }

  function donutHtml(boys, girls) {
    const total = boys + girls;
    if (!total) return '<p class="muted center pad">Nenhuma vaga distribuída ainda.</p>';
    const pb = (boys / total) * 100;
    return `
      <div class="donut-wrap">
        <svg viewBox="0 0 42 42" class="donut" role="img" aria-label="Meninos ${num(boys)}, meninas ${num(girls)}">
          <circle cx="21" cy="21" r="15.915" fill="none" class="donut-girls" stroke-width="6"></circle>
          <circle cx="21" cy="21" r="15.915" fill="none" class="donut-boys" stroke-width="6"
            stroke-dasharray="${pb} ${100 - pb}" stroke-dashoffset="25"></circle>
          <text x="21" y="20.5" class="donut-num">${num(total)}</text>
          <text x="21" y="25.5" class="donut-cap">vagas</text>
        </svg>
        <ul class="donut-legend">
          <li><span class="dot boys"></span>Meninos <strong>${num(boys)}</strong> <span class="muted">(${pct(boys / total)})</span></li>
          <li><span class="dot girls"></span>Meninas <strong>${num(girls)}</strong> <span class="muted">(${pct(girls / total)})</span></li>
        </ul>
      </div>`;
  }

  function barsHtml(rows) {
    if (!rows.length) return '<p class="muted center pad">Nenhuma paróquia participante neste curso.</p>';
    const sorted = rows.slice().sort((a, b) => b.total - a.total || byName(a, b));
    const max = Math.max(1, ...sorted.map(r => r.total));
    return `<div class="bars">${sorted.map(r => `
      <div class="bar-row" title="${esc(r.name)}: ${r.boys} meninos, ${r.girls} meninas">
        <span class="bar-label">${esc(r.name)}${r.flag ? ` <em class="muted">(${r.flag})</em>` : ''}</span>
        <div class="bar-track">
          <div class="bar-seg boys" style="width:${(r.boys / max) * 100}%"></div>
          <div class="bar-seg girls" style="width:${(r.girls / max) * 100}%"></div>
        </div>
        <span class="bar-value ${r.total === 0 ? 'is-zero' : ''}">${num(r.total)}</span>
      </div>`).join('')}</div>`;
  }

  /** Lista de alertas sobre a distribuição. */
  function alertsHtml(c, s, rows, sum, compact) {
    const items = [];
    if (sum.target.goal === 0) {
      items.push(['warn', 'Este cenário não possui meta definida. Defina a meta em Cenários.']);
    } else {
      if (sum.target.boys + sum.target.girls !== sum.target.goal) {
        items.push(['warn', `As metas de meninos (${num(sum.target.boys)}) e meninas (${num(sum.target.girls)}) não somam a meta total (${num(sum.target.goal)}). Ajuste em Cenários.`]);
      }
      if (sum.statusTotal === 'over') items.push(['danger', `A distribuição ultrapassou a meta em <strong>${plural(-sum.remaining, 'vaga', 'vagas')}</strong>.`]);
      else if (sum.statusTotal === 'under') items.push(['warn', `Ainda faltam <strong>${plural(sum.remaining, 'vaga', 'vagas')}</strong> para atingir a meta.`]);
      else items.push(['ok', `Meta atingida: ${plural(sum.total, 'vaga distribuída', 'vagas distribuídas')}.`]);
      if (sum.statusBoys === 'over') items.push(['danger', `Vagas masculinas acima da meta em ${num(-sum.remainingBoys)}.`]);
      else if (sum.statusBoys === 'under' && sum.statusTotal !== 'ok') items.push(['info', `Faltam ${plural(sum.remainingBoys, 'vaga masculina', 'vagas masculinas')}.`]);
      else if (sum.statusBoys === 'under') items.push(['warn', `Faltam ${plural(sum.remainingBoys, 'vaga masculina', 'vagas masculinas')}.`]);
      if (sum.statusGirls === 'over') items.push(['danger', `Vagas femininas acima da meta em ${num(-sum.remainingGirls)}.`]);
      else if (sum.statusGirls === 'under') items.push([sum.statusTotal === 'ok' ? 'warn' : 'info', `Faltam ${plural(sum.remainingGirls, 'vaga feminina', 'vagas femininas')}.`]);
    }
    const empty = rows.filter(r => r.total === 0);
    if (empty.length) {
      const names = empty.slice(0, compact ? 3 : 8).map(r => esc(r.name)).join(', ');
      const more = empty.length > (compact ? 3 : 8) ? ` e mais ${empty.length - (compact ? 3 : 8)}` : '';
      items.push(['info', `${plural(empty.length, 'paróquia sem vagas', 'paróquias sem vagas')}: ${names}${more}.`]);
    }
    const hist = rows.filter(r => r.flag);
    if (hist.length) items.push(['info', `${plural(hist.length, 'paróquia inativa ou fora desta edição mantém', 'paróquias inativas ou fora desta edição mantêm')} vagas registradas (histórico).`]);
    if (!items.length) return '';
    const ic = { ok: 'check', warn: 'alert', danger: 'alert', info: 'info' };
    return `<ul class="alerts">${items.map(([k, t]) => `<li class="alert alert-${k}">${icon(ic[k])}<span>${t}</span></li>`).join('')}</ul>`;
  }

  function backupReminderHtml() {
    const hasData = state.parishes.length || state.courses.length;
    if (!hasData || FileSync.status !== 'none') return '';
    if (FileSync.supported()) {
      return `
      <div class="banner">
        ${icon('database')}
        <span>Os dados estão salvos <strong>só neste navegador</strong>. Vincule um arquivo de dados para que cada alteração seja gravada também em um arquivo <strong>.json</strong> na sua pasta.</span>
        <button class="btn btn-primary btn-sm" data-go="configuracoes">${icon('settings')}<span>Configurar arquivo</span></button>
      </div>`;
    }
    const last = state.meta.lastBackupAt ? new Date(state.meta.lastBackupAt) : null;
    const days = last ? (Date.now() - last.getTime()) / 864e5 : Infinity;
    if (days < 7) return '';
    return `
      <div class="banner">
        ${icon('database')}
        <span>${last ? `Seu último backup foi em ${UI.dateTimeBR(state.meta.lastBackupAt)}.` : 'Você ainda não fez nenhum backup.'}
        Os dados ficam apenas neste navegador; exporte um backup regularmente.</span>
        <button class="btn btn-secondary btn-sm" data-backup-now>${icon('download')}<span>Fazer backup agora</span></button>
      </div>`;
  }
  function bindBackupReminder(el) {
    const b = el.querySelector('[data-backup-now]');
    if (b) b.addEventListener('click', exportBackup);
  }

  /* =======================================================================
   * PARÓQUIAS
   * ===================================================================== */
  function renderParishes(el) {
    el.innerHTML = `
      <div class="toolbar">
        <div class="search">${icon('search')}<input type="search" id="parish-search" placeholder="Pesquisar paróquia pelo nome…" value="${esc(ui.parishSearch)}" aria-label="Pesquisar paróquia"></div>
        <select id="parish-filter" aria-label="Filtrar por status">
          <option value="todas">Todas</option>
          <option value="ativas">Somente ativas</option>
          <option value="inativas">Somente inativas</option>
        </select>
        <div class="toolbar-spacer"></div>
        <button class="btn btn-primary" id="new-parish">${icon('plus')}<span>Nova paróquia</span></button>
      </div>
      <div class="panel no-pad">
        <div class="table-wrap">
          <table class="table table-cards">
            <thead><tr><th>Paróquia</th><th>Cidade</th><th>Diocese</th><th>Status</th><th>Observações</th><th class="right">Ações</th></tr></thead>
            <tbody id="parish-body"></tbody>
          </table>
        </div>
      </div>
      <p class="muted small" id="parish-count"></p>`;

    el.querySelector('#parish-filter').value = ui.parishFilter;
    el.querySelector('#parish-search').addEventListener('input', e => { ui.parishSearch = e.target.value; fillParishTable(el); });
    el.querySelector('#parish-filter').addEventListener('change', e => { ui.parishFilter = e.target.value; fillParishTable(el); });
    el.querySelector('#new-parish').addEventListener('click', () => openParishForm());
    el.querySelector('#parish-body').addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const p = getParish(b.closest('tr').dataset.id);
      if (!p) return;
      if (b.dataset.act === 'edit') openParishForm(p);
      if (b.dataset.act === 'toggle') toggleParish(p);
      if (b.dataset.act === 'delete') deleteParish(p);
    });
    fillParishTable(el);
  }

  function normalizeText(s) {
    return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function fillParishTable(el) {
    const q = normalizeText(ui.parishSearch);
    const list = state.parishes
      .filter(p => ui.parishFilter === 'todas' || (ui.parishFilter === 'ativas' ? p.active : !p.active))
      .filter(p => !q || normalizeText(p.name).includes(q))
      .sort(byName);
    const body = el.querySelector('#parish-body');

    if (!state.parishes.length) {
      body.innerHTML = `<tr class="no-card"><td colspan="6">${emptyState('church', 'Nenhuma paróquia cadastrada', 'Cadastre as paróquias que participam dos cursos do CLJ.')}</td></tr>`;
    } else if (!list.length) {
      body.innerHTML = `<tr class="no-card"><td colspan="6" class="center muted pad">Nenhuma paróquia encontrada para esta pesquisa.</td></tr>`;
    } else {
      body.innerHTML = list.map(p => `
        <tr data-id="${p.id}" class="${p.active ? '' : 'is-muted'}">
          <td data-label="Paróquia"><strong>${esc(p.name)}</strong>${p.demo ? ' <span class="badge badge-demo">Demonstração</span>' : ''}</td>
          <td data-label="Cidade">${esc(p.city) || '<span class="muted">—</span>'}</td>
          <td data-label="Diocese">${esc(p.diocese) || '<span class="muted">—</span>'}</td>
          <td data-label="Status">${p.active ? '<span class="badge badge-ok">Ativa</span>' : '<span class="badge badge-off">Inativa</span>'}</td>
          <td data-label="Observações" class="truncate" title="${esc(p.notes)}">${esc(p.notes) || '<span class="muted">—</span>'}</td>
          <td class="right actions">
            <button class="icon-btn" data-act="edit" title="Editar" aria-label="Editar ${esc(p.name)}">${icon('edit')}</button>
            <button class="icon-btn" data-act="toggle" title="${p.active ? 'Desativar' : 'Ativar'}" aria-label="${p.active ? 'Desativar' : 'Ativar'} ${esc(p.name)}">${icon('power')}</button>
            <button class="icon-btn danger" data-act="delete" title="Excluir" aria-label="Excluir ${esc(p.name)}">${icon('trash')}</button>
          </td>
        </tr>`).join('');
    }
    const active = state.parishes.filter(p => p.active).length;
    el.querySelector('#parish-count').textContent = state.parishes.length
      ? `Exibindo ${num(list.length)} de ${plural(state.parishes.length, 'paróquia', 'paróquias')} (${num(active)} ativa${active === 1 ? '' : 's'}).`
      : '';
  }

  function openParishForm(p) {
    const editing = !!p;
    const v = p || { name: '', city: '', diocese: '', notes: '', active: true };
    UI.modal({
      title: editing ? 'Editar paróquia' : 'Nova paróquia',
      body: `
        <form class="form" novalidate>
          <div class="field"><label for="f-name">Nome da paróquia *</label><input id="f-name" name="name" maxlength="120" value="${esc(v.name)}" placeholder="Ex.: Paróquia São José"></div>
          <div class="form-grid">
            <div class="field"><label for="f-city">Cidade</label><input id="f-city" name="city" maxlength="80" value="${esc(v.city)}"></div>
            <div class="field"><label for="f-diocese">Diocese <span class="muted">(opcional)</span></label><input id="f-diocese" name="diocese" maxlength="80" value="${esc(v.diocese)}"></div>
          </div>
          <div class="field"><label for="f-notes">Observações</label><textarea id="f-notes" name="notes" rows="3" maxlength="1000">${esc(v.notes)}</textarea></div>
          <label class="check"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}><span>Paróquia ativa (participa de novas distribuições)</span></label>
        </form>`,
      actions: [
        { label: 'Cancelar' },
        {
          label: editing ? 'Salvar alterações' : 'Cadastrar', variant: 'primary', icon: 'check',
          onClick: (close, root) => {
            const form = root.querySelector('form');
            const d = UI.formData(form);
            const errors = {};
            d.name = d.name.trim(); d.city = d.city.trim();
            if (!d.name) errors.name = 'Informe o nome da paróquia.';
            const dup = state.parishes.find(x => x.id !== (p && p.id)
              && normalizeText(x.name) === normalizeText(d.name) && normalizeText(x.city) === normalizeText(d.city));
            if (d.name && dup) errors.name = 'Já existe uma paróquia com este nome nesta cidade.';
            if (!UI.showFieldErrors(form, errors)) return false;
            if (editing) {
              Object.assign(p, { name: d.name, city: d.city, diocese: d.diocese.trim(), notes: d.notes.trim(), active: d.active, updatedAt: Store.nowIso() });
              commit('Paróquia atualizada.');
            } else {
              state.parishes.push(Store.newParish(d));
              commit('Paróquia cadastrada.');
            }
          }
        }
      ]
    });
  }

  function toggleParish(p) {
    p.active = !p.active;
    p.updatedAt = Store.nowIso();
    commit(p.active
      ? `"${p.name}" foi ativada e passa a participar das distribuições.`
      : `"${p.name}" foi desativada. Ela não aparecerá em novas distribuições, mas o histórico foi mantido.`, p.active ? 'success' : 'info');
  }

  async function deleteParish(p) {
    const uses = parishUsage(p.id);
    const usageMsg = uses.length
      ? `<p class="mt">Esta paróquia possui vagas registradas em:</p><ul class="list">${uses.slice(0, 6).map(u => `<li>${esc(u)}</li>`).join('')}${uses.length > 6 ? `<li>e mais ${uses.length - 6}…</li>` : ''}</ul>
         <p class="mt"><strong>Essas vagas também serão removidas.</strong> Para manter o histórico, prefira <em>desativar</em> a paróquia.</p>`
      : '';
    const ok = await UI.confirm({
      title: 'Excluir paróquia',
      message: `<p>Deseja realmente excluir <strong>${esc(p.name)}</strong>? Esta ação não pode ser desfeita.</p>${usageMsg}`,
      confirmLabel: 'Excluir', danger: true
    });
    if (!ok) return;
    state.parishes = state.parishes.filter(x => x.id !== p.id);
    state.courses.forEach(c => {
      c.participantIds = c.participantIds.filter(id => id !== p.id);
      c.scenarios.forEach(s => { clearParish(s, p.id); delete s.weights[p.id]; });
    });
    commit('Paróquia excluída.');
  }

  /* =======================================================================
   * CURSOS
   * ===================================================================== */
  function renderCourses(el) {
    const sel = getCourse();
    el.innerHTML = `
      <div class="toolbar">
        <p class="muted">Cada curso tem seus próprios dados, cenários e distribuição. Alterações em um curso não afetam os demais.</p>
        <div class="toolbar-spacer"></div>
        <button class="btn btn-primary" id="new-course">${icon('plus')}<span>Novo curso</span></button>
      </div>
      ${state.courses.length ? `<div class="cards">${state.courses.map(c => courseCard(c, sel && sel.id === c.id)).join('')}</div>`
        : `<div class="panel">${emptyState('book', 'Nenhum curso cadastrado', 'Crie um curso informando a meta de cursistas e as vagas de meninos e meninas. Depois, selecione as paróquias e monte as equipes.')}</div>`}
      ${state.courses.length ? overviewHtml() : ''}`;

    el.querySelector('#new-course').addEventListener('click', () => openCourseForm());
    el.querySelectorAll('[data-course]').forEach(card => {
      const c = getCourse(card.dataset.course);
      card.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
        const act = b.dataset.act;
        if (act === 'select') { state.selectedCourseId = c.id; commit(`Curso "${c.name}" selecionado.`); }
        if (act === 'open') { state.selectedCourseId = c.id; persist(); go('distribuicao'); }
        if (act === 'edit') openCourseForm(c);
        if (act === 'team') openTeamForm(c);
        if (act === 'duplicate') duplicateCourse(c);
        if (act === 'delete') deleteCourse(c);
      }));
    });
    el.querySelectorAll('[data-ov-parish]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.dataset.ovParish;
      const open = !ui.ovOpen.has(id);
      if (open) ui.ovOpen.add(id); else ui.ovOpen.delete(id);
      btn.setAttribute('aria-expanded', String(open));
      btn.closest('.ov-parish').classList.toggle('is-open', open);
      el.querySelector(`#ov-detail-${id}`).hidden = !open;
    }));
  }

  /* ---------- Visão geral de todos os cursos (tela Cursos) ---------- */

  /** Soma de cada grupo por paróquia em todos os cursos (cenário em uso de cada curso). */
  function overviewData() {
    const zero = () => ({ boys: 0, girls: 0, total: 0 });
    const add = (t, a) => { t.boys += a.boys; t.girls += a.girls; t.total += a.boys + a.girls; };
    const courses = state.courses.map(c => {
      const s = getScenario(c);
      return { course: c, scenario: s, sum: summaryOf(c, s), mont: montagemOf(c, s) };
    });
    const groupTotals = GROUPS.map(g => ({ key: g.key, label: g.label, area: g.area, t: zero() }));
    const org = zero();
    courses.forEach(x => {
      x.mont.groups.forEach((g, i) => add(groupTotals[i].t, g));
      add(org, x.mont.org.total);
    });
    const parishes = state.parishes.map(p => {
      const per = courses.map(x => {
        const inCourse = x.course.participantIds.includes(p.id) || hasAnyValue(x.scenario, p.id);
        const groups = GROUPS.map(g => { const a = allocOf(x.scenario, p.id, g.key); return { boys: a.boys, girls: a.girls, total: a.boys + a.girls }; });
        return { course: x.course, inCourse, groups, total: groups.reduce((n, g) => n + g.total, 0) };
      });
      const groups = GROUPS.map((g, i) => { const t = zero(); per.forEach(pc => add(t, pc.groups[i])); return Object.assign({ key: g.key, label: g.label, short: g.short }, t); });
      const all = zero(); groups.forEach(g => add(all, g));
      return { parish: p, per, groups, cursistas: groups[0], all, courseCount: per.filter(pc => pc.inCourse).length };
    }).filter(x => x.courseCount > 0 || x.all.total > 0)
      .sort((a, b) => b.courseCount - a.courseCount || b.cursistas.total - a.cursistas.total || byName(a.parish, b.parish));
    const totals = { cursistas: zero(), interna: zero(), externa: zero(), total: zero() };
    courses.forEach(x => { add(totals.cursistas, x.sum); add(totals.interna, x.mont.interna); add(totals.externa, x.mont.externa); add(totals.total, x.mont.total); });
    return { courses, groupTotals, org, parishes, totals };
  }

  /** Barra horizontal empilhada meninos/meninas, com rótulo e total. */
  function mfBar(label, t, max, extraLabel) {
    const w = v => (max > 0 ? (v / max) * 100 : 0);
    return `
      <div class="bar-row" title="${esc(label)}: ${num(t.boys)} meninos, ${num(t.girls)} meninas">
        <span class="bar-label">${esc(label)}${extraLabel || ''}</span>
        <div class="bar-track">
          <div class="bar-seg boys" style="width:${w(t.boys)}%"></div>
          <div class="bar-seg girls ${t.boys && t.girls ? 'gap' : ''}" style="width:${w(t.girls)}%"></div>
        </div>
        <span class="bar-value ${t.total === 0 ? 'is-zero' : ''}">${num(t.total)}</span>
      </div>`;
  }

  function overviewHtml() {
    const d = overviewData();
    const n = d.courses.length;
    const legend = '<div class="legend"><span class="dot boys"></span><span>Meninos</span><span class="dot girls"></span><span>Meninas</span></div>';
    const maxCur = Math.max(1, ...d.courses.map(x => x.sum.total));
    const maxCLJ = Math.max(1, ...d.courses.map(x => x.mont.total.total));
    const groupRows = d.groupTotals.map(g => ({ label: g.label, t: g.t })).concat([{ label: 'Organização', t: d.org }]);
    const maxGroup = Math.max(1, ...groupRows.map(g => g.t.total));
    const maxParish = Math.max(1, ...d.parishes.map(x => x.cursistas.total));
    const short = c => c.name.replace(/^curso\s+(de\s+|do\s+|da\s+)?/i, '');

    const parishRow = x => {
      const id = x.parish.id;
      const open = ui.ovOpen.has(id);
      const maxG = Math.max(1, ...x.groups.map(g => g.total));
      const chips = x.per.map(pc => `<span class="ov-chip ${pc.inCourse ? 'is-on' : ''}" title="${esc(pc.course.name)}${pc.inCourse ? '' : ' (não participa)'}">${esc(short(pc.course))}</span>`).join('');
      return `
        <div class="ov-parish ${open ? 'is-open' : ''}">
          <div class="ov-row">
            <button class="ov-name" data-ov-parish="${id}" aria-expanded="${open}" aria-controls="ov-detail-${id}">
              <span class="ov-caret" aria-hidden="true">›</span><span class="ov-name-text" title="${esc(x.parish.name)}">${esc(x.parish.name.replace(/^Paróquia\s+/i, ''))}</span>
            </button>
            <span class="ov-count"><strong>${x.courseCount}</strong> ${x.courseCount === 1 ? 'curso' : 'cursos'}</span>
            <span class="ov-chips">${chips}</span>
            <div class="bar-track" title="${esc(x.parish.name)}: ${num(x.cursistas.boys)} meninos, ${num(x.cursistas.girls)} meninas cursistas">
              <div class="bar-seg boys" style="width:${(x.cursistas.boys / maxParish) * 100}%"></div>
              <div class="bar-seg girls ${x.cursistas.boys && x.cursistas.girls ? 'gap' : ''}" style="width:${(x.cursistas.girls / maxParish) * 100}%"></div>
            </div>
            <span class="bar-value ${x.cursistas.total === 0 ? 'is-zero' : ''}">${num(x.cursistas.total)}</span>
          </div>
          <div class="ov-detail" id="ov-detail-${id}" ${open ? '' : 'hidden'}>
            <div class="ov-detail-grid">
              <div>
                <h4 class="h-sm">Pessoas da paróquia por grupo <span class="muted">(${n === 1 ? 'o curso' : `os ${n} cursos`} somados)</span></h4>
                <div class="bars">${x.groups.map(g => mfBar(g.label, g, maxG)).join('')}</div>
                <p class="muted small">Total de jovens e tios da paróquia: <strong>${num(x.all.total)}</strong> (${num(x.all.boys)} M · ${num(x.all.girls)} F)</p>
              </div>
              <div class="table-wrap">
                <table class="table table-compact ov-table">
                  <thead><tr><th>Grupo</th>${x.per.map(pc => `<th class="num ${pc.inCourse ? '' : 'is-muted'}" title="${esc(pc.course.name)}${pc.inCourse ? '' : ' (não participa)'}">${esc(short(pc.course))}</th>`).join('')}<th class="num">Total</th></tr></thead>
                  <tbody>${x.groups.map((g, i) => `<tr><td>${esc(g.label)}</td>${x.per.map(pc => { const v = pc.groups[i]; return `<td class="num ${pc.inCourse ? '' : 'is-muted'}" title="${num(v.boys)} M · ${num(v.girls)} F">${v.total ? num(v.total) : '<span class="muted">–</span>'}</td>`; }).join('')}<td class="num"><strong>${num(g.total)}</strong></td></tr>`).join('')}</tbody>
                  <tfoot><tr><td>Total</td>${x.per.map(pc => `<td class="num">${num(pc.total)}</td>`).join('')}<td class="num">${num(x.all.total)}</td></tr></tfoot>
                </table>
              </div>
            </div>
          </div>
        </div>`;
    };

    return `
      <section class="panel ov">
        <div class="panel-head">
          <div><h2>${icon('grid')} Visão geral dos cursos</h2><p class="muted small">Soma ${n === 1 ? 'do curso cadastrado' : `dos ${n} cursos`}, usando o cenário em uso de cada um.</p></div>
          ${legend}
        </div>
        <div class="stats">
          ${statCard('users', 'Cursistas (todos os cursos)', num(d.totals.cursistas.total), `${num(d.totals.cursistas.boys)} meninos · ${num(d.totals.cursistas.girls)} meninas`)}
          ${statCard('grid', 'Equipe interna', num(d.totals.interna.total), 'Cursistas, tios novos, monitores e organização')}
          ${statCard('book', 'Equipe externa', num(d.totals.externa.total), 'Tios, monitores e coordenação externa')}
          ${statCard('star', 'Total do CLJ', num(d.totals.total.total), `${num(d.totals.total.boys)} M · ${num(d.totals.total.girls)} F`)}
        </div>

        <div class="ov-charts">
          <div>
            <div class="ov-chart-head"><h3 class="h-sm">Cursistas por curso</h3></div>
            <div class="bars">${d.courses.map(x => mfBar(x.course.name, x.sum, maxCur, x.sum.target.goal ? ` <span class="muted">/ ${num(x.sum.target.goal)}</span>` : '')).join('')}</div>
          </div>
          <div>
            <div class="ov-chart-head"><h3 class="h-sm">Total do CLJ por curso</h3></div>
            <div class="bars">${d.courses.map(x => mfBar(x.course.name, x.mont.total, maxCLJ)).join('')}</div>
          </div>
          <div class="ov-wide">
            <div class="ov-chart-head"><h3 class="h-sm">Pessoas por grupo (todos os cursos)</h3></div>
            <div class="bars">${groupRows.map(g => mfBar(g.label, g.t, maxGroup)).join('')}</div>
          </div>
        </div>

        <div class="ov-chart-head ov-parish-head">
          <h3 class="h-sm">Paróquias nos cursos</h3>
          <span class="muted small">Ordenadas por número de cursos. Clique no nome para ver os grupos. A barra mostra os cursistas somados.</span>
        </div>
        ${d.parishes.length ? `<div class="ov-parishes">${d.parishes.map(parishRow).join('')}</div>`
          : '<p class="muted center pad">Nenhuma paróquia selecionada nos cursos ainda.</p>'}
        <p class="muted small mt">A organização (coordenadores, bem-estar, liturgia, folclore…) não é dividida por paróquia, por isso só entra no total por grupo.</p>
      </section>`;
  }

  function courseCard(c, selected) {
    const s = getScenario(c);
    const sum = summaryOf(c, s);
    const mont = montagemOf(c, s);
    const coord = coordinatorOf(c);
    return `
      <article class="card ${selected ? 'is-selected' : ''}" data-course="${c.id}">
        <header class="card-head">
          <div>
            <h3>${esc(c.name)}${c.demo ? ' <span class="badge badge-demo">Demonstração</span>' : ''}</h3>
            <div class="muted small">${[c.edition && `Edição: ${esc(c.edition)}`, c.date && `Data: ${UI.dateBR(c.date)}`].filter(Boolean).join(' · ') || 'Sem edição ou data definida'}</div>
            ${coord ? `<div class="small">Coordenação: <strong>${esc(coord)}</strong></div>` : ''}
          </div>
          ${selected ? '<span class="badge badge-accent">Selecionado</span>' : ''}
        </header>
        <dl class="kv">
          <div><dt>Cursistas</dt><dd>${num(sum.total)}<small class="muted"> / ${num(sum.target.goal)}</small></dd></div>
          <div><dt>Interna</dt><dd>${num(mont.interna.total)}</dd></div>
          <div><dt>Externa</dt><dd>${num(mont.externa.total)}</dd></div>
          <div><dt>Total CLJ</dt><dd>${num(mont.total.total)}</dd></div>
        </dl>
        <div class="card-status">
          <span class="muted small">${plural(c.participantIds.length, 'paróquia', 'paróquias')} · ${plural(c.scenarios.length, 'cenário', 'cenários')} · em uso: <strong>${esc(s.name)}</strong></span>
          <span class="small">Cursistas ${statusPill(sum.remaining)}</span>
        </div>
        ${c.notes ? `<p class="card-notes">${esc(c.notes)}</p>` : ''}
        <footer class="card-actions">
          ${selected ? `<button class="btn btn-primary btn-sm" data-act="open">${icon('grid')}<span>Montagem</span></button>`
            : `<button class="btn btn-secondary btn-sm" data-act="select">${icon('check')}<span>Selecionar</span></button>`}
          <div class="toolbar-spacer"></div>
          <button class="icon-btn" data-act="team" title="Equipe (cargos e nomes)" aria-label="Equipe do curso">${icon('users')}</button>
          <button class="icon-btn" data-act="edit" title="Editar" aria-label="Editar curso">${icon('edit')}</button>
          <button class="icon-btn" data-act="duplicate" title="Duplicar" aria-label="Duplicar curso">${icon('copy')}</button>
          <button class="icon-btn danger" data-act="delete" title="Excluir" aria-label="Excluir curso">${icon('trash')}</button>
        </footer>
      </article>`;
  }

  function openCourseForm(c) {
    const editing = !!c;
    const v = c || { name: '', edition: '', date: '', goal: '', boys: '', girls: '', notes: '' };
    const coord = editing ? coordinatorOf(c) : '';
    const s = editing ? getScenario(c) : null;
    UI.modal({
      title: editing ? 'Editar curso' : 'Novo curso',
      size: 'lg',
      body: `
        <form class="form" novalidate>
          <div class="form-grid">
            <div class="field"><label for="f-name">Nome do curso *</label><input id="f-name" name="name" maxlength="120" value="${esc(v.name)}" placeholder="Ex.: Curso CLJ 2027"></div>
            <div class="field"><label for="f-edition">Edição / número</label><input id="f-edition" name="edition" maxlength="40" value="${esc(v.edition)}" placeholder="Ex.: 45º CLJ"></div>
          </div>
          <div class="form-grid">
            <div class="field"><label for="f-date">Data prevista <span class="muted">(opcional)</span></label><input id="f-date" name="date" type="date" value="${esc(v.date)}"></div>
            <div class="field"><label for="f-coord">Coordenador(a) do curso <span class="muted">(opcional)</span></label><input id="f-coord" name="coordinator" maxlength="120" value="${esc(coord)}"></div>
          </div>
          <h3 class="h-sm">Vagas de cursistas</h3>
          ${targetFieldsHtml(v)}
          <p class="hint">Tios, monitores e organização são definidos na tela de Montagem, depois de selecionar as paróquias.</p>
          ${editing ? `<label class="check"><input type="checkbox" name="applyToScenario" checked><span>Aplicar meta, meninos e meninas também ao cenário em uso (<strong>${esc(s.name)}</strong>)</span></label>`
            : '<p class="hint">Um "Cenário principal" será criado com estas metas. Você poderá criar outros cenários depois.</p>'}
          <div class="field"><label for="f-notes">Observações gerais</label><textarea id="f-notes" name="notes" rows="3" maxlength="2000">${esc(v.notes)}</textarea></div>
        </form>`,
      onOpen: root => bindTargetFields(root),
      actions: [
        { label: 'Cancelar' },
        {
          label: editing ? 'Salvar alterações' : 'Criar curso', variant: 'primary', icon: 'check',
          onClick: (close, root) => {
            const form = root.querySelector('form');
            const d = UI.formData(form);
            const errors = {};
            if (!d.name.trim()) errors.name = 'Informe o nome do curso.';
            const t = readTargets(d, errors);
            if (d.date && !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) errors.date = 'Data inválida.';
            if (!UI.showFieldErrors(form, errors)) return false;

            const data = { name: d.name.trim(), edition: d.edition.trim(), date: d.date, notes: d.notes.trim(), ...t };
            if (editing) {
              Object.assign(c, data, { updatedAt: Store.nowIso() });
              if (d.applyToScenario) Object.assign(s, t);
              setCoordinator(c, d.coordinator.trim());
              commit('Curso atualizado.');
            } else {
              const nc = Store.newCourse(data);
              setCoordinator(nc, d.coordinator.trim());
              state.courses.push(nc);
              state.selectedCourseId = nc.id;
              commit(`Curso "${nc.name}" criado. Agora selecione as paróquias que vão participar.`);
              go('distribuicao');
            }
          }
        }
      ]
    });
  }

  function cloneScenario(s, name, keepAllocations) {
    const n = JSON.parse(JSON.stringify(s));
    n.id = Store.uid('cen');
    n.name = name;
    n.createdAt = Store.nowIso();
    if (!keepAllocations) {
      n.allocations = {};
      n.groups = Object.fromEntries(Store.EXTRA_GROUP_KEYS.map(k => [k, {}]));
    }
    return n;
  }

  /* ---------- Equipe do curso: cargo e nome (tudo opcional) ---------- */
  function openTeamForm(c) {
    // Cópia de trabalho: só é gravada ao salvar.
    let rows = (c.team && c.team.length ? c.team : Store.defaultTeam()).map(t => Object.assign({}, t));
    const sections = Store.TEAM_TEMPLATE.map(t => t[0]);
    rows.forEach(r => { if (r.section && !sections.includes(r.section)) sections.push(r.section); });

    const bodyHtml = () => sections.map(sec => {
      const list = rows.filter(r => r.section === sec);
      return `
        <fieldset class="team-section">
          <legend>${esc(sec)}</legend>
          ${list.map(r => `
            <div class="team-row" data-row="${r.id}">
              <input data-f="role" value="${esc(r.role)}" placeholder="Cargo" aria-label="Cargo" maxlength="80">
              <input data-f="name" value="${esc(r.name)}" placeholder="Nome (opcional)" aria-label="Nome" maxlength="120">
              <button type="button" class="icon-btn danger" data-del title="Remover linha" aria-label="Remover linha">${icon('x')}</button>
            </div>`).join('') || '<p class="muted small">Nenhuma pessoa nesta seção.</p>'}
          <button type="button" class="btn btn-ghost btn-sm" data-add="${esc(sec)}">${icon('plus')}<span>Adicionar</span></button>
        </fieldset>`;
    }).join('');

    const syncInputs = root => root.querySelectorAll('[data-row]').forEach(div => {
      const r = rows.find(x => x.id === div.dataset.row);
      div.querySelectorAll('[data-f]').forEach(inp => { r[inp.dataset.f] = inp.value; });
    });
    const paint = root => {
      const host = root.querySelector('#team-body');
      host.innerHTML = bodyHtml();
      host.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
        syncInputs(root);
        rows.push({ id: Store.uid('eq'), section: b.dataset.add, role: '', name: '' });
        paint(root);
        const last = Array.from(root.querySelectorAll(`[data-row]`)).find(d => d.dataset.row === rows[rows.length - 1].id);
        if (last) last.querySelector('input').focus();
      }));
      host.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
        syncInputs(root);
        rows = rows.filter(r => r.id !== b.closest('[data-row]').dataset.row);
        paint(root);
      }));
    };

    UI.modal({
      title: `Equipe — ${c.name}`,
      size: 'lg',
      body: `<p class="muted small">Cargos e nomes da equipe do curso. Tudo é opcional: preencha só o que já estiver definido.</p><div id="team-body" class="team-body"></div>`,
      onOpen: root => paint(root),
      actions: [
        { label: 'Cancelar' },
        {
          label: 'Salvar equipe', variant: 'primary', icon: 'check',
          onClick: (close, root) => {
            syncInputs(root);
            c.team = rows
              .map(r => ({ id: r.id, section: r.section, role: r.role.trim(), name: r.name.trim() }))
              .filter(r => r.role || r.name);
            c.updatedAt = Store.nowIso();
            commit('Equipe salva.');
          }
        }
      ]
    });
  }

  function duplicateCourse(c) {
    UI.modal({
      title: 'Duplicar curso',
      body: `
        <form class="form" novalidate>
          <p class="muted">Cria um novo curso independente, com os mesmos dados e cenários. Alterações na cópia não afetam o original.</p>
          <div class="field"><label for="f-name">Nome do novo curso *</label><input id="f-name" name="name" maxlength="120" value="${esc('Cópia de ' + c.name)}"></div>
          <div class="field"><label for="f-edition">Edição / número</label><input id="f-edition" name="edition" maxlength="40" value="${esc(c.edition)}"></div>
          <label class="check"><input type="checkbox" name="keep" checked><span>Copiar também as quantidades (cursistas, tios e monitores)</span></label>
          <label class="check"><input type="checkbox" name="keepNames"><span>Copiar também os nomes da equipe (os cargos são sempre copiados)</span></label>
        </form>`,
      actions: [
        { label: 'Cancelar' },
        {
          label: 'Duplicar', variant: 'primary', icon: 'copy',
          onClick: (close, root) => {
            const form = root.querySelector('form');
            const d = UI.formData(form);
            if (!UI.showFieldErrors(form, d.name.trim() ? {} : { name: 'Informe o nome do novo curso.' })) return false;
            const n = JSON.parse(JSON.stringify(c));
            n.id = Store.uid('cur');
            n.name = d.name.trim();
            n.edition = d.edition.trim();
            n.demo = false;
            n.createdAt = n.updatedAt = Store.nowIso();
            n.team = (n.team || []).map(t => Object.assign(t, { id: Store.uid('eq'), name: d.keepNames ? t.name : '' }));
            const activeIndex = c.scenarios.findIndex(s => s.id === c.activeScenarioId);
            n.scenarios = c.scenarios.map(s => cloneScenario(s, s.name, d.keep));
            n.activeScenarioId = n.scenarios[Math.max(0, activeIndex)].id;
            state.courses.push(n);
            state.selectedCourseId = n.id;
            commit(`Curso duplicado como "${n.name}" e selecionado.`);
          }
        }
      ]
    });
  }

  async function deleteCourse(c) {
    const ok = await UI.confirm({
      title: 'Excluir curso',
      message: `<p>Deseja excluir o curso <strong>${esc(c.name)}</strong> e todos os seus ${plural(c.scenarios.length, 'cenário', 'cenários')} e distribuições?</p><p class="mt">Esta ação não pode ser desfeita. Se quiser guardar uma cópia, faça um backup antes.</p>`,
      confirmLabel: 'Excluir curso', danger: true
    });
    if (!ok) return;
    state.courses = state.courses.filter(x => x.id !== c.id);
    if (state.selectedCourseId === c.id) state.selectedCourseId = state.courses[0] ? state.courses[0].id : null;
    commit('Curso excluído.');
  }

  /* =======================================================================
   * MONTAGEM (distribuição por paróquia, equipes e organização)
   * ===================================================================== */
  const ORG_TAB = 'organizacao';

  function renderDistribution(el) {
    if (!requireCourse(el)) return;
    const c = getCourse(), s = getScenario(c);
    const tab = GROUPS.some(g => g.key === ui.distTab) || ui.distTab === ORG_TAB ? ui.distTab : 'cursistas';
    ui.distTab = tab;

    // Primeiro passo: escolher as paróquias que vão participar.
    if (!c.participantIds.length) {
      el.innerHTML = `
        <div class="page-intro"><div><h2>${esc(courseLabel(c))}</h2><p class="muted">Cenário <strong>${esc(s.name)}</strong></p></div></div>
        <div class="panel">${state.parishes.some(p => p.active)
          ? `<div class="empty"><div class="empty-icon">${icon('church')}</div><h3>Quais paróquias vão participar?</h3>
              <p>Selecione as paróquias deste curso. Depois você distribui cursistas, tios e monitores entre elas.</p>
              <button class="btn btn-primary" id="pick-parishes">${icon('check')}<span>Selecionar paróquias</span></button></div>`
          : emptyState('church', 'Nenhuma paróquia ativa cadastrada', 'Cadastre as paróquias antes de montar o curso.', 'Cadastrar paróquias', 'paroquias')}
        </div>`;
      bindGo(el);
      const b = el.querySelector('#pick-parishes');
      if (b) b.addEventListener('click', () => openParishPicker(c));
      return;
    }

    const tabs = GROUPS.map(g => ({ key: g.key, label: g.label })).concat({ key: ORG_TAB, label: 'Organização' });
    el.innerHTML = `
      <div class="page-intro">
        <div>
          <h2>${esc(courseLabel(c))}</h2>
          <p class="muted">Cenário <strong>${esc(s.name)}</strong> · ${plural(c.participantIds.length, 'paróquia participante', 'paróquias participantes')}. Edite os números direto na tabela; os totais são recalculados na hora.</p>
        </div>
        <button class="btn btn-secondary" id="pick-parishes">${icon('church')}<span>Paróquias do curso</span></button>
      </div>

      <section id="mont-strip" class="mont-strip"></section>

      <nav class="tabs" role="tablist" aria-label="Grupos da montagem">
        ${tabs.map(t => `<button role="tab" class="tab ${t.key === tab ? 'is-active' : ''}" aria-selected="${t.key === tab}" data-tab="${t.key}">${esc(t.label)} <span class="tab-count" data-count="${t.key}"></span></button>`).join('')}
      </nav>

      <div id="tab-content"></div>`;

    el.querySelector('#pick-parishes').addEventListener('click', () => openParishPicker(c));
    el.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { ui.distTab = b.dataset.tab; render(); }));

    const content = el.querySelector('#tab-content');
    if (tab === ORG_TAB) renderOrganizationTab(el, content, c, s);
    else renderGroupTab(el, content, c, s, getGroup(tab));
    updateMontagemStrip(el, c, s);
  }

  /** Faixa com Interna, Externa e Total do CLJ + contagem em cada aba. */
  function updateMontagemStrip(el, c, s) {
    const m = montagemOf(c, s);
    const box = (label, v, cls) => `<div class="mont-box ${cls || ''}"><span>${label}</span><strong>${num(v.total)}</strong><small>${num(v.boys)} masc. · ${num(v.girls)} fem.</small></div>`;
    el.querySelector('#mont-strip').innerHTML = box('Interna', m.interna) + box('Externa', m.externa) + box('Total do CLJ', m.total, 'is-total');
    m.groups.forEach(g => { const b = el.querySelector(`[data-count="${g.key}"]`); if (b) b.textContent = num(g.total); });
    const ob = el.querySelector(`[data-count="${ORG_TAB}"]`);
    if (ob) ob.textContent = num(m.org.total.total);
  }

  /* ---------- Aba de um grupo por paróquia ---------- */
  function renderGroupTab(el, host, c, s, g) {
    const rows = distributionRows(c, s, g.key);
    const isCursistas = g.key === 'cursistas';
    host.innerHTML = `
      ${isCursistas ? '<section id="dist-summary"></section>' : `<p class="muted small">${esc(g.label)} por paróquia (${g.area === 'interna' ? 'equipe interna' : 'equipe externa'}).</p>`}
      <div class="toolbar">
        <div class="search">${icon('search')}<input type="search" id="dist-search" placeholder="Filtrar paróquia…" value="${esc(ui.distSearch)}" aria-label="Filtrar paróquia"></div>
        <div class="toolbar-spacer"></div>
        <button class="btn btn-secondary" id="clear-dist" ${rows.some(r => r.total) ? '' : 'disabled'}>${icon('eraser')}<span>Zerar</span></button>
        ${isCursistas
          ? `<button class="btn btn-primary" id="auto-dist">${icon('wand')}<span>Distribuição automática</span></button>`
          : `<button class="btn btn-primary" id="fill-dist">${icon('wand')}<span>Preencher todas…</span></button>`}
      </div>
      <div class="panel no-pad">
        <div class="table-wrap">
          <table class="table dist-table table-cards">
            <thead><tr><th>Paróquia</th><th class="num">${g.m}</th><th class="num">${g.f}</th><th class="num">Total</th><th class="right"><span class="sr-only">Ações</span></th></tr></thead>
            <tbody id="dist-body">
              ${rows.map(r => `
                <tr data-id="${r.id}" class="${r.total === 0 ? 'is-empty' : ''} ${r.flag ? 'is-history' : ''}">
                  <td data-label="Paróquia">
                    <div class="cell-title">${esc(r.name)}
                      ${r.flag ? `<span class="badge badge-off" title="Mantida por possuir quantidades registradas">${r.flag}</span>` : ''}
                      ${isCursistas ? '<span class="badge badge-empty">sem vagas</span>' : ''}
                    </div>
                    ${r.city ? `<div class="muted small">${esc(r.city)}</div>` : ''}
                  </td>
                  <td data-label="${g.m}" class="num"><input class="qty boys" data-field="boys" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" value="${r.boys}" aria-label="${g.m} — ${esc(r.name)}"></td>
                  <td data-label="${g.f}" class="num"><input class="qty girls" data-field="girls" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" value="${r.girls}" aria-label="${g.f} — ${esc(r.name)}"></td>
                  <td data-label="Total" class="num"><strong data-total>${num(r.total)}</strong></td>
                  <td class="right actions">
                    <button class="icon-btn" data-act="remove" title="Tirar do curso" aria-label="Tirar ${esc(r.name)} deste curso">${icon('ban')}</button>
                  </td>
                </tr>`).join('')}
            </tbody>
            <tfoot id="dist-foot"></tfoot>
          </table>
        </div>
      </div>`;

    const refresh = () => { updateGroupFoot(el, c, s, g); updateMontagemStrip(el, c, s); renderContext(); };
    refresh();
    applyDistFilter(el);

    el.querySelector('#dist-search').addEventListener('input', e => { ui.distSearch = e.target.value; applyDistFilter(el); });
    el.querySelector('#clear-dist').addEventListener('click', () => clearGroup(c, s, g));
    if (isCursistas) el.querySelector('#auto-dist').addEventListener('click', () => openAutoDistribution(c, s));
    else el.querySelector('#fill-dist').addEventListener('click', () => openFillGroup(c, s, g));

    const body = el.querySelector('#dist-body');
    body.addEventListener('click', e => {
      const b = e.target.closest('[data-act=remove]');
      if (b) removeParishFromCourse(c, getParish(b.closest('tr').dataset.id));
    });
    bindQtyInputs(body, input => {
      const tr = input.closest('tr');
      setAlloc(s, tr.dataset.id, input.dataset.field, input.value, g.key);
      const a = allocOf(s, tr.dataset.id, g.key);
      tr.querySelector('[data-total]').textContent = num(a.boys + a.girls);
      tr.classList.toggle('is-empty', a.boys + a.girls === 0);
      persist();
      refresh();
    });
  }

  /** Comportamento dos campos numéricos: só inteiros, setas somam/subtraem, Enter desce. */
  function bindQtyInputs(body, onChange) {
    body.addEventListener('focusin', e => { if (e.target.classList.contains('qty')) e.target.select(); });
    body.addEventListener('input', e => {
      const input = e.target;
      if (!input.classList.contains('qty')) return;
      const clean = input.value.replace(/\D/g, '').slice(0, 4);
      if (clean !== input.value) input.value = clean;
      onChange(input);
    });
    body.addEventListener('blur', e => {
      const input = e.target;
      if (input.classList && input.classList.contains('qty') && input.value === '') input.value = '0';
    }, true);
    body.addEventListener('keydown', e => {
      const input = e.target;
      if (!input.classList.contains('qty')) return;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const v = Calc.toNonNegInt(input.value) + (e.key === 'ArrowUp' ? 1 : -1);
        input.value = Math.max(0, Math.min(MAX_VAGAS, v));
        onChange(input);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const inputs = Array.from(body.querySelectorAll(`.qty[data-field=${input.dataset.field}]`)).filter(i => i.closest('tr').style.display !== 'none');
        const next = inputs[inputs.indexOf(input) + 1];
        if (next) next.focus();
      }
    });
  }

  /** Rodapé da tabela do grupo (e, para cursistas, cartões de meta e alertas). */
  function updateGroupFoot(el, c, s, g) {
    const rows = distributionRows(c, s, g.key);
    const foot = el.querySelector('#dist-foot');
    if (g.key !== 'cursistas') {
      const t = rows.reduce((a, r) => ({ boys: a.boys + r.boys, girls: a.girls + r.girls }), { boys: 0, girls: 0 });
      foot.innerHTML = `<tr class="total-row"><th>TOTAL</th><td class="num" data-label="${g.m}">${num(t.boys)}</td><td class="num" data-label="${g.f}">${num(t.girls)}</td><td class="num" data-label="Total">${num(t.boys + t.girls)}</td><td></td></tr>`;
      return;
    }
    const sum = Calc.summarize(rows, s);
    const card = (label, value, goal, diff, kind) => `
      <div class="sum-card ${kind}">
        <div class="sum-label">${label}</div>
        <div class="sum-value"><strong>${num(value)}</strong><span> / ${num(goal)}</span></div>
        <div class="sum-foot">${diff === 0 ? `<span class="ok">${icon('check')}Completo</span>`
          : diff > 0 ? `<span class="warn">${plural(diff, 'disponível', 'disponíveis')}</span>`
          : `<span class="danger">${icon('alert')}${num(-diff)} acima</span>`}</div>
        <div class="progress ${value > goal ? 'is-over' : ''}"><div class="progress-fill ${kind}" style="width:${goal ? Math.min(100, (value / goal) * 100) : 0}%"></div></div>
      </div>`;
    el.querySelector('#dist-summary').innerHTML = `
      <div class="sum-grid">
        ${card('Meninos', sum.boys, sum.target.boys, sum.remainingBoys, 'boys')}
        ${card('Meninas', sum.girls, sum.target.girls, sum.remainingGirls, 'girls')}
        ${card('Total de cursistas', sum.total, sum.target.goal, sum.remaining, 'total')}
      </div>
      ${alertsHtml(c, s, rows, sum, false)}`;
    const cls = d => (d < 0 ? 'danger' : d === 0 ? 'ok' : '');
    foot.innerHTML = `
      <tr class="total-row"><th>TOTAL</th><td class="num" data-label="Meninos">${num(sum.boys)}</td><td class="num" data-label="Meninas">${num(sum.girls)}</td><td class="num" data-label="Total">${num(sum.total)}</td><td></td></tr>
      <tr class="meta-row"><th>Meta</th><td class="num" data-label="Meninos">${num(sum.target.boys)}</td><td class="num" data-label="Meninas">${num(sum.target.girls)}</td><td class="num" data-label="Total">${num(sum.target.goal)}</td><td></td></tr>
      <tr class="meta-row"><th>Disponíveis</th>
        <td class="num ${cls(sum.remainingBoys)}" data-label="Meninos">${signedRemaining(sum.remainingBoys)}</td>
        <td class="num ${cls(sum.remainingGirls)}" data-label="Meninas">${signedRemaining(sum.remainingGirls)}</td>
        <td class="num ${cls(sum.remaining)}" data-label="Total">${signedRemaining(sum.remaining)}</td><td></td></tr>`;
  }
  function signedRemaining(n) { return n < 0 ? `${signed(n)} (excesso)` : num(n); }

  function applyDistFilter(el) {
    const q = normalizeText(ui.distSearch);
    el.querySelectorAll('#dist-body tr').forEach(tr => {
      const p = getParish(tr.dataset.id);
      tr.style.display = !q || (p && normalizeText(p.name).includes(q)) ? '' : 'none';
    });
  }

  /* ---------- Aba Organização (por função, não por paróquia) ---------- */
  function renderOrganizationTab(el, host, c, s) {
    s.organization = s.organization || [];
    const areaSel = o => `<select data-org="area" aria-label="Área">
        <option value="interna" ${o.area === 'interna' ? 'selected' : ''}>Interna</option>
        <option value="externa" ${o.area === 'externa' ? 'selected' : ''}>Externa</option></select>`;
    host.innerHTML = `
      <p class="muted small">Pessoas da organização, por função. Cada função conta na equipe interna ou na externa.</p>
      <div class="toolbar"><div class="toolbar-spacer"></div>
        <button class="btn btn-primary" id="org-add">${icon('plus')}<span>Adicionar função</span></button></div>
      <div class="panel no-pad">
        <div class="table-wrap">
          <table class="table dist-table table-cards org-table">
            <thead><tr><th>Função</th><th>Área</th><th class="num">Homens</th><th class="num">Mulheres</th><th class="num">Total</th><th class="right"><span class="sr-only">Ações</span></th></tr></thead>
            <tbody id="dist-body">
              ${s.organization.map(o => `
                <tr data-org-id="${o.id}">
                  <td data-label="Função"><input data-org="name" value="${esc(o.name)}" maxlength="60" aria-label="Nome da função"></td>
                  <td data-label="Área">${areaSel(o)}</td>
                  <td data-label="Homens" class="num"><input class="qty boys" data-field="boys" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" value="${o.boys}" aria-label="Homens — ${esc(o.name)}"></td>
                  <td data-label="Mulheres" class="num"><input class="qty girls" data-field="girls" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="4" value="${o.girls}" aria-label="Mulheres — ${esc(o.name)}"></td>
                  <td data-label="Total" class="num"><strong data-total>${num(o.boys + o.girls)}</strong></td>
                  <td class="right actions"><button class="icon-btn danger" data-act="org-del" title="Remover função" aria-label="Remover ${esc(o.name)}">${icon('trash')}</button></td>
                </tr>`).join('') || '<tr class="no-card"><td colspan="6" class="center muted pad">Nenhuma função cadastrada.</td></tr>'}
            </tbody>
            <tfoot id="dist-foot"></tfoot>
          </table>
        </div>
      </div>`;

    const refresh = () => {
      const m = montagemOf(c, s);
      const r = (label, v) => `<tr class="meta-row"><th colspan="2">${label}</th><td class="num" data-label="Homens">${num(v.boys)}</td><td class="num" data-label="Mulheres">${num(v.girls)}</td><td class="num" data-label="Total">${num(v.total)}</td><td></td></tr>`;
      el.querySelector('#dist-foot').innerHTML = r('Organização interna', m.org.interna) + r('Organização externa', m.org.externa)
        + `<tr class="total-row"><th colspan="2">TOTAL</th><td class="num" data-label="Homens">${num(m.org.total.boys)}</td><td class="num" data-label="Mulheres">${num(m.org.total.girls)}</td><td class="num" data-label="Total">${num(m.org.total.total)}</td><td></td></tr>`;
      updateMontagemStrip(el, c, s);
    };
    refresh();

    const orgOf = node => s.organization.find(o => o.id === node.closest('tr').dataset.orgId);
    const body = el.querySelector('#dist-body');
    el.querySelector('#org-add').addEventListener('click', () => {
      s.organization.push({ id: Store.uid('org'), name: 'Nova função', area: 'interna', boys: 0, girls: 0 });
      persist();
      render();
      const inputs = document.querySelectorAll('[data-org=name]');
      if (inputs.length) { inputs[inputs.length - 1].focus(); inputs[inputs.length - 1].select(); }
    });
    body.addEventListener('click', async e => {
      const b = e.target.closest('[data-act=org-del]');
      if (!b) return;
      const o = orgOf(b);
      const ok = await UI.confirm({ title: 'Remover função', message: `<p>Remover <strong>${esc(o.name)}</strong> da organização deste cenário?</p>`, confirmLabel: 'Remover', danger: true });
      if (!ok) return;
      s.organization = s.organization.filter(x => x.id !== o.id);
      commit('Função removida.');
    });
    body.addEventListener('change', e => {
      if (e.target.dataset.org === 'area') { orgOf(e.target).area = e.target.value; persist(); refresh(); }
    });
    body.addEventListener('input', e => {
      if (e.target.dataset.org === 'name') { orgOf(e.target).name = e.target.value.trim() || 'Função'; persist(); }
    });
    bindQtyInputs(body, input => {
      const o = orgOf(input);
      o[input.dataset.field] = Math.min(MAX_VAGAS, Calc.toNonNegInt(input.value));
      input.closest('tr').querySelector('[data-total]').textContent = num(o.boys + o.girls);
      persist();
      refresh();
    });
  }

  /* ---------- Seleção das paróquias do curso ---------- */
  function openParishPicker(c) {
    const selected = new Set(c.participantIds);
    // Ativas + as já selecionadas (mesmo que tenham sido desativadas depois).
    const list = state.parishes.filter(p => p.active || selected.has(p.id)).sort(byName);
    const { root } = UI.modal({
      title: 'Paróquias do curso',
      size: 'lg',
      body: `
        <p class="muted small">Marque as paróquias que vão participar de <strong>${esc(c.name)}</strong>. Vale para todos os cenários do curso.</p>
        <div class="picker-tools">
          <div class="search">${icon('search')}<input type="search" id="pick-search" placeholder="Filtrar…" aria-label="Filtrar paróquias"></div>
          <button type="button" class="btn btn-ghost btn-sm" id="pick-all">Marcar todas</button>
          <button type="button" class="btn btn-ghost btn-sm" id="pick-none">Desmarcar todas</button>
        </div>
        <div class="picker-list">
          ${list.map(p => `<label class="picker-item" data-name="${esc(normalizeText(p.name + ' ' + p.city))}">
            <input type="checkbox" value="${p.id}" ${selected.has(p.id) ? 'checked' : ''}>
            <span><strong>${esc(p.name)}</strong>${p.city ? ` <span class="muted">· ${esc(p.city)}</span>` : ''}${p.active ? '' : ' <span class="badge badge-off">inativa</span>'}</span>
          </label>`).join('') || '<p class="muted">Nenhuma paróquia ativa cadastrada.</p>'}
        </div>
        <p class="hint" id="pick-count"></p>`,
      actions: [
        { label: 'Cancelar' },
        { label: 'Salvar seleção', variant: 'primary', icon: 'check', onClick: close => { save(close); return false; } }
      ]
    });
    const boxes = () => Array.from(root.querySelectorAll('.picker-item input'));
    const count = () => { root.querySelector('#pick-count').textContent = `${plural(boxes().filter(b => b.checked).length, 'paróquia selecionada', 'paróquias selecionadas')}.`; };
    root.querySelector('.picker-list').addEventListener('change', count);
    root.querySelector('#pick-search').addEventListener('input', e => {
      const q = normalizeText(e.target.value);
      root.querySelectorAll('.picker-item').forEach(l => { l.style.display = !q || l.dataset.name.includes(q) ? '' : 'none'; });
    });
    const setVisible = v => { boxes().forEach(b => { if (b.closest('.picker-item').style.display !== 'none') b.checked = v; }); count(); };
    root.querySelector('#pick-all').addEventListener('click', () => setVisible(true));
    root.querySelector('#pick-none').addEventListener('click', () => setVisible(false));
    count();

    async function save(close) {
      const chosen = boxes().filter(b => b.checked).map(b => b.value);
      const removed = c.participantIds.filter(id => !chosen.includes(id));
      const withValues = removed.filter(id => c.scenarios.some(s => hasAnyValue(s, id)));
      if (withValues.length) {
        const ok = await UI.confirm({
          title: 'Tirar paróquias com números lançados?',
          message: `<p>${withValues.map(id => `<strong>${esc(getParish(id).name)}</strong>`).join(', ')} já ${withValues.length === 1 ? 'tem' : 'têm'} cursistas, tios ou monitores lançados neste curso.</p><p class="mt">Esses números serão zerados em todos os cenários.</p>`,
          confirmLabel: 'Tirar e zerar', danger: true
        });
        if (!ok) return;
      }
      removed.forEach(id => c.scenarios.forEach(s => clearParish(s, id)));
      c.participantIds = chosen;
      close();
      commit(`${plural(chosen.length, 'paróquia participa', 'paróquias participam')} deste curso.`);
    }
  }

  async function removeParishFromCourse(c, p) {
    const withValues = c.scenarios.filter(s => hasAnyValue(s, p.id));
    const ok = await UI.confirm({
      title: 'Tirar paróquia do curso',
      message: `<p><strong>${esc(p.name)}</strong> continuará cadastrada, mas deixa de participar do curso <strong>${esc(c.name)}</strong>.</p>
        ${withValues.length ? `<p class="mt"><strong>Atenção:</strong> os cursistas, tios e monitores lançados para ela em ${plural(withValues.length, 'cenário', 'cenários')} serão zerados.</p>` : ''}`,
      confirmLabel: 'Tirar do curso', danger: withValues.length > 0
    });
    if (!ok) return;
    c.participantIds = c.participantIds.filter(id => id !== p.id);
    c.scenarios.forEach(s => clearParish(s, p.id));
    commit(`"${p.name}" não participa mais deste curso.`, 'info');
  }

  async function clearGroup(c, s, g) {
    const ok = await UI.confirm({
      title: `Zerar ${g.label.toLowerCase()}`,
      message: `<p>Os números de <strong>${esc(g.label.toLowerCase())}</strong> do cenário <strong>${esc(s.name)}</strong> serão zerados. Os outros grupos e cenários não mudam.</p>`,
      confirmLabel: 'Zerar', danger: true
    });
    if (!ok) return;
    if (g.key === 'cursistas') s.allocations = {}; else s.groups[g.key] = {};
    commit(`${g.label} zerados.`);
  }

  /** Preenche o mesmo número em todas as paróquias participantes (ex.: 1 casal de tios por paróquia). */
  function openFillGroup(c, s, g) {
    const parts = participants(c);
    UI.modal({
      title: `Preencher ${g.label.toLowerCase()}`,
      body: `
        <form class="form" novalidate>
          <p class="muted">Aplica os mesmos números às ${plural(parts.length, 'paróquia participante', 'paróquias participantes')}. Depois você pode ajustar cada uma na tabela.</p>
          <div class="form-grid">
            <div class="field"><label for="f-m">${g.m} por paróquia</label><input id="f-m" name="m" type="number" min="0" step="1" inputmode="numeric" value="1"></div>
            <div class="field"><label for="f-f">${g.f} por paróquia</label><input id="f-f" name="f" type="number" min="0" step="1" inputmode="numeric" value="1"></div>
          </div>
        </form>`,
      actions: [
        { label: 'Cancelar' },
        {
          label: 'Preencher', variant: 'primary', icon: 'check',
          onClick: (close, root) => {
            const form = root.querySelector('form');
            const d = UI.formData(form);
            const m = strictInt(d.m), f = strictInt(d.f);
            const errors = {};
            if (Number.isNaN(m) || m > MAX_VAGAS) errors.m = 'Use um número inteiro.';
            if (Number.isNaN(f) || f > MAX_VAGAS) errors.f = 'Use um número inteiro.';
            if (!UI.showFieldErrors(form, errors)) return false;
            const map = groupMap(s, g.key);
            const hasValues = parts.some(p => map[p.id]);
            const apply = () => {
              parts.forEach(p => { if (m + f > 0) map[p.id] = { boys: m, girls: f }; else delete map[p.id]; });
              commit(`${g.label} preenchidos.`);
            };
            if (!hasValues) { apply(); return; }
            close();
            UI.confirm({
              title: 'Substituir números atuais?',
              message: `<p>Algumas paróquias já têm números de ${esc(g.label.toLowerCase())}. Eles serão substituídos por ${num(m)} ${g.m.toLowerCase()} e ${num(f)} ${g.f.toLowerCase()}.</p>`,
              confirmLabel: 'Substituir', danger: true
            }).then(ok => { if (ok) apply(); });
          }
        }
      ]
    });
  }

  /* ---------- Distribuição automática ---------- */
  function openAutoDistribution(c, s) {
    const parts = participants(c);
    const history = distributionRows(c, s).filter(r => !r.participates && r.total > 0);
    let method = 'equal';
    const weights = {};
    parts.forEach(p => { weights[p.id] = s.weights[p.id] != null ? s.weights[p.id] : ''; });
    let preview = null;

    const { root } = UI.modal({
      title: 'Distribuição automática',
      size: 'xl',
      body: `
        <div class="auto-grid">
          <div>
            <h3 class="h-sm">1. Critério</h3>
            <div class="method-list">
              <label class="method"><input type="radio" name="method" value="equal" checked>
                <span><strong>Igualitária</strong><small>Divide as vagas igualmente entre as ${num(parts.length)} paróquias participantes.</small></span></label>
              <label class="method"><input type="radio" name="method" value="proportional">
                <span><strong>Proporcional por peso</strong><small>Informe um peso (ex.: nº de jovens) para cada paróquia. Quem tem peso maior recebe mais vagas.</small></span></label>
              <div class="method is-static">${icon('edit')}<span><strong>Manual</strong><small>Feche esta janela e digite as quantidades na tabela. Nada é alterado automaticamente.</small></span></div>
            </div>
            <div class="auto-targets">
              <div><span class="muted small">Meninos a distribuir</span><strong>${num(s.boys)}</strong></div>
              <div><span class="muted small">Meninas a distribuir</span><strong>${num(s.girls)}</strong></div>
              <div><span class="muted small">Total</span><strong>${num(s.boys + s.girls)}</strong></div>
            </div>
            <p class="hint">Valores definidos nas metas do cenário <strong>${esc(s.name)}</strong>. As sobras das divisões são entregues, uma a uma, às paróquias com maior fração (método do maior resto); em empate, segue a ordem alfabética, equilibrando meninos e meninas. Nenhuma vaga é perdida.</p>
            <div id="weights-box" hidden>
              <h3 class="h-sm">2. Pesos por paróquia</h3>
              <div class="weights">${parts.map(p => `
                <label class="weight-row"><span>${esc(p.name)}</span>
                  <input type="text" inputmode="decimal" data-weight="${p.id}" value="${esc(String(weights[p.id]).replace('.', ','))}" placeholder="0" aria-label="Peso de ${esc(p.name)}"></label>`).join('')}
              </div>
              <button type="button" class="btn btn-ghost btn-sm" id="weights-fill">${icon('undo')}<span>Preencher vazios com 1</span></button>
            </div>
          </div>
          <div>
            <h3 class="h-sm">Prévia</h3>
            <div id="auto-preview"></div>
          </div>
        </div>`,
      actions: [
        { label: 'Cancelar' },
        {
          label: 'Aplicar distribuição', variant: 'primary', icon: 'check',
          onClick: close => { applyAuto(close); return false; }
        }
      ]
    });

    const box = root.querySelector('#weights-box');
    const prevEl = root.querySelector('#auto-preview');

    function compute() {
      preview = null;
      if (s.boys + s.girls === 0) {
        prevEl.innerHTML = `<div class="alert alert-warn">${icon('alert')}<span>Este cenário não tem metas definidas. Defina-as em Cenários.</span></div>`;
        return;
      }
      try {
        preview = Calc.autoDistribute({ method, parishIds: parts.map(p => p.id), weights, boys: s.boys, girls: s.girls });
      } catch (err) {
        prevEl.innerHTML = `<div class="alert alert-warn">${icon('alert')}<span>${esc(err.message)}${method === 'proportional' ? ' Informe os pesos ao lado.' : ''}</span></div>`;
        return;
      }
      let tb = 0, tg = 0, cur = 0;
      const lines = parts.map(p => {
        const n = preview[p.id], a = allocOf(s, p.id);
        tb += n.boys; tg += n.girls; cur += a.boys + a.girls;
        const d = n.boys + n.girls - (a.boys + a.girls);
        return `<tr><td>${esc(p.name)}</td><td class="num muted">${num(a.boys + a.girls)}</td><td class="num">${num(n.boys)}</td><td class="num">${num(n.girls)}</td><td class="num"><strong>${num(n.boys + n.girls)}</strong></td>
          <td class="num ${d > 0 ? 'ok' : d < 0 ? 'danger' : 'muted'}">${signed(d)}</td></tr>`;
      }).join('');
      prevEl.innerHTML = `
        ${history.length ? `<div class="alert alert-info">${icon('info')}<span>As vagas de ${plural(history.length, 'paróquia inativa/fora da edição', 'paróquias inativas/fora da edição')} serão removidas deste cenário.</span></div>` : ''}
        <div class="table-wrap preview-wrap">
          <table class="table table-compact">
            <thead><tr><th>Paróquia</th><th class="num">Atual</th><th class="num">Meninos</th><th class="num">Meninas</th><th class="num">Novo total</th><th class="num">Dif.</th></tr></thead>
            <tbody>${lines}</tbody>
            <tfoot><tr class="total-row"><th>TOTAL</th><td class="num">${num(cur + history.reduce((x, r) => x + r.total, 0))}</td><td class="num">${num(tb)}</td><td class="num">${num(tg)}</td><td class="num">${num(tb + tg)}</td><td></td></tr></tfoot>
          </table>
        </div>
        <p class="hint ${tb === s.boys && tg === s.girls ? 'is-ok' : 'is-warning'}">Conferência: ${num(tb)} meninos + ${num(tg)} meninas = ${num(tb + tg)} vagas ${tb === s.boys && tg === s.girls ? '✓ igual à meta' : '(diferente da meta)'}.</p>`;
    }

    root.querySelectorAll('[name=method]').forEach(r => r.addEventListener('change', () => {
      method = r.value;
      box.hidden = method !== 'proportional';
      compute();
    }));
    root.querySelectorAll('[data-weight]').forEach(inp => inp.addEventListener('input', () => {
      inp.value = inp.value.replace(/[^\d,.]/g, '');
      weights[inp.dataset.weight] = inp.value;
      compute();
    }));
    root.querySelector('#weights-fill').addEventListener('click', () => {
      root.querySelectorAll('[data-weight]').forEach(inp => {
        if (!Calc.toWeight(inp.value)) { inp.value = '1'; weights[inp.dataset.weight] = '1'; }
      });
      compute();
    });
    compute();

    async function applyAuto(close) {
      if (!preview) { UI.toast('Não há uma prévia válida para aplicar.', 'error'); return; }
      const hasCurrent = Object.keys(s.allocations).length > 0;
      if (hasCurrent) {
        const ok = await UI.confirm({
          title: 'Substituir distribuição atual?',
          message: `<p>O cenário <strong>${esc(s.name)}</strong> já possui vagas distribuídas. Elas serão <strong>substituídas</strong> pela prévia.</p><p class="mt">Dica: para manter a distribuição atual, duplique o cenário antes.</p>`,
          confirmLabel: 'Substituir', danger: true
        });
        if (!ok) return;
      }
      if (method === 'proportional') {
        parts.forEach(p => { const w = Calc.toWeight(weights[p.id]); if (w > 0) s.weights[p.id] = w; else delete s.weights[p.id]; });
      }
      s.allocations = {};
      Object.keys(preview).forEach(pid => {
        const a = preview[pid];
        if (a.boys + a.girls > 0) s.allocations[pid] = { boys: a.boys, girls: a.girls };
      });
      close();
      commit(`Distribuição ${method === 'equal' ? 'igualitária' : 'proporcional'} aplicada ao cenário "${s.name}".`);
    }
  }

  /* =======================================================================
   * CENÁRIOS
   * ===================================================================== */
  function renderScenarios(el) {
    if (!requireCourse(el)) return;
    const c = getCourse();
    ui.compareIds = ui.compareIds.filter(id => c.scenarios.some(s => s.id === id));

    el.innerHTML = `
      <div class="toolbar">
        <p class="muted">Cenários de <strong>${esc(courseLabel(c))}</strong>. Cada cenário tem metas e distribuição próprias.</p>
        <div class="toolbar-spacer"></div>
        <button class="btn btn-primary" id="new-scenario">${icon('plus')}<span>Novo cenário</span></button>
      </div>
      <div class="cards">${c.scenarios.map(s => scenarioCard(c, s)).join('')}</div>
      <section class="panel" id="compare"></section>`;

    el.querySelector('#new-scenario').addEventListener('click', () => openScenarioForm(c));
    el.querySelectorAll('[data-scenario]').forEach(card => {
      const s = getScenario(c, card.dataset.scenario);
      card.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
        const act = b.dataset.act;
        if (act === 'use') selectScenario(s.id, `Cenário "${s.name}" em uso.`);
        if (act === 'open') go('distribuicao');
        if (act === 'edit') openScenarioForm(c, s);
        if (act === 'duplicate') duplicateScenario(c, s);
        if (act === 'delete') deleteScenario(c, s);
      }));
      card.querySelector('[data-compare]').addEventListener('change', e => {
        if (e.target.checked) { if (!ui.compareIds.includes(s.id)) ui.compareIds.push(s.id); }
        else ui.compareIds = ui.compareIds.filter(id => id !== s.id);
        renderCompare(el, c);
      });
    });
    renderCompare(el, c);
  }

  function scenarioCard(c, s) {
    const sum = summaryOf(c, s);
    const active = c.activeScenarioId === s.id;
    return `
      <article class="card ${active ? 'is-selected' : ''}" data-scenario="${s.id}">
        <header class="card-head">
          <div><h3>${esc(s.name)}</h3>${s.notes ? `<div class="muted small">${esc(s.notes)}</div>` : ''}</div>
          ${active ? '<span class="badge badge-accent">Em uso</span>' : ''}
        </header>
        <dl class="kv">
          <div><dt>Meta</dt><dd>${num(s.goal)}</dd></div>
          <div><dt>Meninos</dt><dd>${num(s.boys)}</dd></div>
          <div><dt>Meninas</dt><dd>${num(s.girls)}</dd></div>
          <div><dt>Total CLJ</dt><dd>${num(montagemOf(c, s).total.total)}</dd></div>
        </dl>
        <div class="card-status">${statusPill(sum.remaining)}
          <label class="check small"><input type="checkbox" data-compare ${ui.compareIds.includes(s.id) ? 'checked' : ''}><span>Comparar</span></label>
        </div>
        <footer class="card-actions">
          ${active ? `<button class="btn btn-primary btn-sm" data-act="open">${icon('grid')}<span>Distribuir vagas</span></button>`
            : `<button class="btn btn-secondary btn-sm" data-act="use">${icon('check')}<span>Usar este cenário</span></button>`}
          <div class="toolbar-spacer"></div>
          <button class="icon-btn" data-act="edit" title="Editar" aria-label="Editar cenário">${icon('edit')}</button>
          <button class="icon-btn" data-act="duplicate" title="Duplicar" aria-label="Duplicar cenário">${icon('copy')}</button>
          <button class="icon-btn danger" data-act="delete" title="Excluir" aria-label="Excluir cenário" ${c.scenarios.length === 1 ? 'disabled' : ''}>${icon('trash')}</button>
        </footer>
      </article>`;
  }

  function openScenarioForm(c, s) {
    const editing = !!s;
    const v = s || { name: '', goal: c.goal, boys: c.boys, girls: c.girls, notes: '' };
    UI.modal({
      title: editing ? 'Editar cenário' : 'Novo cenário',
      size: 'lg',
      body: `
        <form class="form" novalidate>
          <div class="field"><label for="f-name">Nome do cenário *</label><input id="f-name" name="name" maxlength="80" value="${esc(v.name)}" placeholder="Ex.: Cenário B — 180 cursistas"></div>
          ${targetFieldsHtml(v)}
          ${editing ? '' : `
          <div class="field"><label for="f-copy">Distribuição inicial</label>
            <select id="f-copy" name="copyFrom">
              <option value="">Começar vazio (só mantém as funções da organização)</option>
              ${c.scenarios.map(x => `<option value="${x.id}">Copiar tudo de "${esc(x.name)}"</option>`).join('')}
            </select></div>`}
          <div class="field"><label for="f-notes">Observações</label><textarea id="f-notes" name="notes" rows="2" maxlength="1000">${esc(v.notes)}</textarea></div>
        </form>`,
      onOpen: root => bindTargetFields(root),
      actions: [
        { label: 'Cancelar' },
        {
          label: editing ? 'Salvar alterações' : 'Criar cenário', variant: 'primary', icon: 'check',
          onClick: (close, root) => {
            const form = root.querySelector('form');
            const d = UI.formData(form);
            const errors = {};
            d.name = d.name.trim();
            if (!d.name) errors.name = 'Informe o nome do cenário.';
            else if (c.scenarios.some(x => x.id !== (s && s.id) && normalizeText(x.name) === normalizeText(d.name))) errors.name = 'Já existe um cenário com este nome neste curso.';
            const t = readTargets(d, errors);
            if (!UI.showFieldErrors(form, errors)) return false;
            if (editing) {
              Object.assign(s, { name: d.name, notes: d.notes.trim() }, t);
              commit('Cenário atualizado.');
            } else {
              const src = d.copyFrom ? getScenario(c, d.copyFrom) : null;
              // Cenário vazio mantém as funções da organização do cenário em uso (só os números de paróquias começam zerados).
              const orgBase = getScenario(c).organization || [];
              const ns = src ? cloneScenario(src, d.name, true)
                : Store.newScenario({ name: d.name, organization: orgBase.map(o => Object.assign({}, o, { id: Store.uid('org') })) });
              Object.assign(ns, t, { notes: d.notes.trim() });
              c.scenarios.push(ns);
              c.activeScenarioId = ns.id;
              commit(`Cenário "${ns.name}" criado e colocado em uso.`);
            }
          }
        }
      ]
    });
  }

  function uniqueScenarioName(c, base) {
    let name = base, i = 2;
    while (c.scenarios.some(x => normalizeText(x.name) === normalizeText(name))) name = `${base} (${i++})`;
    return name;
  }

  function duplicateScenario(c, s) {
    const ns = cloneScenario(s, uniqueScenarioName(c, 'Cópia de ' + s.name), true);
    const idx = c.scenarios.indexOf(s);
    c.scenarios.splice(idx + 1, 0, ns);
    commit(`Cenário duplicado como "${ns.name}". A cópia é independente do original.`);
  }

  async function deleteScenario(c, s) {
    if (c.scenarios.length === 1) { UI.toast('O curso precisa ter pelo menos um cenário.', 'warning'); return; }
    const ok = await UI.confirm({
      title: 'Excluir cenário',
      message: `<p>Deseja excluir o cenário <strong>${esc(s.name)}</strong> e sua distribuição de vagas? Esta ação não pode ser desfeita.</p>`,
      confirmLabel: 'Excluir', danger: true
    });
    if (!ok) return;
    c.scenarios = c.scenarios.filter(x => x.id !== s.id);
    if (c.activeScenarioId === s.id) c.activeScenarioId = c.scenarios[0].id;
    ui.compareIds = ui.compareIds.filter(id => id !== s.id);
    commit('Cenário excluído.');
  }

  /* ---------- Comparação ---------- */
  function renderCompare(el, c) {
    const host = el.querySelector('#compare');
    const selected = c.scenarios.filter(s => ui.compareIds.includes(s.id));
    if (selected.length < 2) {
      host.innerHTML = `
        <div class="panel-head"><h2>${icon('compare')} Comparar cenários</h2></div>
        <p class="muted">Marque <strong>Comparar</strong> em dois ou mais cenários acima para ver as diferenças de vagas por paróquia.${c.scenarios.length < 2 ? ' Crie ou duplique um cenário para começar.' : ''}</p>`;
      return;
    }
    if (!selected.some(s => s.id === ui.compareBaseId)) ui.compareBaseId = selected[0].id;

    const rowsBy = {};
    const ids = new Set();
    selected.forEach(s => {
      const rows = distributionRows(c, s);
      rowsBy[s.id] = {};
      rows.forEach(r => { rowsBy[s.id][r.id] = { boys: r.boys, girls: r.girls }; ids.add(r.id); });
    });
    const parishIds = Array.from(ids).map(getParish).filter(Boolean).sort(byName).map(p => p.id);
    const cmp = Calc.compareScenarios(selected.map(s => ({ id: s.id, name: s.name, rows: rowsBy[s.id] })), parishIds, ui.compareBaseId);
    const monts = Object.fromEntries(selected.map(s => [s.id, montagemOf(c, s)]));
    const base = selected.find(s => s.id === cmp.baseId);
    const others = selected.filter(s => s.id !== cmp.baseId);
    const dcls = d => (d > 0 ? 'ok' : d < 0 ? 'danger' : 'muted');

    host.innerHTML = `
      <div class="panel-head">
        <h2>${icon('compare')} Comparação de cenários</h2>
        <label class="ctx-select inline"><span>Referência</span>
          <select id="cmp-base">${selected.map(s => `<option value="${s.id}" ${s.id === cmp.baseId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      </div>
      <div class="cmp-cards">
        ${selected.map(s => {
          const t = cmp.totals[s.id];
          const ch = cmp.changes[s.id];
          return `<div class="cmp-card ${s.id === cmp.baseId ? 'is-base' : ''}">
            <div class="cmp-name">${esc(s.name)} ${s.id === cmp.baseId ? '<span class="badge badge-accent">Referência</span>' : ''}</div>
            <div class="cmp-total">${num(t.total)} <small>cursistas</small></div>
            <div class="small">${num(t.boys)} meninos · ${num(t.girls)} meninas</div>
            <div class="small muted">Meta: ${num(s.goal)} · Total do CLJ: ${num(monts[s.id].total.total)}</div>
            ${ch ? `<div class="cmp-diff ${dcls(ch.totalDiff.total)}">${signed(ch.totalDiff.total)} cursistas vs. referência <span class="muted">(${signed(ch.totalDiff.boys)} M · ${signed(ch.totalDiff.girls)} F)</span></div>` : ''}
          </div>`;
        }).join('')}
      </div>

      <h3 class="h-sm">Montagem por grupo</h3>
      <div class="table-wrap">
        <table class="table table-compact cmp-table">
          <thead><tr><th>Grupo</th>${selected.map(s => `<th class="num ${s.id === cmp.baseId ? 'is-base' : ''}">${esc(s.name)}</th>`).join('')}${others.map(s => `<th class="num">Dif. ${esc(s.name)}</th>`).join('')}</tr></thead>
          <tbody>
            ${[...GROUPS.map(g => [g.label, m => m.groups.find(x => x.key === g.key).total, '']),
              ['Organização', m => m.org.total.total, ''],
              ['Total da interna', m => m.interna.total, 'subtotal-row'],
              ['Total da externa', m => m.externa.total, 'subtotal-row']].map(([label, get, cls]) => `<tr class="${cls}">
                <td>${label}</td>${selected.map(s => `<td class="num">${num(get(monts[s.id]))}</td>`).join('')}
                ${others.map(s => { const d = get(monts[s.id]) - get(monts[cmp.baseId]); return `<td class="num ${dcls(d)}">${signed(d)}</td>`; }).join('')}</tr>`).join('')}
          </tbody>
          <tfoot><tr class="total-row"><th>TOTAL DO CLJ</th>${selected.map(s => `<td class="num">${num(monts[s.id].total.total)}</td>`).join('')}
            ${others.map(s => { const d = monts[s.id].total.total - monts[cmp.baseId].total.total; return `<td class="num ${dcls(d)}">${signed(d)}</td>`; }).join('')}</tr></tfoot>
        </table>
      </div>

      <h3 class="h-sm">Cursistas por paróquia</h3>
      <div class="table-wrap">
        <table class="table table-compact cmp-table">
          <thead>
            <tr><th rowspan="2">Paróquia</th>${selected.map(s => `<th colspan="3" class="center group ${s.id === cmp.baseId ? 'is-base' : ''}">${esc(s.name)}</th>`).join('')}
              ${others.map(s => `<th rowspan="2" class="num">Dif. ${esc(s.name)}</th>`).join('')}</tr>
            <tr>${selected.map(() => '<th class="num">M</th><th class="num">F</th><th class="num">Total</th>').join('')}</tr>
          </thead>
          <tbody>
            ${cmp.perParish.map(p => `<tr>
              <td>${esc(getParish(p.parishId).name)}</td>
              ${selected.map(s => { const v = p.values[s.id]; return `<td class="num">${num(v.boys)}</td><td class="num">${num(v.girls)}</td><td class="num"><strong>${num(v.total)}</strong></td>`; }).join('')}
              ${others.map(s => { const d = p.diffs[s.id]; return `<td class="num ${dcls(d.total)}" title="Meninos ${signed(d.boys)} · Meninas ${signed(d.girls)}">${signed(d.total)}</td>`; }).join('')}
            </tr>`).join('')}
          </tbody>
          <tfoot><tr class="total-row"><th>TOTAL</th>
            ${selected.map(s => { const t = cmp.totals[s.id]; return `<td class="num">${num(t.boys)}</td><td class="num">${num(t.girls)}</td><td class="num">${num(t.total)}</td>`; }).join('')}
            ${others.map(s => `<td class="num ${dcls(cmp.changes[s.id].totalDiff.total)}">${signed(cmp.changes[s.id].totalDiff.total)}</td>`).join('')}
          </tr></tfoot>
        </table>
      </div>

      <div class="changes">
        ${others.map(s => {
          const ch = cmp.changes[s.id];
          const li = list => list.map(x => `<li><span>${esc(getParish(x.parishId).name)}</span><strong class="${dcls(x.diff)}">${signed(x.diff)}</strong></li>`).join('');
          return `<div class="change-col">
            <h3 class="h-sm">${esc(s.name)} em relação a ${esc(base.name)}</h3>
            <div class="change-lists">
              <div><h4 class="ok">Ganharam vagas (${ch.gained.length})</h4>${ch.gained.length ? `<ul class="diff-list">${li(ch.gained)}</ul>` : '<p class="muted small">Nenhuma.</p>'}</div>
              <div><h4 class="danger">Perderam vagas (${ch.lost.length})</h4>${ch.lost.length ? `<ul class="diff-list">${li(ch.lost)}</ul>` : '<p class="muted small">Nenhuma.</p>'}</div>
            </div>
          </div>`;
        }).join('')}
      </div>`;

    host.querySelector('#cmp-base').addEventListener('change', e => { ui.compareBaseId = e.target.value; renderCompare(el, c); });
  }

  /* =======================================================================
   * RELATÓRIOS
   * ===================================================================== */
  /**
   * Dados do relatório: cursistas (com meta), todos os grupos por paróquia,
   * organização, montagem geral e equipe preenchida.
   */
  function buildReport(c, s) {
    const rows = distributionRows(c, s).map(r => ({ name: r.name, city: r.city, boys: r.boys, girls: r.girls, total: r.total, flag: r.flag }));
    // Uma linha por paróquia com os números de todos os grupos.
    const ids = new Set();
    GROUPS.forEach(g => distributionRows(c, s, g.key).forEach(r => ids.add(r.id)));
    const parishRows = Array.from(ids).map(getParish).filter(Boolean).sort(byName).map(p => {
      const values = {};
      let total = 0;
      GROUPS.forEach(g => { const a = allocOf(s, p.id, g.key); values[g.key] = a; total += a.boys + a.girls; });
      const flag = !p.active ? 'inativa' : !c.participantIds.includes(p.id) ? 'fora do curso' : '';
      return { name: p.name, city: p.city, values, total, flag };
    });
    return {
      course: c, scenario: s, rows, summary: Calc.summarize(rows, s),
      groups: GROUPS, parishRows,
      organization: (s.organization || []).slice(),
      montagem: montagemOf(c, s),
      coordinator: coordinatorOf(c),
      team: (c.team || []).filter(t => t.name),
      generatedAt: Store.nowIso()
    };
  }

  function renderReports(el) {
    if (!requireCourse(el)) return;
    if (!getCourse(ui.reportCourseId)) { ui.reportCourseId = state.selectedCourseId; ui.reportScenarioId = null; }
    const c = getCourse(ui.reportCourseId);
    const s = getScenario(c, c.scenarios.some(x => x.id === ui.reportScenarioId) ? ui.reportScenarioId : c.activeScenarioId);
    ui.reportScenarioId = s.id;
    const report = buildReport(c, s);
    const sum = report.summary, m = report.montagem;

    el.innerHTML = `
      <div class="toolbar no-print">
        <label class="ctx-select inline"><span>Curso</span>
          <select id="rep-course">${state.courses.map(x => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${esc(courseLabel(x))}</option>`).join('')}</select></label>
        <label class="ctx-select inline"><span>Cenário</span>
          <select id="rep-scenario">${c.scenarios.map(x => `<option value="${x.id}" ${x.id === s.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <div class="toolbar-spacer"></div>
        <button class="btn btn-secondary" id="rep-print">${icon('printer')}<span>Imprimir</span></button>
        <button class="btn btn-secondary" id="rep-xlsx">${icon('sheet')}<span>Exportar Excel</span></button>
        <button class="btn btn-primary" id="rep-pdf">${icon('download')}<span>Exportar PDF</span></button>
      </div>

      <article class="report-doc">
        <header class="report-head">
          <div class="report-kicker">CLJ · Curso de Liderança Juvenil · Montagem do curso</div>
          <h2>${esc(courseLabel(c))}</h2>
          <div class="muted">Cenário: <strong>${esc(s.name)}</strong>${c.date ? ` · Data prevista: ${UI.dateBR(c.date)}` : ''}${report.coordinator ? ` · Coordenação: <strong>${esc(report.coordinator)}</strong>` : ''}</div>
        </header>
        <div class="report-kpis">
          <div><span>Meta de cursistas</span><strong>${num(sum.target.goal)}</strong></div>
          <div><span>Cursistas distribuídos</span><strong>${num(sum.total)}</strong></div>
          <div><span>Situação dos cursistas</span><strong class="small-strong">${sum.remaining === 0 ? 'Meta atingida' : sum.remaining > 0 ? `Faltam ${num(sum.remaining)}` : `Excedeu ${num(-sum.remaining)}`}</strong></div>
          <div><span>Equipe interna</span><strong>${num(m.interna.total)}</strong></div>
          <div><span>Equipe externa</span><strong>${num(m.externa.total)}</strong></div>
          <div><span>Total do CLJ</span><strong>${num(m.total.total)}</strong></div>
        </div>

        <h3 class="report-h">Montagem geral</h3>
        ${montagemTableHtml(m)}

        <h3 class="report-h">Por paróquia</h3>
        <p class="muted small">M = masculino, F = feminino. A organização (${num(m.org.total.total)}) não é por paróquia e aparece separada abaixo.</p>
        <div class="table-wrap">
          <table class="table table-compact report-table report-wide">
            <thead>
              <tr><th rowspan="2">Paróquia</th>${GROUPS.map(g => `<th colspan="2" class="center group">${esc(g.short)}</th>`).join('')}<th rowspan="2" class="num">Total</th></tr>
              <tr>${GROUPS.map(() => '<th class="num">M</th><th class="num">F</th>').join('')}</tr>
            </thead>
            <tbody>${report.parishRows.length ? report.parishRows.map(r => `<tr><td>${esc(r.name)}${r.flag ? ` <em class="muted">(${r.flag})</em>` : ''}</td>
              ${GROUPS.map(g => `<td class="num">${num(r.values[g.key].boys)}</td><td class="num">${num(r.values[g.key].girls)}</td>`).join('')}
              <td class="num"><strong>${num(r.total)}</strong></td></tr>`).join('')
              : `<tr><td colspan="${GROUPS.length * 2 + 2}" class="center muted">Nenhuma paróquia participante.</td></tr>`}</tbody>
            <tfoot><tr class="total-row"><th>TOTAL</th>${m.groups.map(g => `<td class="num">${num(g.boys)}</td><td class="num">${num(g.girls)}</td>`).join('')}
              <td class="num">${num(m.groups.reduce((a, g) => a + g.total, 0))}</td></tr></tfoot>
          </table>
        </div>

        <h3 class="report-h">Organização</h3>
        <table class="table table-compact report-table">
          <thead><tr><th>Função</th><th>Área</th><th class="num">Homens</th><th class="num">Mulheres</th><th class="num">Total</th></tr></thead>
          <tbody>${report.organization.map(o => `<tr><td>${esc(o.name)}</td><td>${o.area === 'externa' ? 'Externa' : 'Interna'}</td><td class="num">${num(o.boys)}</td><td class="num">${num(o.girls)}</td><td class="num"><strong>${num(o.boys + o.girls)}</strong></td></tr>`).join('')
            || '<tr><td colspan="5" class="center muted">Nenhuma função.</td></tr>'}</tbody>
          <tfoot><tr class="total-row"><th colspan="2">TOTAL</th><td class="num">${num(m.org.total.boys)}</td><td class="num">${num(m.org.total.girls)}</td><td class="num">${num(m.org.total.total)}</td></tr></tfoot>
        </table>

        ${report.team.length ? `<h3 class="report-h">Equipe</h3>
        <table class="table table-compact report-table">
          <thead><tr><th>Cargo</th><th>Nome</th></tr></thead>
          <tbody>${report.team.map(t => `<tr><td>${esc(t.role)}</td><td>${esc(t.name)}</td></tr>`).join('')}</tbody>
        </table>` : ''}

        ${c.notes || s.notes ? `<div class="report-notes"><h3>Observações</h3><p>${esc([c.notes, s.notes].filter(Boolean).join('\n'))}</p></div>` : ''}
        <footer class="report-foot">Relatório gerado em ${UI.dateTimeBR(report.generatedAt)}</footer>
      </article>`;

    el.querySelector('#rep-course').addEventListener('change', e => { ui.reportCourseId = e.target.value; ui.reportScenarioId = null; render(); });
    el.querySelector('#rep-scenario').addEventListener('change', e => { ui.reportScenarioId = e.target.value; render(); });
    el.querySelector('#rep-print').addEventListener('click', () => window.print());
    el.querySelector('#rep-pdf').addEventListener('click', () => runExport(() => Exporter.exportPdf(buildReport(c, s)), 'PDF gerado.'));
    el.querySelector('#rep-xlsx').addEventListener('click', () => runExport(() => Exporter.exportExcel(buildReport(c, s)), 'Planilha Excel gerada.'));
  }

  function runExport(fn, message) {
    try { fn(); UI.toast(message); }
    catch (err) { console.error(err); UI.toast(err.message || 'Falha ao exportar.', 'error'); }
  }

  /* =======================================================================
   * CONFIGURAÇÕES — backup, restauração e dados de demonstração
   * ===================================================================== */
  function renderSettings(el) {
    const hasDemo = state.parishes.some(p => p.demo) || state.courses.some(c => c.demo);
    let size = 0;
    try { size = (localStorage.getItem(Store.STORAGE_KEY) || '').length; } catch (e) { /* ignora */ }

    el.innerHTML = `
      ${fileSectionHtml()}

      <section class="panel">
        <div class="panel-head"><h2>${icon('download')} Backup manual</h2></div>
        <p>Gera uma cópia dos dados em um arquivo separado, para guardar em local seguro (pendrive, Google Drive, e-mail) ou levar para outro computador.</p>
        <dl class="kv kv-inline">
          <div><dt>Último salvamento</dt><dd>${state.meta.lastSavedAt ? UI.dateTimeBR(state.meta.lastSavedAt) : '—'}</dd></div>
          <div><dt>Último backup exportado</dt><dd>${state.meta.lastBackupAt ? UI.dateTimeBR(state.meta.lastBackupAt) : 'Nunca'}</dd></div>
          <div><dt>Conteúdo</dt><dd>${plural(state.parishes.length, 'paróquia', 'paróquias')}, ${plural(state.courses.length, 'curso', 'cursos')}</dd></div>
          <div><dt>Espaço usado</dt><dd>${num(Math.ceil(size / 1024))} KB</dd></div>
        </dl>
        <div class="btn-row">
          <button class="btn btn-primary" id="backup-export">${icon('download')}<span>Exportar backup (JSON)</span></button>
          <button class="btn btn-secondary" id="backup-import">${icon('upload')}<span>Restaurar backup…</span></button>
          <input type="file" id="backup-file" accept=".json,application/json" hidden>
        </div>
        <p class="hint">A restauração valida o arquivo antes de substituir qualquer dado e pede confirmação.</p>
      </section>

      <section class="panel">
        <div class="panel-head"><h2>${icon('info')} Dados de demonstração</h2></div>
        <p>Para conhecer o sistema, carregue alguns dados <strong>fictícios</strong>. Eles ficam marcados com o selo <span class="badge badge-demo">Demonstração</span> e podem ser removidos a qualquer momento sem afetar seus dados reais.</p>
        <div class="btn-row">
          <button class="btn btn-secondary" id="demo-load">${icon('plus')}<span>Carregar demonstração</span></button>
          <button class="btn btn-secondary" id="demo-remove" ${hasDemo ? '' : 'disabled'}>${icon('trash')}<span>Remover demonstração</span></button>
        </div>
      </section>

      <section class="panel danger-zone">
        <div class="panel-head"><h2>${icon('alert')} Apagar todos os dados</h2></div>
        <p>Remove todas as paróquias, cursos e cenários deste navegador. Faça um backup antes.</p>
        <button class="btn btn-danger" id="wipe">${icon('trash')}<span>Apagar tudo</span></button>
      </section>`;

    const on = (sel, fn) => { const b = el.querySelector(sel); if (b) b.addEventListener('click', fn); };
    on('#file-create', linkNewFile);
    on('#file-open', linkExistingFile);
    on('#file-reconnect', reconnectFile);
    on('#file-unlink', unlinkFile);
    el.querySelector('#backup-export').addEventListener('click', exportBackup);
    const file = el.querySelector('#backup-file');
    el.querySelector('#backup-import').addEventListener('click', () => { file.value = ''; file.click(); });
    file.addEventListener('change', () => { if (file.files[0]) importBackup(file.files[0]); });
    el.querySelector('#demo-load').addEventListener('click', loadDemo);
    el.querySelector('#demo-remove').addEventListener('click', removeDemo);
    el.querySelector('#wipe').addEventListener('click', wipeAll);
  }

  function fileSectionHtml() {
    const head = `<div class="panel-head"><h2>${icon('database')} Arquivo de dados</h2>${FileSync.status === 'connected' ? '<span class="pill pill-ok">' + icon('check') + 'Gravando automaticamente</span>' : ''}</div>`;
    if (!FileSync.supported()) {
      return `<section class="panel">${head}
        <p>Este navegador não permite gravar automaticamente em um arquivo. Para isso, abra o sistema no <strong>Google Chrome</strong> ou no <strong>Microsoft Edge</strong>.</p>
        <p>Enquanto isso, os dados ficam salvos neste navegador. Use o backup manual abaixo com frequência.</p></section>`;
    }
    const st = FileSync.status;
    const name = esc(FileSync.fileName || '');
    let body;
    if (st === 'connected') {
      body = `<p>Cada alteração é gravada automaticamente em <strong>${name}</strong>, além de ficar salva no navegador.</p>
        <dl class="kv kv-inline"><div><dt>Arquivo</dt><dd>${name}</dd></div>
          <div><dt>Última gravação no arquivo</dt><dd>${FileSync.lastWriteAt ? UI.dateTimeBR(FileSync.lastWriteAt) : 'nesta sessão, ainda nenhuma alteração'}</dd></div></dl>
        <div class="btn-row">
          <button class="btn btn-secondary" id="file-open">${icon('upload')}<span>Trocar de arquivo…</span></button>
          <button class="btn btn-secondary" id="file-unlink">${icon('x')}<span>Desvincular</span></button>
        </div>`;
    } else if (st === 'needs-permission' || st === 'error') {
      body = `<p>O arquivo <strong>${name}</strong> está vinculado, mas o navegador pede uma confirmação para voltar a gravar nele. Enquanto isso, as alterações ficam salvas no navegador e serão gravadas no arquivo ao reconectar.</p>
        <div class="btn-row">
          <button class="btn btn-primary" id="file-reconnect">${icon('check')}<span>Reconectar</span></button>
          <button class="btn btn-secondary" id="file-unlink">${icon('x')}<span>Desvincular</span></button>
        </div>`;
    } else {
      body = `<p>Escolha um arquivo <strong>.json</strong> (por exemplo, <code>dados-clj.json</code> na pasta do sistema). A partir daí, <strong>toda alteração é gravada nele automaticamente</strong>.</p>
        <p>Se você abrir o sistema em outro navegador ou computador, use <strong>Usar arquivo existente</strong> e os dados serão carregados desse arquivo.</p>
        <div class="btn-row">
          <button class="btn btn-primary" id="file-create">${icon('plus')}<span>Criar arquivo de dados…</span></button>
          <button class="btn btn-secondary" id="file-open">${icon('upload')}<span>Usar arquivo existente…</span></button>
        </div>
        <p class="hint">Dica: salve o arquivo numa pasta sincronizada (Google Drive, OneDrive) para ter uma cópia fora do computador.</p>`;
    }
    return `<section class="panel">${head}${body}</section>`;
  }

  function exportBackup() {
    state.meta.lastBackupAt = Store.nowIso();
    const json = JSON.stringify(Store.buildBackup(state), null, 2);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
    UI.downloadBlob(new Blob([json], { type: 'application/json' }), `backup-clj-vagas-${stamp}.json`);
    commit('Backup exportado. Guarde o arquivo em local seguro.');
  }

  function importBackup(fileObj) {
    if (fileObj.size > 20 * 1024 * 1024) { UI.toast('Arquivo muito grande para ser um backup deste sistema.', 'error'); return; }
    const reader = new FileReader();
    reader.onerror = () => UI.toast('Não foi possível ler o arquivo.', 'error');
    reader.onload = async () => {
      let parsed;
      try { parsed = JSON.parse(reader.result); }
      catch (e) { UI.toast('O arquivo não é um JSON válido.', 'error'); return; }
      const result = Store.validate(parsed);
      if (!result.ok) {
        UI.modal({
          title: 'Backup inválido',
          body: `<div class="confirm-body is-danger">${icon('alert')}<div><p>O arquivo não pôde ser importado. Nenhum dado foi alterado.</p>
            <ul class="list mt">${result.errors.slice(0, 10).map(e => `<li>${esc(e)}</li>`).join('')}</ul></div></div>`
        });
        return;
      }
      const ns = result.state;
      const scenarios = ns.courses.reduce((n, c) => n + c.scenarios.length, 0);
      const ok = await UI.confirm({
        title: 'Restaurar backup',
        message: `<p>O arquivo <strong>${esc(fileObj.name)}</strong> é válido e contém:</p>
          <ul class="list mt"><li>${plural(ns.parishes.length, 'paróquia', 'paróquias')}</li><li>${plural(ns.courses.length, 'curso', 'cursos')} (${plural(scenarios, 'cenário', 'cenários')})</li>
          ${parsed.exportedAt ? `<li>Exportado em ${UI.dateTimeBR(parsed.exportedAt)}</li>` : ''}</ul>
          ${result.warnings.length ? `<p class="mt muted small">Observações: ${result.warnings.map(esc).join(' ')}</p>` : ''}
          <p class="mt"><strong>Todos os dados atuais deste navegador serão substituídos.</strong></p>`,
        confirmLabel: 'Substituir e restaurar', danger: true
      });
      if (!ok) return;
      state = ns;
      ui.compareIds = []; ui.reportCourseId = null;
      commit('Backup restaurado com sucesso.');
    };
    reader.readAsText(fileObj);
  }

  async function loadDemo() {
    if (state.parishes.some(p => p.demo)) { UI.toast('Os dados de demonstração já estão carregados.', 'info'); return; }
    const ok = await UI.confirm({
      title: 'Carregar demonstração',
      message: '<p>Serão adicionadas 8 paróquias e 1 curso <strong>fictícios</strong>, identificados como demonstração. Seus dados atuais não serão alterados.</p>',
      confirmLabel: 'Carregar'
    });
    if (!ok) return;
    const parishes = [];
    for (let i = 1; i <= 8; i++) {
      parishes.push(Store.newParish({
        name: `[DEMONSTRAÇÃO] Paróquia Exemplo ${i}`, city: `Cidade Exemplo ${i <= 4 ? 'A' : 'B'}`,
        notes: 'Dado fictício para demonstração. Pode ser removido em Configurações.', demo: true
      }));
    }
    state.parishes.push(...parishes);
    const c = Store.newCourse({ name: '[DEMONSTRAÇÃO] Curso de exemplo', edition: 'Exemplo', goal: 60, boys: 30, girls: 30, notes: 'Curso fictício para conhecer o sistema.', demo: true, participantIds: parishes.map(p => p.id) });
    const s = getScenario(c);
    const dist = Calc.autoDistribute({ method: 'equal', parishIds: parishes.map(p => p.id), boys: 30, girls: 30 });
    Object.keys(dist).forEach(id => { s.allocations[id] = dist[id]; });
    parishes.forEach(p => { s.groups.tiosNovos[p.id] = { boys: 1, girls: 1 }; s.groups.monitoresExterna[p.id] = { boys: 1, girls: 1 }; });
    state.courses.push(c);
    state.selectedCourseId = c.id;
    commit('Dados de demonstração carregados.');
  }

  async function removeDemo() {
    const ok = await UI.confirm({
      title: 'Remover demonstração',
      message: '<p>Todas as paróquias e cursos marcados como demonstração serão removidos. Seus dados reais serão mantidos.</p>',
      confirmLabel: 'Remover', danger: true
    });
    if (!ok) return;
    const demoIds = new Set(state.parishes.filter(p => p.demo).map(p => p.id));
    state.parishes = state.parishes.filter(p => !p.demo);
    state.courses = state.courses.filter(c => !c.demo);
    state.courses.forEach(c => {
      c.participantIds = c.participantIds.filter(id => !demoIds.has(id));
      c.scenarios.forEach(s => demoIds.forEach(id => { clearParish(s, id); delete s.weights[id]; }));
    });
    if (!getCourse()) state.selectedCourseId = state.courses[0] ? state.courses[0].id : null;
    commit('Dados de demonstração removidos.');
  }

  function wipeAll() {
    UI.modal({
      title: 'Apagar todos os dados',
      body: `<form class="form" novalidate><div class="confirm-body is-danger">${icon('alert')}<div>
        <p>Esta ação remove <strong>todas</strong> as paróquias, cursos e cenários deste navegador${FileSync.status === 'connected' ? ' <strong>e também do arquivo de dados vinculado</strong>' : ''} e não pode ser desfeita.</p>
        <div class="field mt"><label for="f-confirm">Digite <strong>APAGAR</strong> para confirmar</label><input id="f-confirm" name="confirm" autocomplete="off"></div>
      </div></div></form>`,
      actions: [
        { label: 'Cancelar' },
        {
          label: 'Apagar tudo', variant: 'danger', icon: 'trash',
          onClick: (close, root) => {
            const form = root.querySelector('form');
            if (!UI.showFieldErrors(form, UI.formData(form).confirm.trim().toUpperCase() === 'APAGAR' ? {} : { confirm: 'Digite APAGAR para confirmar.' })) return false;
            const { lastBackupAt, seedsApplied } = state.meta;
            state = Store.emptyState();
            Object.assign(state.meta, { lastBackupAt, seedsApplied: seedsApplied || [] });
            commit('Todos os dados foram apagados.', 'info');
          }
        }
      ]
    });
  }

  /* =======================================================================
   * Inicialização
   * ===================================================================== */
  async function init() {
    const loaded = Store.load();
    state = loaded.state;
    if (!getCourse() && state.courses[0]) state.selectedCourseId = state.courses[0].id;

    document.getElementById('brand-icon').innerHTML = icon('grid');
    document.getElementById('menu-btn').innerHTML = icon('menu');
    document.getElementById('menu-btn').addEventListener('click', () => document.body.classList.toggle('nav-open'));
    document.getElementById('nav-overlay').addEventListener('click', () => document.body.classList.remove('nav-open'));
    if (window.Gate && Gate.isOnline()) {
      const out = document.createElement('button');
      out.className = 'btn btn-sm gate-logout';
      out.textContent = 'Sair';
      out.addEventListener('click', () => Gate.logout());
      document.querySelector('.sidebar-foot').appendChild(out);
    }
    window.addEventListener('hashchange', onHashChange);

    // Sincroniza alterações feitas em outra aba do navegador.
    window.addEventListener('storage', e => {
      if (e.key !== Store.STORAGE_KEY || document.querySelector('.modal-backdrop')) return;
      const r = Store.load();
      if (!r.error) { state = r.state; render(); UI.toast('Dados atualizados a partir de outra aba.', 'info'); }
    });

    // Grava no arquivo o que estiver pendente ao sair ou trocar de aba.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') FileSync.flush(); });
    window.addEventListener('pagehide', () => FileSync.flush());
    FileSync.onChange(() => { renderFileBanner(); updateSaveStatus(); });

    onHashChange();
    if (loaded.error) UI.toast(loaded.error, 'error');

    // Arquivo de dados vinculado: compara com o navegador antes de qualquer outra gravação.
    await FileSync.init();
    if (FileSync.status === 'connected') await syncWithFile();

    // Cadastro inicial das paróquias (uma única vez, sem substituir dados existentes).
    if (!loaded.error || state.parishes.length || state.courses.length) {
      const before = JSON.stringify(state.meta.seedsApplied || []);
      const seeded = Seed.apply(state);
      if (JSON.stringify(state.meta.seedsApplied) !== before) persist();
      if (seeded) UI.toast(`${plural(seeded, 'paróquia cadastrada', 'paróquias cadastradas')} automaticamente.`);
    }
    render();
    const missing = [!window.jspdf && 'PDF', !window.XLSX && 'Excel'].filter(Boolean);
    if (missing.length) UI.toast(`Bibliotecas de exportação não encontradas (${missing.join(', ')}). Verifique a pasta "lib".`, 'warning');
  }

  document.addEventListener('DOMContentLoaded', () => {
    // Pela internet, espera o login (e o carregamento dos dados publicados) antes de iniciar.
    (window.Gate ? Gate.ready() : Promise.resolve()).then(init);
  });
})();
