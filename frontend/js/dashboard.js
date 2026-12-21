// dashboard.js — Painel do Aluno (Seleção de Banca/Matéria, Resumo de Desempenho, Histórico e Alterar Senha)

import { apiRequest } from './api.js';
import {
  attachPasswordToggle,
  createIcon,
  renderFeedbackBanner,
  showToast,
} from './icons.js';
import { initNavbar } from './navbar.js';
import { createMirroredPagination } from './pagination.js';

function bootstrapDashboard() {
  const loadingEl = document.getElementById('dashboard-loading');
  const contentEl = document.getElementById('dashboard-content');

  const welcomeNameEl = document.getElementById('welcome-name');
  const btnAlterarSenha = document.getElementById('btn-alterar-senha');

  // Modal Alterar Senha
  const altSenhaModal = document.getElementById('alterar-senha-modal');
  const altSenhaClose = document.getElementById('alterar-senha-close');
  const altSenhaCancel = document.getElementById('alterar-senha-cancel');
  const altSenhaForm = document.getElementById('alterar-senha-form');
  const altSenhaAtualInput = document.getElementById('alt-senha-atual');
  const altNovaSenhaInput = document.getElementById('alt-nova-senha');
  const altConfirmarSenhaInput = document.getElementById('alt-confirmar-senha');
  const altSenhaFeedback = document.getElementById('alterar-senha-feedback');
  const altSenhaSubmitBtn = document.getElementById('alterar-senha-submit');
  const altSenhaSubmitLabel = document.getElementById('alterar-senha-submit-label');

  const statSimuladosEl = document.getElementById('stat-simulados');
  const statMediaEl = document.getElementById('stat-media');
  const statAprovacoesEl = document.getElementById('stat-aprovacoes');

  const formNovoSimulado = document.getElementById('novo-simulado-form');
  const selectCurso = document.getElementById('select-curso');
  const selectLicenca = document.getElementById('select-licenca');
  const selectCategoria = document.getElementById('select-categoria');
  const btnIniciar = document.getElementById('btn-iniciar-simulado');
  const btnIniciarLabel = document.getElementById('btn-iniciar-label');
  const categoriaAvisoEl = document.getElementById('categoria-aviso');
  const feedbackEl = document.getElementById('dashboard-feedback');

  const secaoDesempenho = document.getElementById('secao-desempenho');
  const filtroPeriodo = document.getElementById('filtro-periodo');
  const filtroLicenca = document.getElementById('filtro-licenca');
  const filtroMateria = document.getElementById('filtro-materia');
  const desempenhoChartWrap = document.getElementById('desempenho-chart-wrap');
  const desempenhoCanvas = document.getElementById('desempenho-chart');
  const desempenhoEmpty = document.getElementById('desempenho-empty');
  const resumoCategoriasGrid = document.getElementById('resumo-categorias-grid');
  const resumoPaginationTop = document.getElementById('resumo-pagination-top');
  const resumoPaginationBottom = document.getElementById('resumo-pagination-bottom');
  const historicoSecaoEl = document.getElementById('historico');
  const btnHistoricoFlashcards = document.getElementById('btn-historico-flashcards');
  const historicoCountEl = document.getElementById('historico-count');
  const historicoContainer = document.getElementById('historico-container');
  const historicoPaginationTop = document.getElementById('historico-pagination-top');
  const historicoPaginationBottom = document.getElementById('historico-pagination-bottom');

  let todosCursos = [];
  let todasCategorias = [];
  let todosSimulados = [];
  let resumoFiltradoAtual = [];
  let desempenhoChart = null;

  const resumoPagination = createMirroredPagination({
    topContainer: resumoPaginationTop,
    bottomContainer: resumoPaginationBottom,
    scrollTarget: resumoCategoriasGrid,
    pageSizes: [6, 12],
    defaultPageSize: 6,
    itemLabel: ['matéria', 'matérias'],
    onChange: () => renderResumoCategoriasPage(),
  });

  const historicoPagination = createMirroredPagination({
    topContainer: historicoPaginationTop,
    bottomContainer: historicoPaginationBottom,
    scrollTarget: historicoSecaoEl,
    pageSizes: [5, 10, 20],
    defaultPageSize: 10,
    itemLabel: ['simulado', 'simulados'],
    onChange: () => renderHistoricoPage(),
  });

  // Toggle idempotente de senha nos campos do modal
  attachPasswordToggle(altSenhaAtualInput);
  attachPasswordToggle(altNovaSenhaInput);
  attachPasswordToggle(altConfirmarSenhaInput);

  function showFeedback(message, type = 'error') {
    renderFeedbackBanner(feedbackEl, message, type);
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '—';
    return dt.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function formatPercent(val) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '0%';
    const num = Number(val);
    return `${Number.isInteger(num) ? num : num.toFixed(1).replace('.', ',')}%`;
  }

  function updateCategoriaAviso() {
    if (!categoriaAvisoEl || !selectCategoria) return;

    const selectedId = selectCategoria.value;
    const cat = todasCategorias.find((c) => c.id === selectedId);

    if (!cat) {
      renderFeedbackBanner(categoriaAvisoEl, '');
      if (btnIniciar) btnIniciar.disabled = true;
      return;
    }

    const total = Number(cat.total_questoes_ativas || 0);
    if (total === 0) {
      renderFeedbackBanner(
        categoriaAvisoEl,
        'Esta matéria ainda não possui questões ativas cadastradas no banco.',
        'error'
      );
      if (btnIniciar) btnIniciar.disabled = true;
    } else if (total < 20) {
      renderFeedbackBanner(
        categoriaAvisoEl,
        `Atenção: esta matéria possui ${total} ${
          total === 1 ? 'questão ativa disponível' : 'questões ativas disponíveis'
        } (padrão: 20). O simulado será gerado com ${total} ${
          total === 1 ? 'questão' : 'questões'
        } e 30 minutos.`,
        'warning'
      );
      if (btnIniciar) btnIniciar.disabled = false;
    } else {
      renderFeedbackBanner(
        categoriaAvisoEl,
        `${total} questões ativas disponíveis. Serão sorteadas 20 questões únicas aleatórias com cronômetro de 30 minutos.`,
        'info'
      );
      if (btnIniciar) btnIniciar.disabled = false;
    }
  }

  function formatCursoTipoLabel(tipo) {
    if (tipo === 'BANCA_ANAC') return 'Banca ANAC';
    if (tipo === 'GROUND_SCHOOL') return 'Ground School';
    if (tipo === 'OPERACIONAL') return 'Operacional';
    return 'Curso';
  }

  function getCategoriasDoCursoSelecionado() {
    const cursoId = selectCurso?.value || '';
    if (!cursoId) return todasCategorias;
    return todasCategorias.filter((c) => String(c.curso_id || '') === cursoId);
  }

  function populateMateriasByLicenca(licenca) {
    if (!selectCategoria) return;
    const base = getCategoriasDoCursoSelecionado();
    const filtradas = base.filter((c) => c.licenca === licenca);
    selectCategoria.replaceChildren();

    if (!filtradas.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Nenhuma matéria disponível';
      selectCategoria.appendChild(opt);
      updateCategoriaAviso();
      return;
    }

    filtradas.forEach((cat) => {
      const opt = document.createElement('option');
      opt.value = cat.id;
      const qtd = Number(cat.total_questoes_ativas || 0);
      opt.textContent = `${cat.materia} (${qtd} ${qtd === 1 ? 'questão' : 'questões'})`;
      selectCategoria.appendChild(opt);
    });

    updateCategoriaAviso();
  }

  function renderCursos(cursos) {
    todosCursos = Array.isArray(cursos) ? cursos : [];
    if (!selectCurso) return;
    selectCurso.replaceChildren();

    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'Todos os cursos';
    selectCurso.appendChild(allOpt);

    todosCursos.forEach((cur) => {
      const opt = document.createElement('option');
      opt.value = cur.id;
      opt.textContent = `${formatCursoTipoLabel(cur.tipo)} • ${cur.nome}`;
      selectCurso.appendChild(opt);
    });

    if (todosCursos.length === 1) {
      selectCurso.value = todosCursos[0].id;
    } else {
      selectCurso.value = '';
    }
  }

  function renderCategorias(categorias) {
    todasCategorias = categorias;
    if (!selectLicenca || !selectCategoria) return;

    const visiveis = getCategoriasDoCursoSelecionado();
    const licencas = [...new Set(visiveis.map((c) => c.licenca))];
    selectLicenca.replaceChildren();

    if (!licencas.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Nenhuma matéria neste curso';
      selectLicenca.appendChild(opt);
      populateMateriasByLicenca('');
      return;
    }

    licencas.forEach((lic) => {
      const opt = document.createElement('option');
      opt.value = lic;
      opt.textContent = lic;
      selectLicenca.appendChild(opt);
    });

    populateMateriasByLicenca(licencas[0]);
  }

  function renderResumoCategorias(resumoPorCategoria) {
    resumoFiltradoAtual = resumoPorCategoria || [];
    resumoPagination.reset();
    renderResumoCategoriasPage();
  }

  function renderResumoCategoriasPage() {
    if (!resumoCategoriasGrid) return;
    resumoCategoriasGrid.replaceChildren();

    if (!resumoFiltradoAtual.length) {
      resumoPagination.update({ page: 1, total: 0 });
      return;
    }

    // Identifica a matéria de menor aproveitamento abaixo de 85% para destaque metodológico
    let lowestKey = '';
    let lowestMedia = Infinity;
    resumoFiltradoAtual.forEach((entry) => {
      const m = Number(entry.media_percentual || 0);
      if (m < lowestMedia) {
        lowestMedia = m;
        lowestKey = `${entry.licenca}::${entry.materia}`;
      }
    });

    const { page, pageSize } = resumoPagination.getState();
    const total = resumoFiltradoAtual.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const slice = resumoFiltradoAtual.slice(startIdx, startIdx + pageSize);

    resumoPagination.update({ page: safePage, pageSize, total, totalPages });

    slice.forEach((item) => {
      const media = Number(item.media_percentual || 0);
      const atingiuMeta = media >= 70;
      const faixaMedia = media >= 50 && media < 70;
      const itemKey = `${item.licenca}::${item.materia}`;
      const isPrioritySubject = itemKey === lowestKey && media < 85;

      const card = document.createElement('div');
      card.className = 'aero-surface p-4 sm:p-5 space-y-3.5 min-w-0 flex flex-col justify-between';

      const topBlock = document.createElement('div');
      topBlock.className = 'space-y-3.5 min-w-0';

      const top = document.createElement('div');
      top.className = 'flex items-start justify-between gap-3';

      const info = document.createElement('div');
      info.className = 'space-y-1 min-w-0';

      const badgesRow = document.createElement('div');
      badgesRow.className = 'flex flex-wrap items-center gap-1.5';

      const licBadge = document.createElement('span');
      licBadge.className = 'aero-badge';
      licBadge.dataset.variant = 'accent';
      licBadge.textContent = item.licenca;
      badgesRow.appendChild(licBadge);

      if (isPrioritySubject && !atingiuMeta) {
        const focusBadge = document.createElement('span');
        focusBadge.className = 'aero-badge';
        focusBadge.dataset.variant = 'caution';
        focusBadge.textContent = 'Priorizar revisão';
        badgesRow.appendChild(focusBadge);
      }

      const matTitle = document.createElement('h3');
      matTitle.className = 'font-poppins font-semibold text-sm text-theme-primary leading-snug';
      matTitle.textContent = item.materia;

      info.append(badgesRow, matTitle);

      const mediaEl = document.createElement('span');
      mediaEl.className = `font-poppins font-extrabold text-lg shrink-0 tabular-nums ${
        atingiuMeta ? 'aero-text-nominal' : faixaMedia ? 'aero-text-caution' : 'aero-text-warning'
      }`;
      mediaEl.textContent = formatPercent(media);

      top.append(info, mediaEl);

      const barWrap = document.createElement('div');
      barWrap.className = 'aero-meter';
      const barFill = document.createElement('div');
      barFill.className = 'aero-meter-fill';
      barFill.dataset.tone = atingiuMeta ? 'nominal' : faixaMedia ? 'caution' : 'warning';
      barFill.style.width = `${Math.min(100, Math.max(0, media))}%`;
      barWrap.appendChild(barFill);

      const metaText = document.createElement('p');
      metaText.className = 'text-xs text-theme-muted flex items-center justify-between';
      const leftSpan = document.createElement('span');
      leftSpan.textContent = `${item.total_simulados} ${
        item.total_simulados === 1 ? 'simulado' : 'simulados'
      }`;
      const rightSpan = document.createElement('span');
      rightSpan.className = 'font-medium text-theme-primary';
      rightSpan.textContent = `${item.aprovacoes} ${
        item.aprovacoes === 1 ? 'aprovação' : 'aprovações'
      }`;
      metaText.append(leftSpan, rightSpan);

      topBlock.append(top, barWrap, metaText);
      card.appendChild(topBlock);

      if (!atingiuMeta || isPrioritySubject) {
        const studyHref = item.categoria_id
          ? `./estudos.html?categoria_id=${encodeURIComponent(item.categoria_id)}`
          : './estudos.html';
        const studyLink = document.createElement('a');
        studyLink.href = studyHref;
        studyLink.className = 'aero-btn w-full mt-1';
        studyLink.dataset.variant = 'secondary';
        studyLink.dataset.size = 'sm';
        studyLink.append(
          createIcon('book-open', 'w-3.5 h-3.5 text-primary shrink-0'),
          document.createTextNode(
            !atingiuMeta ? 'Treinar erros no Deck' : 'Reforçar no Deck'
          )
        );
        card.appendChild(studyLink);
      }

      resumoCategoriasGrid.appendChild(card);
    });
  }

  function renderHistorico(simulados) {
    todosSimulados = simulados || [];
    const hasFinalizados = todosSimulados.some((s) => s.status === 'FINALIZADO');
    if (btnHistoricoFlashcards) {
      btnHistoricoFlashcards.classList.toggle('hidden', !hasFinalizados);
    }
    historicoPagination.reset();
    renderHistoricoPage();
  }

  function renderHistoricoPage() {
    const simulados = todosSimulados;
    if (historicoCountEl) {
      historicoCountEl.replaceChildren(
        createIcon('clock', 'w-3.5 h-3.5'),
        document.createTextNode(
          `${simulados.length} ${simulados.length === 1 ? 'simulado' : 'simulados'}`
        )
      );
    }

    if (!historicoContainer) return;
    historicoContainer.replaceChildren();

    if (!simulados.length) {
      historicoPagination.update({ page: 1, total: 0 });
      const emptyBox = document.createElement('div');
      emptyBox.className = 'aero-empty space-y-2.5';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'aero-icon-box mx-auto';
      iconWrap.dataset.size = 'lg';
      iconWrap.dataset.variant = 'accent';
      iconWrap.appendChild(createIcon('file-text', 'w-6 h-6'));

      const title = document.createElement('p');
      title.className = 'font-poppins font-semibold text-base text-theme-primary';
      title.textContent = 'Nenhum simulado realizado ainda.';

      const sub = document.createElement('p');
      sub.className = 'text-sm text-theme-muted max-w-md mx-auto';
      sub.textContent =
        'Selecione uma licença e matéria acima para fazer seu primeiro diagnóstico.';

      emptyBox.append(iconWrap, title, sub);
      historicoContainer.appendChild(emptyBox);
      return;
    }

    const { page, pageSize } = historicoPagination.getState();
    const total = simulados.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const pageItems = simulados.slice(startIdx, startIdx + pageSize);

    historicoPagination.update({ page: safePage, pageSize, total, totalPages });

    pageItems.forEach((sim) => {
      const isFinalizado = sim.status === 'FINALIZADO';
      const isAprovado = Boolean(sim.aprovado);
      const pct = Number(sim.nota_percentual ?? 0);
      const hadErrors = isFinalizado && Number(sim.acertos ?? 0) < Number(sim.total_questoes ?? 0);

      const card = document.createElement('article');
      card.className =
        'aero-surface surface-card-interactive p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 min-w-0';

      const left = document.createElement('div');
      left.className = 'space-y-2 min-w-0';

      const badges = document.createElement('div');
      badges.className = 'flex flex-wrap items-center gap-2 min-w-0';

      const catBadge = document.createElement('span');
      catBadge.className = 'aero-badge max-w-full whitespace-normal break-words';
      catBadge.dataset.variant = 'accent';
      catBadge.textContent = `${sim.categoria_licenca} • ${sim.categoria_materia}`;
      badges.appendChild(catBadge);

      const statusBadge = document.createElement('span');
      statusBadge.className = 'aero-badge';
      if (!isFinalizado) {
        statusBadge.dataset.variant = 'caution';
        statusBadge.append(createIcon('clock', 'w-3.5 h-3.5'), document.createTextNode('Em Andamento'));
      } else if (isAprovado) {
        statusBadge.dataset.variant = 'nominal';
        statusBadge.append(
          createIcon('check-circle', 'w-3.5 h-3.5'),
          document.createTextNode(pct >= 85 ? 'Aprovado • Excelente' : 'Aprovado')
        );
      } else if (pct >= 50) {
        statusBadge.dataset.variant = 'caution';
        statusBadge.append(
          createIcon('alert-triangle', 'w-3.5 h-3.5'),
          document.createTextNode('Quase lá (< 70%)')
        );
      } else {
        statusBadge.dataset.variant = 'warning';
        statusBadge.append(
          createIcon('x-circle', 'w-3.5 h-3.5'),
          document.createTextNode('Reprovado')
        );
      }
      badges.appendChild(statusBadge);

      const meta = document.createElement('p');
      meta.className = 'text-xs sm:text-sm text-theme-muted';
      if (isFinalizado) {
        meta.textContent = `Finalizado em ${formatDateTime(sim.finalizado_em)} • ${
          sim.acertos ?? 0
        } de ${sim.total_questoes} acertos`;
      } else {
        meta.textContent = `Iniciado em ${formatDateTime(sim.iniciado_em)} • ${
          sim.total_questoes
        } questões • Limite de ${sim.tempo_limite_minutos} min`;
      }

      left.append(badges, meta);

      const right = document.createElement('div');
      right.className =
        'flex flex-wrap items-center justify-between md:justify-end gap-3 pt-2 md:pt-0 border-t md:border-t-0 border-theme shrink-0';

      if (isFinalizado) {
        const scorePill = document.createElement('div');
        scorePill.className = 'text-left md:text-right mr-1';

        const notaEl = document.createElement('div');
        notaEl.className = `font-poppins font-extrabold text-xl sm:text-2xl leading-none tabular-nums ${
          isAprovado ? 'aero-text-nominal' : pct >= 50 ? 'aero-text-caution' : 'aero-text-warning'
        }`;
        notaEl.textContent = formatPercent(pct);

        const subScore = document.createElement('div');
        subScore.className = 'text-xs text-theme-muted font-medium mt-0.5';
        subScore.textContent = 'aproveitamento';

        scorePill.append(notaEl, subScore);
        right.appendChild(scorePill);
      }

      const actionsGroup = document.createElement('div');
      actionsGroup.className = 'flex flex-wrap items-center gap-2';

      if (hadErrors) {
        const flashLink = document.createElement('a');
        flashLink.href = sim.categoria_id
          ? `./estudos.html?categoria_id=${encodeURIComponent(sim.categoria_id)}`
          : './estudos.html';
        flashLink.className = 'aero-btn';
        flashLink.dataset.variant = 'ghost';
        flashLink.dataset.size = 'sm';
        flashLink.title = 'Revisar erros desta matéria na aba Deck';
        flashLink.append(
          createIcon('layers', 'w-4 h-4 text-primary'),
          document.createTextNode('Deck')
        );
        actionsGroup.appendChild(flashLink);
      }

      const actionLink = document.createElement('a');
      actionLink.href = `./simulado.html?id=${encodeURIComponent(sim.id)}`;
      if (isFinalizado) {
        actionLink.className = 'aero-btn';
        actionLink.dataset.variant = 'secondary';
        actionLink.dataset.size = 'sm';
        actionLink.append(
          createIcon('book-open', 'w-4 h-4 text-primary'),
          document.createTextNode('Ver gabarito')
        );
      } else {
        actionLink.className = 'btn btn-accent min-h-[44px] !px-4 !text-xs';
        actionLink.append(createIcon('play', 'w-4 h-4'), document.createTextNode('Continuar'));
      }

      actionsGroup.appendChild(actionLink);
      right.appendChild(actionsGroup);
      card.append(left, right);
      historicoContainer.appendChild(card);
    });
  }

  selectLicenca?.addEventListener('change', () => {
    populateMateriasByLicenca(selectLicenca.value);
  });

  selectCategoria?.addEventListener('change', () => {
    updateCategoriaAviso();
  });

  formNovoSimulado?.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFeedback('');

    const categoriaId = selectCategoria?.value || '';
    if (!categoriaId) {
      showFeedback('Selecione uma licença e uma matéria antes de iniciar.');
      return;
    }

    if (btnIniciar) btnIniciar.disabled = true;
    if (btnIniciarLabel) btnIniciarLabel.textContent = 'Preparando prova...';

    try {
      const data = await apiRequest('/simulados', {
        method: 'POST',
        body: JSON.stringify({ categoria_id: categoriaId }),
      });

      const simuladoId = data?.simulado?.id;
      if (!simuladoId) {
        throw new Error('Não foi possível identificar o simulado gerado.');
      }

      window.location.href = `./simulado.html?id=${encodeURIComponent(simuladoId)}`;
    } catch (err) {
      if (err?.status === 409 && err?.data?.simulado_id) {
        showToast('Você já tem um simulado em andamento. Retomando prova...', 'info');
        window.location.href = `./simulado.html?id=${encodeURIComponent(err.data.simulado_id)}`;
        return;
      }
      showFeedback(err.message || 'Erro ao iniciar simulado.');
      if (btnIniciar) btnIniciar.disabled = false;
      if (btnIniciarLabel) btnIniciarLabel.textContent = 'Iniciar Simulado';
    }
  });

  function showModalFeedback(message, type = 'error') {
    renderFeedbackBanner(altSenhaFeedback, message, type);
  }

  function openAlterarSenhaModal() {
    if (!altSenhaModal) return;
    altSenhaForm?.reset();
    // Garante que os campos voltem para type="password" ao reabrir
    [altSenhaAtualInput, altNovaSenhaInput, altConfirmarSenhaInput].forEach((inp) => {
      if (inp) inp.type = 'password';
    });
    showModalFeedback('');
    altSenhaModal.classList.remove('hidden');
    altSenhaModal.classList.add('flex');
    document.body.style.overflow = 'hidden';
    altSenhaAtualInput?.focus();
  }

  function closeAlterarSenhaModal() {
    if (!altSenhaModal) return;
    altSenhaModal.classList.add('hidden');
    altSenhaModal.classList.remove('flex');
    document.body.style.overflow = '';
  }

  btnAlterarSenha?.addEventListener('click', openAlterarSenhaModal);
  altSenhaClose?.addEventListener('click', closeAlterarSenhaModal);
  altSenhaCancel?.addEventListener('click', closeAlterarSenhaModal);
  altSenhaModal?.addEventListener('click', (event) => {
    if (event.target === altSenhaModal) closeAlterarSenhaModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && altSenhaModal && !altSenhaModal.classList.contains('hidden')) {
      closeAlterarSenhaModal();
    }
  });

  altSenhaForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    showModalFeedback('');

    const senhaAtual = altSenhaAtualInput?.value || '';
    const novaSenha = altNovaSenhaInput?.value || '';
    const confirmar = altConfirmarSenhaInput?.value || '';

    if (!senhaAtual) {
      showModalFeedback('Informe sua senha atual.');
      altSenhaAtualInput?.focus();
      return;
    }
    if (novaSenha.length < 8) {
      showModalFeedback('A nova senha deve ter pelo menos 8 caracteres.');
      altNovaSenhaInput?.focus();
      return;
    }
    if (novaSenha === senhaAtual) {
      showModalFeedback('A nova senha deve ser diferente da senha atual.');
      altNovaSenhaInput?.focus();
      return;
    }
    if (novaSenha !== confirmar) {
      showModalFeedback('A confirmação da nova senha não confere.');
      altConfirmarSenhaInput?.focus();
      return;
    }

    if (altSenhaSubmitBtn) altSenhaSubmitBtn.disabled = true;
    if (altSenhaSubmitLabel) altSenhaSubmitLabel.textContent = 'Salvando...';

    try {
      const data = await apiRequest('/auth/alterar-senha', {
        method: 'POST',
        body: JSON.stringify({ senha_atual: senhaAtual, nova_senha: novaSenha }),
      });
      altSenhaForm.reset();
      const msg = data?.message || 'Senha alterada com sucesso!';
      showModalFeedback(msg, 'success');
      showToast(msg, 'success');
    } catch (err) {
      showModalFeedback(err.message || 'Erro ao alterar senha.');
    } finally {
      if (altSenhaSubmitBtn) altSenhaSubmitBtn.disabled = false;
      if (altSenhaSubmitLabel) altSenhaSubmitLabel.textContent = 'Salvar Senha';
    }
  });

  function formatShortDate(iso) {
    if (!iso) return '—';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '—';
    return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  }

  function getSimuladoTimestamp(sim) {
    const raw = sim.finalizado_em || sim.iniciado_em;
    const ms = new Date(raw).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }

  function buildResumoFromSimulados(finalizados) {
    const map = new Map();
    finalizados.forEach((sim) => {
      const key = `${sim.categoria_licenca}::${sim.categoria_materia}`;
      if (!map.has(key)) {
        map.set(key, {
          categoria_id: sim.categoria_id || '',
          licenca: sim.categoria_licenca,
          materia: sim.categoria_materia,
          total_simulados: 0,
          aprovacoes: 0,
          soma_notas: 0,
        });
      }
      const entry = map.get(key);
      if (!entry.categoria_id && sim.categoria_id) {
        entry.categoria_id = sim.categoria_id;
      }
      entry.total_simulados += 1;
      if (sim.aprovado) entry.aprovacoes += 1;
      entry.soma_notas += Number(sim.nota_percentual ?? 0);
    });

    return Array.from(map.values())
      .map((entry) => ({
        categoria_id: entry.categoria_id,
        licenca: entry.licenca,
        materia: entry.materia,
        total_simulados: entry.total_simulados,
        aprovacoes: entry.aprovacoes,
        media_percentual:
          entry.total_simulados > 0 ? entry.soma_notas / entry.total_simulados : 0,
      }))
      .sort((a, b) =>
        `${a.licenca} ${a.materia}`.localeCompare(`${b.licenca} ${b.materia}`, 'pt-BR')
      );
  }

  let lastChartSimulados = [];

  function getChartThemeTokens() {
    const styles = getComputedStyle(document.documentElement);
    const readVar = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
    return {
      line: readVar('--chart-line', '#1E88E5'),
      fill: readVar('--color-primary-soft', 'rgba(30, 136, 229, 0.14)'),
      grid: readVar('--chart-grid', 'rgba(44, 62, 80, 0.08)'),
      text: readVar('--chart-text', '#54667A'),
      surface: readVar('--bg-surface', '#FFFFFF'),
      meta: readVar('--status-success', '#059669'),
    };
  }

  function renderDesempenhoChart(finalizadosAsc) {
    lastChartSimulados = Array.isArray(finalizadosAsc) ? finalizadosAsc : [];
    if (desempenhoChart) {
      desempenhoChart.destroy();
      desempenhoChart = null;
    }

    if (!lastChartSimulados.length) {
      desempenhoChartWrap?.classList.add('hidden');
      desempenhoEmpty?.classList.remove('hidden');
      return;
    }

    desempenhoEmpty?.classList.add('hidden');
    desempenhoChartWrap?.classList.remove('hidden');

    if (!desempenhoCanvas || typeof window.Chart !== 'function') return;

    const theme = getChartThemeTokens();
    const labels = lastChartSimulados.map((sim) =>
      formatShortDate(sim.finalizado_em || sim.iniciado_em)
    );
    const notas = lastChartSimulados.map((sim) => Number(sim.nota_percentual ?? 0));
    const metaSeries = lastChartSimulados.map(() => 70);

    desempenhoChart = new window.Chart(desempenhoCanvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Nota (%)',
            data: notas,
            borderColor: theme.line,
            backgroundColor: theme.fill,
            borderWidth: 2.5,
            pointRadius: 5,
            pointHoverRadius: 7,
            pointBackgroundColor: theme.line,
            pointBorderColor: theme.surface,
            pointBorderWidth: 2,
            fill: true,
            tension: 0.25,
          },
          {
            label: 'Meta ANAC (70%)',
            data: metaSeries,
            borderColor: theme.meta,
            borderWidth: 1.5,
            borderDash: [6, 4],
            pointRadius: 0,
            pointHoverRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              boxWidth: 12,
              color: theme.text,
              usePointStyle: true,
              font: { family: 'Inter, sans-serif', size: 11 },
            },
          },
          tooltip: {
            callbacks: {
              label(ctx) {
                if (ctx.datasetIndex === 1) return 'Meta ANAC: 70%';
                return `Aproveitamento: ${formatPercent(ctx.parsed.y)}`;
              },
              afterLabel(ctx) {
                if (ctx.datasetIndex !== 0) return '';
                const sim = lastChartSimulados[ctx.dataIndex];
                if (!sim) return '';
                return `${sim.categoria_licenca} • ${sim.categoria_materia} (${
                  sim.acertos ?? 0
                }/${sim.total_questoes} acertos)`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: theme.text,
              maxTicksLimit: 6,
              autoSkip: true,
              maxRotation: 0,
              font: { family: 'Inter, sans-serif', size: 11 },
            },
          },
          y: {
            min: 0,
            max: 100,
            ticks: {
              color: theme.text,
              stepSize: 20,
              callback(value) {
                return `${value}%`;
              },
              font: { family: 'Inter, sans-serif', size: 11 },
            },
            grid: {
              color: theme.grid,
            },
          },
        },
      },
    });
  }

  window.addEventListener('aa:theme-changed', () => {
    if (lastChartSimulados.length > 0) {
      renderDesempenhoChart(lastChartSimulados);
    }
  });

  function populateFiltroMaterias(selectedLicenca) {
    if (!filtroMateria) return;
    const prevMateria = filtroMateria.value || 'all';
    const finalizados = todosSimulados.filter((s) => s.status === 'FINALIZADO');
    const materias = [
      ...new Set(
        finalizados
          .filter((s) => selectedLicenca === 'all' || s.categoria_licenca === selectedLicenca)
          .map((s) => s.categoria_materia)
          .filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b, 'pt-BR'));

    filtroMateria.replaceChildren();
    const optAll = document.createElement('option');
    optAll.value = 'all';
    optAll.textContent = 'Todas as matérias';
    filtroMateria.appendChild(optAll);

    materias.forEach((mat) => {
      const opt = document.createElement('option');
      opt.value = mat;
      opt.textContent = mat;
      filtroMateria.appendChild(opt);
    });

    filtroMateria.value = materias.includes(prevMateria) ? prevMateria : 'all';
  }

  function populateFiltrosDesempenho() {
    const finalizados = todosSimulados.filter((s) => s.status === 'FINALIZADO');
    if (!finalizados.length) {
      secaoDesempenho?.classList.add('hidden');
      return false;
    }

    secaoDesempenho?.classList.remove('hidden');

    if (filtroLicenca) {
      const licencas = [
        ...new Set(finalizados.map((s) => s.categoria_licenca).filter(Boolean)),
      ].sort((a, b) => a.localeCompare(b, 'pt-BR'));

      filtroLicenca.replaceChildren();
      const optAll = document.createElement('option');
      optAll.value = 'all';
      optAll.textContent = 'Todas as licenças';
      filtroLicenca.appendChild(optAll);

      licencas.forEach((lic) => {
        const opt = document.createElement('option');
        opt.value = lic;
        opt.textContent = lic;
        filtroLicenca.appendChild(opt);
      });
      filtroLicenca.value = 'all';
    }

    populateFiltroMaterias('all');
    return true;
  }

  function applyDesempenhoFilters() {
    const periodo = filtroPeriodo?.value || 'all';
    const licenca = filtroLicenca?.value || 'all';
    const materia = filtroMateria?.value || 'all';

    const nowMs = Date.now();
    const cutoffMs =
      periodo === '7d'
        ? nowMs - 7 * 24 * 60 * 60 * 1000
        : periodo === '30d'
          ? nowMs - 30 * 24 * 60 * 60 * 1000
          : 0;

    const filtradosAsc = todosSimulados
      .filter((s) => s.status === 'FINALIZADO')
      .filter((s) => {
        if (cutoffMs > 0 && getSimuladoTimestamp(s) < cutoffMs) return false;
        if (licenca !== 'all' && s.categoria_licenca !== licenca) return false;
        if (materia !== 'all' && s.categoria_materia !== materia) return false;
        return true;
      })
      .sort((a, b) => getSimuladoTimestamp(a) - getSimuladoTimestamp(b));

    renderDesempenhoChart(filtradosAsc);
    renderResumoCategorias(buildResumoFromSimulados(filtradosAsc));
  }

  selectCurso?.addEventListener('change', () => {
    renderCategorias(todasCategorias);
  });

  filtroPeriodo?.addEventListener('change', applyDesempenhoFilters);
  filtroLicenca?.addEventListener('change', () => {
    populateFiltroMaterias(filtroLicenca.value);
    applyDesempenhoFilters();
  });
  filtroMateria?.addEventListener('change', applyDesempenhoFilters);

  async function initDashboard() {
    try {
      const me = await apiRequest('/auth/me', { method: 'GET' });
      const usuario = me?.usuario;
      if (!usuario) {
        window.location.href = './login.html';
        return;
      }

      initNavbar(usuario);

      const firstName = usuario.nome.split(' ')[0] || usuario.nome;
      if (welcomeNameEl) welcomeNameEl.textContent = firstName;

      // Botão Alterar Senha visível exclusivamente para ALUNO (oculto para ADMIN)
      if (usuario.perfil === 'ALUNO' && btnAlterarSenha) {
        btnAlterarSenha.classList.remove('hidden');
        btnAlterarSenha.classList.add('inline-flex');
      }

      const [cursosRes, catsRes, simsRes] = await Promise.all([
        apiRequest('/cursos', { method: 'GET' }).catch(() => ({ cursos: [] })),
        apiRequest('/categorias', { method: 'GET' }),
        apiRequest('/simulados', { method: 'GET' }),
      ]);

      renderCursos(cursosRes?.cursos || []);
      renderCategorias(catsRes?.categorias || []);

      todosSimulados = simsRes?.simulados || [];

      const resumoGeral = simsRes?.resumo_geral || {};
      if (statSimuladosEl) statSimuladosEl.textContent = String(resumoGeral.total_simulados ?? 0);
      if (statMediaEl) statMediaEl.textContent = formatPercent(resumoGeral.media_geral ?? 0);
      if (statAprovacoesEl) statAprovacoesEl.textContent = String(resumoGeral.aprovacoes ?? 0);

      if (populateFiltrosDesempenho()) {
        applyDesempenhoFilters();
      }
      renderHistorico(todosSimulados);

      loadingEl?.classList.add('hidden');
      contentEl?.classList.remove('hidden');
      window.dispatchEvent(
        new CustomEvent('aa:page-ready', {
          detail: { page: 'dashboard', usuario },
        })
      );
    } catch {
      window.location.href = './login.html';
    }
  }

  initDashboard();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapDashboard);
} else {
  bootstrapDashboard();
}
