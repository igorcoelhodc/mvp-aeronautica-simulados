// estudos.js — Aba Decks (Meus Decks salvos + Palco fixo + Física tátil + Fila offline)

import { apiRequest } from './api.js';
import {
  confirmAction,
  createIcon,
  renderFeedbackBanner,
  showToast,
} from './icons.js';
import { initNavbar, setBeforeNavigateGuard } from './navbar.js';

const FLIP_SETTLE_MS = 270;
const EVAL_ADVANCE_MS = 135;
const MAX_SAVED_DECKS = 2;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_RESULTADOS = new Set(['erro', 'dificil', 'dominei']);
const MAX_PENDING_QUEUE = 100;
const MAX_ITEM_ATTEMPTS = 5;
const SYNC_TOAST_COOLDOWN_MS = 18000;

function isSafeUploadUrl(url) {
  return typeof url === 'string' && url.startsWith('/uploads/');
}

function prefersReducedMotion() {
  try {
    return Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

function triggerEnterAnimation(el, animClass = 'page-enter') {
  if (!el) return;
  el.classList.remove(
    'page-enter',
    'flashcard-card-enter',
    'flashcard-slide-next',
    'flashcard-slide-prev',
    'flashcard-eval-out'
  );
  // Força reflow leve para reiniciar a animação de entrada de forma limpa
  void el.offsetWidth;
  el.classList.add(animClass);
}

function bootstrapEstudos() {
  const loadingEl = document.getElementById('estudos-loading');
  const mainEl = document.getElementById('estudos-main');
  const headerEl = document.getElementById('estudos-header');

  // KPIs
  const statSimuladosEl = document.getElementById('stat-estudos-simulados');
  const statErrosEl = document.getElementById('stat-estudos-erros');
  const statRevisoesEl = document.getElementById('stat-estudos-revisoes');

  // Seções principais
  const vazioHistoricoEl = document.getElementById('estudos-vazio-historico');
  const meusDecksSectionEl = document.getElementById('meus-decks-section');
  const meusDecksCounterEl = document.getElementById('meus-decks-counter');
  const meusDecksListEl = document.getElementById('meus-decks-list');
  const meusDecksEmptyEl = document.getElementById('meus-decks-empty');
  const configuradorEl = document.getElementById('estudos-configurador');
  const sessaoEl = document.getElementById('estudos-sessao');
  const resumoFinalEl = document.getElementById('estudos-resumo-final');

  // Controles do configurador simplificado
  const selectCursoEl = document.getElementById('select-deck-curso');
  const selectDisciplinaEl = document.getElementById('select-deck-disciplina');
  const inputDeckNomeEl = document.getElementById('input-deck-nome');
  const janelaChipsEl = document.getElementById('filtro-janela-chips');
  const quantidadeChipsEl = document.getElementById('filtro-quantidade-chips');
  const dificuldadeChipsEl = document.getElementById('filtro-dificuldade-chips');
  const chipCountAltaEl = document.getElementById('chip-count-alta');
  const chipCountMediaEl = document.getElementById('chip-count-media');
  const chipCountBaixaEl = document.getElementById('chip-count-baixa');
  const configFeedbackEl = document.getElementById('estudos-config-feedback');
  const vazioFiltroEl = document.getElementById('estudos-vazio-filtro');
  const vazioFiltroMsgEl = document.getElementById('estudos-vazio-filtro-msg');
  const decksLimiteAvisoEl = document.getElementById('decks-limite-aviso');
  const btnSalvarDeck = document.getElementById('btn-salvar-deck');
  const btnSalvarDeckLabel = document.getElementById('btn-salvar-deck-label');
  const btnGerar = document.getElementById('btn-gerar-baralho');
  const btnGerarLabel = document.getElementById('btn-gerar-baralho-label');

  // Sessão do Deck (HUD + Palco Fixo + Controles Ancorados)
  const sessaoAvisoEl = document.getElementById('sessao-aviso');
  const progressoTextoEl = document.getElementById('flashcard-progresso-texto');
  const hudDisciplinaLabel = document.getElementById('hud-disciplina-label');
  const progressoBarraEl = document.getElementById('flashcard-progresso-barra');
  const progressoPctEl = document.getElementById('flashcard-progresso-pct');
  const hudHistoricoBadge = document.getElementById('hud-historico-badge');

  const flashcardStackEl = document.getElementById('flashcard-stack');
  const flashcardSceneEl = document.getElementById('flashcard-scene');
  const flashcardCardEl = document.getElementById('flashcard-card');
  const frenteEl = document.getElementById('flashcard-frente');
  const cardDisciplinaBadge = document.getElementById('card-disciplina-badge');
  const cardRevisaoBadge = document.getElementById('card-revisao-badge');
  const cardHistoricoBadge = document.getElementById('card-historico-badge');
  const cardEnunciadoEl = document.getElementById('card-enunciado');
  const cardEnunciadoImgEl = document.getElementById('card-enunciado-imagem');

  const versoEl = document.getElementById('flashcard-verso');
  const versoDisciplinaBadge = document.getElementById('verso-disciplina-badge');
  const versoHeadingEl = document.getElementById('flashcard-verso-heading');
  const cardCorretaLetra = document.getElementById('card-correta-letra');
  const cardCorretaTexto = document.getElementById('card-correta-texto');
  const cardCorretaImgEl = document.getElementById('card-correta-imagem');
  const cardComentarioTexto = document.getElementById('card-comentario-texto');
  const cardComentarioImgEl = document.getElementById('card-comentario-imagem');
  const cardReferenciaWrap = document.getElementById('card-referencia-wrap');
  const cardReferenciaTexto = document.getElementById('card-referencia-texto');

  const cardRevelarWrap = document.getElementById('card-revelar-wrap');
  const btnMostrarResposta = document.getElementById('btn-mostrar-resposta');
  const btnTrocarFiltros = document.getElementById('btn-trocar-filtros');
  const btnCartaAnterior = document.getElementById('btn-carta-anterior');
  const btnCartaProxima = document.getElementById('btn-carta-proxima');
  const btnConcluirRodada = document.getElementById('btn-concluir-rodada');

  const cardAvaliacaoWrap = document.getElementById('card-avaliacao-wrap');
  const btnEvalErro = document.getElementById('btn-eval-erro');
  const btnEvalDificil = document.getElementById('btn-eval-dificil');
  const btnEvalDominei = document.getElementById('btn-eval-dominei');
  const btnVoltarFrente = document.getElementById('btn-voltar-frente');
  const btnVoltarConfigVerso = document.getElementById('btn-voltar-config-verso');

  // Resumo final
  const resumoSubtituloEl = document.getElementById('resumo-final-subtitulo');
  const resumoCountDominei = document.getElementById('resumo-count-dominei');
  const resumoCountDificil = document.getElementById('resumo-count-dificil');
  const resumoCountErro = document.getElementById('resumo-count-erro');
  const btnRevisarErros = document.getElementById('btn-revisar-erros');
  const btnRevisarErrosLabel = document.getElementById('btn-revisar-erros-label');
  const btnNovoBaralho = document.getElementById('btn-novo-baralho');

  // Lightbox
  const lightboxEl = document.getElementById('image-lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxCloseBtn = document.getElementById('lightbox-close');

  // Abas de modo e painéis novos (Fatia 29B/29C)
  const deckModeTabsWrapEl = document.getElementById('deck-mode-tabs-wrap');
  const deckTabButtons = document.querySelectorAll('[data-deck-tab]');
  const estudosEmptyDecksEl = document.getElementById('estudos-empty-decks');
  const btnEmptyTreinoRapido = document.getElementById('btn-empty-treino-rapido');
  const btnEmptyComunidade = document.getElementById('btn-empty-comunidade');
  const filtrosCollapsedBarEl = document.getElementById('filtros-collapsed-bar');
  const btnToggleFiltros = document.getElementById('btn-toggle-filtros');
  const studyContextOriginEl = document.getElementById('study-context-origin');
  const studyContextCounterEl = document.getElementById('study-context-counter');
  const hudAutorBadgeEl = document.getElementById('hud-autor-badge');
  const autoralEstudoVazioEl = document.getElementById('autoral-estudo-vazio');
  const autoralEstudoVazioMsgEl = document.getElementById('autoral-estudo-vazio-msg');
  const btnAutoralVazioEditar = document.getElementById('btn-autoral-vazio-editar');
  const btnAutoralVazioVoltar = document.getElementById('btn-autoral-vazio-voltar');

  // Aba Criar Deck (Master-Detail)
  const deckCriarPanelEl = document.getElementById('deck-criar-panel');
  const criarMasterDetailEl = document.getElementById('criar-master-detail');
  const criarDeckQuotaEl = document.getElementById('criar-deck-quota');
  const btnNovoAutoral = document.getElementById('btn-novo-autoral');
  const btnNovoAutoralEmpty = document.getElementById('btn-novo-autoral-empty');
  const autoraisSelectorListEl = document.getElementById('autorais-selector-list');
  const autoraisEmptyHintEl = document.getElementById('autorais-empty-hint');
  const criarDesktopEmptyEl = document.getElementById('criar-desktop-empty');
  const criarEditorCardEl = document.getElementById('criar-editor-card');
  const criarEditorTitleEl = document.getElementById('criar-editor-title');
  const btnVoltarAutorais = document.getElementById('btn-voltar-autorais');
  const formAutoralDeck = document.getElementById('form-autoral-deck');
  const inputAutoralNomeEl = document.getElementById('input-autoral-nome');
  const selectAutoralCursoEl = document.getElementById('select-autoral-curso');
  const inputAutoralDescEl = document.getElementById('input-autoral-descricao');
  const selectAutoralVisEl = document.getElementById('select-autoral-visibilidade');
  const visibilidadeSegmentedEl = document.getElementById('visibilidade-segmented');
  const visibilidadeHelpEl = document.getElementById('visibilidade-help');
  const autoralModAvisoEl = document.getElementById('autoral-moderacao-aviso');
  const autoralShareBoxEl = document.getElementById('autoral-share-box');
  const inputShareUrlEl = document.getElementById('input-share-url');
  const btnCopiarShareLink = document.getElementById('btn-copiar-share-link');
  const autoralFormFeedbackEl = document.getElementById('autoral-form-feedback');
  const btnEstudarAutoral = document.getElementById('btn-estudar-autoral');
  const btnSalvarAutoral = document.getElementById('btn-salvar-autoral');
  const btnSalvarAutoralLabel = document.getElementById('btn-salvar-autoral-label');
  const autoralCartasPanelEl = document.getElementById('autoral-cartas-panel');
  const autoralCartasCounterEl = document.getElementById('autoral-cartas-counter');
  const formAutoralCarta = document.getElementById('form-autoral-carta');
  const inputCartaFrenteEl = document.getElementById('input-carta-frente');
  const inputCartaVersoEl = document.getElementById('input-carta-verso');
  const inputCartaRefEl = document.getElementById('input-carta-referencia');
  const btnCancelarCarta = document.getElementById('btn-cancelar-carta');
  const btnSalvarCarta = document.getElementById('btn-salvar-carta');
  const btnSalvarCartaLabel = document.getElementById('btn-salvar-carta-label');
  const autoralCartasListEl = document.getElementById('autoral-cartas-list');
  const autoralCartasEmptyEl = document.getElementById('autoral-cartas-empty');

  // Aba Comunidade
  const deckComunidadePanelEl = document.getElementById('deck-comunidade-panel');
  const selectComunidadeCursoEl = document.getElementById('select-comunidade-curso');
  const selectComunidadePerfilEl = document.getElementById('select-comunidade-perfil');
  const comunidadePerfilSegmentedEl = document.getElementById('comunidade-perfil-segmented');
  const inputComunidadeBuscaEl = document.getElementById('input-comunidade-busca');
  const comunidadeDecksListEl = document.getElementById('comunidade-decks-list');
  const comunidadeEmptyEl = document.getElementById('comunidade-empty');
  const comunidadePaginacaoEl = document.getElementById('comunidade-paginacao');
  const btnComunidadePrev = document.getElementById('btn-comunidade-prev');
  const comunidadePageInfoEl = document.getElementById('comunidade-page-info');
  const btnComunidadeNext = document.getElementById('btn-comunidade-next');

  // Modais de Prévia Compartilhada & Denúncia
  const sharedModalEl = document.getElementById('shared-deck-modal');
  const sharedModalClose = document.getElementById('shared-modal-close');
  const sharedModalSelo = document.getElementById('shared-modal-selo');
  const sharedModalCurso = document.getElementById('shared-modal-curso');
  const sharedModalTitle = document.getElementById('shared-modal-title');
  const sharedModalMeta = document.getElementById('shared-modal-meta');
  const sharedModalDesc = document.getElementById('shared-modal-desc');
  const sharedModalAmostra = document.getElementById('shared-modal-amostra');
  const sharedModalReport = document.getElementById('shared-modal-report');
  const sharedModalRemove = document.getElementById('shared-modal-remove');
  const sharedModalSave = document.getElementById('shared-modal-save');
  const sharedModalStudy = document.getElementById('shared-modal-study');

  const reportModalEl = document.getElementById('report-deck-modal');
  const reportModalClose = document.getElementById('report-modal-close');
  const reportModalCancel = document.getElementById('report-modal-cancel');
  const formReportDeck = document.getElementById('form-report-deck');
  const selectReportMotivo = document.getElementById('select-report-motivo');
  const inputReportDetalhe = document.getElementById('input-report-detalhe');

  // Estado local
  let currentUserId = '';
  let currentUserPerfil = 'ALUNO';
  let activeTab = 'estudar';
  let filtersCollapsed = false;
  let selectedJanela = 5;
  let selectedQuantidade = 10;
  let selectedDificuldade = 'mista';
  let selectedCursoId = '';
  let selectedCategoriaId = '';
  let cursosDisponiveis = [];
  let disciplinasDisponiveis = [];
  let savedDecks = [];
  let savedThirdPartyDecks = [];
  let deckQuotas = {
    filtro_usados: 0,
    filtro_limite: MAX_SAVED_DECKS,
    autoral_usados: 0,
    autoral_limite: 3,
    salvos_usados: 0,
    salvos_limite: 5,
    cartas_por_deck_limite: 50,
  };
  let totalSimuladosFinalizados = 0;
  let totalRevisoesLocal = 0;

  let currentStudyMode = 'FILTRO';
  let currentAuthorialDeck = null;
  let currentDeck = [];
  let currentIndex = 0;
  let isBackRevealed = false;
  let isGenerating = false;
  let isSavingDeck = false;
  let isTransitioningCard = false;
  let isFlushingPending = false;
  let lastSyncWarningAt = 0;
  let flipSettleTimer = null;
  let evalAdvanceTimer = null;
  let sessionEvaluations = new Map();

  let editingAuthorialDeck = null;
  let isCreatingNewAuthorial = false;
  let editingAuthorialCards = [];
  let editingCardId = '';
  let communityPage = 1;
  let communityTotalPages = 1;
  let communitySearchTimer = null;
  let activePreviewDeck = null;
  let activeReportDeckId = '';

  function getPendingQueueKey() {
    return `aa_pending_revisoes_${currentUserId || 'anon'}`;
  }

  function readPendingQueue() {
    try {
      const raw = localStorage.getItem(getPendingQueueKey());
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item) =>
          item &&
          typeof item.questao_id === 'string' &&
          UUID_RE.test(item.questao_id) &&
          VALID_RESULTADOS.has(item.resultado)
      );
    } catch {
      return [];
    }
  }

  function writePendingQueue(items) {
    try {
      const key = getPendingQueueKey();
      if (!Array.isArray(items) || items.length === 0) {
        localStorage.removeItem(key);
        return;
      }
      localStorage.setItem(key, JSON.stringify(items.slice(-MAX_PENDING_QUEUE)));
    } catch {
      // Ignora indisponibilidade de storage em navegação privada estrita
    }
  }

  function enqueuePendingReview(questaoId, resultado) {
    const queue = readPendingQueue();
    const existingIdx = queue.findIndex((item) => item.questao_id === questaoId);
    const prevAttempts = existingIdx >= 0 ? Number(queue[existingIdx].attempts || 0) : 0;
    if (existingIdx >= 0) {
      queue.splice(existingIdx, 1);
    }
    queue.push({
      questao_id: questaoId,
      resultado,
      attempts: prevAttempts,
      updated_at: new Date().toISOString(),
    });
    writePendingQueue(queue);
  }

  function removePendingReview(questaoId) {
    const queue = readPendingQueue();
    const filtered = queue.filter((item) => item.questao_id !== questaoId);
    if (filtered.length !== queue.length) {
      writePendingQueue(filtered);
    }
  }

  function notifyPendingReviewOnce() {
    const now = Date.now();
    if (now - lastSyncWarningAt < SYNC_TOAST_COOLDOWN_MS) return;
    lastSyncWarningAt = now;
    showToast(
      'Revisão guardada localmente; a sincronização será retomada em seguida.',
      'warning',
      3400
    );
  }

  async function sendReviewRequest(questaoId, resultado) {
    return apiRequest('/estudos/revisoes', {
      method: 'POST',
      body: JSON.stringify({
        questao_id: questaoId,
        resultado,
      }),
    });
  }

  async function flushPendingReviews() {
    if (isFlushingPending || !currentUserId) return;
    const queue = readPendingQueue();
    if (queue.length === 0) return;

    isFlushingPending = true;
    const remaining = [];

    try {
      for (let i = 0; i < queue.length; i += 1) {
        const item = queue[i];
        try {
          await sendReviewRequest(item.questao_id, item.resultado);
          totalRevisoesLocal += 1;
        } catch (err) {
          const status = err?.status ?? null;
          console.warn('[Decks] Reenvio de revisão pendente falhou:', {
            status,
            message: err?.message || String(err),
            error: err?.data?.error || null,
            questao_id: item.questao_id,
            resultado: item.resultado,
          });

          const nextAttempts = Number(item.attempts || 0) + 1;
          const isPermanentClientError =
            status === 400 ||
            status === 404 ||
            (status !== null && status >= 400 && status < 500 && nextAttempts >= MAX_ITEM_ATTEMPTS);

          if (!isPermanentClientError) {
            remaining.push({ ...item, attempts: nextAttempts });
          }
          for (let j = i + 1; j < queue.length; j += 1) {
            remaining.push(queue[j]);
          }
          break;
        }
      }

      writePendingQueue(remaining);
      if (statRevisoesEl) {
        statRevisoesEl.textContent = String(totalRevisoesLocal);
      }
    } finally {
      isFlushingPending = false;
    }
  }

  function getSessionBreakdown() {
    const dominei = [];
    const dificil = [];
    const erro = [];

    currentDeck.forEach((card) => {
      const entry = sessionEvaluations.get(card.questao_id);
      if (!entry) return;
      if (entry.resultado === 'dominei') {
        dominei.push(entry.card);
      } else if (entry.resultado === 'dificil') {
        dificil.push(entry.card);
      } else if (entry.resultado === 'erro') {
        erro.push(entry.card);
      }
    });

    return {
      dominei,
      dificil,
      erro,
      total: dominei.length + dificil.length + erro.length,
    };
  }

  function isFocusModeActive() {
    const sessaoVisible = Boolean(sessaoEl && !sessaoEl.classList.contains('hidden'));
    const resumoVisible = Boolean(resumoFinalEl && !resumoFinalEl.classList.contains('hidden'));
    return sessaoVisible || resumoVisible;
  }

  function isSessionInProgressWithAnswers() {
    const sessaoVisible = Boolean(sessaoEl && !sessaoEl.classList.contains('hidden'));
    if (!sessaoVisible) return false;
    return sessionEvaluations.size > 0;
  }

  function syncNavigationGuard() {
    if (isSessionInProgressWithAnswers()) {
      setBeforeNavigateGuard(() => {
        if (!isSessionInProgressWithAnswers()) return true;
        return confirmAction({
          title: 'Sair da sessão do Deck?',
          message:
            'Suas avaliações já foram guardadas, mas a rodada atual será encerrada.',
          confirmText: 'Sair da sessão',
          cancelText: 'Continuar revisão',
          variant: 'warning',
        });
      });
    } else {
      setBeforeNavigateGuard(null);
    }
  }

  function clearFlipSettleTimer() {
    if (flipSettleTimer) {
      window.clearTimeout(flipSettleTimer);
      flipSettleTimer = null;
    }
  }

  function clearEvalAdvanceTimer() {
    if (evalAdvanceTimer) {
      window.clearTimeout(evalAdvanceTimer);
      evalAdvanceTimer = null;
    }
  }

  function resetCardFacesScroll() {
    if (frenteEl) frenteEl.scrollTop = 0;
    if (versoEl) versoEl.scrollTop = 0;
  }

  function setFaceAccessibilityState(showBack, immediate = false) {
    clearFlipSettleTimer();
    isBackRevealed = showBack;
    resetCardFacesScroll();

    if (!frenteEl || !versoEl || !flashcardCardEl) return;

    if (immediate) {
      flashcardCardEl.classList.add('no-flip-transition');
    }

    if (showBack) {
      versoEl.classList.remove('flashcard-face-inactive', 'flashcard-face-hidden');
      versoEl.setAttribute('aria-hidden', 'false');
      versoEl.inert = false;

      frenteEl.classList.add('flashcard-face-inactive');
      frenteEl.setAttribute('aria-hidden', 'true');
      frenteEl.inert = true;

      flashcardCardEl.classList.add('is-flipped');

      cardRevelarWrap?.classList.add('hidden');
      btnVoltarFrente?.classList.remove('hidden');

      if (cardAvaliacaoWrap) {
        cardAvaliacaoWrap.classList.remove('is-eval-hidden');
        cardAvaliacaoWrap.setAttribute('aria-hidden', 'false');
        cardAvaliacaoWrap.inert = false;
      }

      if (immediate) {
        frenteEl.classList.add('flashcard-face-hidden');
      } else {
        flipSettleTimer = window.setTimeout(() => {
          if (isBackRevealed) {
            frenteEl.classList.add('flashcard-face-hidden');
          }
        }, FLIP_SETTLE_MS);
      }
    } else {
      frenteEl.classList.remove('flashcard-face-inactive', 'flashcard-face-hidden');
      frenteEl.setAttribute('aria-hidden', 'false');
      frenteEl.inert = false;

      versoEl.classList.add('flashcard-face-inactive');
      versoEl.setAttribute('aria-hidden', 'true');
      versoEl.inert = true;

      flashcardCardEl.classList.remove('is-flipped');

      if (cardAvaliacaoWrap) {
        cardAvaliacaoWrap.classList.add('is-eval-hidden');
        cardAvaliacaoWrap.setAttribute('aria-hidden', 'true');
        cardAvaliacaoWrap.inert = true;
      }

      btnVoltarFrente?.classList.add('hidden');
      cardRevelarWrap?.classList.remove('hidden');

      if (immediate) {
        versoEl.classList.add('flashcard-face-hidden');
      } else {
        flipSettleTimer = window.setTimeout(() => {
          if (!isBackRevealed) {
            versoEl.classList.add('flashcard-face-hidden');
          }
        }, FLIP_SETTLE_MS);
      }
    }

    if (immediate) {
      void flashcardCardEl.offsetWidth;
      flashcardCardEl.classList.remove('no-flip-transition');
    }
  }

  function openLightbox(url, caption) {
    if (!isSafeUploadUrl(url) || !lightboxEl || !lightboxImg) return;
    lightboxImg.src = url;
    lightboxImg.alt = caption || 'Imagem ampliada da questão';
    if (lightboxCaption) {
      lightboxCaption.textContent = caption
        ? `${caption} • Clique fora ou pressione Esc para fechar`
        : 'Clique fora ou pressione Esc para fechar';
    }
    lightboxEl.classList.remove('hidden');
    lightboxEl.classList.add('flex');
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    if (!lightboxEl || !lightboxImg) return;
    lightboxEl.classList.add('hidden');
    lightboxEl.classList.remove('flex');
    lightboxImg.removeAttribute('src');
    document.body.style.overflow = '';
  }

  function isLightboxOpen() {
    return Boolean(lightboxEl && !lightboxEl.classList.contains('hidden'));
  }

  lightboxCloseBtn?.addEventListener('click', closeLightbox);
  lightboxEl?.addEventListener('click', (event) => {
    if (event.target === lightboxEl) {
      closeLightbox();
    }
  });

  function createSafeZoomableImage(url, altText, maxHeightClass = 'max-h-56') {
    if (!isSafeUploadUrl(url)) return null;

    const wrapper = document.createElement('div');
    wrapper.className = 'relative inline-block max-w-full group mt-1';

    const img = document.createElement('img');
    img.src = url;
    img.alt = altText;
    img.loading = 'lazy';
    img.className = `${maxHeightClass} w-auto max-w-full aero-chart-img object-contain cursor-zoom-in transition-transform duration-200 group-hover:scale-[1.01]`;

    const zoomBadge = document.createElement('span');
    zoomBadge.className =
      'pointer-events-none absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full aero-zoom-pill text-xs font-poppins font-medium inline-flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity';
    zoomBadge.append(createIcon('zoom-in', 'w-3.5 h-3.5'), document.createTextNode('Ampliar'));

    img.addEventListener('click', (event) => {
      event.stopPropagation();
      openLightbox(url, altText);
    });

    wrapper.append(img, zoomBadge);
    return wrapper;
  }

  function setActiveChipInGroup(containerEl, attrName, activeValue) {
    if (!containerEl) return;
    const buttons = containerEl.querySelectorAll(`button[${attrName}]`);
    buttons.forEach((btn) => {
      const isMatch = btn.getAttribute(attrName) === String(activeValue);
      btn.classList.toggle('study-chip-active', isMatch);
      btn.setAttribute('aria-pressed', String(isMatch));
    });
  }

  function formatCursoTipoLabel(tipo) {
    if (tipo === 'BANCA_ANAC') return 'Banca ANAC';
    if (tipo === 'GROUND_SCHOOL') return 'Ground School';
    if (tipo === 'OPERACIONAL') return 'Operacional';
    return 'Curso';
  }

  function getDisciplinasFiltradasPorCurso() {
    if (!selectedCursoId) return disciplinasDisponiveis;
    return disciplinasDisponiveis.filter(
      (d) => String(d.curso_id || '').toLowerCase() === selectedCursoId.toLowerCase()
    );
  }

  function populateCourseDropdown(selectEl, emptyLabel) {
    if (!selectEl) return;
    const prev = selectEl.value;
    selectEl.replaceChildren();
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = emptyLabel;
    selectEl.appendChild(emptyOpt);

    cursosDisponiveis.forEach((cur) => {
      const opt = document.createElement('option');
      opt.value = cur.id;
      opt.textContent = `${formatCursoTipoLabel(cur.tipo)} • ${cur.nome}`;
      selectEl.appendChild(opt);
    });
    if (prev && cursosDisponiveis.some((c) => String(c.id).toLowerCase() === prev.toLowerCase())) {
      selectEl.value = prev;
    }
  }

  function renderCursosSelect(cursos) {
    cursosDisponiveis = Array.isArray(cursos) ? cursos : [];
    populateCourseDropdown(selectAutoralCursoEl, 'Sem curso específico');
    populateCourseDropdown(selectComunidadeCursoEl, 'Todos os cursos');

    if (!selectCursoEl) return;
    selectCursoEl.replaceChildren();

    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'Todos os cursos';
    selectCursoEl.appendChild(allOpt);

    cursosDisponiveis.forEach((cur) => {
      const opt = document.createElement('option');
      opt.value = cur.id;
      opt.textContent = `${formatCursoTipoLabel(cur.tipo)} • ${cur.nome}`;
      selectCursoEl.appendChild(opt);
    });

    if (cursosDisponiveis.length === 1 && !selectedCategoriaId) {
      selectedCursoId = cursosDisponiveis[0].id;
    } else if (
      selectedCursoId &&
      !cursosDisponiveis.some((c) => String(c.id).toLowerCase() === selectedCursoId.toLowerCase())
    ) {
      selectedCursoId = '';
    }
    selectCursoEl.value = selectedCursoId;
  }

  function renderDisciplinasSelect() {
    if (!selectDisciplinaEl) return;
    const prevValue = selectedCategoriaId;
    const visiveis = getDisciplinasFiltradasPorCurso();
    selectDisciplinaEl.replaceChildren();

    const allOption = document.createElement('option');
    allOption.value = '';
    allOption.textContent = selectedCursoId
      ? 'Todas as matérias deste curso'
      : 'Todas as matérias do histórico';
    selectDisciplinaEl.appendChild(allOption);

    visiveis.forEach((disc) => {
      const opt = document.createElement('option');
      opt.value = disc.categoria_id;
      opt.textContent = `${disc.licenca} • ${disc.materia}`;
      selectDisciplinaEl.appendChild(opt);
    });

    const stillExists =
      prevValue &&
      visiveis.some((d) => String(d.categoria_id).toLowerCase() === String(prevValue).toLowerCase());
    selectedCategoriaId = stillExists ? prevValue : '';
    selectDisciplinaEl.value = selectedCategoriaId;
  }

  function describeDeckFilters(filtros) {
    const catId = String(filtros?.categoria_id || '').trim();
    let discLabel = 'Todas as matérias';
    if (catId) {
      const found = disciplinasDisponiveis.find(
        (d) => String(d.categoria_id || '').toLowerCase() === catId.toLowerCase()
      );
      discLabel = found ? `${found.licenca} • ${found.materia}` : 'Disciplina filtrada';
    }

    const janela = Number(filtros?.janela_simulados ?? 5);
    const janelaLabel = janela === 0 ? 'Todos os simulados' : `Últimos ${janela}`;
    const qty = Number(filtros?.quantidade || 10);
    return `${discLabel} · ${janelaLabel} · ${qty} cartas`;
  }

  function syncSavedDecksLimitUI() {
    const filterDecks = savedDecks.filter((d) => d.tipo !== 'AUTORAL');
    const filtroLimite = Number(deckQuotas.filtro_limite || MAX_SAVED_DECKS);
    const limitReached = filterDecks.length >= filtroLimite;
    const totalReady = savedDecks.length + savedThirdPartyDecks.length;
    if (meusDecksCounterEl) {
      meusDecksCounterEl.textContent = `${totalReady}`;
    }
    if (criarDeckQuotaEl) {
      const autoralCount = savedDecks.filter((d) => d.tipo === 'AUTORAL').length;
      criarDeckQuotaEl.textContent = `${autoralCount}/${deckQuotas.autoral_limite || 3} autorais`;
    }
    if (btnSalvarDeck) {
      btnSalvarDeck.disabled = limitReached || isSavingDeck;
    }
    if (decksLimiteAvisoEl) {
      decksLimiteAvisoEl.replaceChildren();
      if (limitReached) {
        decksLimiteAvisoEl.textContent = `Limite de ${filtroLimite} decks de filtro atingido — exclua um para criar outro.`;
      } else {
        decksLimiteAvisoEl.append(
          document.createTextNode('Cartas marcadas como '),
          Object.assign(document.createElement('strong'), {
            className: 'text-theme-primary',
            textContent: 'Errei',
          }),
          document.createTextNode(' voltam com prioridade maior.')
        );
      }
    }
  }

  function buildUnifiedDeckCard(deck, isThirdParty = false) {
    const isAutoral = deck.tipo === 'AUTORAL';
    const card = document.createElement('article');
    card.className = 'study-saved-deck-card flex-col items-stretch justify-between gap-3 min-w-0';

    const info = document.createElement('div');
    info.className = 'min-w-0 space-y-1.5';

    const topRow = document.createElement('div');
    topRow.className = 'flex items-center justify-between gap-2 min-w-0';

    const typeBadge = document.createElement('span');
    typeBadge.className = 'aero-badge !px-2 !py-0.5 text-xs shrink-0';
    if (isThirdParty) {
      typeBadge.dataset.variant = 'nominal';
      typeBadge.textContent = 'Salvo';
    } else if (isAutoral) {
      typeBadge.dataset.variant = 'accent';
      typeBadge.textContent = 'Autoral';
    } else {
      typeBadge.dataset.variant = 'neutral';
      typeBadge.textContent = 'Filtro';
    }

    const countEl = document.createElement('span');
    countEl.className = 'text-xs font-medium text-theme-muted tabular-nums shrink-0';
    const nCartas = isAutoral || isThirdParty
      ? Number(deck.total_cartas || 0)
      : Number(deck.filtros?.quantidade || 10);
    countEl.textContent = `${nCartas} ${nCartas === 1 ? 'carta' : 'cartas'}`;

    topRow.append(typeBadge, countEl);

    const title = document.createElement('h3');
    title.className = 'font-poppins font-semibold text-sm text-theme-primary truncate';
    title.textContent = deck.nome;

    const meta = document.createElement('p');
    meta.className = 'text-xs text-theme-muted truncate';
    if (isThirdParty) {
      meta.textContent = `${deck.autor_nome_publico || 'Autor'} (${deck.autor_selo || 'Aluno'})`;
    } else if (isAutoral) {
      const modText = deck.status_moderacao === 'PENDENTE'
        ? 'Em revisão'
        : deck.status_moderacao === 'OCULTO'
          ? 'Oculto'
          : deck.visibilidade || 'PRIVADO';
      meta.textContent = deck.curso_nome ? `${deck.curso_nome} · ${modText}` : modText;
    } else {
      meta.textContent = describeDeckFilters(deck.filtros);
    }

    info.append(topRow, title, meta);

    const actions = document.createElement('div');
    actions.className = 'flex items-center gap-1.5 pt-2 border-t border-theme min-w-0';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'btn btn-primary btn-sm min-h-[44px] !px-3.5 flex-1 whitespace-nowrap';
    openBtn.append(createIcon('play', 'w-3.5 h-3.5'), document.createTextNode('Estudar'));
    openBtn.addEventListener('click', () => {
      if (isAutoral || isThirdParty) {
        void openAuthorialDeckStudy(deck.id);
      } else {
        void handleOpenSavedDeck(deck);
      }
    });
    actions.appendChild(openBtn);

    if (!isThirdParty && isAutoral) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-ghost btn-sm min-h-[44px] min-w-[44px] !px-2.5 text-theme-muted shrink-0';
      editBtn.setAttribute('aria-label', `Editar deck ${deck.nome}`);
      editBtn.title = 'Editar deck';
      editBtn.appendChild(createIcon('edit', 'w-4 h-4'));
      editBtn.addEventListener('click', () => {
        void selectAuthorialDeckForEdit(deck);
        setActiveTab('criar');
      });
      actions.appendChild(editBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-ghost btn-sm min-h-[44px] min-w-[44px] !px-2.5 text-theme-muted shrink-0';
    delBtn.setAttribute('aria-label', `${isThirdParty ? 'Remover' : 'Excluir'} deck ${deck.nome}`);
    delBtn.title = isThirdParty ? 'Remover dos salvos' : 'Excluir deck';
    delBtn.appendChild(createIcon('trash', 'w-4 h-4'));
    delBtn.addEventListener('click', () => {
      if (isThirdParty) {
        void handleRemoveThirdPartyDeck(deck);
      } else {
        void handleDeleteSavedDeck(deck);
      }
    });
    actions.appendChild(delBtn);

    card.append(info, actions);
    return card;
  }

  function renderSavedDecks() {
    syncSavedDecksLimitUI();
    if (meusDecksListEl && estudosEmptyDecksEl) {
      meusDecksListEl.replaceChildren();
      const totalReady = savedDecks.length + savedThirdPartyDecks.length;

      if (totalReady === 0) {
        meusDecksListEl.classList.add('hidden');
        estudosEmptyDecksEl.classList.remove('hidden');
      } else {
        meusDecksListEl.classList.remove('hidden');
        estudosEmptyDecksEl.classList.add('hidden');
        savedDecks.forEach((deck) => meusDecksListEl.appendChild(buildUnifiedDeckCard(deck, false)));
        savedThirdPartyDecks.forEach((deck) =>
          meusDecksListEl.appendChild(buildUnifiedDeckCard(deck, true))
        );
      }
    }

    renderAutoraisSelectorList();
  }

  function syncConfiguratorVisibility() {
    if (isFocusModeActive() || activeTab !== 'estudar') {
      filtrosCollapsedBarEl?.classList.add('hidden');
      return;
    }
    if (totalSimuladosFinalizados === 0) {
      vazioHistoricoEl?.classList.remove('hidden');
      configuradorEl?.classList.add('hidden');
      filtrosCollapsedBarEl?.classList.add('hidden');
      return;
    }
    vazioHistoricoEl?.classList.add('hidden');
    configuradorEl?.classList.toggle('hidden', filtersCollapsed);
    filtrosCollapsedBarEl?.classList.toggle('hidden', !filtersCollapsed);
  }

  async function refreshSavedDecks() {
    try {
      const resp = await apiRequest('/estudos/decks', { method: 'GET' });
      savedDecks = Array.isArray(resp?.meus_decks)
        ? resp.meus_decks
        : Array.isArray(resp?.decks)
          ? resp.decks
          : [];
      savedThirdPartyDecks = Array.isArray(resp?.decks_salvos) ? resp.decks_salvos : [];
      if (resp?.cotas) {
        deckQuotas = { ...deckQuotas, ...resp.cotas };
      }
    } catch (err) {
      console.warn('[Decks] Falha ao carregar decks salvos:', err);
      savedDecks = [];
      savedThirdPartyDecks = [];
    }
    renderSavedDecks();
  }

  function applySummaryToUI(summary) {
    totalSimuladosFinalizados = Number(summary?.total_simulados_finalizados || 0);
    const contagem = summary?.contagem_dificuldade || { alta: 0, media: 0, baixa: 0, total: 0 };
    totalRevisoesLocal = Number(summary?.total_revisoes || 0);

    if (statSimuladosEl) statSimuladosEl.textContent = String(totalSimuladosFinalizados);
    if (statErrosEl) statErrosEl.textContent = String(contagem.total || 0);
    if (statRevisoesEl) statRevisoesEl.textContent = String(totalRevisoesLocal);

    if (chipCountAltaEl) chipCountAltaEl.textContent = String(contagem.alta || 0);
    if (chipCountMediaEl) chipCountMediaEl.textContent = String(contagem.media || 0);
    if (chipCountBaixaEl) chipCountBaixaEl.textContent = String(contagem.baixa || 0);

    disciplinasDisponiveis = Array.isArray(summary?.disciplinas) ? summary.disciplinas : [];

    if (!isFocusModeActive() && activeTab === 'estudar') {
      headerEl?.classList.remove('hidden');
      deckModeTabsWrapEl?.classList.remove('hidden');
      meusDecksSectionEl?.classList.remove('hidden');
      syncConfiguratorVisibility();
    }
    renderDisciplinasSelect();
    renderSavedDecks();
  }

  async function refreshSummary(windowParam = selectedJanela) {
    const data = await apiRequest(
      `/estudos/resumo?ultimos_simulados=${encodeURIComponent(windowParam)}`,
      { method: 'GET' }
    );
    applySummaryToUI(data);
    return data;
  }

  function formatReviewLabel(ultimoResultado, isCurrentSession = false) {
    const prefix = isCurrentSession ? 'Avaliada' : 'Anterior';
    if (ultimoResultado === 'erro') return `${prefix}: Errei`;
    if (ultimoResultado === 'dificil') return `${prefix}: Quase`;
    if (ultimoResultado === 'dominei') return `${prefix}: Sei`;
    return '';
  }

  function resolveDifficultyBadgeClass(dif, extraClasses = '') {
    let base = 'badge badge-neutral tabular-nums';
    if (dif === 'alta') {
      base = 'badge badge-danger tabular-nums';
    } else if (dif === 'media') {
      base = 'badge badge-warning tabular-nums';
    }
    return extraClasses ? `${base} ${extraClasses}` : base;
  }

  function updateStackAndControls() {
    const total = currentDeck.length;
    const remainingBehind = Math.max(0, total - 1 - currentIndex);

    flashcardStackEl?.classList.toggle('has-stack-1', remainingBehind >= 1);
    flashcardStackEl?.classList.toggle('has-stack-2', remainingBehind >= 2);

    if (btnCartaAnterior) {
      btnCartaAnterior.disabled = currentIndex <= 0;
    }
    if (btnCartaProxima) {
      btnCartaProxima.disabled = currentIndex >= total - 1;
    }
    if (btnConcluirRodada) {
      const canFinish = total > 0 && currentIndex === total - 1 && sessionEvaluations.size > 0;
      btnConcluirRodada.classList.toggle('hidden', !canFinish);
    }

    const activeCard = currentDeck[currentIndex];
    const currentEval = activeCard ? sessionEvaluations.get(activeCard.questao_id)?.resultado || '' : '';
    [
      [btnEvalErro, 'erro'],
      [btnEvalDificil, 'dificil'],
      [btnEvalDominei, 'dominei'],
    ].forEach(([btnEl, val]) => {
      if (!btnEl) return;
      const selected = currentEval === val;
      btnEl.classList.toggle('is-selected', selected);
      btnEl.classList.remove('is-pressed');
      btnEl.setAttribute('aria-pressed', String(selected));
    });
  }

  function updateSessionProgress() {
    const total = currentDeck.length;
    const pos = Math.min(currentIndex + 1, total);
    const completed = sessionEvaluations.size;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

    if (progressoTextoEl) {
      progressoTextoEl.textContent = `Carta ${pos} de ${total}`;
    }
    if (progressoBarraEl) {
      progressoBarraEl.style.width = `${pct}%`;
    }
    if (progressoPctEl) {
      progressoPctEl.textContent = `${pct}%`;
    }
    updateStackAndControls();
  }

  function renderCurrentCard(direction = 'none') {
    const card = currentDeck[currentIndex];
    if (!card) return;

    clearEvalAdvanceTimer();
    isTransitioningCard = false;
    setFaceAccessibilityState(false, true);

    if (direction === 'next') {
      flashcardStackEl?.classList.add('is-pulling-card');
      window.setTimeout(() => flashcardStackEl?.classList.remove('is-pulling-card'), 180);
      triggerEnterAnimation(flashcardSceneEl, 'flashcard-slide-next');
    } else if (direction === 'prev') {
      flashcardStackEl?.classList.add('is-pulling-card');
      window.setTimeout(() => flashcardStackEl?.classList.remove('is-pulling-card'), 180);
      triggerEnterAnimation(flashcardSceneEl, 'flashcard-slide-prev');
    } else if (direction === 'enter') {
      triggerEnterAnimation(flashcardSceneEl, 'flashcard-card-enter');
    }

    const isAutoralCard = card.card_type === 'AUTORAL';
    const disciplinaLabel = isAutoralCard
      ? card.deck_nome || 'Deck autoral'
      : `${card.licenca} • ${card.materia}`;
    if (hudDisciplinaLabel) {
      hudDisciplinaLabel.textContent = disciplinaLabel;
    }
    if (cardDisciplinaBadge) {
      cardDisciplinaBadge.textContent = disciplinaLabel;
    }
    if (versoDisciplinaBadge) {
      versoDisciplinaBadge.textContent = disciplinaLabel;
    }

    if (studyContextOriginEl) {
      studyContextOriginEl.textContent = isAutoralCard
        ? card.autor_label
          ? `${card.deck_nome || 'Deck'} · ${card.autor_label}`
          : `${card.deck_nome || 'Deck'} · Autoral`
        : `${card.licenca} ${card.materia} · Filtro`;
    }
    if (studyContextCounterEl) {
      studyContextCounterEl.textContent = `${currentIndex + 1} / ${currentDeck.length}`;
    }

    if (hudAutorBadgeEl) {
      if (isAutoralCard && card.autor_label) {
        hudAutorBadgeEl.textContent = card.autor_label;
        hudAutorBadgeEl.classList.remove('hidden');
      } else {
        hudAutorBadgeEl.textContent = '';
        hudAutorBadgeEl.classList.add('hidden');
      }
    }

    if (isAutoralCard) {
      if (hudHistoricoBadge) {
        hudHistoricoBadge.className = 'hidden';
      }
      if (cardHistoricoBadge) {
        cardHistoricoBadge.className = 'hidden';
      }
    } else {
      const erros = Number(card.estatistica?.erros || 0);
      const tent = Number(card.estatistica?.tentativas || 0);
      const dif = card.estatistica?.dificuldade || 'media';
      const historicoText = `Errou ${erros} de ${tent}`;

      if (hudHistoricoBadge) {
        hudHistoricoBadge.textContent = historicoText;
        hudHistoricoBadge.className = resolveDifficultyBadgeClass(dif);
      }
      if (cardHistoricoBadge) {
        cardHistoricoBadge.textContent = historicoText;
        cardHistoricoBadge.className = resolveDifficultyBadgeClass(dif, 'sm:hidden');
      }
    }

    if (cardRevisaoBadge) {
      const sessionEntry = sessionEvaluations.get(card.questao_id);
      const revLabel = sessionEntry
        ? formatReviewLabel(sessionEntry.resultado, true)
        : formatReviewLabel(card.revisao?.ultimo_resultado, false);
      if (revLabel) {
        cardRevisaoBadge.textContent = revLabel;
        cardRevisaoBadge.classList.remove('hidden');
      } else {
        cardRevisaoBadge.textContent = '';
        cardRevisaoBadge.classList.add('hidden');
      }
    }

    if (cardEnunciadoEl) {
      cardEnunciadoEl.textContent = card.enunciado || '';
    }

    if (cardEnunciadoImgEl) {
      cardEnunciadoImgEl.replaceChildren();
      const imgNode = createSafeZoomableImage(
        card.enunciado_imagem_url,
        `Carta ou figura da questão ${currentIndex + 1}`,
        'max-h-48'
      );
      if (imgNode) {
        cardEnunciadoImgEl.appendChild(imgNode);
        cardEnunciadoImgEl.classList.remove('hidden');
      } else {
        cardEnunciadoImgEl.classList.add('hidden');
      }
    }

    if (cardCorretaLetra) {
      cardCorretaLetra.textContent = card.alternativa_correta?.letra || 'A';
    }
    if (cardCorretaTexto) {
      cardCorretaTexto.textContent = card.alternativa_correta?.texto || '';
    }
    if (cardCorretaImgEl) {
      cardCorretaImgEl.replaceChildren();
      const altImg = createSafeZoomableImage(
        card.alternativa_correta?.imagem_url,
        `Imagem da alternativa correta (${card.alternativa_correta?.letra || ''})`,
        'max-h-36'
      );
      if (altImg) {
        cardCorretaImgEl.appendChild(altImg);
        cardCorretaImgEl.classList.remove('hidden');
      } else {
        cardCorretaImgEl.classList.add('hidden');
      }
    }

    if (cardComentarioTexto) {
      cardComentarioTexto.textContent = card.comentario || '';
    }
    if (cardComentarioImgEl) {
      cardComentarioImgEl.replaceChildren();
      const comImg = createSafeZoomableImage(
        card.comentario_imagem_url,
        `Imagem do comentário técnico (Carta ${currentIndex + 1})`,
        'max-h-44'
      );
      if (comImg) {
        cardComentarioImgEl.appendChild(comImg);
        cardComentarioImgEl.classList.remove('hidden');
      } else {
        cardComentarioImgEl.classList.add('hidden');
      }
    }

    if (cardReferenciaWrap && cardReferenciaTexto) {
      const ref = String(card.referencia || '').trim();
      if (ref) {
        cardReferenciaTexto.textContent = `Referência: ${ref}`;
        cardReferenciaWrap.classList.remove('hidden');
      } else {
        cardReferenciaTexto.textContent = '';
        cardReferenciaWrap.classList.add('hidden');
      }
    }

    updateSessionProgress();
    if (direction !== 'none' && cardEnunciadoEl) {
      cardEnunciadoEl.focus({ preventScroll: true });
    }
  }

  function flipToBack() {
    if (isBackRevealed || !currentDeck[currentIndex]) return;
    setFaceAccessibilityState(true, false);
    versoHeadingEl?.focus({ preventScroll: true });
  }

  function flipToFront() {
    if (!isBackRevealed || !currentDeck[currentIndex]) return;
    setFaceAccessibilityState(false, false);
    cardEnunciadoEl?.focus({ preventScroll: true });
  }

  function goToCard(targetIndex, direction = 'next') {
    if (isTransitioningCard) return;
    if (targetIndex < 0 || targetIndex >= currentDeck.length || targetIndex === currentIndex) {
      return;
    }
    currentIndex = targetIndex;
    renderCurrentCard(direction);
  }

  function goToPreviousCard() {
    goToCard(currentIndex - 1, 'prev');
  }

  function goToNextCard() {
    goToCard(currentIndex + 1, 'next');
  }

  function findNextUnevaluatedIndex(fromIndex) {
    for (let i = fromIndex + 1; i < currentDeck.length; i += 1) {
      if (!sessionEvaluations.has(currentDeck[i].questao_id)) {
        return i;
      }
    }
    for (let i = 0; i < fromIndex; i += 1) {
      if (!sessionEvaluations.has(currentDeck[i].questao_id)) {
        return i;
      }
    }
    return -1;
  }

  function startDeckSession(cards, avisoMessage = '') {
    currentDeck = Array.isArray(cards) ? cards.slice() : [];
    currentIndex = 0;
    sessionEvaluations = new Map();
    filtersCollapsed = true;

    // Modo Foco: oculta cabeçalho, abas, Meus Decks, criador e comunidade
    headerEl?.classList.add('hidden');
    deckModeTabsWrapEl?.classList.add('hidden');
    meusDecksSectionEl?.classList.add('hidden');
    filtrosCollapsedBarEl?.classList.add('hidden');
    configuradorEl?.classList.add('hidden');
    vazioHistoricoEl?.classList.add('hidden');
    deckCriarPanelEl?.classList.add('hidden');
    deckComunidadePanelEl?.classList.add('hidden');
    autoralEstudoVazioEl?.classList.add('hidden');
    resumoFinalEl?.classList.add('hidden');
    sessaoEl?.classList.remove('hidden');
    triggerEnterAnimation(sessaoEl, 'page-enter');

    syncNavigationGuard();
    renderFeedbackBanner(sessaoAvisoEl, avisoMessage || '', 'info');
    renderCurrentCard('none');
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  function renderEndOfDeckSummary() {
    clearFlipSettleTimer();
    clearEvalAdvanceTimer();
    sessaoEl?.classList.add('hidden');
    headerEl?.classList.add('hidden');
    deckModeTabsWrapEl?.classList.add('hidden');
    meusDecksSectionEl?.classList.add('hidden');
    configuradorEl?.classList.add('hidden');
    deckCriarPanelEl?.classList.add('hidden');
    deckComunidadePanelEl?.classList.add('hidden');
    resumoFinalEl?.classList.remove('hidden');
    triggerEnterAnimation(resumoFinalEl, 'page-enter');
    syncNavigationGuard();
    void flushPendingReviews();

    const breakdown = getSessionBreakdown();
    const countDominei = breakdown.dominei.length;
    const countDificil = breakdown.dificil.length;
    const countErro = breakdown.erro.length;
    const total = breakdown.total;

    if (resumoCountDominei) resumoCountDominei.textContent = String(countDominei);
    if (resumoCountDificil) resumoCountDificil.textContent = String(countDificil);
    if (resumoCountErro) resumoCountErro.textContent = String(countErro);

    if (resumoSubtituloEl) {
      resumoSubtituloEl.textContent =
        total === 1
          ? 'Você revisou 1 carta nesta rodada.'
          : `Você revisou ${total} cartas nesta rodada.`;
    }

    if (btnRevisarErros) {
      if (countErro > 0) {
        btnRevisarErros.classList.remove('hidden');
        if (btnRevisarErrosLabel) {
          btnRevisarErrosLabel.textContent =
            countErro === 1 ? 'Revisar erro (1)' : `Revisar erros (${countErro})`;
        }
      } else {
        btnRevisarErros.classList.add('hidden');
      }
    }

    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  function persistReviewInBackground(questaoId, resultado, countAsNewReview = true) {
    const normalizedId = String(questaoId || '').trim().toLowerCase();
    if (!UUID_RE.test(normalizedId) || !VALID_RESULTADOS.has(resultado)) {
      console.warn('[Decks] Payload inválido para POST /api/estudos/revisoes:', {
        questao_id: questaoId,
        resultado,
      });
      return;
    }

    sendReviewRequest(normalizedId, resultado)
      .then(() => {
        removePendingReview(normalizedId);
        if (countAsNewReview) {
          totalRevisoesLocal += 1;
          if (statRevisoesEl) {
            statRevisoesEl.textContent = String(totalRevisoesLocal);
          }
        }
        void flushPendingReviews();
      })
      .catch((err) => {
        const status = err?.status ?? null;
        console.warn('[Decks] Falha em POST /api/estudos/revisoes:', {
          status,
          message: err?.message || String(err),
          error: err?.data?.error || null,
          data: err?.data ?? null,
          payload: { questao_id: normalizedId, resultado },
        });

        if (status !== 400) {
          enqueuePendingReview(normalizedId, resultado);
        }
        notifyPendingReviewOnce();
      });
  }

  function persistAuthorialReviewInBackground(cartaId, resultado) {
    if (!cartaId || !VALID_RESULTADOS.has(resultado)) return;
    apiRequest(`/estudos/decks/cartas/${encodeURIComponent(cartaId)}/avaliar`, {
      method: 'POST',
      body: JSON.stringify({ resultado }),
    }).catch((err) => {
      console.warn('[Deck] Falha ao avaliar carta autoral:', err);
      showToast('Não foi possível salvar a revisão da carta agora.', 'warning');
    });
  }

  function handleEvaluateCard(resultado, buttonEl) {
    if (!isBackRevealed || isTransitioningCard) return;
    const card = currentDeck[currentIndex];
    if (!card) return;

    isTransitioningCard = true;
    buttonEl?.classList.add('is-pressed');

    const wasAlreadyEvaluated = sessionEvaluations.has(card.questao_id);
    const updatedCard = {
      ...card,
      revisao: {
        ...(card.revisao || {}),
        ultimo_resultado: resultado,
        total_revisoes:
          Number(card.revisao?.total_revisoes || 0) + (wasAlreadyEvaluated ? 0 : 1),
      },
    };

    currentDeck[currentIndex] = updatedCard;
    sessionEvaluations.set(card.questao_id, { resultado, card: updatedCard });

    syncNavigationGuard();
    if (card.card_type === 'AUTORAL') {
      persistAuthorialReviewInBackground(card.carta_id, resultado);
    } else {
      persistReviewInBackground(card.questao_id, resultado, !wasAlreadyEvaluated);
    }

    const advance = () => {
      const nextIndex = findNextUnevaluatedIndex(currentIndex);
      if (nextIndex >= 0) {
        const dir = nextIndex >= currentIndex ? 'next' : 'prev';
        currentIndex = nextIndex;
        renderCurrentCard(dir);
      } else {
        updateSessionProgress();
        renderEndOfDeckSummary();
      }
    };

    if (prefersReducedMotion()) {
      advance();
      return;
    }

    flashcardSceneEl?.classList.add('flashcard-eval-out');
    evalAdvanceTimer = window.setTimeout(advance, EVAL_ADVANCE_MS);
  }

  async function generateAndStartDeck(overrideFilters = null) {
    if (isGenerating) return;
    isGenerating = true;
    currentStudyMode = 'FILTRO';
    currentAuthorialDeck = null;
    renderFeedbackBanner(configFeedbackEl, '');
    vazioFiltroEl?.classList.add('hidden');

    if (btnGerar) btnGerar.disabled = true;
    if (btnGerarLabel) btnGerarLabel.textContent = 'Montando Deck...';

    try {
      const catId = overrideFilters ? String(overrideFilters.categoria_id || '') : selectedCategoriaId;
      const janela = overrideFilters ? Number(overrideFilters.janela_simulados ?? 5) : selectedJanela;
      const qty = overrideFilters ? Number(overrideFilters.quantidade || 10) : selectedQuantidade;
      const dif = overrideFilters ? String(overrideFilters.filtro_dificuldade || 'mista') : selectedDificuldade;

      let categoriaIDs = [];
      if (catId) {
        categoriaIDs = [catId];
      } else if (!overrideFilters && selectedCursoId) {
        categoriaIDs = getDisciplinasFiltradasPorCurso().map((d) => d.categoria_id);
        if (categoriaIDs.length === 0) {
          if (vazioFiltroMsgEl) {
            vazioFiltroMsgEl.textContent =
              'Você ainda não possui simulados finalizados nas matérias deste curso.';
          }
          vazioFiltroEl?.classList.remove('hidden');
          return;
        }
      }

      const payload = {
        ultimos_simulados: janela,
        categoria_ids: categoriaIDs,
        quantidade: qty,
        dificuldade: dif,
      };

      const resp = await apiRequest('/estudos/flashcards/gerar', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const cartas = Array.isArray(resp?.cartas) ? resp.cartas : [];
      if (cartas.length === 0) {
        if (vazioFiltroMsgEl) {
          vazioFiltroMsgEl.textContent =
            resp?.aviso ||
            'Nenhuma questão com erro encontrada para este filtro. Tente ampliar a janela ou mudar a dificuldade.';
        }
        vazioFiltroEl?.classList.remove('hidden');
        return;
      }

      startDeckSession(cartas, resp?.aviso || '');
    } catch (err) {
      renderFeedbackBanner(
        configFeedbackEl,
        err.message || 'Erro ao gerar o Deck.',
        'error'
      );
    } finally {
      isGenerating = false;
      if (btnGerar) btnGerar.disabled = false;
      if (btnGerarLabel) btnGerarLabel.textContent = 'Estudar agora';
    }
  }

  async function handleOpenSavedDeck(deck) {
    if (!deck) return;
    const f = deck.filtros || {};
    selectedCategoriaId = String(f.categoria_id || '');
    selectedJanela = Number(f.janela_simulados ?? 5);
    selectedQuantidade = Number(f.quantidade || 10);
    selectedDificuldade = String(f.filtro_dificuldade || 'mista');

    // Compatibilidade total com decks salvos antes da Fatia 24 (sem curso_id nos filtros)
    if (selectedCategoriaId) {
      const matched = disciplinasDisponiveis.find(
        (d) => String(d.categoria_id || '').toLowerCase() === selectedCategoriaId.toLowerCase()
      );
      selectedCursoId = matched?.curso_id ? String(matched.curso_id) : '';
    } else {
      selectedCursoId = '';
    }
    if (selectCursoEl) selectCursoEl.value = selectedCursoId;
    renderDisciplinasSelect();
    if (selectDisciplinaEl) selectDisciplinaEl.value = selectedCategoriaId;

    setActiveChipInGroup(janelaChipsEl, 'data-janela', selectedJanela);
    setActiveChipInGroup(quantidadeChipsEl, 'data-quantidade', selectedQuantidade);
    setActiveChipInGroup(dificuldadeChipsEl, 'data-dificuldade', selectedDificuldade);

    await generateAndStartDeck(f);
  }

  async function handleSaveDeck() {
    if (isSavingDeck) return;
    if (savedDecks.length >= MAX_SAVED_DECKS) {
      syncSavedDecksLimitUI();
      showToast('Limite de 2 decks salvos atingido — exclua um para criar outro.', 'warning');
      return;
    }

    const nome = String(inputDeckNomeEl?.value || '').trim();
    if (!nome) {
      renderFeedbackBanner(
        configFeedbackEl,
        'Digite um nome curto para salvar este Deck (ex.: Meteorologia IFR).',
        'warning'
      );
      inputDeckNomeEl?.focus();
      return;
    }

    isSavingDeck = true;
    renderFeedbackBanner(configFeedbackEl, '');
    if (btnSalvarDeck) btnSalvarDeck.disabled = true;
    if (btnSalvarDeckLabel) btnSalvarDeckLabel.textContent = 'Salvando...';

    try {
      await apiRequest('/estudos/decks', {
        method: 'POST',
        body: JSON.stringify({
          nome,
          filtros: {
            categoria_id: selectedCategoriaId,
            janela_simulados: selectedJanela,
            filtro_dificuldade: selectedDificuldade,
            quantidade: selectedQuantidade,
          },
        }),
      });

      if (inputDeckNomeEl) inputDeckNomeEl.value = '';
      await refreshSavedDecks();
      showToast('Deck salvo! Agora você pode abrir em 1 clique.', 'success');
    } catch (err) {
      renderFeedbackBanner(
        configFeedbackEl,
        err.message || 'Não foi possível salvar este Deck.',
        err?.status === 409 ? 'warning' : 'error'
      );
      await refreshSavedDecks();
    } finally {
      isSavingDeck = false;
      if (btnSalvarDeckLabel) btnSalvarDeckLabel.textContent = 'Salvar deck';
      syncSavedDecksLimitUI();
    }
  }

  async function handleDeleteSavedDeck(deck) {
    const confirmed = await confirmAction({
      title: 'Excluir Deck salvo?',
      message: `O atalho "${deck.nome}" será removido. Seu histórico de revisões e simulados continua intacto.`,
      confirmText: 'Excluir',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!confirmed) return;

    try {
      await apiRequest(`/estudos/decks/${encodeURIComponent(deck.id)}`, {
        method: 'DELETE',
      });
      await refreshSavedDecks();
      showToast('Deck excluído.', 'info');
    } catch (err) {
      showToast(err.message || 'Não foi possível excluir o Deck.', 'error');
    }
  }

  function setActiveTab(tabName) {
    activeTab = tabName === 'criar' || tabName === 'comunidade' ? tabName : 'estudar';

    deckTabButtons.forEach((btn) => {
      const isMatch = btn.dataset.deckTab === activeTab;
      btn.dataset.state = isMatch ? 'active' : 'idle';
      btn.setAttribute('aria-selected', String(isMatch));
    });

    if (activeTab === 'estudar') {
      deckCriarPanelEl?.classList.add('hidden');
      deckComunidadePanelEl?.classList.add('hidden');
      meusDecksSectionEl?.classList.remove('hidden');
      syncConfiguratorVisibility();
    } else if (activeTab === 'criar') {
      vazioHistoricoEl?.classList.add('hidden');
      meusDecksSectionEl?.classList.add('hidden');
      filtrosCollapsedBarEl?.classList.add('hidden');
      configuradorEl?.classList.add('hidden');
      deckComunidadePanelEl?.classList.add('hidden');
      deckCriarPanelEl?.classList.remove('hidden');
      renderAuthorialFormState();
    } else {
      vazioHistoricoEl?.classList.add('hidden');
      meusDecksSectionEl?.classList.add('hidden');
      filtrosCollapsedBarEl?.classList.add('hidden');
      configuradorEl?.classList.add('hidden');
      deckCriarPanelEl?.classList.add('hidden');
      deckComunidadePanelEl?.classList.remove('hidden');
      void loadCommunityDecks();
    }
  }

  async function handleRemoveThirdPartyDeck(deck) {
    const confirmed = await confirmAction({
      title: 'Remover deck salvo?',
      message: `"${deck.nome}" será removido da sua lista de decks salvos.`,
      confirmText: 'Remover',
      cancelText: 'Cancelar',
      variant: 'warning',
    });
    if (!confirmed) return;

    try {
      await apiRequest(`/estudos/decks/salvos/${encodeURIComponent(deck.id)}`, {
        method: 'DELETE',
      });
      await refreshSavedDecks();
      showToast('Deck removido dos salvos.', 'info');
    } catch (err) {
      showToast(err?.message || 'Não foi possível remover este deck.', 'error');
    }
  }

  async function openAuthorialDeckStudy(deckId) {
    try {
      const resp = await apiRequest(`/estudos/decks/${encodeURIComponent(deckId)}/estudar`, {
        method: 'POST',
      });
      const deck = resp?.deck;
      const rawCards = Array.isArray(resp?.cartas) ? resp.cartas : [];
      if (rawCards.length === 0) {
        currentStudyMode = 'AUTORAL';
        currentAuthorialDeck = deck || null;
        headerEl?.classList.add('hidden');
        deckModeTabsWrapEl?.classList.add('hidden');
        meusDecksSectionEl?.classList.add('hidden');
        configuradorEl?.classList.add('hidden');
        vazioHistoricoEl?.classList.add('hidden');
        deckCriarPanelEl?.classList.add('hidden');
        deckComunidadePanelEl?.classList.add('hidden');
        sessaoEl?.classList.add('hidden');
        resumoFinalEl?.classList.add('hidden');
        autoralEstudoVazioEl?.classList.remove('hidden');
        if (btnAutoralVazioEditar) {
          btnAutoralVazioEditar.classList.toggle('hidden', !deck?.eh_dono);
        }
        if (autoralEstudoVazioMsgEl) {
          autoralEstudoVazioMsgEl.textContent = deck?.eh_dono
            ? 'Adicione cartas frente e verso para iniciar sua sessão de Active Recall.'
            : 'O autor ainda não adicionou cartas neste deck.';
        }
        return;
      }

      const autorLabel = deck?.autor_nome_publico
        ? `${deck.autor_nome_publico} · ${deck.autor_selo || 'Aluno'}`
        : '';
      const mapped = rawCards.map((c) => ({
        card_type: 'AUTORAL',
        carta_id: c.id,
        questao_id: c.id,
        deck_nome: deck?.nome || 'Deck autoral',
        autor_label: autorLabel,
        enunciado: c.frente,
        enunciado_imagem_url: null,
        alternativa_correta: {
          letra: '✓',
          texto: c.verso,
          imagem_url: null,
        },
        comentario: '',
        comentario_imagem_url: null,
        referencia: c.referencia || '',
        revisao: {
          ultimo_resultado: c.ultimo_resultado || null,
          total_revisoes: Number(c.total_revisoes || 0),
          acertos_seguidos: Number(c.acertos_seguidos || 0),
        },
      }));

      currentStudyMode = 'AUTORAL';
      currentAuthorialDeck = deck || null;
      startDeckSession(mapped, '');
    } catch (err) {
      showToast(err?.message || 'Não foi possível abrir este deck.', 'error');
    }
  }

  function setCriarView(view) {
    if (criarMasterDetailEl) {
      criarMasterDetailEl.dataset.view = view === 'detail' ? 'detail' : 'list';
    }
  }

  function formatDeckStatusLabel(deck) {
    if (deck?.status_moderacao === 'OCULTO') return { text: 'Oculto', variant: 'warning' };
    if (deck?.status_moderacao === 'PENDENTE' && deck?.visibilidade === 'PUBLICO') {
      return { text: 'Em revisão', variant: 'caution' };
    }
    if (deck?.visibilidade === 'PUBLICO') return { text: 'Publicado', variant: 'nominal' };
    if (deck?.visibilidade === 'LINK') return { text: 'Link', variant: 'accent' };
    return { text: 'Privado', variant: 'neutral' };
  }

  function syncAutoralVisibilitySegmented(vis, isOculto = false) {
    const normalized = vis === 'LINK' || vis === 'PUBLICO' ? vis : 'PRIVADO';
    if (selectAutoralVisEl) selectAutoralVisEl.value = normalized;
    if (visibilidadeSegmentedEl) {
      visibilidadeSegmentedEl.querySelectorAll('button[data-vis]').forEach((btn) => {
        const isMatch = btn.dataset.vis === normalized;
        btn.setAttribute('aria-pressed', String(isMatch));
        btn.dataset.state = isMatch ? 'active' : 'idle';
        btn.disabled = Boolean(isOculto);
      });
    }
    if (visibilidadeHelpEl) {
      if (normalized === 'LINK') {
        visibilidadeHelpEl.textContent = 'Qualquer aluno autenticado com o link pode estudar.';
      } else if (normalized === 'PUBLICO') {
        const isCurador = currentUserPerfil === 'INSTRUTOR' || currentUserPerfil === 'ADMIN';
        visibilidadeHelpEl.textContent = isCurador
          ? 'Publicado imediatamente na vitrine da comunidade.'
          : 'Enviado para revisão da equipe antes de aparecer na vitrine.';
      } else {
        visibilidadeHelpEl.textContent = 'Apenas você acessa este deck.';
      }
    }
  }

  function renderAutoraisSelectorList() {
    if (!autoraisSelectorListEl) return;
    autoraisSelectorListEl.replaceChildren();
    const autorais = savedDecks.filter((d) => d.tipo === 'AUTORAL');
    autoraisEmptyHintEl?.classList.toggle('hidden', autorais.length > 0);

    autorais.forEach((d) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = editingAuthorialDeck && editingAuthorialDeck.id === d.id;
      btn.className = 'aero-deck-list-item';
      btn.dataset.state = isSelected ? 'active' : 'idle';

      const left = document.createElement('div');
      left.className = 'min-w-0 flex-1';

      const name = document.createElement('div');
      name.className = 'font-poppins font-semibold text-sm text-theme-primary truncate';
      name.textContent = d.nome;

      const sub = document.createElement('div');
      sub.className = 'text-xs text-theme-muted tabular-nums';
      const nCartas = Number(d.total_cartas || 0);
      sub.textContent = `${nCartas} ${nCartas === 1 ? 'carta' : 'cartas'}`;

      left.append(name, sub);

      const st = formatDeckStatusLabel(d);
      const badge = document.createElement('span');
      badge.className = 'aero-badge !px-2 !py-0.5 text-xs shrink-0';
      badge.dataset.variant = st.variant;
      badge.textContent = st.text;

      btn.append(left, badge);
      btn.addEventListener('click', () => {
        void selectAuthorialDeckForEdit(d);
      });
      autoraisSelectorListEl.appendChild(btn);
    });
  }

  function renderAuthorialFormState() {
    renderAutoraisSelectorList();
    const deck = editingAuthorialDeck;
    const showEditor = Boolean(deck || isCreatingNewAuthorial);

    criarDesktopEmptyEl?.classList.toggle('hidden', showEditor);
    criarEditorCardEl?.classList.toggle('hidden', !showEditor);

    if (criarEditorTitleEl) {
      criarEditorTitleEl.textContent = deck ? deck.nome || 'Editar Deck' : 'Novo Deck Autoral';
    }
    if (btnSalvarAutoralLabel) {
      btnSalvarAutoralLabel.textContent = deck ? 'Salvar alterações' : 'Criar deck autoral';
    }
    if (btnEstudarAutoral) {
      btnEstudarAutoral.classList.toggle('hidden', !deck);
      btnEstudarAutoral.disabled = !deck || editingAuthorialCards.length === 0;
    }

    const isOculto = deck?.status_moderacao === 'OCULTO';
    const currentVis = deck ? deck.visibilidade || 'PRIVADO' : selectAutoralVisEl?.value || 'PRIVADO';
    syncAutoralVisibilitySegmented(currentVis, isOculto);

    if (autoralModAvisoEl) {
      if (isOculto) {
        renderFeedbackBanner(
          autoralModAvisoEl,
          'Este deck foi ocultado pela moderação e não pode ser compartilhado por link ou na comunidade.',
          'warning'
        );
      } else if (deck?.status_moderacao === 'PENDENTE' && deck?.visibilidade === 'PUBLICO') {
        renderFeedbackBanner(
          autoralModAvisoEl,
          'Em revisão pela equipe para entrar na vitrine da comunidade. O link direto já funciona.',
          'info'
        );
      } else {
        renderFeedbackBanner(autoralModAvisoEl, '');
      }
    }

    if (autoralShareBoxEl && inputShareUrlEl) {
      const canShare =
        deck &&
        deck.share_code &&
        !isOculto &&
        (deck.visibilidade === 'LINK' || deck.visibilidade === 'PUBLICO');
      if (canShare) {
        const shareUrl = `${window.location.origin}${window.location.pathname}?deck=${encodeURIComponent(deck.share_code)}`;
        inputShareUrlEl.value = shareUrl;
        autoralShareBoxEl.classList.remove('hidden');
      } else {
        inputShareUrlEl.value = '';
        autoralShareBoxEl.classList.add('hidden');
      }
    }

    if (autoralCartasPanelEl) {
      autoralCartasPanelEl.classList.toggle('hidden', !deck);
    }
  }

  function resetAuthorialDeckForm() {
    editingAuthorialDeck = null;
    isCreatingNewAuthorial = true;
    editingAuthorialCards = [];
    editingCardId = '';
    if (inputAutoralNomeEl) inputAutoralNomeEl.value = '';
    if (selectAutoralCursoEl) selectAutoralCursoEl.value = '';
    if (inputAutoralDescEl) inputAutoralDescEl.value = '';
    syncAutoralVisibilitySegmented('PRIVADO', false);
    renderFeedbackBanner(autoralFormFeedbackEl, '');
    resetCardForm();
    setCriarView('detail');
    renderAuthorialFormState();
  }

  function resetCardForm() {
    editingCardId = '';
    if (inputCartaFrenteEl) inputCartaFrenteEl.value = '';
    if (inputCartaVersoEl) inputCartaVersoEl.value = '';
    if (inputCartaRefEl) inputCartaRefEl.value = '';
    if (btnSalvarCartaLabel) btnSalvarCartaLabel.textContent = 'Adicionar carta';
    btnCancelarCarta?.classList.add('hidden');
  }

  function renderAuthorialCards() {
    if (!autoralCartasListEl || !autoralCartasEmptyEl || !autoralCartasCounterEl) return;
    const maxCartas = Number(deckQuotas.cartas_por_deck_limite || 50);
    autoralCartasCounterEl.textContent = `${editingAuthorialCards.length}/${maxCartas}`;
    if (btnEstudarAutoral && editingAuthorialDeck) {
      btnEstudarAutoral.disabled = editingAuthorialCards.length === 0;
    }
    autoralCartasListEl.replaceChildren();

    if (editingAuthorialCards.length === 0) {
      autoralCartasEmptyEl.classList.remove('hidden');
      return;
    }
    autoralCartasEmptyEl.classList.add('hidden');

    editingAuthorialCards.forEach((card, idx) => {
      const row = document.createElement('article');
      row.className = 'aero-surface p-3 flex items-center justify-between gap-3 min-w-0';

      const body = document.createElement('div');
      body.className = 'min-w-0 flex-1 space-y-0.5';

      const frente = document.createElement('p');
      frente.className = 'text-sm font-semibold text-theme-primary truncate';
      frente.textContent = `${idx + 1}. ${card.frente}`;

      body.appendChild(frente);
      if (card.referencia) {
        const ref = document.createElement('p');
        ref.className = 'text-xs font-mono text-theme-muted truncate';
        ref.textContent = card.referencia;
        body.appendChild(ref);
      }

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-1.5 shrink-0';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'aero-btn';
      editBtn.dataset.variant = 'secondary';
      editBtn.dataset.size = 'sm';
      editBtn.textContent = 'Editar';
      editBtn.addEventListener('click', () => {
        editingCardId = card.id;
        if (inputCartaFrenteEl) inputCartaFrenteEl.value = card.frente || '';
        if (inputCartaVersoEl) inputCartaVersoEl.value = card.verso || '';
        if (inputCartaRefEl) inputCartaRefEl.value = card.referencia || '';
        if (btnSalvarCartaLabel) btnSalvarCartaLabel.textContent = 'Salvar carta';
        btnCancelarCarta?.classList.remove('hidden');
        inputCartaFrenteEl?.focus();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'aero-btn';
      delBtn.dataset.variant = 'ghost';
      delBtn.dataset.size = 'sm';
      delBtn.setAttribute('aria-label', `Remover carta ${idx + 1}`);
      delBtn.appendChild(createIcon('trash', 'w-4 h-4'));
      delBtn.addEventListener('click', async () => {
        if (!editingAuthorialDeck) return;
        try {
          await apiRequest(
            `/estudos/decks/${encodeURIComponent(editingAuthorialDeck.id)}/cartas/${encodeURIComponent(card.id)}`,
            { method: 'DELETE' }
          );
          editingAuthorialCards = editingAuthorialCards.filter((c) => c.id !== card.id);
          renderAuthorialCards();
          await refreshSavedDecks();
          showToast('Carta removida.', 'info');
        } catch (err) {
          showToast(err?.message || 'Erro ao remover carta.', 'error');
        }
      });

      actions.append(editBtn, delBtn);
      row.append(body, actions);
      autoralCartasListEl.appendChild(row);
    });
  }

  async function selectAuthorialDeckForEdit(deck) {
    editingAuthorialDeck = deck;
    isCreatingNewAuthorial = false;
    if (inputAutoralNomeEl) inputAutoralNomeEl.value = deck?.nome || '';
    if (selectAutoralCursoEl) selectAutoralCursoEl.value = deck?.curso_id || '';
    if (inputAutoralDescEl) inputAutoralDescEl.value = deck?.descricao || '';
    syncAutoralVisibilitySegmented(deck?.visibilidade || 'PRIVADO', deck?.status_moderacao === 'OCULTO');
    renderFeedbackBanner(autoralFormFeedbackEl, '');
    resetCardForm();
    setCriarView('detail');
    renderAuthorialFormState();

    if (deck?.id) {
      try {
        const resp = await apiRequest(`/estudos/decks/${encodeURIComponent(deck.id)}/cartas`, {
          method: 'GET',
        });
        editingAuthorialCards = Array.isArray(resp?.cartas) ? resp.cartas : [];
      } catch (err) {
        editingAuthorialCards = [];
        showToast(err?.message || 'Erro ao carregar cartas.', 'error');
      }
      renderAuthorialCards();
    }
  }

  async function loadCommunityDecks() {
    if (!comunidadeDecksListEl || !comunidadeEmptyEl) return;
    const params = new URLSearchParams();
    const cursoId = String(selectComunidadeCursoEl?.value || '').trim();
    const autorPerfil = String(selectComunidadePerfilEl?.value || '').trim();
    const q = String(inputComunidadeBuscaEl?.value || '').trim();
    if (cursoId) params.set('curso_id', cursoId);
    if (autorPerfil) params.set('autor_perfil', autorPerfil);
    if (q) params.set('q', q);
    params.set('page', String(communityPage));

    try {
      const resp = await apiRequest(`/estudos/decks/comunidade?${params.toString()}`, {
        method: 'GET',
      });
      const decks = Array.isArray(resp?.decks) ? resp.decks : [];
      communityTotalPages = Math.max(1, Number(resp?.total_pages || 1));

      comunidadeDecksListEl.replaceChildren();
      if (decks.length === 0) {
        comunidadeEmptyEl.classList.remove('hidden');
      } else {
        comunidadeEmptyEl.classList.add('hidden');
        decks.forEach((deck) => {
          const card = document.createElement('article');
          card.className = 'aero-community-card';

          const top = document.createElement('div');
          top.className = 'space-y-2 min-w-0';

          const badges = document.createElement('div');
          badges.className = 'flex flex-wrap items-center gap-1.5 min-w-0';

          const seloBadge = document.createElement('span');
          seloBadge.className = 'aero-badge !px-2 !py-0.5 text-xs';
          seloBadge.dataset.variant = deck.autor_selo === 'Instrutor' ? 'active' : 'neutral';
          seloBadge.textContent = deck.autor_selo || 'Aluno';

          const priceBadge = document.createElement('span');
          priceBadge.className = 'aero-badge !px-2 !py-0.5 text-xs';
          priceBadge.dataset.variant = 'nominal';
          priceBadge.textContent = 'Gratuito';

          badges.append(seloBadge, priceBadge);
          if (deck.curso_nome) {
            const cBadge = document.createElement('span');
            cBadge.className = 'aero-badge !px-2 !py-0.5 text-xs';
            cBadge.dataset.variant = 'neutral';
            cBadge.textContent = deck.curso_nome;
            badges.appendChild(cBadge);
          }

          const title = document.createElement('h3');
          title.className = 'font-poppins font-semibold text-base text-theme-primary aero-line-clamp-2';
          title.textContent = deck.nome;

          top.append(badges, title);
          if (deck.descricao) {
            const desc = document.createElement('p');
            desc.className = 'text-xs sm:text-sm text-theme-muted aero-line-clamp-2';
            desc.textContent = deck.descricao;
            top.appendChild(desc);
          }

          const meta = document.createElement('p');
          meta.className = 'text-xs text-theme-muted tabular-nums truncate';
          meta.textContent = `${Number(deck.total_cartas || 0)} cartas · ${Number(deck.salvos_count || 0)} salvos · por ${deck.autor_nome_publico || 'Piloto'}`;
          top.appendChild(meta);

          const actions = document.createElement('div');
          actions.className = 'aero-community-card-footer';

          const previewBtn = document.createElement('button');
          previewBtn.type = 'button';
          previewBtn.className = 'aero-btn';
          previewBtn.dataset.variant = 'secondary';
          previewBtn.dataset.size = 'sm';
          previewBtn.textContent = 'Prévia';
          previewBtn.addEventListener('click', () => {
            if (deck.share_code) {
              void openSharedDeckPreview(deck.share_code);
            } else {
              void openAuthorialDeckStudy(deck.id);
            }
          });
          actions.appendChild(previewBtn);

          if (!deck.eh_dono && deck.share_code) {
            const primaryBtn = document.createElement('button');
            primaryBtn.type = 'button';
            primaryBtn.className = 'aero-btn flex-1';
            primaryBtn.dataset.variant = 'primary';
            primaryBtn.dataset.size = 'sm';
            primaryBtn.textContent = deck.ja_salvo ? 'Estudar' : 'Salvar';
            primaryBtn.addEventListener('click', async () => {
              if (deck.ja_salvo) {
                void openAuthorialDeckStudy(deck.id);
                return;
              }
              try {
                await apiRequest(
                  `/estudos/decks/compartilhados/${encodeURIComponent(deck.share_code)}/salvar`,
                  { method: 'POST' }
                );
                await Promise.all([refreshSavedDecks(), loadCommunityDecks()]);
                showToast('Deck salvo em Meus Decks!', 'success');
              } catch (err) {
                showToast(err?.message || 'Não foi possível salvar o deck.', 'error');
              }
            });
            actions.appendChild(primaryBtn);
          }

          card.append(top, actions);
          comunidadeDecksListEl.appendChild(card);
        });
      }

      if (comunidadePaginacaoEl && comunidadePageInfoEl) {
        comunidadePaginacaoEl.classList.toggle('hidden', communityTotalPages <= 1);
        comunidadePageInfoEl.textContent = `Página ${communityPage} de ${communityTotalPages}`;
        if (btnComunidadePrev) btnComunidadePrev.disabled = communityPage <= 1;
        if (btnComunidadeNext) btnComunidadeNext.disabled = communityPage >= communityTotalPages;
      }
    } catch (err) {
      showToast(err?.message || 'Erro ao carregar vitrine da comunidade.', 'error');
    }
  }

  function syncModalBodyScroll() {
    const sharedOpen = Boolean(sharedModalEl && !sharedModalEl.classList.contains('hidden'));
    const reportOpen = Boolean(reportModalEl && !reportModalEl.classList.contains('hidden'));
    document.body.style.overflow = sharedOpen || reportOpen || isLightboxOpen() ? 'hidden' : '';
  }

  function closeSharedModal() {
    sharedModalEl?.classList.add('hidden');
    sharedModalEl?.classList.remove('flex');
    activePreviewDeck = null;
    syncModalBodyScroll();
  }

  async function openSharedDeckPreview(shareCode) {
    try {
      const resp = await apiRequest(
        `/estudos/decks/compartilhados/${encodeURIComponent(shareCode)}`,
        { method: 'GET' }
      );
      const deck = resp?.deck;
      if (!deck) return;
      activePreviewDeck = deck;

      if (sharedModalSelo) {
        sharedModalSelo.textContent = deck.autor_selo || 'Aluno';
        sharedModalSelo.dataset.variant = deck.autor_selo === 'Instrutor' ? 'accent' : 'neutral';
      }
      if (sharedModalCurso) {
        if (deck.curso_nome) {
          sharedModalCurso.textContent = deck.curso_nome;
          sharedModalCurso.classList.remove('hidden');
        } else {
          sharedModalCurso.classList.add('hidden');
        }
      }
      if (sharedModalTitle) sharedModalTitle.textContent = deck.nome || 'Deck compartilhado';
      if (sharedModalMeta) {
        sharedModalMeta.textContent = `Por ${deck.autor_nome_publico || 'Piloto'} · ${Number(deck.total_cartas || 0)} cartas · ${Number(deck.salvos_count || 0)} salvos`;
      }
      if (sharedModalDesc) {
        sharedModalDesc.textContent = deck.descricao || 'Deck de revisão compartilhado.';
      }
      if (sharedModalAmostra) {
        sharedModalAmostra.replaceChildren();
        const amostra = Array.isArray(resp?.amostra_cartas) ? resp.amostra_cartas : [];
        if (amostra.length === 0) {
          const p = document.createElement('p');
          p.className = 'text-xs text-theme-muted';
          p.textContent = 'Nenhuma carta de amostra disponível.';
          sharedModalAmostra.appendChild(p);
        } else {
          amostra.forEach((c) => {
            const box = document.createElement('div');
            box.className = 'aero-surface p-3 space-y-1';
            const q = document.createElement('p');
            q.className = 'text-xs font-semibold text-theme-primary';
            q.textContent = c.frente;
            const a = document.createElement('p');
            a.className = 'text-xs text-theme-muted';
            a.textContent = c.verso;
            box.append(q, a);
            sharedModalAmostra.appendChild(box);
          });
        }
      }

      if (sharedModalSave) {
        sharedModalSave.classList.toggle('hidden', Boolean(deck.eh_dono || deck.ja_salvo));
      }
      if (sharedModalRemove) {
        sharedModalRemove.classList.toggle('hidden', Boolean(deck.eh_dono || !deck.ja_salvo));
      }
      if (sharedModalReport) {
        sharedModalReport.classList.toggle('hidden', Boolean(deck.eh_dono));
      }

      sharedModalEl?.classList.remove('hidden');
      sharedModalEl?.classList.add('flex');
      syncModalBodyScroll();
    } catch (err) {
      showToast(err?.message || 'Link de deck não encontrado ou indisponível.', 'error');
    }
  }

  function openReportModal(deckId) {
    activeReportDeckId = deckId;
    if (inputReportDetalhe) inputReportDetalhe.value = '';
    reportModalEl?.classList.remove('hidden');
    reportModalEl?.classList.add('flex');
    syncModalBodyScroll();
    selectReportMotivo?.focus();
  }

  function closeReportModal() {
    reportModalEl?.classList.add('hidden');
    reportModalEl?.classList.remove('flex');
    activeReportDeckId = '';
    syncModalBodyScroll();
  }

  async function returnToConfigurator(skipConfirm = false) {
    if (!skipConfirm && isSessionInProgressWithAnswers()) {
      const confirmed = await confirmAction({
        title: 'Voltar ao Deck?',
        message:
          'Suas avaliações desta rodada já foram guardadas, mas a sessão atual será encerrada.',
        confirmText: 'Voltar ao Deck',
        cancelText: 'Continuar revisão',
        variant: 'warning',
      });
      if (!confirmed) return;
    }

    clearFlipSettleTimer();
    clearEvalAdvanceTimer();
    sessaoEl?.classList.add('hidden');
    resumoFinalEl?.classList.add('hidden');
    autoralEstudoVazioEl?.classList.add('hidden');
    vazioFiltroEl?.classList.add('hidden');
    renderFeedbackBanner(configFeedbackEl, '');

    headerEl?.classList.remove('hidden');
    deckModeTabsWrapEl?.classList.remove('hidden');
    setActiveTab(activeTab);
    triggerEnterAnimation(headerEl, 'page-enter');
    syncNavigationGuard();

    try {
      await flushPendingReviews();
      await Promise.all([refreshSummary(selectedJanela), refreshSavedDecks()]);
    } catch {
      // Mantém último resumo em tela caso haja oscilação momentânea
    }
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  // Eventos do criador simplificado
  selectCursoEl?.addEventListener('change', () => {
    selectedCursoId = String(selectCursoEl.value || '').trim();
    selectedCategoriaId = '';
    renderDisciplinasSelect();
    vazioFiltroEl?.classList.add('hidden');
    renderFeedbackBanner(configFeedbackEl, '');
  });

  selectDisciplinaEl?.addEventListener('change', () => {
    selectedCategoriaId = String(selectDisciplinaEl.value || '').trim();
    vazioFiltroEl?.classList.add('hidden');
    renderFeedbackBanner(configFeedbackEl, '');
  });

  janelaChipsEl?.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-janela]');
    if (!btn) return;
    const nextWindow = Number(btn.getAttribute('data-janela'));
    if (Number.isNaN(nextWindow) || nextWindow === selectedJanela) return;

    selectedJanela = nextWindow;
    setActiveChipInGroup(janelaChipsEl, 'data-janela', selectedJanela);
    vazioFiltroEl?.classList.add('hidden');
    renderFeedbackBanner(configFeedbackEl, '');

    try {
      await refreshSummary(selectedJanela);
    } catch (err) {
      renderFeedbackBanner(
        configFeedbackEl,
        err.message || 'Não foi possível atualizar a contagem desta janela.',
        'warning'
      );
    }
  });

  quantidadeChipsEl?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-quantidade]');
    if (!btn) return;
    const nextQty = Number(btn.getAttribute('data-quantidade'));
    if (!nextQty) return;
    selectedQuantidade = nextQty;
    setActiveChipInGroup(quantidadeChipsEl, 'data-quantidade', selectedQuantidade);
  });

  dificuldadeChipsEl?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-dificuldade]');
    if (!btn) return;
    const nextDif = btn.getAttribute('data-dificuldade');
    if (!nextDif) return;
    selectedDificuldade = nextDif;
    setActiveChipInGroup(dificuldadeChipsEl, 'data-dificuldade', selectedDificuldade);
    vazioFiltroEl?.classList.add('hidden');
  });

  btnGerar?.addEventListener('click', () => generateAndStartDeck(null));
  btnSalvarDeck?.addEventListener('click', handleSaveDeck);
  btnMostrarResposta?.addEventListener('click', flipToBack);
  btnVoltarFrente?.addEventListener('click', flipToFront);
  btnCartaAnterior?.addEventListener('click', goToPreviousCard);
  btnCartaProxima?.addEventListener('click', goToNextCard);
  btnConcluirRodada?.addEventListener('click', renderEndOfDeckSummary);

  frenteEl?.addEventListener('click', (event) => {
    if (isBackRevealed) return;
    if (event.target.closest('button, a, img')) return;
    flipToBack();
  });

  btnEvalErro?.addEventListener('click', () => handleEvaluateCard('erro', btnEvalErro));
  btnEvalDificil?.addEventListener('click', () => handleEvaluateCard('dificil', btnEvalDificil));
  btnEvalDominei?.addEventListener('click', () => handleEvaluateCard('dominei', btnEvalDominei));

  btnTrocarFiltros?.addEventListener('click', () => returnToConfigurator(false));
  btnVoltarConfigVerso?.addEventListener('click', () => returnToConfigurator(false));
  btnNovoBaralho?.addEventListener('click', () => returnToConfigurator(true));

  btnRevisarErros?.addEventListener('click', () => {
    const retryCards = getSessionBreakdown().erro;
    if (retryCards.length === 0) return;
    const aviso =
      retryCards.length === 1
        ? 'Mini-rodada focada na questão marcada como Errei.'
        : `Mini-rodada focada nas ${retryCards.length} questões marcadas como Errei.`;
    startDeckSession(retryCards, aviso);
  });

  window.addEventListener('online', () => {
    void flushPendingReviews();
  });

  // Atalhos de teclado: Escape fecha Modais/Lightbox; Espaço alterna frente/verso; ← / → navegam na pilha
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (reportModalEl && !reportModalEl.classList.contains('hidden')) {
        event.preventDefault();
        closeReportModal();
        sharedModalReport?.focus();
        return;
      }
      if (sharedModalEl && !sharedModalEl.classList.contains('hidden')) {
        event.preventDefault();
        closeSharedModal();
        return;
      }
      if (isLightboxOpen()) {
        event.preventDefault();
        closeLightbox();
        return;
      }
    }

    if (isLightboxOpen()) return;
    if (reportModalEl && !reportModalEl.classList.contains('hidden')) return;
    if (sharedModalEl && !sharedModalEl.classList.contains('hidden')) return;
    if (document.getElementById('theme-selector-modal')) return;
    if (document.getElementById('aa-novidades-modal')) return;
    if (document.getElementById('aa-spotlight-root')) return;
    if (document.getElementById('aero-confirm-title')) return;
    if (!sessaoEl || sessaoEl.classList.contains('hidden')) return;

    const target = event.target;
    const tag = target?.tagName?.toLowerCase() || '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToPreviousCard();
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToNextCard();
      return;
    }

    if ((event.code === 'Space' || event.key === ' ') && tag !== 'button' && tag !== 'a') {
      event.preventDefault();
      if (isBackRevealed) {
        flipToFront();
      } else {
        flipToBack();
      }
    }
  });

  // Eventos das abas, Criar Deck, Comunidade e Modais (Fatia 29B/29C)
  deckTabButtons.forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.deckTab));
  });

  btnEmptyTreinoRapido?.addEventListener('click', () => {
    filtersCollapsed = false;
    syncConfiguratorVisibility();
    selectCursoEl?.focus();
  });

  btnEmptyComunidade?.addEventListener('click', () => {
    setActiveTab('comunidade');
  });

  btnToggleFiltros?.addEventListener('click', () => {
    filtersCollapsed = false;
    syncConfiguratorVisibility();
    selectCursoEl?.focus();
  });

  btnNovoAutoral?.addEventListener('click', () => {
    resetAuthorialDeckForm();
    inputAutoralNomeEl?.focus();
  });

  btnNovoAutoralEmpty?.addEventListener('click', () => {
    resetAuthorialDeckForm();
    inputAutoralNomeEl?.focus();
  });

  btnVoltarAutorais?.addEventListener('click', () => {
    isCreatingNewAuthorial = false;
    setCriarView('list');
  });

  visibilidadeSegmentedEl?.querySelectorAll('button[data-vis]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled || editingAuthorialDeck?.status_moderacao === 'OCULTO') return;
      syncAutoralVisibilitySegmented(btn.dataset.vis || 'PRIVADO', false);
    });
  });

  btnEstudarAutoral?.addEventListener('click', () => {
    if (editingAuthorialDeck?.id) {
      void openAuthorialDeckStudy(editingAuthorialDeck.id);
    }
  });

  btnAutoralVazioEditar?.addEventListener('click', () => {
    autoralEstudoVazioEl?.classList.add('hidden');
    headerEl?.classList.remove('hidden');
    deckModeTabsWrapEl?.classList.remove('hidden');
    if (currentAuthorialDeck) {
      void selectAuthorialDeckForEdit(currentAuthorialDeck);
    }
    setActiveTab('criar');
  });

  btnAutoralVazioVoltar?.addEventListener('click', () => {
    void returnToConfigurator(true);
  });

  btnCopiarShareLink?.addEventListener('click', async () => {
    const shareUrl = inputShareUrlEl?.value || '';
    if (!shareUrl) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        inputShareUrlEl.focus();
        inputShareUrlEl.select();
        document.execCommand?.('copy');
      }
      showToast('Link copiado!', 'success');
    } catch {
      inputShareUrlEl?.focus();
      inputShareUrlEl?.select();
      showToast('Selecione e copie o link acima.', 'info');
    }
  });

  formAutoralDeck?.addEventListener('submit', async (event) => {
    event.preventDefault();
    renderFeedbackBanner(autoralFormFeedbackEl, '');

    const nome = String(inputAutoralNomeEl?.value || '').trim();
    const descricao = String(inputAutoralDescEl?.value || '').trim();
    const cursoRaw = String(selectAutoralCursoEl?.value || '').trim();
    const visibilidade = String(selectAutoralVisEl?.value || 'PRIVADO').trim();

    if (!nome) {
      renderFeedbackBanner(autoralFormFeedbackEl, 'Informe um título para o deck.', 'error');
      inputAutoralNomeEl?.focus();
      return;
    }

    const payload = {
      nome,
      descricao,
      curso_id: cursoRaw ? cursoRaw : null,
      visibilidade,
    };

    if (btnSalvarAutoral) btnSalvarAutoral.disabled = true;
    try {
      let saved;
      if (editingAuthorialDeck?.id) {
        saved = await apiRequest(`/estudos/decks/${encodeURIComponent(editingAuthorialDeck.id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Deck atualizado!', 'success');
      } else {
        saved = await apiRequest('/estudos/decks/autorais', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Deck autoral criado! Agora adicione suas cartas.', 'success');
      }
      await refreshSavedDecks();
      await selectAuthorialDeckForEdit(saved);
    } catch (err) {
      renderFeedbackBanner(
        autoralFormFeedbackEl,
        err?.message || 'Não foi possível salvar o deck autoral.',
        err?.status === 409 || err?.status === 403 ? 'warning' : 'error'
      );
    } finally {
      if (btnSalvarAutoral) btnSalvarAutoral.disabled = false;
    }
  });

  btnCancelarCarta?.addEventListener('click', () => resetCardForm());

  formAutoralCarta?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!editingAuthorialDeck?.id) return;

    const frente = String(inputCartaFrenteEl?.value || '').trim();
    const verso = String(inputCartaVersoEl?.value || '').trim();
    const referencia = String(inputCartaRefEl?.value || '').trim();

    if (!frente || !verso) {
      showToast('Preencha frente e verso da carta.', 'warning');
      return;
    }

    if (btnSalvarCarta) btnSalvarCarta.disabled = true;
    try {
      const payload = {
        frente,
        verso,
        referencia,
        ordem: editingCardId ? 0 : editingAuthorialCards.length,
      };
      if (editingCardId) {
        const updated = await apiRequest(
          `/estudos/decks/${encodeURIComponent(editingAuthorialDeck.id)}/cartas/${encodeURIComponent(editingCardId)}`,
          { method: 'PUT', body: JSON.stringify(payload) }
        );
        editingAuthorialCards = editingAuthorialCards.map((c) =>
          c.id === editingCardId ? updated : c
        );
        showToast('Carta atualizada!', 'success');
      } else {
        const created = await apiRequest(
          `/estudos/decks/${encodeURIComponent(editingAuthorialDeck.id)}/cartas`,
          { method: 'POST', body: JSON.stringify(payload) }
        );
        editingAuthorialCards.push(created);
        showToast('Carta adicionada!', 'success');
      }
      resetCardForm();
      renderAuthorialCards();
      await refreshSavedDecks();
    } catch (err) {
      showToast(err?.message || 'Não foi possível salvar a carta.', 'error');
    } finally {
      if (btnSalvarCarta) btnSalvarCarta.disabled = false;
    }
  });

  selectComunidadeCursoEl?.addEventListener('change', () => {
    communityPage = 1;
    void loadCommunityDecks();
  });

  selectComunidadePerfilEl?.addEventListener('change', () => {
    communityPage = 1;
    void loadCommunityDecks();
  });

  comunidadePerfilSegmentedEl?.querySelectorAll('button[data-autor-perfil]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const perfil = btn.dataset.autorPerfil || '';
      if (selectComunidadePerfilEl) selectComunidadePerfilEl.value = perfil;
      comunidadePerfilSegmentedEl.querySelectorAll('button[data-autor-perfil]').forEach((item) => {
        const active = (item.dataset.autorPerfil || '') === perfil;
        item.setAttribute('aria-pressed', active ? 'true' : 'false');
        item.dataset.state = active ? 'active' : 'inactive';
      });
      communityPage = 1;
      void loadCommunityDecks();
    });
  });

  inputComunidadeBuscaEl?.addEventListener('input', () => {
    window.clearTimeout(communitySearchTimer);
    communitySearchTimer = window.setTimeout(() => {
      communityPage = 1;
      void loadCommunityDecks();
    }, 300);
  });

  btnComunidadePrev?.addEventListener('click', () => {
    if (communityPage > 1) {
      communityPage -= 1;
      void loadCommunityDecks();
    }
  });

  btnComunidadeNext?.addEventListener('click', () => {
    if (communityPage < communityTotalPages) {
      communityPage += 1;
      void loadCommunityDecks();
    }
  });

  sharedModalClose?.addEventListener('click', closeSharedModal);
  sharedModalEl?.addEventListener('click', (event) => {
    if (event.target === sharedModalEl) closeSharedModal();
  });

  sharedModalSave?.addEventListener('click', async () => {
    if (!activePreviewDeck?.share_code) return;
    try {
      const saved = await apiRequest(
        `/estudos/decks/compartilhados/${encodeURIComponent(activePreviewDeck.share_code)}/salvar`,
        { method: 'POST' }
      );
      activePreviewDeck = saved;
      sharedModalSave?.classList.add('hidden');
      sharedModalRemove?.classList.remove('hidden');
      await refreshSavedDecks();
      showToast('Deck salvo em Meus Decks!', 'success');
    } catch (err) {
      showToast(err?.message || 'Não foi possível salvar este deck.', 'error');
    }
  });

  sharedModalRemove?.addEventListener('click', async () => {
    if (!activePreviewDeck?.id) return;
    try {
      await apiRequest(`/estudos/decks/salvos/${encodeURIComponent(activePreviewDeck.id)}`, {
        method: 'DELETE',
      });
      activePreviewDeck.ja_salvo = false;
      sharedModalRemove?.classList.add('hidden');
      sharedModalSave?.classList.remove('hidden');
      await refreshSavedDecks();
      showToast('Deck removido dos salvos.', 'info');
    } catch (err) {
      showToast(err?.message || 'Não foi possível remover.', 'error');
    }
  });

  sharedModalStudy?.addEventListener('click', () => {
    const deckId = activePreviewDeck?.id;
    closeSharedModal();
    if (deckId) void openAuthorialDeckStudy(deckId);
  });

  sharedModalReport?.addEventListener('click', () => {
    const deckId = activePreviewDeck?.id;
    if (deckId) openReportModal(deckId);
  });

  reportModalClose?.addEventListener('click', closeReportModal);
  reportModalCancel?.addEventListener('click', closeReportModal);
  reportModalEl?.addEventListener('click', (event) => {
    if (event.target === reportModalEl) closeReportModal();
  });

  formReportDeck?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeReportDeckId) return;
    try {
      await apiRequest(`/estudos/decks/${encodeURIComponent(activeReportDeckId)}/denunciar`, {
        method: 'POST',
        body: JSON.stringify({
          motivo: String(selectReportMotivo?.value || 'erro_tecnico'),
          detalhe: String(inputReportDetalhe?.value || '').trim(),
        }),
      });
      closeReportModal();
      showToast('Denúncia registrada. A equipe irá analisar.', 'success');
    } catch (err) {
      showToast(err?.message || 'Não foi possível enviar a denúncia.', 'error');
    }
  });

  async function initEstudos() {
    const initialParams = new URLSearchParams(window.location.search);
    const initialCatId = (initialParams.get('categoria_id') || '').trim().toLowerCase();
    const initialShareCode = (initialParams.get('deck') || '').trim().toUpperCase();

    const buildLoginRedirect = () => {
      if (initialShareCode && /^[A-Z0-9]{6,16}$/.test(initialShareCode)) {
        return `./login.html?next=${encodeURIComponent(`./estudos.html?deck=${initialShareCode}`)}`;
      }
      return './login.html';
    };

    try {
      const me = await apiRequest('/auth/me', { method: 'GET' });
      if (!me?.usuario) {
        window.location.href = buildLoginRedirect();
        return;
      }

      currentUserId = String(me.usuario.id || '').trim().toLowerCase();
      currentUserPerfil = String(me.usuario.perfil || 'ALUNO').toUpperCase();
      initNavbar(me.usuario);
      void flushPendingReviews();

      const [cursosRes, summary] = await Promise.all([
        apiRequest('/cursos', { method: 'GET' }).catch(() => ({ cursos: [] })),
        refreshSummary(selectedJanela),
        refreshSavedDecks(),
      ]);

      renderCursosSelect(cursosRes?.cursos || []);
      renderDisciplinasSelect();

      if (initialCatId && Array.isArray(summary?.disciplinas)) {
        const matched = summary.disciplinas.find(
          (d) => String(d.categoria_id || '').toLowerCase() === initialCatId
        );
        if (matched) {
          selectedCursoId = matched.curso_id ? String(matched.curso_id) : '';
          if (selectCursoEl) selectCursoEl.value = selectedCursoId;
          selectedCategoriaId = matched.categoria_id;
          renderDisciplinasSelect();
        }
      }

      loadingEl?.classList.add('hidden');
      mainEl?.classList.remove('hidden');

      if (initialShareCode && /^[A-Z0-9]{6,16}$/.test(initialShareCode)) {
        void openSharedDeckPreview(initialShareCode);
      }

      window.dispatchEvent(
        new CustomEvent('aa:page-ready', {
          detail: { page: 'estudos', usuario: me.usuario },
        })
      );
    } catch (err) {
      if (err?.status === 401) {
        window.location.href = buildLoginRedirect();
        return;
      }
      loadingEl?.classList.add('hidden');
      mainEl?.classList.remove('hidden');
      headerEl?.classList.remove('hidden');
      configuradorEl?.classList.remove('hidden');
      renderFeedbackBanner(
        configFeedbackEl,
        err?.message || 'Erro ao carregar seu Deck.',
        'error'
      );
    }
  }

  initEstudos();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapEstudos);
} else {
  bootstrapEstudos();
}
