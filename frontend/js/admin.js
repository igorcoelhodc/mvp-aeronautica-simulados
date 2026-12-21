// admin.js — Painel Administrativo por Cards Expansíveis (Categorias, Questões, Alunos e Métricas Chart.js)

import { apiRequest, apiUpload } from './api.js';
import {
  confirmAction,
  createIcon,
  renderFeedbackBanner,
  showToast,
} from './icons.js';
import { initNavbar } from './navbar.js';
import { createMirroredPagination } from './pagination.js';

const IMAGE_FIELD_KEYS = [
  'enunciado_imagem_url',
  'alternativa_a_imagem_url',
  'alternativa_b_imagem_url',
  'alternativa_c_imagem_url',
  'alternativa_d_imagem_url',
  'comentario_imagem_url',
];

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

function isSafeUploadUrl(url) {
  return typeof url === 'string' && url.startsWith('/uploads/');
}

function extractInitials(nome = '') {
  const parts = String(nome).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'A';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function generateStrongPassword(length = 14) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = upper + lower + digits + symbols;

  const pick = (charset) => {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return charset[arr[0] % charset.length];
  };

  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    const j = arr[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

function renderListSkeletons(container, count = 3) {
  if (!container) return;
  container.replaceChildren();
  for (let i = 0; i < count; i += 1) {
    const box = document.createElement('div');
    box.className = 'surface-card p-5 bg-cloud/50 space-y-3';
    const top = document.createElement('div');
    top.className = 'flex justify-between items-center gap-3';
    const b1 = document.createElement('div');
    b1.className = 'skeleton h-5 w-44 rounded-full';
    const b2 = document.createElement('div');
    b2.className = 'skeleton h-8 w-28 rounded-xl';
    top.append(b1, b2);
    const line1 = document.createElement('div');
    line1.className = 'skeleton h-4 w-full';
    const line2 = document.createElement('div');
    line2.className = 'skeleton h-4 w-2/3';
    box.append(top, line1, line2);
    container.appendChild(box);
  }
}

function bootstrapAdminPage() {
  const loadingEl = document.getElementById('admin-loading');
  const contentEl = document.getElementById('admin-content');
  const emptyHintEl = document.getElementById('admin-empty-hint');
  const desktopSlot = document.getElementById('admin-desktop-slot');
  const mobileMediaQuery = window.matchMedia('(max-width: 767px)');

  // Cards & Painéis expansíveis
  const cardButtons = document.querySelectorAll('[data-admin-card]');
  const panels = document.querySelectorAll('[data-admin-panel]');
  const cardCountCategorias = document.getElementById('card-count-categorias');
  const cardBadgeQuestao = document.getElementById('card-badge-questao');
  const cardCountQuestoes = document.getElementById('card-count-questoes');
  const cardCountAlunos = document.getElementById('card-count-alunos');
  const cardOnlineNum = document.getElementById('card-online-num');

  // Cursos e Categorias
  const cursoForm = document.getElementById('curso-form');
  const cursoIdInput = document.getElementById('curso-id');
  const cursoTipoInput = document.getElementById('curso-tipo');
  const cursoCodigoInput = document.getElementById('curso-codigo');
  const cursoNomeInput = document.getElementById('curso-nome');
  const cursoFabricanteInput = document.getElementById('curso-fabricante');
  const cursoOrdemInput = document.getElementById('curso-ordem');
  const cursoAtivoInput = document.getElementById('curso-ativo');
  const cursoSubmitBtn = document.getElementById('curso-submit-btn');
  const cursoSubmitLabel = document.getElementById('curso-submit-label');
  const cursoCancelBtn = document.getElementById('curso-cancel-btn');
  const cursoFeedback = document.getElementById('curso-feedback');
  const cursosAdminList = document.getElementById('cursos-admin-list');
  let todosCursos = [];

  const categoriaForm = document.getElementById('categoria-form');
  const catCursoSelect = document.getElementById('cat-curso-id');
  const catLicencaInput = document.getElementById('cat-licenca');
  const catMateriaInput = document.getElementById('cat-materia');
  const catSubmitBtn = document.getElementById('cat-submit-btn');
  const categoriaFeedback = document.getElementById('categoria-feedback');
  const categoriasChips = document.getElementById('categorias-chips');

  // Formulário de Questões
  const questaoForm = document.getElementById('questao-form');
  const questaoFormTitle = document.getElementById('questao-form-title');
  const questaoEditBadge = document.getElementById('questao-edit-badge');
  const questaoIdInput = document.getElementById('questao-id');
  const categoriaIdSelect = document.getElementById('categoria_id');
  const gabaritoSelect = document.getElementById('gabarito');
  const enunciadoInput = document.getElementById('enunciado');
  const altAInput = document.getElementById('alternativa_a');
  const altBInput = document.getElementById('alternativa_b');
  const altCInput = document.getElementById('alternativa_c');
  const altDInput = document.getElementById('alternativa_d');
  const comentarioInput = document.getElementById('comentario');
  const questaoReferenciaInput = document.getElementById('questao-referencia');
  const questaoCancelBtn = document.getElementById('questao-cancel-btn');
  const questaoResetBtn = document.getElementById('questao-reset-btn');
  const questaoSubmitBtn = document.getElementById('questao-submit-btn');
  const questaoSubmitLabel = document.getElementById('questao-submit-label');
  const questaoFeedback = document.getElementById('questao-feedback');

  // Filtros e Listagem de Questões
  const filtroForm = document.getElementById('filtro-form');
  const filtroCategoria = document.getElementById('filtro-categoria');
  const filtroAtiva = document.getElementById('filtro-ativa');
  const filtroBusca = document.getElementById('filtro-busca');
  const filtroLimparBtn = document.getElementById('filtro-limpar-btn');
  const questoesCountBadge = document.getElementById('questoes-count-badge');
  const bancoFeedback = document.getElementById('banco-feedback');
  const listaQuestoesEl = document.getElementById('lista-questoes');
  const painelBancoQuestoesEl = document.getElementById('painel-banco-questoes');
  const questoesPaginationTop = document.getElementById('questoes-pagination-top');
  const questoesPaginationBottom = document.getElementById('questoes-pagination-bottom');

  const painelCategoriasEl = document.getElementById('painel-categorias');
  const categoriasPaginationTop = document.getElementById('categorias-pagination-top');
  const categoriasPaginationBottom = document.getElementById('categorias-pagination-bottom');

  const painelAlunosEl = document.getElementById('painel-alunos');
  const alunosPaginationTop = document.getElementById('alunos-pagination-top');
  const alunosPaginationBottom = document.getElementById('alunos-pagination-bottom');

  let todasCategorias = [];

  const categoriasPagination = createMirroredPagination({
    topContainer: categoriasPaginationTop,
    bottomContainer: categoriasPaginationBottom,
    scrollTarget: painelCategoriasEl,
    pageSizes: [12, 24, 48],
    defaultPageSize: 12,
    itemLabel: ['categoria', 'categorias'],
    onChange: () => renderCategoriasChipsPage(),
  });

  const questoesPagination = createMirroredPagination({
    topContainer: questoesPaginationTop,
    bottomContainer: questoesPaginationBottom,
    scrollTarget: painelBancoQuestoesEl,
    pageSizes: [10, 20, 50],
    defaultPageSize: 20,
    itemLabel: ['questão', 'questões'],
    onChange: () => {
      loadQuestoes({ showSkeleton: true }).catch(() => {});
    },
  });

  const alunosPagination = createMirroredPagination({
    topContainer: alunosPaginationTop,
    bottomContainer: alunosPaginationBottom,
    scrollTarget: painelAlunosEl,
    pageSizes: [10, 20, 50],
    defaultPageSize: 20,
    itemLabel: ['usuário', 'usuários'],
    onChange: () => {
      loadAlunos({ showSkeleton: true }).catch(() => {});
    },
  });

  // Gestão de Alunos
  const alunosFiltroForm = document.getElementById('alunos-filtro-form');
  const alunosBuscaInput = document.getElementById('alunos-busca');
  const alunosFiltroPerfil = document.getElementById('alunos-filtro-perfil');
  const alunosFiltroAtivo = document.getElementById('alunos-filtro-ativo');
  const alunosLimparBtn = document.getElementById('alunos-limpar-btn');
  const alunosCountBadge = document.getElementById('alunos-count-badge');
  const alunosFeedback = document.getElementById('alunos-feedback');
  const listaAlunosEl = document.getElementById('lista-alunos');

  const novoInstrutorForm = document.getElementById('novo-instrutor-form');
  const instrutorNomeInput = document.getElementById('instrutor-nome');
  const instrutorEmailInput = document.getElementById('instrutor-email');
  const instrutorSenhaInput = document.getElementById('instrutor-senha');
  const btnCriarInstrutor = document.getElementById('btn-criar-instrutor');
  const instrutorFeedback = document.getElementById('instrutor-feedback');

  // Métricas (Chart.js + Polling 10s)
  const metricasDiasSelect = document.getElementById('metricas-dias');
  const btnAtualizarMetricas = document.getElementById('btn-atualizar-metricas');
  const metricasUltimaAtualizacao = document.getElementById('metricas-ultima-atualizacao');
  const metricasFeedback = document.getElementById('metricas-feedback');
  const kpiOnlineAgora = document.getElementById('kpi-online-agora');
  const kpiSessoesHoje = document.getElementById('kpi-sessoes-hoje');
  const kpiAutenticadosHoje = document.getElementById('kpi-autenticados-hoje');
  const kpiDuracaoMedia = document.getElementById('kpi-duracao-media');
  const kpiPaginasSessao = document.getElementById('kpi-paginas-sessao');
  const canvasSerieDiaria = document.getElementById('chart-serie-diaria');
  const emptySerieDiaria = document.getElementById('empty-serie-diaria');
  const canvasDispositivos = document.getElementById('chart-dispositivos');
  const emptyDispositivos = document.getElementById('empty-dispositivos');
  const canvasLocalidades = document.getElementById('chart-localidades');
  const emptyLocalidades = document.getElementById('empty-localidades');
  const canvasPaginas = document.getElementById('chart-paginas');
  const emptyPaginas = document.getElementById('empty-paginas');

  // Métricas & Saúde (Produto First-Party + Runtime)
  const cardMsStatusBadge = document.getElementById('card-ms-status-badge');
  const msDiasSelect = document.getElementById('ms-dias');
  const btnAtualizarMs = document.getElementById('btn-atualizar-ms');
  const msUltimaAtualizacao = document.getElementById('ms-ultima-atualizacao');
  const msFeedback = document.getElementById('ms-feedback');
  const msVolumeResumo = document.getElementById('ms-volume-resumo');
  const msKpiAtivacao = document.getElementById('ms-kpi-ativacao');
  const msKpiAtivacaoDet = document.getElementById('ms-kpi-ativacao-det');
  const msKpiAtivos = document.getElementById('ms-kpi-ativos');
  const msKpiNovosDet = document.getElementById('ms-kpi-novos-det');
  const msKpiDecks = document.getElementById('ms-kpi-decks');
  const msKpiDecksDet = document.getElementById('ms-kpi-decks-det');
  const msKpiRetencao = document.getElementById('ms-kpi-retencao');
  const msKpiRetencaoDet = document.getElementById('ms-kpi-retencao-det');
  const msKpiEvolucao = document.getElementById('ms-kpi-evolucao');
  const msKpiEvolucaoDet = document.getElementById('ms-kpi-evolucao-det');
  const msUsoCursos = document.getElementById('ms-uso-cursos');
  const msSaudeUptime = document.getElementById('ms-saude-uptime');
  const msSaude5xx = document.getElementById('ms-saude-5xx');
  const msSaude4xx = document.getElementById('ms-saude-4xx');
  const msEvLogin = document.getElementById('ms-ev-login');
  const msEvRatelimit = document.getElementById('ms-ev-ratelimit');
  const msEvCsrf = document.getElementById('ms-ev-csrf');
  const msEvRbac = document.getElementById('ms-ev-rbac');
  const msEvUpload = document.getElementById('ms-ev-upload');
  const msEventosTbody = document.getElementById('ms-eventos-tbody');
  const msEventosEmpty = document.getElementById('ms-eventos-empty');

  // Modal Reset de Senha
  const resetModal = document.getElementById('reset-senha-modal');
  const resetModalClose = document.getElementById('reset-modal-close');
  const resetModalCancel = document.getElementById('reset-modal-cancel');
  const resetAlunoIdInput = document.getElementById('reset-aluno-id');
  const resetAlunoNomeEl = document.getElementById('reset-aluno-nome');
  const resetAlunoEmailEl = document.getElementById('reset-aluno-email');
  const resetSenhaForm = document.getElementById('reset-senha-form');
  const resetNovaSenhaInput = document.getElementById('reset-nova-senha');
  const btnGerarSenha = document.getElementById('btn-gerar-senha');
  const btnCopiarSenha = document.getElementById('btn-copiar-senha');
  const btnCopiarLabel = document.getElementById('btn-copiar-label');
  const resetModalFeedback = document.getElementById('reset-modal-feedback');
  const resetSubmitBtn = document.getElementById('reset-submit-btn');
  const resetSubmitLabel = document.getElementById('reset-submit-label');

  const imageWidgets = new Map();
  let activeUploadsCount = 0;
  let activePanelKey = null;
  let currentUserPerfil = '';

  let metricasPollTimer = null;
  let chartSerieDiaria = null;
  let chartDispositivos = null;
  let chartLocalidades = null;
  let chartPaginas = null;

  function showFeedback(el, message, type = 'error') {
    renderFeedbackBanner(el, message, type);
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  // Controle dos Cards Expansíveis (Acordeão no Mobile < 768px / Painel abaixo da grade no Desktop >= 768px)
  function mountPanelForViewport(panelKey) {
    const panelEl = document.querySelector(`[data-admin-panel="${panelKey}"]`);
    if (!panelEl) return null;

    if (mobileMediaQuery.matches) {
      const mobileSlot = document.querySelector(`[data-mobile-slot="${panelKey}"]`);
      if (mobileSlot && panelEl.parentElement !== mobileSlot) {
        mobileSlot.appendChild(panelEl);
      }
      panelEl.classList.add('mt-3.5');
    } else {
      if (desktopSlot && panelEl.parentElement !== desktopSlot) {
        desktopSlot.appendChild(panelEl);
      }
      panelEl.classList.remove('mt-3.5');
    }

    return panelEl;
  }

  function setActivePanel(panelKey, { allowToggleClose = false, scrollToPanel = false } = {}) {
    if (
      currentUserPerfil === 'INSTRUTOR' &&
      ['categorias', 'alunos', 'metricas'].includes(panelKey)
    ) {
      panelKey = 'banco-questoes';
    }

    if (allowToggleClose && activePanelKey === panelKey) {
      activePanelKey = null;
    } else {
      activePanelKey = panelKey;
    }

    cardButtons.forEach((btn) => {
      const isSelected = btn.dataset.adminCard === activePanelKey;
      btn.classList.toggle('admin-card-active', isSelected);
      btn.setAttribute('aria-expanded', String(isSelected));
    });

    let targetPanelEl = null;
    if (activePanelKey) {
      targetPanelEl = mountPanelForViewport(activePanelKey);
    }

    panels.forEach((panel) => {
      const isSelected = panel.dataset.adminPanel === activePanelKey;
      panel.classList.toggle('hidden', !isSelected);
      if (isSelected) {
        panel.classList.remove('admin-panel-enter');
        void panel.offsetWidth;
        panel.classList.add('admin-panel-enter');
      }
    });

    emptyHintEl?.classList.toggle('hidden', Boolean(activePanelKey));

    if (activePanelKey === 'metricas' && currentUserPerfil === 'ADMIN') {
      loadMetricas({ silent: false });
      startMetricasPolling();
      requestAnimationFrame(resizeMetricasCharts);
    } else {
      stopMetricasPolling();
    }

    if (scrollToPanel && targetPanelEl) {
      requestAnimationFrame(() => {
        targetPanelEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  mobileMediaQuery.addEventListener('change', () => {
    if (activePanelKey) {
      mountPanelForViewport(activePanelKey);
      if (activePanelKey === 'metricas') {
        requestAnimationFrame(resizeMetricasCharts);
      }
    }
  });

  cardButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.adminCard;
      const willOpen = !(activePanelKey === target);
      setActivePanel(target, {
        allowToggleClose: true,
        scrollToPanel: mobileMediaQuery.matches && willOpen,
      });
      if (activePanelKey === 'alunos') {
        loadAlunos({ showSkeleton: false }).catch((err) =>
          showFeedback(alunosFeedback, err.message || 'Erro ao carregar alunos.')
        );
      } else if (activePanelKey === 'metricas-saude') {
        loadMetricasSaude({ silent: false }).catch(() => {});
      }
    });
  });

  // Uploaders de Imagem
  function setWidgetStatus(widget, message, isError = false) {
    if (!widget?.statusEl) return;
    widget.statusEl.textContent = message || '';
    widget.statusEl.classList.toggle('aero-text-warning', isError);
    widget.statusEl.classList.toggle('text-theme-muted', !isError);
  }

  function setImageFieldValue(fieldKey, url) {
    const widget = imageWidgets.get(fieldKey);
    if (!widget) return;

    const validUrl = isSafeUploadUrl(url) ? url : '';
    widget.urlInput.value = validUrl;

    if (validUrl) {
      widget.previewImg.src = validUrl;
      widget.previewWrap.classList.remove('hidden');
      widget.previewWrap.classList.add('inline-flex');
      widget.btnLabel.textContent = 'Trocar imagem';
    } else {
      widget.previewImg.removeAttribute('src');
      widget.previewWrap.classList.add('hidden');
      widget.previewWrap.classList.remove('inline-flex');
      widget.btnLabel.textContent = 'Anexar imagem';
    }
    setWidgetStatus(widget, '');
  }

  function getImageFieldValue(fieldKey) {
    const widget = imageWidgets.get(fieldKey);
    if (!widget) return null;
    const val = widget.urlInput.value.trim();
    return val ? val : null;
  }

  function resetAllImageFields() {
    IMAGE_FIELD_KEYS.forEach((key) => {
      const widget = imageWidgets.get(key);
      if (widget?.fileInput) widget.fileInput.value = '';
      setImageFieldValue(key, null);
    });
  }

  function initImageWidgets() {
    document.querySelectorAll('[data-image-field]').forEach((container) => {
      const fieldKey = container.dataset.imageField;
      const urlInput = container.querySelector('[data-image-url]');
      const fileInput = container.querySelector('[data-image-file]');
      const triggerBtn = container.querySelector('[data-image-trigger]');
      const btnLabel = container.querySelector('[data-image-btn-label]');
      const statusEl = container.querySelector('[data-image-status]');
      const previewWrap = container.querySelector('[data-image-preview-wrap]');
      const previewImg = container.querySelector('[data-image-preview]');
      const removeBtn = container.querySelector('[data-image-remove]');

      if (!fieldKey || !urlInput || !fileInput || !triggerBtn || !previewWrap || !previewImg) {
        return;
      }

      const widget = {
        fieldKey,
        urlInput,
        fileInput,
        triggerBtn,
        btnLabel,
        statusEl,
        previewWrap,
        previewImg,
        removeBtn,
      };
      imageWidgets.set(fieldKey, widget);

      triggerBtn.addEventListener('click', () => fileInput.click());

      removeBtn?.addEventListener('click', () => {
        fileInput.value = '';
        setImageFieldValue(fieldKey, null);
      });

      fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;

        if (file.size > MAX_UPLOAD_BYTES) {
          setWidgetStatus(widget, 'Arquivo maior que 5 MB.', true);
          showToast('A imagem selecionada excede o limite de 5 MB.', 'error');
          fileInput.value = '';
          return;
        }
        if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type)) {
          setWidgetStatus(widget, 'Use apenas JPEG, PNG ou WebP.', true);
          showToast('Formato não suportado. Use JPEG, PNG ou WebP.', 'error');
          fileInput.value = '';
          return;
        }

        const formData = new FormData();
        formData.append('file', file);

        activeUploadsCount += 1;
        triggerBtn.disabled = true;
        setWidgetStatus(widget, 'Enviando imagem...');

        try {
          const data = await apiUpload('/admin/uploads', formData);
          if (!isSafeUploadUrl(data?.url)) {
            throw new Error('URL de imagem retornada pelo servidor é inválida.');
          }
          setImageFieldValue(fieldKey, data.url);
          setWidgetStatus(widget, 'Imagem anexada.');
          showToast('Imagem enviada com sucesso.', 'success');
        } catch (err) {
          setWidgetStatus(widget, err.message || 'Erro ao enviar imagem.', true);
          showToast(err.message || 'Erro ao enviar imagem.', 'error');
        } finally {
          activeUploadsCount = Math.max(0, activeUploadsCount - 1);
          triggerBtn.disabled = false;
          fileInput.value = '';
        }
      });
    });
  }

  function resetQuestaoFormMode() {
    questaoForm?.reset();
    resetAllImageFields();
    if (questaoIdInput) questaoIdInput.value = '';
    if (questaoReferenciaInput) questaoReferenciaInput.value = '';
    if (questaoFormTitle) questaoFormTitle.textContent = 'Cadastrar Questão Comentada';
    if (questaoSubmitLabel) questaoSubmitLabel.textContent = 'Salvar Questão';
    if (cardBadgeQuestao) cardBadgeQuestao.textContent = 'Cadastrar';
    questaoEditBadge?.classList.add('hidden');
    questaoEditBadge?.classList.remove('inline-flex');
    questaoCancelBtn?.classList.add('hidden');
  }

  function enterEditMode(questao) {
    if (!questao) return;
    if (questaoIdInput) questaoIdInput.value = questao.id;
    if (categoriaIdSelect) categoriaIdSelect.value = questao.categoria_id;
    if (gabaritoSelect) gabaritoSelect.value = questao.gabarito;
    if (enunciadoInput) enunciadoInput.value = questao.enunciado;
    if (altAInput) altAInput.value = questao.alternativa_a;
    if (altBInput) altBInput.value = questao.alternativa_b;
    if (altCInput) altCInput.value = questao.alternativa_c;
    if (altDInput) altDInput.value = questao.alternativa_d;
    if (comentarioInput) comentarioInput.value = questao.comentario;
    if (questaoReferenciaInput) questaoReferenciaInput.value = questao.referencia || '';

    IMAGE_FIELD_KEYS.forEach((key) => {
      setImageFieldValue(key, questao[key] || null);
    });

    if (questaoFormTitle) questaoFormTitle.textContent = 'Editar Questão Comentada';
    if (questaoSubmitLabel) questaoSubmitLabel.textContent = 'Atualizar Questão';
    if (cardBadgeQuestao) cardBadgeQuestao.textContent = 'Editando';
    questaoEditBadge?.classList.remove('hidden');
    questaoEditBadge?.classList.add('inline-flex');
    questaoCancelBtn?.classList.remove('hidden');
    showFeedback(questaoFeedback, '');

    setActivePanel('nova-questao', { allowToggleClose: false, scrollToPanel: true });
  }

  questaoCancelBtn?.addEventListener('click', () => {
    resetQuestaoFormMode();
    showFeedback(questaoFeedback, '');
  });

  questaoResetBtn?.addEventListener('click', () => {
    resetQuestaoFormMode();
    showFeedback(questaoFeedback, '');
  });

  function createAdminThumb(url, altText, sizeClass = 'max-h-36') {
    if (!isSafeUploadUrl(url)) return null;
    const img = document.createElement('img');
    img.src = url;
    img.alt = altText;
    img.loading = 'lazy';
    img.className = `${sizeClass} w-auto max-w-full rounded-xl border border-theme surface-elevated p-1 mt-2.5 object-contain shadow-xs`;
    return img;
  }

  function formatCursoTipoLabel(tipo) {
    if (tipo === 'BANCA_ANAC') return 'Banca ANAC';
    if (tipo === 'GROUND_SCHOOL') return 'Ground School';
    if (tipo === 'OPERACIONAL') return 'Operacional';
    return tipo || 'Curso';
  }

  function renderCursosSelects() {
    if (catCursoSelect) {
      const currentVal = catCursoSelect.value;
      catCursoSelect.replaceChildren();
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = 'Sem curso vinculado';
      catCursoSelect.appendChild(noneOpt);

      todosCursos.forEach((curso) => {
        const opt = document.createElement('option');
        opt.value = curso.id;
        const suffix = curso.ativo ? '' : ' (Inativo)';
        opt.textContent = `[${curso.codigo}] ${curso.nome}${suffix}`;
        catCursoSelect.appendChild(opt);
      });
      if (currentVal && Array.from(catCursoSelect.options).some((o) => o.value === currentVal)) {
        catCursoSelect.value = currentVal;
      }
    }
  }

  function resetCursoFormMode() {
    cursoForm?.reset();
    if (cursoIdInput) cursoIdInput.value = '';
    if (cursoOrdemInput) cursoOrdemInput.value = '0';
    if (cursoAtivoInput) cursoAtivoInput.checked = true;
    if (cursoSubmitLabel) cursoSubmitLabel.textContent = 'Novo Curso';
    cursoCancelBtn?.classList.add('hidden');
  }

  function enterCursoEditMode(curso) {
    if (!curso) return;
    if (cursoIdInput) cursoIdInput.value = curso.id || '';
    if (cursoTipoInput) cursoTipoInput.value = curso.tipo || 'BANCA_ANAC';
    if (cursoCodigoInput) cursoCodigoInput.value = curso.codigo || '';
    if (cursoNomeInput) cursoNomeInput.value = curso.nome || '';
    if (cursoFabricanteInput) cursoFabricanteInput.value = curso.fabricante || '';
    if (cursoOrdemInput) cursoOrdemInput.value = String(curso.ordem ?? 0);
    if (cursoAtivoInput) cursoAtivoInput.checked = Boolean(curso.ativo);
    if (cursoSubmitLabel) cursoSubmitLabel.textContent = 'Atualizar Curso';
    cursoCancelBtn?.classList.remove('hidden');
    showFeedback(cursoFeedback, '');
    cursoNomeInput?.focus();
  }

  function renderCursosAdmin(cursos) {
    todosCursos = Array.isArray(cursos) ? cursos : [];
    renderCursosSelects();

    if (!cursosAdminList) return;
    cursosAdminList.replaceChildren();

    if (!todosCursos.length) {
      const empty = document.createElement('p');
      empty.className = 'text-xs text-theme-muted md:col-span-2';
      empty.textContent = 'Nenhum curso cadastrado ainda.';
      cursosAdminList.appendChild(empty);
      return;
    }

    todosCursos.forEach((curso) => {
      const card = document.createElement('div');
      card.className = 'surface-elevated border border-theme rounded-xl p-3 flex items-start justify-between gap-3';

      const info = document.createElement('div');
      info.className = 'min-w-0 space-y-1';

      const topRow = document.createElement('div');
      topRow.className = 'flex flex-wrap items-center gap-1.5';

      const tipoBadge = document.createElement('span');
      tipoBadge.className = 'aero-badge';
      tipoBadge.dataset.variant = 'accent';
      tipoBadge.textContent = formatCursoTipoLabel(curso.tipo);

      const codeBadge = document.createElement('span');
      codeBadge.className = 'aero-badge aero-readout';
      codeBadge.dataset.variant = 'neutral';
      codeBadge.textContent = curso.codigo;

      if (!curso.ativo) {
        const inactiveBadge = document.createElement('span');
        inactiveBadge.className = 'aero-badge';
        inactiveBadge.dataset.variant = 'warning';
        inactiveBadge.textContent = 'Inativo';
        topRow.append(tipoBadge, codeBadge, inactiveBadge);
      } else {
        topRow.append(tipoBadge, codeBadge);
      }

      const title = document.createElement('p');
      title.className = 'text-sm font-poppins font-semibold text-theme-primary truncate';
      title.textContent = curso.nome;

      const meta = document.createElement('p');
      meta.className = 'text-xs text-theme-muted';
      const fabTxt = curso.fabricante ? `${curso.fabricante} • ` : '';
      meta.textContent = `${fabTxt}${Number(curso.total_categorias ?? 0)} matéria(s) • ${Number(curso.total_questoes ?? 0)} questões`;

      info.append(topRow, title, meta);

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-1.5 shrink-0';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'aero-btn !px-3';
      editBtn.dataset.variant = 'secondary';
      editBtn.dataset.size = 'sm';
      editBtn.textContent = 'Editar';
      editBtn.addEventListener('click', () => enterCursoEditMode(curso));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'aero-btn !px-3';
      delBtn.dataset.variant = 'danger';
      delBtn.dataset.size = 'sm';
      delBtn.textContent = 'Excluir';
      delBtn.addEventListener('click', async () => {
        const confirmed = await confirmAction({
          title: 'Excluir curso',
          message: `Deseja excluir o curso "${curso.nome}"? Cursos com categorias vinculadas não podem ser excluídos.`,
          confirmLabel: 'Excluir',
          danger: true,
        });
        if (!confirmed) return;
        try {
          delBtn.disabled = true;
          await apiRequest(`/admin/cursos/${curso.id}`, { method: 'DELETE' });
          showToast('Curso excluído.', 'success');
          if (cursoIdInput?.value === curso.id) resetCursoFormMode();
          await Promise.all([loadCursos(), loadCategorias()]);
        } catch (err) {
          showFeedback(cursoFeedback, err.message || 'Não foi possível excluir o curso.', 'error');
        } finally {
          delBtn.disabled = false;
        }
      });

      actions.append(editBtn, delBtn);
      card.append(info, actions);
      cursosAdminList.appendChild(card);
    });
  }

  async function loadCursos() {
    try {
      const data = await apiRequest('/admin/cursos');
      renderCursosAdmin(data?.cursos || []);
      renderCategoriasChipsPage();
    } catch (err) {
      showFeedback(cursoFeedback, err.message || 'Erro ao carregar cursos.', 'error');
    }
  }

  // Renderização de Categorias
  function renderCategorias(categorias) {
    if (cardCountCategorias) cardCountCategorias.textContent = String(categorias.length);

    const selectedFormVal = categoriaIdSelect?.value || '';
    const selectedFilterVal = filtroCategoria?.value || '';

    if (categoriaIdSelect) {
      categoriaIdSelect.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = 'Selecione a categoria';
      categoriaIdSelect.appendChild(placeholder);

      categorias.forEach((cat) => {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = `${cat.licenca} — ${cat.materia}`;
        categoriaIdSelect.appendChild(opt);
      });
      categoriaIdSelect.value = selectedFormVal;
    }

    if (filtroCategoria) {
      filtroCategoria.replaceChildren();
      const allOpt = document.createElement('option');
      allOpt.value = '';
      allOpt.textContent = 'Todas as categorias';
      filtroCategoria.appendChild(allOpt);

      categorias.forEach((cat) => {
        const opt = document.createElement('option');
        opt.value = cat.id;
        opt.textContent = `${cat.licenca} — ${cat.materia}`;
        filtroCategoria.appendChild(opt);
      });
      filtroCategoria.value = selectedFilterVal;
    }

    todasCategorias = categorias || [];
    categoriasPagination.reset();
    renderCategoriasChipsPage();
  }

  function renderCategoriasChipsPage() {
    if (!categoriasChips) return;
    categoriasChips.replaceChildren();

    if (!todasCategorias.length) {
      categoriasPagination.update({ page: 1, total: 0 });
      const empty = document.createElement('span');
      empty.className = 'text-theme-muted text-xs';
      empty.textContent = 'Nenhuma categoria cadastrada ainda.';
      categoriasChips.appendChild(empty);
      return;
    }

    const { page, pageSize } = categoriasPagination.getState();
    const total = todasCategorias.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const slice = todasCategorias.slice(startIdx, startIdx + pageSize);

    categoriasPagination.update({ page: safePage, pageSize, total, totalPages });

    slice.forEach((cat) => {
      const chip = document.createElement('div');
      chip.className =
        'aero-surface inline-flex flex-wrap items-center gap-2 px-3.5 py-2.5 text-theme-primary font-medium';

      const lic = document.createElement('strong');
      lic.className = 'text-primary font-poppins font-bold';
      lic.textContent = cat.licenca;

      const mat = document.createElement('span');
      mat.textContent = `• ${cat.materia}`;

      const qtd = Number(cat.total_questoes_ativas ?? 0);
      const countPill = document.createElement('span');
      countPill.className = 'aero-badge tabular-nums';
      countPill.dataset.variant = 'accent';
      countPill.textContent = String(qtd);

      const cursoBadge = document.createElement('span');
      cursoBadge.className = 'aero-badge';
      cursoBadge.dataset.variant = 'neutral';
      cursoBadge.textContent = cat.curso_nome || 'Sem curso';

      const linkSelect = document.createElement('select');
      linkSelect.className = 'aero-select !py-1.5 !px-2.5 !w-auto';
      linkSelect.setAttribute('aria-label', `Vincular curso para ${cat.licenca} - ${cat.materia}`);

      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = 'Sem curso';
      linkSelect.appendChild(noneOpt);

      todosCursos.forEach((c) => {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = c.codigo;
        linkSelect.appendChild(opt);
      });
      linkSelect.value = cat.curso_id || '';

      linkSelect.addEventListener('change', async () => {
        const nextCursoID = linkSelect.value || null;
        try {
          linkSelect.disabled = true;
          await apiRequest(`/admin/categorias/${cat.id}`, {
            method: 'PUT',
            body: JSON.stringify({
              licenca: cat.licenca,
              materia: cat.materia,
              curso_id: nextCursoID,
            }),
          });
          showToast('Vínculo de curso atualizado.', 'success');
          await Promise.all([loadCategorias(), loadCursos()]);
        } catch (err) {
          linkSelect.value = cat.curso_id || '';
          showFeedback(categoriaFeedback, err.message || 'Erro ao vincular curso à categoria.', 'error');
        } finally {
          linkSelect.disabled = false;
        }
      });

      chip.append(lic, mat, countPill, cursoBadge, linkSelect);
      categoriasChips.appendChild(chip);
    });
  }

  // Renderização de Questões
  function renderQuestoes(questoes, pagination = null) {
    const total = Number(pagination?.total ?? questoes.length);
    const currentPage = Number(pagination?.page ?? questoesPagination.getState().page);
    const pageSize = Number(pagination?.page_size ?? questoesPagination.getState().pageSize);
    const totalPages = Number(pagination?.total_pages ?? (total > 0 ? 1 : 0));

    if (cardCountQuestoes) cardCountQuestoes.textContent = String(total);
    if (questoesCountBadge) {
      questoesCountBadge.textContent = `${total} ${total === 1 ? 'questão' : 'questões'}`;
    }

    questoesPagination.update({ page: currentPage, pageSize, total, totalPages });

    if (!listaQuestoesEl) return;
    listaQuestoesEl.replaceChildren();

    if (!questoes.length) {
      const emptyBox = document.createElement('div');
      emptyBox.className = 'aero-empty space-y-2';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'aero-icon-box mx-auto';
      iconWrap.dataset.size = 'lg';
      iconWrap.dataset.variant = 'accent';
      iconWrap.appendChild(createIcon('search', 'w-5 h-5'));

      const title = document.createElement('p');
      title.className = 'font-poppins font-semibold text-base text-theme-primary';
      title.textContent = 'Nenhuma questão encontrada';

      const sub = document.createElement('p');
      sub.className = 'text-sm text-theme-muted';
      sub.textContent = 'Ajuste os filtros de busca ou cadastre uma nova questão comentada.';

      emptyBox.append(iconWrap, title, sub);
      listaQuestoesEl.appendChild(emptyBox);
      return;
    }

    questoes.forEach((q) => {
      const card = document.createElement('article');
      card.className = q.ativa
        ? 'aero-surface p-5 sm:p-6 space-y-4 hover:border-primary/35 transition-colors'
        : 'aero-surface p-5 sm:p-6 opacity-75 space-y-4';

      const header = document.createElement('div');
      header.className = 'flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-theme';

      const badges = document.createElement('div');
      badges.className = 'flex flex-wrap items-center gap-2';

      const catBadge = document.createElement('span');
      catBadge.className = 'aero-badge';
      catBadge.dataset.variant = 'accent';
      catBadge.textContent = `${q.categoria_licenca} • ${q.categoria_materia}`;

      const statusBadge = document.createElement('span');
      statusBadge.className = 'aero-badge';
      statusBadge.dataset.variant = q.ativa ? 'nominal' : 'neutral';
      statusBadge.textContent = q.ativa ? 'Ativa' : 'Inativa';

      const gabBadge = document.createElement('span');
      gabBadge.className = 'aero-badge';
      gabBadge.dataset.variant = 'caution';
      gabBadge.textContent = `Gabarito: ${q.gabarito}`;

      badges.append(catBadge, statusBadge, gabBadge);

      const hasImages = IMAGE_FIELD_KEYS.some((key) => isSafeUploadUrl(q[key]));
      if (hasImages) {
        const imgBadge = document.createElement('span');
        imgBadge.className = 'aero-badge';
        imgBadge.dataset.variant = 'neutral';
        imgBadge.append(createIcon('image', 'w-3.5 h-3.5 text-primary'), document.createTextNode('Com imagem'));
        badges.appendChild(imgBadge);
      }

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-2';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'aero-btn !px-3';
      editBtn.dataset.variant = 'secondary';
      editBtn.dataset.size = 'sm';
      editBtn.append(createIcon('edit', 'w-3.5 h-3.5'), document.createTextNode('Editar'));
      editBtn.addEventListener('click', () => enterEditMode(q));
      actions.appendChild(editBtn);

      if (q.ativa) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'aero-btn !px-3';
        delBtn.dataset.variant = 'danger';
        delBtn.dataset.size = 'sm';
        delBtn.append(createIcon('eye-off', 'w-3.5 h-3.5'), document.createTextNode('Desativar'));
        delBtn.addEventListener('click', () => handleDesativarQuestao(q.id));
        actions.appendChild(delBtn);
      } else {
        const reactivateBtn = document.createElement('button');
        reactivateBtn.type = 'button';
        reactivateBtn.className = 'aero-btn !px-3';
        reactivateBtn.dataset.variant = 'nominal';
        reactivateBtn.dataset.size = 'sm';
        reactivateBtn.append(createIcon('eye', 'w-3.5 h-3.5'), document.createTextNode('Ativar'));
        reactivateBtn.addEventListener('click', () => handleReativarQuestao(q));
        actions.appendChild(reactivateBtn);
      }

      header.append(badges, actions);

      const enunciadoWrap = document.createElement('div');
      const enunciadoEl = document.createElement('h3');
      enunciadoEl.className = 'font-inter font-semibold text-base text-theme-primary leading-relaxed';
      enunciadoEl.textContent = q.enunciado;
      enunciadoWrap.appendChild(enunciadoEl);

      const enunThumb = createAdminThumb(q.enunciado_imagem_url, 'Imagem do enunciado', 'max-h-40');
      if (enunThumb) enunciadoWrap.appendChild(enunThumb);

      const altsGrid = document.createElement('div');
      altsGrid.className = 'grid grid-cols-1 md:grid-cols-2 gap-2.5 text-sm';

      const alts = [
        ['A', q.alternativa_a, q.alternativa_a_imagem_url],
        ['B', q.alternativa_b, q.alternativa_b_imagem_url],
        ['C', q.alternativa_c, q.alternativa_c_imagem_url],
        ['D', q.alternativa_d, q.alternativa_d_imagem_url],
      ];

      alts.forEach(([letra, texto, imgUrl]) => {
        const isCorrect = q.gabarito === letra;
        const altItem = document.createElement('div');
        altItem.className = isCorrect
          ? 'p-3.5 rounded-xl border border-primary/40 bg-primary/10 text-theme-primary font-medium'
          : 'p-3.5 rounded-xl border questao-option text-theme-muted';

        const textLine = document.createElement('div');
        textLine.className = 'flex items-start gap-2';

        const chip = document.createElement('span');
        chip.className = 'aero-option-letter';
        chip.dataset.state = isCorrect ? 'selected' : 'idle';
        chip.textContent = letra;

        const span = document.createElement('span');
        span.className = 'flex-1 leading-relaxed';
        span.textContent = texto;

        textLine.append(chip, span);
        altItem.appendChild(textLine);

        const altThumb = createAdminThumb(imgUrl, `Imagem da alternativa ${letra}`, 'max-h-24');
        if (altThumb) altItem.appendChild(altThumb);

        altsGrid.appendChild(altItem);
      });

      const comentarioBox = document.createElement('div');
      comentarioBox.className =
        'p-3.5 surface-elevated border-l-4 border-primary text-xs sm:text-sm text-theme-muted leading-relaxed';

      const comText = document.createElement('div');
      const comLabel = document.createElement('strong');
      comLabel.className = 'text-primary font-poppins mr-1.5';
      comLabel.textContent = 'Comentário:';
      comText.append(comLabel, document.createTextNode(q.comentario));
      comentarioBox.appendChild(comText);

      if (q.referencia && String(q.referencia).trim()) {
        const refText = document.createElement('p');
        refText.className = 'text-xs text-theme-muted mt-1.5 font-medium';
        refText.textContent = `Referência: ${String(q.referencia).trim()}`;
        comentarioBox.appendChild(refText);
      }

      const comThumb = createAdminThumb(q.comentario_imagem_url, 'Imagem do comentário', 'max-h-36');
      if (comThumb) comentarioBox.appendChild(comThumb);

      const auditFooter = document.createElement('p');
      auditFooter.className = 'text-xs text-theme-muted flex flex-wrap items-center gap-1.5 pt-1';
      const autorNome = q.updated_by_name ? q.updated_by_name : 'Importação via SSH';
      auditFooter.textContent = `Atualizada em ${formatDate(q.updated_at || q.atualizado_em)} por ${autorNome}`;

      card.append(header, enunciadoWrap, altsGrid, comentarioBox, auditFooter);
      listaQuestoesEl.appendChild(card);
    });
  }

  // Renderização de Alunos (100% DOM seguro contra XSS)
  function renderAlunos(alunos, pagination = null) {
    const total = Number(pagination?.total ?? alunos.length);
    const currentPage = Number(pagination?.page ?? alunosPagination.getState().page);
    const pageSize = Number(pagination?.page_size ?? alunosPagination.getState().pageSize);
    const totalPages = Number(pagination?.total_pages ?? (total > 0 ? 1 : 0));

    if (cardCountAlunos) cardCountAlunos.textContent = String(total);
    if (alunosCountBadge) {
      alunosCountBadge.textContent = `${total} ${total === 1 ? 'usuário' : 'usuários'}`;
    }

    alunosPagination.update({ page: currentPage, pageSize, total, totalPages });

    if (!listaAlunosEl) return;
    listaAlunosEl.replaceChildren();

    if (!alunos.length) {
      const emptyBox = document.createElement('div');
      emptyBox.className = 'aero-empty space-y-2';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'aero-icon-box mx-auto';
      iconWrap.dataset.size = 'lg';
      iconWrap.dataset.variant = 'nominal';
      iconWrap.appendChild(createIcon('users', 'w-5 h-5'));

      const title = document.createElement('p');
      title.className = 'font-poppins font-semibold text-base text-theme-primary';
      title.textContent = 'Nenhum aluno encontrado';

      const sub = document.createElement('p');
      sub.className = 'text-sm text-theme-muted';
      sub.textContent = 'Tente outro filtro ou aguarde novas solicitações de cadastro.';

      emptyBox.append(iconWrap, title, sub);
      listaAlunosEl.appendChild(emptyBox);
      return;
    }

    alunos.forEach((aluno) => {
      const row = document.createElement('article');
      row.className =
        'aero-surface surface-card-interactive p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4';

      const left = document.createElement('div');
      left.className = 'flex items-start gap-3.5 min-w-0';

      const avatar = document.createElement('span');
      avatar.className = 'aero-icon-box font-poppins font-bold text-sm mt-0.5';
      avatar.dataset.size = 'md';
      avatar.dataset.variant = aluno.ativo ? 'accent' : 'warning';
      avatar.textContent = extractInitials(aluno.nome);

      const metaWrap = document.createElement('div');
      metaWrap.className = 'space-y-1 min-w-0';

      const nameLine = document.createElement('div');
      nameLine.className = 'flex flex-wrap items-center gap-2';

      const nameEl = document.createElement('h3');
      nameEl.className = 'font-poppins font-semibold text-base text-theme-primary truncate';
      nameEl.textContent = aluno.nome;

      const statusBadge = document.createElement('span');
      statusBadge.className = 'aero-badge';
      if (aluno.ativo) {
        statusBadge.dataset.variant = 'nominal';
        statusBadge.append(
          createIcon('check-circle', 'w-3 h-3'),
          document.createTextNode('Habilitado')
        );
      } else {
        statusBadge.dataset.variant = 'warning';
        statusBadge.append(
          createIcon('x-circle', 'w-3 h-3'),
          document.createTextNode('Desabilitado')
        );
      }

      const roleBadge = document.createElement('span');
      const isInstrutor = aluno.perfil === 'INSTRUTOR';
      roleBadge.className = 'aero-badge';
      roleBadge.dataset.variant = isInstrutor ? 'caution' : 'accent';
      roleBadge.textContent = isInstrutor ? 'Instrutor' : 'Aluno';

      const simsBadge = document.createElement('span');
      simsBadge.className = 'aero-badge tabular-nums';
      simsBadge.dataset.variant = 'neutral';
      const totalSims = Number(aluno.total_simulados ?? 0);
      simsBadge.textContent = `${totalSims} ${totalSims === 1 ? 'simulado' : 'simulados'}`;

      nameLine.append(nameEl, roleBadge, statusBadge, simsBadge);

      const emailEl = document.createElement('p');
      emailEl.className = 'text-sm text-theme-muted break-all';
      emailEl.textContent = aluno.email;

      const metaEl = document.createElement('p');
      metaEl.className = 'text-xs text-theme-muted';
      const finalizados = Number(aluno.simulados_finalizados ?? 0);
      metaEl.textContent = `Cadastro em ${formatDate(aluno.criado_em)} • ${finalizados} ${
        finalizados === 1 ? 'finalizado' : 'finalizados'
      }`;

      metaWrap.append(nameLine, emailEl, metaEl);
      left.append(avatar, metaWrap);

      const actions = document.createElement('div');
      actions.className =
        'flex flex-wrap items-center gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 border-theme shrink-0';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'aero-btn !px-3.5';
      toggleBtn.dataset.size = 'sm';
      if (aluno.ativo) {
        toggleBtn.dataset.variant = 'danger';
        toggleBtn.append(createIcon('user-x', 'w-4 h-4'), document.createTextNode('Desabilitar'));
      } else {
        toggleBtn.dataset.variant = 'nominal';
        toggleBtn.append(createIcon('user-check', 'w-4 h-4'), document.createTextNode('Habilitar'));
      }
      toggleBtn.addEventListener('click', () => handleToggleStatusAluno(aluno, toggleBtn));

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'aero-btn !px-3.5';
      resetBtn.dataset.variant = 'caution';
      resetBtn.dataset.size = 'sm';
      resetBtn.append(createIcon('key', 'w-4 h-4'), document.createTextNode('Resetar Senha'));
      resetBtn.addEventListener('click', () => openResetSenhaModal(aluno));

      const roleBtn = document.createElement('button');
      roleBtn.type = 'button';
      roleBtn.className = 'aero-btn !px-3.5';
      roleBtn.dataset.variant = 'secondary';
      roleBtn.dataset.size = 'sm';
      roleBtn.textContent = aluno.perfil === 'INSTRUTOR' ? 'Voltar para aluno' : 'Promover a instrutor';
      roleBtn.addEventListener('click', () => handleTogglePerfilUsuario(aluno, roleBtn));

      actions.append(roleBtn, toggleBtn, resetBtn);
      row.append(left, actions);
      listaAlunosEl.appendChild(row);
    });
  }

  // Modal de Reset de Senha
  function openResetSenhaModal(aluno) {
    if (!resetModal || !aluno) return;
    if (resetAlunoIdInput) resetAlunoIdInput.value = aluno.id;
    if (resetAlunoNomeEl) resetAlunoNomeEl.textContent = aluno.nome;
    if (resetAlunoEmailEl) resetAlunoEmailEl.textContent = aluno.email;
    if (resetNovaSenhaInput) resetNovaSenhaInput.value = '';
    if (btnCopiarLabel) btnCopiarLabel.textContent = 'Copiar senha';
    showFeedback(resetModalFeedback, '');

    resetModal.classList.remove('hidden');
    resetModal.classList.add('flex');
    document.body.style.overflow = 'hidden';
    resetNovaSenhaInput?.focus();
  }

  function closeResetSenhaModal() {
    if (!resetModal) return;
    resetModal.classList.add('hidden');
    resetModal.classList.remove('flex');
    document.body.style.overflow = '';
  }

  resetModalClose?.addEventListener('click', closeResetSenhaModal);
  resetModalCancel?.addEventListener('click', closeResetSenhaModal);
  resetModal?.addEventListener('click', (event) => {
    if (event.target === resetModal) closeResetSenhaModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && resetModal && !resetModal.classList.contains('hidden')) {
      closeResetSenhaModal();
    }
  });

  btnGerarSenha?.addEventListener('click', () => {
    if (!resetNovaSenhaInput) return;
    resetNovaSenhaInput.value = generateStrongPassword(14);
    if (btnCopiarLabel) btnCopiarLabel.textContent = 'Copiar senha';
    showFeedback(resetModalFeedback, '');
  });

  btnCopiarSenha?.addEventListener('click', async () => {
    const senha = resetNovaSenhaInput?.value || '';
    if (!senha) {
      showFeedback(resetModalFeedback, 'Gere ou digite uma senha antes de copiar.', 'warning');
      return;
    }

    try {
      await navigator.clipboard.writeText(senha);
      if (btnCopiarLabel) btnCopiarLabel.textContent = 'Copiada!';
      showToast('Senha copiada para a área de transferência.', 'info');
      setTimeout(() => {
        if (btnCopiarLabel) btnCopiarLabel.textContent = 'Copiar senha';
      }, 2500);
    } catch {
      resetNovaSenhaInput?.select();
      showFeedback(resetModalFeedback, 'Selecione e copie a senha manualmente (Ctrl+C).', 'info');
    }
  });

  resetSenhaForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFeedback(resetModalFeedback, '');

    const alunoId = resetAlunoIdInput?.value.trim() || '';
    const novaSenha = resetNovaSenhaInput?.value || '';

    if (novaSenha.length < 8) {
      showFeedback(resetModalFeedback, 'A nova senha deve ter pelo menos 8 caracteres.');
      resetNovaSenhaInput?.focus();
      return;
    }

    if (resetSubmitBtn) resetSubmitBtn.disabled = true;
    if (resetSubmitLabel) resetSubmitLabel.textContent = 'Atualizando...';

    try {
      const data = await apiRequest(`/admin/alunos/${encodeURIComponent(alunoId)}/reset-senha`, {
        method: 'POST',
        body: JSON.stringify({ nova_senha: novaSenha }),
      });
      const msg =
        data?.message || 'Senha atualizada com sucesso! Copie a senha acima para enviar ao aluno.';
      showFeedback(resetModalFeedback, msg, 'success');
      showToast('Senha do aluno redefinida com sucesso!', 'success');
    } catch (err) {
      showFeedback(resetModalFeedback, err.message || 'Erro ao redefinir senha do aluno.');
    } finally {
      if (resetSubmitBtn) resetSubmitBtn.disabled = false;
      if (resetSubmitLabel) resetSubmitLabel.textContent = 'Confirmar Nova Senha';
    }
  });

  // Chamadas de API
  async function loadCategorias() {
    const data = await apiRequest('/categorias', { method: 'GET' });
    renderCategorias(data?.categorias || []);
  }

  async function loadQuestoes({ showSkeleton = false } = {}) {
    if (showSkeleton) renderListSkeletons(listaQuestoesEl, 3);
    const { page, pageSize } = questoesPagination.getState();
    const params = new URLSearchParams();
    if (filtroCategoria?.value) params.set('categoria_id', filtroCategoria.value);
    if (filtroAtiva?.value) params.set('ativa', filtroAtiva.value);
    if (filtroBusca?.value.trim()) params.set('busca', filtroBusca.value.trim());
    params.set('page', String(page));
    params.set('page_size', String(pageSize));

    const qs = params.toString();
    const data = await apiRequest(`/admin/questoes${qs ? `?${qs}` : ''}`, { method: 'GET' });
    const pagination = data?.pagination || null;
    if (pagination && pagination.total_pages > 0 && page > pagination.total_pages) {
      questoesPagination.setPage(pagination.total_pages);
      return loadQuestoes({ showSkeleton });
    }
    renderQuestoes(data?.questoes || [], pagination);
  }

  async function loadAlunos({ showSkeleton = false } = {}) {
    if (showSkeleton) renderListSkeletons(listaAlunosEl, 3);
    const { page, pageSize } = alunosPagination.getState();
    const params = new URLSearchParams();
    const busca = alunosBuscaInput?.value.trim() || '';
    const perfilFilter = alunosFiltroPerfil?.value || '';
    const ativoFilter = alunosFiltroAtivo?.value || '';
    if (busca) params.set('q', busca);
    if (perfilFilter) params.set('perfil', perfilFilter);
    if (ativoFilter) params.set('ativo', ativoFilter);
    params.set('page', String(page));
    params.set('page_size', String(pageSize));

    const qs = params.toString();
    const data = await apiRequest(`/admin/alunos${qs ? `?${qs}` : ''}`, { method: 'GET' });
    const pagination = data?.pagination || null;
    if (pagination && pagination.total_pages > 0 && page > pagination.total_pages) {
      alunosPagination.setPage(pagination.total_pages);
      return loadAlunos({ showSkeleton });
    }
    renderAlunos(data?.alunos || [], pagination);
  }

  async function handleTogglePerfilUsuario(usuario, buttonEl) {
    const nextPerfil = usuario.perfil === 'INSTRUTOR' ? 'ALUNO' : 'INSTRUTOR';
    const confirmed = await confirmAction({
      title: `Alterar perfil para ${nextPerfil}?`,
      message: `${usuario.nome} passará a ter permissões de ${nextPerfil} e precisará entrar novamente.`,
      confirmText: 'Confirmar Alteração',
      cancelText: 'Cancelar',
      variant: 'primary',
    });
    if (!confirmed) return;

    showFeedback(alunosFeedback, '');
    if (buttonEl) buttonEl.disabled = true;

    try {
      await apiRequest(`/admin/usuarios/${encodeURIComponent(usuario.id)}/perfil`, {
        method: 'PATCH',
        body: JSON.stringify({ perfil: nextPerfil }),
      });
      showToast(`Perfil de ${usuario.nome} alterado para ${nextPerfil}.`, 'success');
      await loadAlunos();
    } catch (err) {
      showFeedback(alunosFeedback, err.message || 'Erro ao alterar perfil do usuário.');
    } finally {
      if (buttonEl) buttonEl.disabled = false;
    }
  }

  novoInstrutorForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFeedback(instrutorFeedback, '');

    const nome = instrutorNomeInput?.value.trim() || '';
    const email = instrutorEmailInput?.value.trim() || '';
    const senha = instrutorSenhaInput?.value || '';

    if (btnCriarInstrutor) btnCriarInstrutor.disabled = true;
    try {
      await apiRequest('/admin/instrutores', {
        method: 'POST',
        body: JSON.stringify({ nome, email, senha }),
      });
      novoInstrutorForm.reset();
      alunosPagination.reset();
      showToast('Instrutor cadastrado.', 'success');
      await loadAlunos();
    } catch (err) {
      showFeedback(instrutorFeedback, err.message || 'Erro ao cadastrar instrutor.');
    } finally {
      if (btnCriarInstrutor) btnCriarInstrutor.disabled = false;
    }
  });

  alunosFiltroPerfil?.addEventListener('change', () => {
    alunosPagination.reset();
    loadAlunos({ showSkeleton: true }).catch(() => {});
  });

  async function handleToggleStatusAluno(aluno, buttonEl) {
    const novoStatus = !aluno.ativo;
    const acao = novoStatus ? 'habilitar' : 'desabilitar';

    if (!novoStatus) {
      const confirmed = await confirmAction({
        title: 'Desabilitar acesso do aluno?',
        message: `O acesso de ${aluno.nome} será revogado imediatamente e sessões ativas serão encerradas.`,
        confirmText: 'Desabilitar Acesso',
        cancelText: 'Cancelar',
        variant: 'danger',
      });
      if (!confirmed) return;
    }

    showFeedback(alunosFeedback, '');
    if (buttonEl) buttonEl.disabled = true;

    try {
      await apiRequest(`/admin/alunos/${encodeURIComponent(aluno.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ ativo: novoStatus }),
      });
      const msg = novoStatus
        ? `Acesso de ${aluno.nome} habilitado com sucesso.`
        : `Acesso de ${aluno.nome} desabilitado imediatamente.`;
      showFeedback(alunosFeedback, msg, 'success');
      showToast(msg, 'success');
      await loadAlunos();
    } catch (err) {
      showFeedback(alunosFeedback, err.message || `Erro ao ${acao} aluno.`);
      if (buttonEl) buttonEl.disabled = false;
    }
  }

  // Métricas em Tempo Real (Chart.js harmonizado com o Design System + Polling de 10s)
  function formatDuracao(segundos) {
    const total = Math.max(0, Math.round(Number(segundos || 0)));
    if (total < 60) return `${total}s`;
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }

  function formatDiaCurto(isoDate) {
    if (!isoDate || typeof isoDate !== 'string') return '';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}`;
  }

  function formatDispositivoLabel(tipo) {
    switch (tipo) {
      case 'mobile':
        return 'Mobile';
      case 'desktop':
        return 'Desktop';
      case 'tablet':
        return 'Tablet';
      default:
        return 'Outros';
    }
  }

  function formatLocalidadeLabel(loc) {
    const parts = [loc.cidade, loc.regiao, loc.pais].filter(
      (p) => p && p !== 'Desconhecido' && p !== 'Desconhecida'
    );
    return parts.length ? parts.join(' - ') : 'Localidade não identificada';
  }

  function resizeMetricasCharts() {
    [chartSerieDiaria, chartDispositivos, chartLocalidades, chartPaginas].forEach((chart) => {
      if (chart && typeof chart.resize === 'function') {
        chart.resize();
      }
    });
  }

  const CHART_TOOLTIP_STYLE = {
    backgroundColor: 'rgba(30, 43, 56, 0.94)',
    titleColor: '#FFFFFF',
    bodyColor: '#E2E8F0',
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    padding: 10,
    cornerRadius: 10,
    titleFont: { family: "'Poppins', sans-serif", size: 12, weight: '600' },
    bodyFont: { family: "'Inter', sans-serif", size: 12 },
  };

  const CHART_AXIS_TICK = {
    color: '#64748B',
    font: { family: "'Inter', sans-serif", size: 11 },
  };

  const CHART_GRID_STYLE = {
    color: 'rgba(44, 62, 80, 0.06)',
  };

  let lastMetricasData = null;

  function getAdminChartTokens() {
    const styles = getComputedStyle(document.documentElement);
    const readVar = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
    return {
      line: readVar('--chart-line', '#1E88E5'),
      fill: readVar('--color-primary-soft', 'rgba(30, 136, 229, 0.12)'),
      accent: readVar('--color-accent', '#FF6D00'),
      accentFill: readVar('--color-accent-soft', 'rgba(255, 109, 0, 0.1)'),
      grid: readVar('--chart-grid', 'rgba(44, 62, 80, 0.06)'),
      text: readVar('--chart-text', '#64748B'),
      legend: readVar('--text-primary', '#2C3E50'),
      surface: readVar('--bg-surface', '#FFFFFF'),
      success: readVar('--status-success', '#059669'),
    };
  }

  function renderMetricasCharts(data) {
    lastMetricasData = data;
    if (typeof window.Chart === 'undefined') {
      showFeedback(metricasFeedback, 'Chart.js não pôde ser carregado. Verifique a conexão com o CDN.');
      return;
    }

    const theme = getAdminChartTokens();
    const axisTick = {
      color: theme.text,
      font: { family: "'Inter', sans-serif", size: 11 },
    };
    const gridStyle = {
      color: theme.grid,
    };

    const serie = data?.serie_diaria || [];
    const dispositivos = data?.dispositivos || [];
    const localidades = data?.localidades || [];
    const paginas = data?.paginas_top || [];

    // 1. Gráfico Linha/Área — Série Diária
    if (canvasSerieDiaria) {
      emptySerieDiaria?.classList.toggle('hidden', serie.length > 0);
      const labels = serie.map((item) => formatDiaCurto(item.dia));
      const sessoesData = serie.map((item) => item.total_sessoes);
      const unicosData = serie.map((item) => item.visitantes_unicos_ip);

      if (!chartSerieDiaria) {
        chartSerieDiaria = new window.Chart(canvasSerieDiaria, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Sessões',
                data: sessoesData,
                borderColor: theme.line,
                backgroundColor: theme.fill,
                borderWidth: 2.25,
                fill: true,
                tension: 0.36,
                pointRadius: 3,
                pointHoverRadius: 5,
                pointBackgroundColor: theme.line,
              },
              {
                label: 'Visitantes únicos',
                data: unicosData,
                borderColor: theme.accent,
                backgroundColor: theme.accentFill,
                borderWidth: 2.25,
                fill: true,
                tension: 0.36,
                pointRadius: 3,
                pointHoverRadius: 5,
                pointBackgroundColor: theme.accent,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'bottom',
                labels: {
                  usePointStyle: true,
                  boxWidth: 8,
                  color: theme.legend,
                  font: { family: "'Inter', sans-serif", size: 12, weight: '500' },
                },
              },
              tooltip: CHART_TOOLTIP_STYLE,
            },
            scales: {
              x: { grid: { display: false }, ticks: axisTick },
              y: {
                beginAtZero: true,
                grid: gridStyle,
                ticks: { ...axisTick, precision: 0 },
              },
            },
          },
        });
      } else {
        chartSerieDiaria.data.labels = labels;
        chartSerieDiaria.data.datasets[0].data = sessoesData;
        chartSerieDiaria.data.datasets[0].borderColor = theme.line;
        chartSerieDiaria.data.datasets[0].backgroundColor = theme.fill;
        chartSerieDiaria.data.datasets[0].pointBackgroundColor = theme.line;
        chartSerieDiaria.data.datasets[1].data = unicosData;
        chartSerieDiaria.data.datasets[1].borderColor = theme.accent;
        chartSerieDiaria.data.datasets[1].backgroundColor = theme.accentFill;
        chartSerieDiaria.data.datasets[1].pointBackgroundColor = theme.accent;
        chartSerieDiaria.options.plugins.legend.labels.color = theme.legend;
        chartSerieDiaria.options.scales.x.ticks = axisTick;
        chartSerieDiaria.options.scales.y.grid = gridStyle;
        chartSerieDiaria.options.scales.y.ticks = { ...axisTick, precision: 0 };
        chartSerieDiaria.update('none');
      }
    }

    // 2. Gráfico Rosca — Dispositivos
    if (canvasDispositivos) {
      emptyDispositivos?.classList.toggle('hidden', dispositivos.length > 0);
      const labels = dispositivos.map((d) => formatDispositivoLabel(d.dispositivo_tipo));
      const values = dispositivos.map((d) => d.total_sessoes);
      const colors = [theme.line, theme.success, theme.accent, theme.text];

      if (!chartDispositivos) {
        chartDispositivos = new window.Chart(canvasDispositivos, {
          type: 'doughnut',
          data: {
            labels,
            datasets: [
              {
                data: values,
                backgroundColor: colors,
                borderWidth: 2.5,
                borderColor: theme.surface,
                hoverOffset: 4,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '66%',
            plugins: {
              legend: {
                position: 'bottom',
                labels: {
                  usePointStyle: true,
                  boxWidth: 8,
                  color: theme.legend,
                  font: { family: "'Inter', sans-serif", size: 12, weight: '500' },
                },
              },
              tooltip: CHART_TOOLTIP_STYLE,
            },
          },
        });
      } else {
        chartDispositivos.data.labels = labels;
        chartDispositivos.data.datasets[0].data = values;
        chartDispositivos.data.datasets[0].backgroundColor = colors;
        chartDispositivos.data.datasets[0].borderColor = theme.surface;
        chartDispositivos.options.plugins.legend.labels.color = theme.legend;
        chartDispositivos.update('none');
      }
    }

    // 3a. Barras Horizontais — Top Localidades
    if (canvasLocalidades) {
      emptyLocalidades?.classList.toggle('hidden', localidades.length > 0);
      const labels = localidades.map((loc) => formatLocalidadeLabel(loc));
      const values = localidades.map((loc) => loc.total_sessoes);

      if (!chartLocalidades) {
        chartLocalidades = new window.Chart(canvasLocalidades, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Sessões',
                data: values,
                backgroundColor: theme.line,
                hoverBackgroundColor: theme.line,
                borderRadius: 8,
                maxBarThickness: 24,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: CHART_TOOLTIP_STYLE,
            },
            scales: {
              x: {
                beginAtZero: true,
                grid: gridStyle,
                ticks: { ...axisTick, precision: 0 },
              },
              y: { grid: { display: false }, ticks: axisTick },
            },
          },
        });
      } else {
        chartLocalidades.data.labels = labels;
        chartLocalidades.data.datasets[0].data = values;
        chartLocalidades.data.datasets[0].backgroundColor = theme.line;
        chartLocalidades.data.datasets[0].hoverBackgroundColor = theme.line;
        chartLocalidades.options.scales.x.grid = gridStyle;
        chartLocalidades.options.scales.x.ticks = { ...axisTick, precision: 0 };
        chartLocalidades.options.scales.y.ticks = axisTick;
        chartLocalidades.update('none');
      }
    }

    // 3b. Barras Horizontais — Páginas Mais Acessadas
    if (canvasPaginas) {
      emptyPaginas?.classList.toggle('hidden', paginas.length > 0);
      const labels = paginas.map((p) => p.pagina);
      const values = paginas.map((p) => p.total_acessos);

      if (!chartPaginas) {
        chartPaginas = new window.Chart(canvasPaginas, {
          type: 'bar',
          data: {
            labels,
            datasets: [
              {
                label: 'Acessos',
                data: values,
                backgroundColor: theme.accent,
                hoverBackgroundColor: theme.accent,
                borderRadius: 8,
                maxBarThickness: 24,
              },
            ],
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: CHART_TOOLTIP_STYLE,
            },
            scales: {
              x: {
                beginAtZero: true,
                grid: gridStyle,
                ticks: { ...axisTick, precision: 0 },
              },
              y: { grid: { display: false }, ticks: axisTick },
            },
          },
        });
      } else {
        chartPaginas.data.labels = labels;
        chartPaginas.data.datasets[0].data = values;
        chartPaginas.data.datasets[0].backgroundColor = theme.accent;
        chartPaginas.data.datasets[0].hoverBackgroundColor = theme.accent;
        chartPaginas.options.scales.x.grid = gridStyle;
        chartPaginas.options.scales.x.ticks = { ...axisTick, precision: 0 };
        chartPaginas.options.scales.y.ticks = axisTick;
        chartPaginas.update('none');
      }
    }
  }

  window.addEventListener('aa:theme-changed', () => {
    if (lastMetricasData) {
      renderMetricasCharts(lastMetricasData);
    }
  });

  async function loadMetricas({ silent = false } = {}) {
    const dias = Number(metricasDiasSelect?.value || 7);
    if (!silent) showFeedback(metricasFeedback, '');

    try {
      const data = await apiRequest(`/admin/analytics/resumo?dias=${encodeURIComponent(dias)}`, {
        method: 'GET',
      });

      const kpis = data?.kpis || {};
      const online = Number(kpis.online_agora ?? 0);
      if (cardOnlineNum) cardOnlineNum.textContent = String(online);
      if (kpiOnlineAgora) kpiOnlineAgora.textContent = String(online);
      if (kpiSessoesHoje) kpiSessoesHoje.textContent = String(kpis.sessoes_hoje ?? 0);
      if (kpiAutenticadosHoje) {
        const aut = Number(kpis.usuarios_autenticados_hoje ?? 0);
        kpiAutenticadosHoje.textContent = `${aut} ${
          aut === 1 ? 'usuário autenticado hoje' : 'usuários autenticados hoje'
        }`;
      }
      if (kpiDuracaoMedia) kpiDuracaoMedia.textContent = formatDuracao(kpis.duracao_media_segundos);
      if (kpiPaginasSessao) {
        const mediaPag = Number(kpis.media_paginas_sessao ?? 0);
        kpiPaginasSessao.textContent = mediaPag.toFixed(1).replace('.', ',');
      }

      if (metricasUltimaAtualizacao) {
        const agora = new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        metricasUltimaAtualizacao.textContent = `• Atualizado às ${agora}`;
      }

      if (activePanelKey === 'metricas') {
        renderMetricasCharts(data);
      }
    } catch (err) {
      if (!silent) {
        showFeedback(metricasFeedback, err.message || 'Erro ao carregar métricas.');
      }
    }
  }

  function stopMetricasPolling() {
    if (metricasPollTimer) {
      clearInterval(metricasPollTimer);
      metricasPollTimer = null;
    }
  }

  function startMetricasPolling() {
    stopMetricasPolling();
    if (activePanelKey !== 'metricas' || document.visibilityState !== 'visible') {
      return;
    }
    metricasPollTimer = window.setInterval(() => {
      if (activePanelKey === 'metricas' && document.visibilityState === 'visible') {
        loadMetricas({ silent: true });
      } else {
        stopMetricasPolling();
      }
    }, 10000);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && activePanelKey === 'metricas') {
      loadMetricas({ silent: true });
      startMetricasPolling();
    } else {
      stopMetricasPolling();
    }
  });

  metricasDiasSelect?.addEventListener('change', () => {
    loadMetricas({ silent: false });
  });

  btnAtualizarMetricas?.addEventListener('click', () => {
    loadMetricas({ silent: false });
    showToast('Métricas atualizadas.', 'info', 2200);
  });

  function formatUptime(seconds) {
    const total = Math.max(0, Number(seconds) || 0);
    if (total < 60) return `${total}s`;
    const mins = Math.floor(total / 60);
    if (mins < 60) return `${mins}m ${total % 60}s`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ${mins % 60}m`;
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h`;
  }

  function formatPctLabel(val) {
    return `${Number(val || 0).toFixed(1).replace('.', ',')}%`;
  }

  function formatSecurityEventTime(iso) {
    if (!iso) return '—';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return String(iso);
    return dt.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  function renderUsoPorCurso(cursos) {
    if (!msUsoCursos) return;
    msUsoCursos.replaceChildren();

    const list = Array.isArray(cursos) ? cursos : [];
    if (!list.length) {
      const empty = document.createElement('p');
      empty.className = 'text-xs sm:text-sm text-theme-muted';
      empty.textContent = 'Nenhum simulado finalizado no período selecionado.';
      msUsoCursos.appendChild(empty);
      return;
    }

    const maxSimulados = Math.max(1, ...list.map((c) => Number(c.simulados_finalizados || 0)));

    list.forEach((item) => {
      const simCount = Number(item.simulados_finalizados || 0);
      const qCount = Number(item.questoes_respondidas || 0);
      const widthPct = Math.max(4, Math.round((simCount / maxSimulados) * 100));

      const row = document.createElement('div');
      row.className = 'space-y-1.5';

      const header = document.createElement('div');
      header.className = 'flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm';

      const left = document.createElement('div');
      left.className = 'flex items-center gap-2 min-w-0';

      const tipoBadge = document.createElement('span');
      tipoBadge.className = 'aero-badge shrink-0';
      tipoBadge.dataset.variant = 'accent';
      tipoBadge.textContent = formatCursoTipoLabel(item.curso_tipo);

      const nome = document.createElement('span');
      nome.className = 'font-poppins font-semibold text-theme-primary truncate';
      nome.textContent = item.curso_nome || 'Sem curso';

      left.append(tipoBadge, nome);

      const right = document.createElement('span');
      right.className = 'aero-readout text-xs text-theme-muted tabular-nums shrink-0';
      right.textContent = `${simCount} simulado(s) • ${qCount} questões`;

      header.append(left, right);

      const track = document.createElement('div');
      track.className = 'aero-meter';

      const bar = document.createElement('div');
      bar.className = 'aero-meter-fill';
      bar.dataset.tone = 'accent';
      bar.style.width = `${widthPct}%`;

      track.appendChild(bar);
      row.append(header, track);
      msUsoCursos.appendChild(row);
    });
  }

  function renderEventosSeguranca(events) {
    if (!msEventosTbody || !msEventosEmpty) return;
    msEventosTbody.replaceChildren();

    const list = Array.isArray(events) ? events : [];
    msEventosEmpty.classList.toggle('hidden', list.length > 0);
    if (!list.length) return;

    list.forEach((ev) => {
      const tr = document.createElement('tr');
      tr.className = 'hover:bg-primary/5 transition-colors';

      const tdTime = document.createElement('td');
      tdTime.className = 'aero-readout py-2.5 px-3.5 whitespace-nowrap text-theme-muted tabular-nums';
      tdTime.textContent = formatSecurityEventTime(ev.timestamp);

      const tdEvent = document.createElement('td');
      tdEvent.className = 'py-2.5 px-3.5 whitespace-nowrap';
      const evBadge = document.createElement('span');
      evBadge.className = 'aero-badge';
      evBadge.dataset.variant = 'warning';
      evBadge.textContent = ev.event || 'unknown';
      tdEvent.appendChild(evBadge);

      const tdIP = document.createElement('td');
      tdIP.className = 'aero-readout py-2.5 px-3.5 whitespace-nowrap font-mono text-theme-primary';
      tdIP.textContent = ev.client_ip || '—';

      const tdPath = document.createElement('td');
      tdPath.className = 'aero-readout py-2.5 px-3.5 whitespace-nowrap font-mono text-theme-muted';
      tdPath.textContent = `${ev.method || ''} ${ev.path || ''}`.trim() || '—';

      const tdReason = document.createElement('td');
      tdReason.className = 'py-2.5 px-3.5 whitespace-nowrap text-theme-muted';
      tdReason.textContent = ev.reason || '—';

      tr.append(tdTime, tdEvent, tdIP, tdPath, tdReason);
      msEventosTbody.appendChild(tr);
    });
  }

  async function loadMetricasSaude({ silent = false } = {}) {
    const dias = Number(msDiasSelect?.value || 30);
    if (!silent) showFeedback(msFeedback, '');

    try {
      const data = await apiRequest(`/admin/metricas?dias=${encodeURIComponent(dias)}`, {
        method: 'GET',
      });

      const produto = data?.produto || {};
      const decks = produto.engajamento_decks || {};
      const volume = produto.volume_periodo || {};
      const evolucao = produto.evolucao_nota || {};
      const saude = data?.saude || {};
      const secCounts = saude.security_counts || {};

      if (msKpiAtivacao) msKpiAtivacao.textContent = formatPctLabel(produto.taxa_ativacao_pct);
      if (msKpiAtivacaoDet) {
        msKpiAtivacaoDet.textContent = `${Number(produto.usuarios_ativados || 0)} de ${Number(
          produto.total_usuarios || 0
        )} usuários`;
      }

      if (msKpiAtivos) msKpiAtivos.textContent = String(produto.usuarios_ativos_periodo ?? 0);
      if (msKpiNovosDet) {
        msKpiNovosDet.textContent = `${Number(produto.novos_usuarios_periodo || 0)} novos cadastros`;
      }

      if (msKpiDecks) msKpiDecks.textContent = formatPctLabel(decks.taxa_engajamento_pct);
      if (msKpiDecksDet) {
        msKpiDecksDet.textContent = `${Number(decks.usuarios_com_revisao || 0)} ativos em Decks • ${Number(
          decks.total_decks_salvos || 0
        )} decks salvos`;
      }

      if (msKpiRetencao) msKpiRetencao.textContent = formatPctLabel(produto.taxa_retencao_pct);
      if (msKpiRetencaoDet) {
        msKpiRetencaoDet.textContent = `${Number(produto.retencao_multi_dia || 0)} com 2+ dias`;
      }

      if (msKpiEvolucao) {
        const delta = Number(evolucao.delta_pct || 0);
        const prefix = delta > 0 ? '+' : '';
        msKpiEvolucao.textContent = `${prefix}${formatPctLabel(delta)}`;
      }
      if (msKpiEvolucaoDet) {
        msKpiEvolucaoDet.textContent = `1º: ${formatPctLabel(
          evolucao.media_primeiro_simulado_pct
        )} → 3º+: ${formatPctLabel(evolucao.media_terceiro_ou_mais_pct)}`;
      }

      if (msVolumeResumo) {
        msVolumeResumo.textContent = `${Number(volume.simulados_finalizados || 0)} simulados • ${Number(
          volume.questoes_respondidas || 0
        )} questões • ${Number(volume.revisoes_flashcards || 0)} revisões`;
      }

      renderUsoPorCurso(produto.uso_por_curso);

      const total5xx = Number(saude.http_5xx_total || 0);
      if (msSaudeUptime) msSaudeUptime.textContent = formatUptime(saude.uptime_seconds);
      if (msSaude5xx) msSaude5xx.textContent = String(total5xx);
      if (msSaude4xx) msSaude4xx.textContent = String(saude.http_4xx_auth_total ?? 0);
      if (msEvLogin) msEvLogin.textContent = String(secCounts.auth_login_failed ?? 0);
      if (msEvRatelimit) msEvRatelimit.textContent = String(secCounts.rate_limit_exceeded ?? 0);
      if (msEvCsrf) msEvCsrf.textContent = String(secCounts.csrf_rejected ?? 0);
      if (msEvRbac) msEvRbac.textContent = String(secCounts.rbac_denied ?? 0);
      if (msEvUpload) msEvUpload.textContent = String(secCounts.upload_rejected ?? 0);

      if (cardMsStatusBadge) {
        cardMsStatusBadge.textContent = total5xx > 0 ? `${total5xx} 5xx` : 'OK';
      }

      renderEventosSeguranca(saude.recent_events);

      if (msUltimaAtualizacao) {
        const agora = new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        msUltimaAtualizacao.textContent = `• Atualizado às ${agora}`;
      }
    } catch (err) {
      if (!silent) {
        showFeedback(msFeedback, err.message || 'Erro ao carregar métricas e saúde.');
      }
    }
  }

  msDiasSelect?.addEventListener('change', () => {
    loadMetricasSaude({ silent: false }).catch(() => {});
  });

  btnAtualizarMs?.addEventListener('click', () => {
    loadMetricasSaude({ silent: false })
      .then(() => showToast('Métricas e saúde atualizadas.', 'info', 2200))
      .catch(() => {});
  });

  async function handleDesativarQuestao(id) {
    const confirmed = await confirmAction({
      title: 'Desativar esta questão?',
      message:
        'Ela deixará de ser sorteada em novos simulados, mas permanecerá preservada no histórico de simulados já finalizados.',
      confirmText: 'Desativar Questão',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!confirmed) return;

    showFeedback(bancoFeedback, '');
    try {
      await apiRequest(`/admin/questoes/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (questaoIdInput?.value === id) {
        resetQuestaoFormMode();
      }
      showFeedback(bancoFeedback, 'Questão desativada com sucesso.', 'success');
      showToast('Questão desativada (soft delete).', 'success');
      await Promise.all([loadQuestoes(), loadCategorias()]);
    } catch (err) {
      showFeedback(bancoFeedback, err.message || 'Erro ao desativar questão.');
    }
  }

  async function handleReativarQuestao(q) {
    showFeedback(bancoFeedback, '');
    try {
      await apiRequest(`/admin/questoes/${encodeURIComponent(q.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          categoria_id: q.categoria_id,
          enunciado: q.enunciado,
          enunciado_imagem_url: q.enunciado_imagem_url || null,
          alternativa_a: q.alternativa_a,
          alternativa_a_imagem_url: q.alternativa_a_imagem_url || null,
          alternativa_b: q.alternativa_b,
          alternativa_b_imagem_url: q.alternativa_b_imagem_url || null,
          alternativa_c: q.alternativa_c,
          alternativa_c_imagem_url: q.alternativa_c_imagem_url || null,
          alternativa_d: q.alternativa_d,
          alternativa_d_imagem_url: q.alternativa_d_imagem_url || null,
          gabarito: q.gabarito,
          comentario: q.comentario,
          comentario_imagem_url: q.comentario_imagem_url || null,
          referencia: q.referencia || '',
          ativa: true,
        }),
      });
      showFeedback(bancoFeedback, 'Questão reativada com sucesso.', 'success');
      showToast('Questão reativada no banco!', 'success');
      await Promise.all([loadQuestoes(), loadCategorias()]);
    } catch (err) {
      showFeedback(bancoFeedback, err.message || 'Erro ao reativar questão.');
    }
  }

  cursoCancelBtn?.addEventListener('click', () => {
    resetCursoFormMode();
    showFeedback(cursoFeedback, '');
  });

  cursoForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFeedback(cursoFeedback, '');

    const editId = cursoIdInput?.value.trim() || '';
    const tipo = cursoTipoInput?.value.trim() || 'BANCA_ANAC';
    const codigo = (cursoCodigoInput?.value.trim() || '').toUpperCase();
    const nome = cursoNomeInput?.value.trim() || '';
    const fabricante = cursoFabricanteInput?.value.trim() || '';
    const ordem = Number.parseInt(cursoOrdemInput?.value || '0', 10);
    const ativo = Boolean(cursoAtivoInput?.checked ?? true);

    if (codigo.length < 2 || nome.length < 2) {
      showFeedback(cursoFeedback, 'Informe um código e um nome válidos para o curso.');
      return;
    }

    if (cursoSubmitBtn) cursoSubmitBtn.disabled = true;
    try {
      const payload = {
        tipo,
        codigo,
        nome,
        fabricante,
        ordem: Number.isNaN(ordem) ? 0 : ordem,
        ativo,
      };
      if (editId) {
        await apiRequest(`/admin/cursos/${encodeURIComponent(editId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showFeedback(cursoFeedback, 'Curso atualizado com sucesso!', 'success');
        showToast('Curso atualizado!', 'success');
      } else {
        await apiRequest('/admin/cursos', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showFeedback(cursoFeedback, 'Curso cadastrado com sucesso!', 'success');
        showToast('Novo curso adicionado!', 'success');
      }
      resetCursoFormMode();
      await Promise.all([loadCursos(), loadCategorias()]);
    } catch (err) {
      showFeedback(cursoFeedback, err.message || 'Erro ao salvar curso.');
    } finally {
      if (cursoSubmitBtn) cursoSubmitBtn.disabled = false;
    }
  });

  categoriaForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFeedback(categoriaFeedback, '');

    const licenca = catLicencaInput?.value.trim() || '';
    const materia = catMateriaInput?.value.trim() || '';
    const cursoId = catCursoSelect?.value.trim() || null;

    if (!licenca || materia.length < 2) {
      showFeedback(categoriaFeedback, 'Informe uma licença e uma matéria válida.');
      return;
    }

    if (catSubmitBtn) catSubmitBtn.disabled = true;
    try {
      await apiRequest('/admin/categorias', {
        method: 'POST',
        body: JSON.stringify({ licenca, materia, curso_id: cursoId }),
      });
      if (catMateriaInput) catMateriaInput.value = '';
      showFeedback(categoriaFeedback, 'Categoria cadastrada com sucesso!', 'success');
      showToast('Nova categoria adicionada!', 'success');
      await Promise.all([loadCategorias(), loadCursos()]);
    } catch (err) {
      showFeedback(categoriaFeedback, err.message || 'Erro ao cadastrar categoria.');
    } finally {
      if (catSubmitBtn) catSubmitBtn.disabled = false;
    }
  });

  questaoForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    showFeedback(questaoFeedback, '');

    if (activeUploadsCount > 0) {
      showFeedback(
        questaoFeedback,
        'Aguarde o término do envio das imagens antes de salvar.',
        'warning'
      );
      return;
    }

    const editId = questaoIdInput?.value.trim() || '';
    const payload = {
      categoria_id: categoriaIdSelect?.value.trim() || '',
      gabarito: gabaritoSelect?.value.trim() || '',
      enunciado: enunciadoInput?.value.trim() || '',
      enunciado_imagem_url: getImageFieldValue('enunciado_imagem_url'),
      alternativa_a: altAInput?.value.trim() || '',
      alternativa_a_imagem_url: getImageFieldValue('alternativa_a_imagem_url'),
      alternativa_b: altBInput?.value.trim() || '',
      alternativa_b_imagem_url: getImageFieldValue('alternativa_b_imagem_url'),
      alternativa_c: altCInput?.value.trim() || '',
      alternativa_c_imagem_url: getImageFieldValue('alternativa_c_imagem_url'),
      alternativa_d: altDInput?.value.trim() || '',
      alternativa_d_imagem_url: getImageFieldValue('alternativa_d_imagem_url'),
      comentario: comentarioInput?.value.trim() || '',
      comentario_imagem_url: getImageFieldValue('comentario_imagem_url'),
      referencia: questaoReferenciaInput?.value.trim() || '',
    };

    if (!payload.categoria_id) {
      showFeedback(questaoFeedback, 'Selecione uma categoria.');
      return;
    }

    if (questaoSubmitBtn) questaoSubmitBtn.disabled = true;
    try {
      if (editId) {
        await apiRequest(`/admin/questoes/${encodeURIComponent(editId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showFeedback(questaoFeedback, 'Questão atualizada com sucesso!', 'success');
        showToast('Questão atualizada com sucesso!', 'success');
      } else {
        await apiRequest('/admin/questoes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showFeedback(questaoFeedback, 'Questão cadastrada.', 'success');
        showToast('Questão salva.', 'success');
      }

      resetQuestaoFormMode();
      await Promise.all([loadQuestoes(), loadCategorias()]);
    } catch (err) {
      showFeedback(questaoFeedback, err.message || 'Erro ao salvar questão.');
    } finally {
      if (questaoSubmitBtn) questaoSubmitBtn.disabled = false;
    }
  });

  filtroForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    questoesPagination.reset();
    showFeedback(bancoFeedback, '');
    try {
      await loadQuestoes({ showSkeleton: true });
    } catch (err) {
      showFeedback(bancoFeedback, err.message || 'Erro ao filtrar questões.');
    }
  });

  filtroCategoria?.addEventListener('change', () => {
    questoesPagination.reset();
    loadQuestoes({ showSkeleton: true }).catch(() => {});
  });
  filtroAtiva?.addEventListener('change', () => {
    questoesPagination.reset();
    loadQuestoes({ showSkeleton: true }).catch(() => {});
  });

  filtroLimparBtn?.addEventListener('click', () => {
    if (filtroCategoria) filtroCategoria.value = '';
    if (filtroAtiva) filtroAtiva.value = 'true';
    if (filtroBusca) filtroBusca.value = '';
    questoesPagination.reset();
    showFeedback(bancoFeedback, '');
    loadQuestoes({ showSkeleton: true }).catch(() => {});
  });

  alunosFiltroForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    alunosPagination.reset();
    showFeedback(alunosFeedback, '');
    try {
      await loadAlunos({ showSkeleton: true });
    } catch (err) {
      showFeedback(alunosFeedback, err.message || 'Erro ao buscar alunos.');
    }
  });

  alunosFiltroAtivo?.addEventListener('change', () => {
    alunosPagination.reset();
    showFeedback(alunosFeedback, '');
    loadAlunos({ showSkeleton: true }).catch((err) =>
      showFeedback(alunosFeedback, err.message || 'Erro ao filtrar alunos.')
    );
  });

  alunosLimparBtn?.addEventListener('click', () => {
    if (alunosBuscaInput) alunosBuscaInput.value = '';
    if (alunosFiltroPerfil) alunosFiltroPerfil.value = '';
    if (alunosFiltroAtivo) alunosFiltroAtivo.value = '';
    alunosPagination.reset();
    showFeedback(alunosFeedback, '');
    loadAlunos({ showSkeleton: true }).catch(() => {});
  });

  const adminDecksCountEl = document.getElementById('admin-decks-count');
  const adminDecksStatusEl = document.getElementById('admin-decks-status');
  const adminDecksDenunciasEl = document.getElementById('admin-decks-denuncias');
  const btnAtualizarAdminDecks = document.getElementById('btn-atualizar-admin-decks');
  const adminDecksFeedbackEl = document.getElementById('admin-decks-feedback');
  const adminDecksListEl = document.getElementById('admin-decks-list');
  const adminDecksEmptyEl = document.getElementById('admin-decks-empty');

  async function moderateAdminDeck(deckId, payload, successMsg) {
    if (currentUserPerfil !== 'ADMIN') return;
    showFeedback(adminDecksFeedbackEl, '');
    try {
      await apiRequest(`/admin/decks/${encodeURIComponent(deckId)}/moderacao`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      showToast(successMsg, 'success');
      await loadAdminDecks();
    } catch (err) {
      showFeedback(adminDecksFeedbackEl, err?.message || 'Erro ao moderar deck.');
    }
  }

  async function loadAdminDecks() {
    if (currentUserPerfil !== 'ADMIN' || !adminDecksListEl) return;
    showFeedback(adminDecksFeedbackEl, '');
    const params = new URLSearchParams();
    const st = String(adminDecksStatusEl?.value || '').trim();
    if (st) params.set('status', st);
    if (adminDecksDenunciasEl?.checked) params.set('com_denuncias', 'true');

    try {
      const resp = await apiRequest(`/admin/decks?${params.toString()}`, { method: 'GET' });
      const items = Array.isArray(resp?.decks) ? resp.decks : [];
      if (adminDecksCountEl) adminDecksCountEl.textContent = String(resp?.total ?? items.length);

      adminDecksListEl.replaceChildren();
      if (items.length === 0) {
        adminDecksEmptyEl?.classList.remove('hidden');
        return;
      }
      adminDecksEmptyEl?.classList.add('hidden');

      items.forEach((item) => {
        const d = item.deck || {};
        const card = document.createElement('article');
        card.className = 'aero-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0';

        const info = document.createElement('div');
        info.className = 'min-w-0 flex-1 space-y-1';

        const badges = document.createElement('div');
        badges.className = 'flex flex-wrap items-center gap-1.5';

        const stBadge = document.createElement('span');
        stBadge.className = 'aero-badge !px-2 !py-0.5 text-xs';
        stBadge.dataset.variant =
          d.status_moderacao === 'ATIVO'
            ? 'nominal'
            : d.status_moderacao === 'OCULTO'
              ? 'warning'
              : 'caution';
        stBadge.textContent = d.status_moderacao || 'PENDENTE';
        badges.appendChild(stBadge);

        if (Number(item.denuncias_abertas || 0) > 0) {
          const denBadge = document.createElement('span');
          denBadge.className = 'aero-badge !px-2 !py-0.5 text-xs';
          denBadge.dataset.variant = 'warning';
          denBadge.textContent = `${item.denuncias_abertas} denúncia(s)`;
          badges.appendChild(denBadge);
        }

        const title = document.createElement('h4');
        title.className = 'font-poppins font-semibold text-sm text-theme-primary break-words';
        title.textContent = d.nome || 'Deck';

        const meta = document.createElement('p');
        meta.className = 'text-xs text-theme-muted break-words';
        meta.textContent = `${item.autor_nome || 'Autor'} (${item.autor_perfil || 'ALUNO'}) · ${Number(d.total_cartas || 0)} cartas · ${d.visibilidade || 'PRIVADO'}`;

        info.append(badges, title, meta);

        const actions = document.createElement('div');
        actions.className = 'flex flex-wrap items-center gap-2 shrink-0';

        if (d.status_moderacao !== 'ATIVO') {
          const approveBtn = document.createElement('button');
          approveBtn.type = 'button';
          approveBtn.className = 'aero-btn';
          approveBtn.dataset.variant = 'primary';
          approveBtn.dataset.size = 'sm';
          approveBtn.textContent = 'Aprovar';
          approveBtn.addEventListener('click', () =>
            moderateAdminDeck(
              d.id,
              { status_moderacao: 'ATIVO', acao_denuncias: 'REVISADA' },
              'Deck aprovado!'
            )
          );
          actions.appendChild(approveBtn);
        }

        if (d.status_moderacao !== 'OCULTO') {
          const hideBtn = document.createElement('button');
          hideBtn.type = 'button';
          hideBtn.className = 'aero-btn';
          hideBtn.dataset.variant = 'secondary';
          hideBtn.dataset.size = 'sm';
          hideBtn.textContent = 'Ocultar';
          hideBtn.addEventListener('click', () =>
            moderateAdminDeck(
              d.id,
              { status_moderacao: 'OCULTO', acao_denuncias: 'REVISADA' },
              'Deck ocultado.'
            )
          );
          actions.appendChild(hideBtn);
        }

        if (Number(item.denuncias_abertas || 0) > 0) {
          const dismissBtn = document.createElement('button');
          dismissBtn.type = 'button';
          dismissBtn.className = 'aero-btn';
          dismissBtn.dataset.variant = 'ghost';
          dismissBtn.dataset.size = 'sm';
          dismissBtn.textContent = 'Descartar denúncias';
          dismissBtn.addEventListener('click', () =>
            moderateAdminDeck(
              d.id,
              { acao_denuncias: 'DESCARTADA' },
              'Denúncias descartadas.'
            )
          );
          actions.appendChild(dismissBtn);
        }

        card.append(info, actions);
        adminDecksListEl.appendChild(card);
      });
    } catch (err) {
      showFeedback(adminDecksFeedbackEl, err?.message || 'Erro ao carregar moderação de decks.');
    }
  }

  adminDecksStatusEl?.addEventListener('change', () => void loadAdminDecks());
  adminDecksDenunciasEl?.addEventListener('change', () => void loadAdminDecks());
  btnAtualizarAdminDecks?.addEventListener('click', () => void loadAdminDecks());

  async function initAdminPage() {
    let usuario = null;
    try {
      const me = await apiRequest('/auth/me', { method: 'GET' });
      usuario = me?.usuario || null;
    } catch {
      window.location.href = './login.html';
      return;
    }

    const isAdmin = usuario?.perfil === 'ADMIN';
    const isInstrutor = usuario?.perfil === 'INSTRUTOR';
    if (!usuario || (!isAdmin && !isInstrutor)) {
      window.location.href = './login.html';
      return;
    }

    currentUserPerfil = usuario.perfil;

    if (isInstrutor) {
      document.querySelectorAll('[data-admin-only="true"]').forEach((el) => {
        el.classList.add('hidden');
      });
      ['categorias', 'alunos', 'metricas', 'metricas-saude'].forEach((key) => {
        const panel = document.querySelector(`[data-admin-panel="${key}"]`);
        panel?.classList.add('hidden');
      });
    }

    initNavbar(usuario);
    initImageWidgets();
    renderListSkeletons(listaQuestoesEl, 3);
    if (isAdmin) {
      renderListSkeletons(listaAlunosEl, 3);
    }

    loadingEl?.classList.add('hidden');
    contentEl?.classList.remove('hidden');

    try {
      if (isAdmin) {
        await Promise.all([
          loadCursos(),
          loadCategorias(),
          loadQuestoes(),
          loadAlunos(),
          loadMetricas({ silent: true }),
          loadMetricasSaude({ silent: true }),
          loadAdminDecks(),
        ]);
      } else {
        await Promise.all([loadCategorias(), loadQuestoes()]);
        setActivePanel('banco-questoes');
      }
    } catch (err) {
      const msg = err?.message || 'Erro ao carregar dados da curadoria.';
      showFeedback(bancoFeedback, msg);
      showToast(msg, 'error');
    }
  }

  initAdminPage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapAdminPage);
} else {
  bootstrapAdminPage();
}
