// estudos.js — Aba de Estudos com Flashcards (Modo Foco + 3D Flip Active Recall)

import { apiRequest } from './api.js';
import {
  confirmAction,
  createIcon,
  renderFeedbackBanner,
  showToast,
} from './icons.js';
import { initNavbar, setBeforeNavigateGuard } from './navbar.js';

const FLIP_SETTLE_MS = 430;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_RESULTADOS = new Set(['erro', 'dificil', 'dominei']);
const MAX_PENDING_QUEUE = 100;
const MAX_ITEM_ATTEMPTS = 5;
const SYNC_TOAST_COOLDOWN_MS = 18000;

function isSafeUploadUrl(url) {
  return typeof url === 'string' && url.startsWith('/uploads/');
}

function triggerEnterAnimation(el, animClass = 'page-enter') {
  if (!el) return;
  el.classList.remove(animClass);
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
  const configuradorEl = document.getElementById('estudos-configurador');
  const sessaoEl = document.getElementById('estudos-sessao');
  const resumoFinalEl = document.getElementById('estudos-resumo-final');

  // Controles do configurador
  const janelaChipsEl = document.getElementById('filtro-janela-chips');
  const disciplinasChipsEl = document.getElementById('filtro-disciplinas-chips');
  const disciplinasResumoEl = document.getElementById('filtro-disciplinas-resumo');
  const quantidadeChipsEl = document.getElementById('filtro-quantidade-chips');
  const dificuldadeChipsEl = document.getElementById('filtro-dificuldade-chips');
  const chipCountAltaEl = document.getElementById('chip-count-alta');
  const chipCountMediaEl = document.getElementById('chip-count-media');
  const chipCountBaixaEl = document.getElementById('chip-count-baixa');
  const configFeedbackEl = document.getElementById('estudos-config-feedback');
  const vazioFiltroEl = document.getElementById('estudos-vazio-filtro');
  const vazioFiltroMsgEl = document.getElementById('estudos-vazio-filtro-msg');
  const btnGerar = document.getElementById('btn-gerar-baralho');
  const btnGerarLabel = document.getElementById('btn-gerar-baralho-label');

  // Sessão de Flashcards (HUD + Pilha 3D + Controles em linha)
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

  // Estado local
  let currentUserId = '';
  let selectedJanela = 5;
  let selectedQuantidade = 10;
  let selectedDificuldade = 'mista';
  const selectedCategorias = new Set();
  let disciplinasDisponiveis = [];
  let totalRevisoesLocal = 0;

  let currentDeck = [];
  let currentIndex = 0;
  let isBackRevealed = false;
  let isGenerating = false;
  let isTransitioningCard = false;
  let isFlushingPending = false;
  let lastSyncWarningAt = 0;
  let flipSettleTimer = null;
  let sessionEvaluations = new Map();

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
          console.warn('[Estudos] Reenvio de revisão pendente falhou:', {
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
          title: 'Sair da sessão de flashcards?',
          message:
            'As avaliações registradas já foram guardadas, mas a rodada atual será encerrada.',
          confirmText: 'Sair da sessão',
          cancelText: 'Continuar estudo',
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

  function setFaceAccessibilityState(showBack, immediate = false) {
    clearFlipSettleTimer();
    isBackRevealed = showBack;

    if (!frenteEl || !versoEl || !flashcardCardEl) return;

    if (immediate) {
      flashcardCardEl.classList.add('no-flip-transition');
    }

    if (showBack) {
      // Verso assume o fluxo natural de altura; frente fica sobreposta durante o giro 3D
      versoEl.classList.remove('flashcard-face-inactive', 'flashcard-face-hidden');
      versoEl.setAttribute('aria-hidden', 'false');
      versoEl.inert = false;

      frenteEl.classList.add('flashcard-face-inactive');
      frenteEl.setAttribute('aria-hidden', 'true');
      frenteEl.inert = true;

      flashcardCardEl.classList.add('is-flipped');

      cardRevelarWrap?.classList.add('hidden');
      btnVoltarFrente?.classList.remove('hidden');
      cardAvaliacaoWrap?.classList.remove('hidden');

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
      // Frente assume o fluxo natural de altura; verso fica sobreposto durante o giro de retorno
      frenteEl.classList.remove('flashcard-face-inactive', 'flashcard-face-hidden');
      frenteEl.setAttribute('aria-hidden', 'false');
      frenteEl.inert = false;

      versoEl.classList.add('flashcard-face-inactive');
      versoEl.setAttribute('aria-hidden', 'true');
      versoEl.inert = true;

      flashcardCardEl.classList.remove('is-flipped');

      cardAvaliacaoWrap?.classList.add('hidden');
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

  function createSafeZoomableImage(url, altText, maxHeightClass = 'max-h-72') {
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
      'pointer-events-none absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full aero-zoom-pill text-[11px] font-poppins font-medium inline-flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity';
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

  function updateDisciplinasResumo() {
    if (!disciplinasResumoEl) return;
    if (selectedCategorias.size === 0) {
      disciplinasResumoEl.textContent = 'Todas selecionadas';
      return;
    }
    const count = selectedCategorias.size;
    disciplinasResumoEl.textContent =
      count === 1 ? '1 matéria selecionada' : `${count} matérias selecionadas`;
  }

  function renderDisciplinasChips() {
    if (!disciplinasChipsEl) return;
    disciplinasChipsEl.replaceChildren();

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    const allActive = selectedCategorias.size === 0;
    allBtn.className = allActive ? 'study-chip study-chip-active' : 'study-chip';
    allBtn.setAttribute('aria-pressed', String(allActive));
    allBtn.textContent = 'Todas';
    allBtn.addEventListener('click', () => {
      selectedCategorias.clear();
      vazioFiltroEl?.classList.add('hidden');
      renderFeedbackBanner(configFeedbackEl, '');
      renderDisciplinasChips();
      updateDisciplinasResumo();
    });
    disciplinasChipsEl.appendChild(allBtn);

    disciplinasDisponiveis.forEach((disc) => {
      const isSelected = selectedCategorias.has(disc.categoria_id);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = isSelected ? 'study-chip study-chip-active' : 'study-chip';
      chip.setAttribute('aria-pressed', String(isSelected));
      chip.textContent = `${disc.licenca} • ${disc.materia}`;

      chip.addEventListener('click', () => {
        if (selectedCategorias.has(disc.categoria_id)) {
          selectedCategorias.delete(disc.categoria_id);
        } else {
          selectedCategorias.add(disc.categoria_id);
        }
        vazioFiltroEl?.classList.add('hidden');
        renderFeedbackBanner(configFeedbackEl, '');
        renderDisciplinasChips();
        updateDisciplinasResumo();
      });

      disciplinasChipsEl.appendChild(chip);
    });

    updateDisciplinasResumo();
  }

  function applySummaryToUI(summary) {
    const finalizados = Number(summary?.total_simulados_finalizados || 0);
    const contagem = summary?.contagem_dificuldade || { alta: 0, media: 0, baixa: 0, total: 0 };
    totalRevisoesLocal = Number(summary?.total_revisoes || 0);

    if (statSimuladosEl) statSimuladosEl.textContent = String(finalizados);
    if (statErrosEl) statErrosEl.textContent = String(contagem.total || 0);
    if (statRevisoesEl) statRevisoesEl.textContent = String(totalRevisoesLocal);

    if (chipCountAltaEl) chipCountAltaEl.textContent = String(contagem.alta || 0);
    if (chipCountMediaEl) chipCountMediaEl.textContent = String(contagem.media || 0);
    if (chipCountBaixaEl) chipCountBaixaEl.textContent = String(contagem.baixa || 0);

    disciplinasDisponiveis = Array.isArray(summary?.disciplinas) ? summary.disciplinas : [];
    const validIds = new Set(disciplinasDisponiveis.map((d) => d.categoria_id));
    Array.from(selectedCategorias).forEach((id) => {
      if (!validIds.has(id)) selectedCategorias.delete(id);
    });

    if (finalizados === 0) {
      headerEl?.classList.remove('hidden');
      vazioHistoricoEl?.classList.remove('hidden');
      configuradorEl?.classList.add('hidden');
      sessaoEl?.classList.add('hidden');
      resumoFinalEl?.classList.add('hidden');
      return;
    }

    vazioHistoricoEl?.classList.add('hidden');
    if (!isFocusModeActive()) {
      headerEl?.classList.remove('hidden');
      configuradorEl?.classList.remove('hidden');
    }
    renderDisciplinasChips();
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
    if (ultimoResultado === 'erro') return `${prefix}: Erro`;
    if (ultimoResultado === 'dificil') return `${prefix}: Difícil`;
    if (ultimoResultado === 'dominei') return `${prefix}: Dominei`;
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

  function renderCurrentCard(animateEntrance = false) {
    const card = currentDeck[currentIndex];
    if (!card) return;

    isTransitioningCard = false;
    setFaceAccessibilityState(false, true);

    if (animateEntrance) {
      triggerEnterAnimation(flashcardSceneEl, 'flashcard-card-enter');
    }

    const disciplinaLabel = `${card.licenca} • ${card.materia}`;
    if (hudDisciplinaLabel) {
      hudDisciplinaLabel.textContent = disciplinaLabel;
    }
    if (cardDisciplinaBadge) {
      cardDisciplinaBadge.textContent = disciplinaLabel;
    }
    if (versoDisciplinaBadge) {
      versoDisciplinaBadge.textContent = disciplinaLabel;
    }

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
        'max-h-80'
      );
      if (imgNode) {
        cardEnunciadoImgEl.appendChild(imgNode);
        cardEnunciadoImgEl.classList.remove('hidden');
      } else {
        cardEnunciadoImgEl.classList.add('hidden');
      }
    }

    // Conteúdo do verso pronto para rotação 3D imediata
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
        'max-h-48'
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
        'max-h-72'
      );
      if (comImg) {
        cardComentarioImgEl.appendChild(comImg);
        cardComentarioImgEl.classList.remove('hidden');
      } else {
        cardComentarioImgEl.classList.add('hidden');
      }
    }

    updateSessionProgress();
    if (animateEntrance && cardEnunciadoEl) {
      cardEnunciadoEl.focus({ preventScroll: true });
    }
  }

  function flipToBack() {
    if (isBackRevealed || !currentDeck[currentIndex]) return;
    setFaceAccessibilityState(true, false);
    triggerEnterAnimation(cardAvaliacaoWrap, 'page-enter');
    versoHeadingEl?.focus({ preventScroll: true });
  }

  function flipToFront() {
    if (!isBackRevealed || !currentDeck[currentIndex]) return;
    setFaceAccessibilityState(false, false);
    triggerEnterAnimation(cardRevelarWrap, 'page-enter');
    cardEnunciadoEl?.focus({ preventScroll: true });
  }

  function goToCard(targetIndex) {
    if (isTransitioningCard) return;
    if (targetIndex < 0 || targetIndex >= currentDeck.length || targetIndex === currentIndex) {
      return;
    }
    currentIndex = targetIndex;
    renderCurrentCard(true);
  }

  function goToPreviousCard() {
    goToCard(currentIndex - 1);
  }

  function goToNextCard() {
    goToCard(currentIndex + 1);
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

    // Modo Foco: oculta boas-vindas/KPIs do topo e o configurador de baralho
    headerEl?.classList.add('hidden');
    configuradorEl?.classList.add('hidden');
    resumoFinalEl?.classList.add('hidden');
    sessaoEl?.classList.remove('hidden');
    triggerEnterAnimation(sessaoEl, 'page-enter');

    syncNavigationGuard();
    renderFeedbackBanner(sessaoAvisoEl, avisoMessage || '', 'info');
    renderCurrentCard(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderEndOfDeckSummary() {
    clearFlipSettleTimer();
    sessaoEl?.classList.add('hidden');
    headerEl?.classList.add('hidden');
    configuradorEl?.classList.add('hidden');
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
          ? 'Você avaliou 1 carta nesta rodada.'
          : `Você avaliou ${total} cartas nesta rodada.`;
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

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function persistReviewInBackground(questaoId, resultado, countAsNewReview = true) {
    const normalizedId = String(questaoId || '').trim().toLowerCase();
    if (!UUID_RE.test(normalizedId) || !VALID_RESULTADOS.has(resultado)) {
      console.warn('[Estudos] Payload inválido para POST /api/estudos/revisoes:', {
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
        console.warn('[Estudos] Falha em POST /api/estudos/revisoes:', {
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

  function handleEvaluateCard(resultado) {
    if (!isBackRevealed || isTransitioningCard) return;
    const card = currentDeck[currentIndex];
    if (!card) return;

    isTransitioningCard = true;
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
    persistReviewInBackground(card.questao_id, resultado, !wasAlreadyEvaluated);

    const nextIndex = findNextUnevaluatedIndex(currentIndex);
    if (nextIndex >= 0) {
      currentIndex = nextIndex;
      renderCurrentCard(true);
    } else {
      updateSessionProgress();
      renderEndOfDeckSummary();
    }
  }

  async function handleGenerateDeck() {
    if (isGenerating) return;
    isGenerating = true;
    renderFeedbackBanner(configFeedbackEl, '');
    vazioFiltroEl?.classList.add('hidden');

    if (btnGerar) btnGerar.disabled = true;
    if (btnGerarLabel) btnGerarLabel.textContent = 'Montando baralho...';

    try {
      const payload = {
        ultimos_simulados: selectedJanela,
        categoria_ids: Array.from(selectedCategorias),
        quantidade: selectedQuantidade,
        dificuldade: selectedDificuldade,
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
        err.message || 'Erro ao gerar o baralho de flashcards.',
        'error'
      );
    } finally {
      isGenerating = false;
      if (btnGerar) btnGerar.disabled = false;
      if (btnGerarLabel) btnGerarLabel.textContent = 'Gerar baralho';
    }
  }

  async function returnToConfigurator(skipConfirm = false) {
    if (!skipConfirm && isSessionInProgressWithAnswers()) {
      const confirmed = await confirmAction({
        title: 'Voltar às configurações do baralho?',
        message:
          'As avaliações registradas nesta rodada já foram guardadas, mas o baralho atual será encerrado.',
        confirmText: 'Configurar baralho',
        cancelText: 'Continuar estudo',
        variant: 'warning',
      });
      if (!confirmed) return;
    }

    clearFlipSettleTimer();
    sessaoEl?.classList.add('hidden');
    resumoFinalEl?.classList.add('hidden');
    vazioFiltroEl?.classList.add('hidden');
    renderFeedbackBanner(configFeedbackEl, '');

    headerEl?.classList.remove('hidden');
    configuradorEl?.classList.remove('hidden');
    triggerEnterAnimation(headerEl, 'page-enter');
    triggerEnterAnimation(configuradorEl, 'page-enter');
    syncNavigationGuard();

    try {
      await flushPendingReviews();
      await refreshSummary(selectedJanela);
    } catch {
      // Mantém último resumo em tela caso haja oscilação momentânea
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Eventos dos chips de configuração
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

  btnGerar?.addEventListener('click', handleGenerateDeck);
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

  btnEvalErro?.addEventListener('click', () => handleEvaluateCard('erro'));
  btnEvalDificil?.addEventListener('click', () => handleEvaluateCard('dificil'));
  btnEvalDominei?.addEventListener('click', () => handleEvaluateCard('dominei'));

  btnTrocarFiltros?.addEventListener('click', () => returnToConfigurator(false));
  btnVoltarConfigVerso?.addEventListener('click', () => returnToConfigurator(false));
  btnNovoBaralho?.addEventListener('click', () => returnToConfigurator(true));

  btnRevisarErros?.addEventListener('click', () => {
    const retryCards = getSessionBreakdown().erro;
    if (retryCards.length === 0) return;
    const aviso =
      retryCards.length === 1
        ? 'Mini-rodada focada na questão marcada como Erro.'
        : `Mini-rodada focada nas ${retryCards.length} questões marcadas como Erro.`;
    startDeckSession(retryCards, aviso);
  });

  window.addEventListener('online', () => {
    void flushPendingReviews();
  });

  // Atalhos de teclado: Escape fecha Lightbox; Espaço alterna frente/verso; ← / → navegam na pilha
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isLightboxOpen()) {
      event.preventDefault();
      closeLightbox();
      return;
    }

    if (isLightboxOpen()) return;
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

  async function initEstudos() {
    const initialParams = new URLSearchParams(window.location.search);
    const initialCatId = (initialParams.get('categoria_id') || '').trim().toLowerCase();

    try {
      const me = await apiRequest('/auth/me', { method: 'GET' });
      if (!me?.usuario) {
        window.location.href = './login.html';
        return;
      }

      currentUserId = String(me.usuario.id || '').trim().toLowerCase();
      initNavbar(me.usuario);
      void flushPendingReviews();
      const summary = await refreshSummary(selectedJanela);

      if (initialCatId && Array.isArray(summary?.disciplinas)) {
        const matched = summary.disciplinas.find(
          (d) => String(d.categoria_id || '').toLowerCase() === initialCatId
        );
        if (matched) {
          selectedCategorias.clear();
          selectedCategorias.add(matched.categoria_id);
          renderDisciplinasChips();
        }
      }

      loadingEl?.classList.add('hidden');
      mainEl?.classList.remove('hidden');
      window.dispatchEvent(
        new CustomEvent('aa:page-ready', {
          detail: { page: 'estudos', usuario: me.usuario },
        })
      );
    } catch (err) {
      if (err?.status === 401) {
        window.location.href = './login.html';
        return;
      }
      loadingEl?.classList.add('hidden');
      mainEl?.classList.remove('hidden');
      headerEl?.classList.remove('hidden');
      configuradorEl?.classList.remove('hidden');
      renderFeedbackBanner(
        configFeedbackEl,
        err?.message || 'Erro ao carregar o resumo de estudos.',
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
