// simulado.js — Execução de Simulado com Cronômetro Regressivo (30 min), Lightbox Fluido e Gabarito Comentado

import { apiRequest } from './api.js';
import {
  confirmAction,
  createIcon,
  renderFeedbackBanner,
  showToast,
} from './icons.js';
import { initNavbar, setBeforeNavigateGuard, setBottomNavVisible } from './navbar.js';
import { createMirroredPagination } from './pagination.js';

function isSafeUploadUrl(url) {
  return typeof url === 'string' && url.startsWith('/uploads/');
}

function bootstrapSimulado() {
  const loadingEl = document.getElementById('simulado-loading');
  const erroEl = document.getElementById('simulado-erro');
  const erroMsgEl = document.getElementById('simulado-erro-msg');
  const mainEl = document.getElementById('simulado-main');

  const examHudBar = document.getElementById('exam-hud-bar');
  const progressBadge = document.getElementById('progress-badge');
  const timerBox = document.getElementById('timer-box');
  const timerDisplay = document.getElementById('timer-display');
  const avisoEl = document.getElementById('simulado-aviso');

  // Execução
  const modoExecucao = document.getElementById('modo-execucao');
  const simuladoBancaEl = document.getElementById('simulado-banca');
  const progressBarEl = document.getElementById('progress-bar');
  const progressPercentEl = document.getElementById('progress-percent');
  const enunciadoEl = document.getElementById('questao-enunciado');
  const enunciadoImagemEl = document.getElementById('questao-enunciado-imagem');
  const alternativasListaEl = document.getElementById('alternativas-lista');
  const btnAnterior = document.getElementById('btn-anterior');
  const btnProxima = document.getElementById('btn-proxima');
  const btnFinalizar = document.getElementById('btn-finalizar');
  const btnFinalizarLabel = document.getElementById('btn-finalizar-label');
  const respondidasResumoEl = document.getElementById('respondidas-resumo');
  const questoesNavEl = document.getElementById('questoes-nav');

  // Resultado
  const modoResultado = document.getElementById('modo-resultado');
  const resultadoCategoriaEl = document.getElementById('resultado-categoria');
  const resultadoStatusBadge = document.getElementById('resultado-status-badge');
  const resultadoTituloEl = document.getElementById('resultado-titulo');
  const resultadoSubtituloEl = document.getElementById('resultado-subtitulo');
  const resultadoPercentualEl = document.getElementById('resultado-percentual');
  const resultadoAcertosEl = document.getElementById('resultado-acertos');
  const btnResultadoFlashcards = document.getElementById('btn-resultado-flashcards');
  const gabaritoSecaoEl = document.getElementById('gabarito-secao');
  const gabaritoDetalhesEl = document.getElementById('gabarito-detalhes');
  const gabaritoFiltroStatus = document.getElementById('gabarito-filtro-status');
  const gabaritoPaginationTop = document.getElementById('gabarito-pagination-top');
  const gabaritoPaginationBottom = document.getElementById('gabarito-pagination-bottom');

  // Lightbox Modal
  const lightboxEl = document.getElementById('image-lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  const lightboxCloseBtn = document.getElementById('lightbox-close');

  let simuladoId = null;
  let simuladoAtual = null;
  let questoes = [];
  let respostas = {};
  let currentIndex = 0;
  let remainingSeconds = 0;
  let timerInterval = null;
  let revisaoCompleta = [];
  let gabaritoStatusFilter = 'all';

  const gabaritoPagination = createMirroredPagination({
    topContainer: gabaritoPaginationTop,
    bottomContainer: gabaritoPaginationBottom,
    scrollTarget: gabaritoSecaoEl,
    pageSizes: [5, 10, 20],
    defaultPageSize: 5,
    itemLabel: ['questão', 'questões'],
    onChange: () => renderGabaritoPage(),
  });
  let isFinalizing = false;
  let isExamActive = false;

  const handleBeforeUnload = (event) => {
    if (!isExamActive) return;
    event.preventDefault();
    event.returnValue = '';
  };

  function enableExamNavigationGuard() {
    isExamActive = true;
    window.addEventListener('beforeunload', handleBeforeUnload);
    setBeforeNavigateGuard(() => {
      if (!isExamActive) return true;
      return confirmAction({
        title: 'Sair do simulado em andamento?',
        message:
          'Suas marcações estão salvas neste navegador e o cronômetro continuará correndo, podendo ser retomado pelo Dashboard.',
        confirmText: 'Sair da Prova',
        cancelText: 'Continuar Prova',
        variant: 'warning',
      });
    });
  }

  function disableExamNavigationGuard() {
    isExamActive = false;
    window.removeEventListener('beforeunload', handleBeforeUnload);
    setBeforeNavigateGuard(null);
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

  lightboxCloseBtn?.addEventListener('click', closeLightbox);
  lightboxEl?.addEventListener('click', (event) => {
    if (event.target === lightboxEl) {
      closeLightbox();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && lightboxEl && !lightboxEl.classList.contains('hidden')) {
      closeLightbox();
    }
  });

  function createSafeZoomableImage(url, altText, maxHeightClass = 'max-h-72') {
    if (!isSafeUploadUrl(url)) return null;

    const wrapper = document.createElement('div');
    wrapper.className = 'relative inline-block max-w-full group mt-3';

    const img = document.createElement('img');
    img.src = url;
    img.alt = altText;
    img.loading = 'lazy';
    img.className = `${maxHeightClass} w-auto max-w-full rounded-xl border border-carbon/12 bg-white p-1 shadow-xs object-contain cursor-zoom-in transition-transform duration-200 group-hover:scale-[1.01]`;

    const zoomBadge = document.createElement('span');
    zoomBadge.className =
      'pointer-events-none absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-carbon/80 text-white text-[11px] font-poppins font-medium inline-flex items-center gap-1 opacity-85 group-hover:opacity-100 transition-opacity';
    zoomBadge.append(createIcon('zoom-in', 'w-3.5 h-3.5'), document.createTextNode('Ampliar'));

    img.addEventListener('click', (event) => {
      event.stopPropagation();
      openLightbox(url, altText);
    });

    wrapper.append(img, zoomBadge);
    return wrapper;
  }

  function storageKey() {
    return `aero_simulado_respostas_${simuladoId}`;
  }

  function loadLocalRespostas() {
    try {
      const raw = sessionStorage.getItem(storageKey());
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveLocalRespostas() {
    try {
      sessionStorage.setItem(storageKey(), JSON.stringify(respostas));
    } catch {
      // Ignora erro de quota do sessionStorage
    }
  }

  function clearLocalRespostas() {
    try {
      sessionStorage.removeItem(storageKey());
    } catch {
      // Ignora erro
    }
  }

  function showFatalError(message) {
    loadingEl?.classList.add('hidden');
    mainEl?.classList.add('hidden');
    if (erroMsgEl) erroMsgEl.textContent = message;
    erroEl?.classList.remove('hidden');
  }

  function showAviso(message, type = 'warning') {
    renderFeedbackBanner(avisoEl, message, type);
  }

  function formatMMSS(totalSeconds) {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const min = String(Math.floor(safe / 60)).padStart(2, '0');
    const sec = String(safe % 60).padStart(2, '0');
    return `${min}:${sec}`;
  }

  function formatPercent(val) {
    const num = Number(val || 0);
    return `${Number.isInteger(num) ? num : num.toFixed(1).replace('.', ',')}%`;
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function updateTimerUI() {
    if (!timerDisplay || !timerBox) return;
    timerDisplay.textContent = formatMMSS(remainingSeconds);
    timerBox.classList.toggle('timer-low-warning', remainingSeconds <= 300);
  }

  function startCountdown(seconds) {
    stopTimer();
    remainingSeconds = Math.max(0, Number(seconds || 0));
    timerBox?.classList.remove('hidden');
    timerBox?.classList.add('flex');
    updateTimerUI();

    if (remainingSeconds <= 0) {
      finalizarSimulado(true);
      return;
    }

    timerInterval = setInterval(() => {
      remainingSeconds -= 1;
      updateTimerUI();

      if (remainingSeconds <= 0) {
        stopTimer();
        finalizarSimulado(true);
      }
    }, 1000);
  }

  function updateProgress() {
    const total = questoes.length;
    const answered = questoes.filter((q) => Boolean(respostas[q.id])).length;
    const pct = total ? Math.round((answered / total) * 100) : 0;

    if (progressBadge) {
      progressBadge.textContent = `Questão ${currentIndex + 1} de ${total}`;
      progressBadge.classList.remove('hidden');
    }
    if (progressBarEl) progressBarEl.style.width = `${pct}%`;
    if (progressPercentEl) progressPercentEl.textContent = `${pct}%`;
    if (respondidasResumoEl) {
      respondidasResumoEl.textContent = `${answered} de ${total} respondidas (${pct}%)`;
    }
  }

  function renderNavPills() {
    if (!questoesNavEl) return;
    questoesNavEl.replaceChildren();

    questoes.forEach((q, idx) => {
      const isCurrent = idx === currentIndex;
      const isAnswered = Boolean(respostas[q.id]);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(idx + 1);
      btn.setAttribute('aria-label', `Ir para questão ${idx + 1}`);

      if (isCurrent) {
        btn.className =
          'w-10 h-10 rounded-xl font-poppins font-bold text-sm bg-primary text-[var(--text-on-primary)] shadow-sm ring-2 ring-primary/25 transition-all';
      } else if (isAnswered) {
        btn.className =
          'w-10 h-10 rounded-xl font-poppins font-semibold text-sm bg-primary/12 text-primary border border-primary/30 hover:bg-primary/20 transition-all';
      } else {
        btn.className =
          'w-10 h-10 rounded-xl font-poppins font-medium text-sm surface-card text-carbon/70 hover:border-primary/45 hover:text-primary transition-all';
      }

      btn.addEventListener('click', () => {
        currentIndex = idx;
        renderCurrentQuestion();
      });

      questoesNavEl.appendChild(btn);
    });
  }

  function renderCurrentQuestion() {
    const q = questoes[currentIndex];
    if (!q) return;

    if (enunciadoEl) {
      enunciadoEl.textContent = `${currentIndex + 1}. ${q.enunciado}`;
    }

    if (enunciadoImagemEl) {
      enunciadoImagemEl.replaceChildren();
      const imgNode = createSafeZoomableImage(
        q.enunciado_imagem_url,
        `Imagem da questão ${currentIndex + 1}`,
        'max-h-80'
      );
      if (imgNode) {
        enunciadoImagemEl.appendChild(imgNode);
        enunciadoImagemEl.classList.remove('hidden');
      } else {
        enunciadoImagemEl.classList.add('hidden');
      }
    }

    if (alternativasListaEl) {
      alternativasListaEl.replaceChildren();

      const alts = [
        ['A', q.alternativa_a, q.alternativa_a_imagem_url],
        ['B', q.alternativa_b, q.alternativa_b_imagem_url],
        ['C', q.alternativa_c, q.alternativa_c_imagem_url],
        ['D', q.alternativa_d, q.alternativa_d_imagem_url],
      ];
      const selecionada = respostas[q.id] || null;

      alts.forEach(([letra, texto, imgUrl]) => {
        const isSelected = selecionada === letra;

        const optionCard = document.createElement('div');
        optionCard.setAttribute('role', 'radio');
        optionCard.setAttribute('aria-checked', String(isSelected));
        optionCard.tabIndex = 0;
        optionCard.className = isSelected
          ? 'option-card option-card-selected'
          : 'option-card';

        const letterBadge = document.createElement('span');
        letterBadge.className = isSelected
          ? 'w-8 h-8 rounded-xl bg-primary text-[var(--text-on-primary)] font-poppins font-bold text-sm flex items-center justify-center shrink-0 mt-0.5 shadow-xs'
          : 'w-8 h-8 rounded-xl bg-theme-muted border border-theme text-carbon/75 font-poppins font-bold text-sm flex items-center justify-center shrink-0 mt-0.5';
        letterBadge.textContent = letra;

        const contentWrap = document.createElement('div');
        contentWrap.className = 'flex-1 min-w-0 pt-1';

        const span = document.createElement('span');
        span.className = isSelected
          ? 'text-sm sm:text-base font-medium text-carbon leading-relaxed block'
          : 'text-sm sm:text-base text-carbon/90 leading-relaxed block';
        span.textContent = texto;
        contentWrap.appendChild(span);

        const altImg = createSafeZoomableImage(
          imgUrl,
          `Imagem da alternativa ${letra} (Questão ${currentIndex + 1})`,
          'max-h-44'
        );
        if (altImg) contentWrap.appendChild(altImg);

        optionCard.append(letterBadge, contentWrap);

        if (isSelected) {
          const checkWrap = document.createElement('span');
          checkWrap.className = 'text-primary shrink-0 mt-1.5';
          checkWrap.appendChild(createIcon('check-circle', 'w-5 h-5'));
          optionCard.appendChild(checkWrap);
        }

        const selectOption = () => {
          respostas[q.id] = letra;
          saveLocalRespostas();
          renderCurrentQuestion();
        };

        optionCard.addEventListener('click', selectOption);
        optionCard.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            selectOption();
          }
        });

        alternativasListaEl.appendChild(optionCard);
      });
    }

    if (btnAnterior) btnAnterior.disabled = currentIndex === 0;
    if (btnProxima) btnProxima.disabled = currentIndex >= questoes.length - 1;

    updateProgress();
    renderNavPills();
  }

  function renderResultado(simulado, revisao) {
    stopTimer();
    disableExamNavigationGuard();
    clearLocalRespostas();
    setBottomNavVisible(true);

    modoExecucao?.classList.add('hidden');
    examHudBar?.classList.add('hidden');
    modoResultado?.classList.remove('hidden');

    const aprovado = Boolean(simulado.aprovado);
    const acertos = simulado.acertos ?? 0;
    const total = simulado.total_questoes ?? revisao.length;

    if (resultadoCategoriaEl) {
      resultadoCategoriaEl.textContent = `${simulado.categoria_licenca} • ${simulado.categoria_materia}`;
    }

    if (resultadoStatusBadge) {
      resultadoStatusBadge.className = aprovado ? 'badge badge-success' : 'badge badge-danger';
      resultadoStatusBadge.replaceChildren(
        createIcon(aprovado ? 'check-circle' : 'x-circle', 'w-3.5 h-3.5'),
        document.createTextNode(aprovado ? 'Aprovado (>= 70%)' : 'Reprovado (< 70%)')
      );
    }

    if (resultadoTituloEl) {
      resultadoTituloEl.textContent = aprovado
        ? 'Aprovado no simulado.'
        : 'Abaixo dos 70%.';
    }

    if (resultadoSubtituloEl) {
      if (aprovado && acertos >= total && total > 0) {
        resultadoSubtituloEl.textContent =
          'Prova gabaritada acima dos 70% exigidos pela banca.';
      } else if (aprovado) {
        resultadoSubtituloEl.textContent =
          'Você atingiu os 70% exigidos pela banca. Revise os erros restantes no gabarito ou treine nos Decks.';
      } else {
        resultadoSubtituloEl.textContent =
          'Revise o gabarito comentado abaixo e treine seus erros nos Decks antes da próxima tentativa.';
      }
    }

    if (btnResultadoFlashcards) {
      btnResultadoFlashcards.href = simulado.categoria_id
        ? `./estudos.html?categoria_id=${encodeURIComponent(simulado.categoria_id)}`
        : './estudos.html';
    }

    if (resultadoPercentualEl) {
      resultadoPercentualEl.textContent = formatPercent(simulado.nota_percentual);
      resultadoPercentualEl.className = `font-poppins font-extrabold text-3xl sm:text-4xl leading-none tabular-nums ${
        aprovado ? 'study-stat-dominei' : 'text-accent'
      }`;
    }

    if (resultadoAcertosEl) {
      resultadoAcertosEl.textContent = `${acertos} de ${total} acertos`;
    }

    revisaoCompleta = (revisao || []).map((item, idx) => ({
      ...item,
      originalNumber: idx + 1,
    }));
    gabaritoPagination.reset();
    gabaritoStatusFilter = 'all';
    if (gabaritoFiltroStatus) gabaritoFiltroStatus.value = 'all';
    renderGabaritoPage();
  }

  function renderGabaritoPage() {
    if (!gabaritoDetalhesEl) return;
    gabaritoDetalhesEl.replaceChildren();

    const filtradas = revisaoCompleta.filter((item) => {
      if (gabaritoStatusFilter === 'wrong') return !item.correta;
      if (gabaritoStatusFilter === 'correct') return Boolean(item.correta);
      return true;
    });

    const totalFiltradas = filtradas.length;
    if (totalFiltradas === 0) {
      gabaritoPagination.update({ page: 1, total: 0 });
      const emptyBox = document.createElement('div');
      emptyBox.className =
        'rounded-2xl bg-cloud/80 border border-dashed border-carbon/15 p-8 text-center space-y-2';

      const emptyTitle = document.createElement('p');
      emptyTitle.className = 'font-poppins font-semibold text-sm sm:text-base text-carbon';
      emptyTitle.textContent = 'Nada encontrado para este filtro.';

      const emptySub = document.createElement('p');
      emptySub.className = 'text-xs sm:text-sm text-carbon/60';
      emptySub.textContent = 'Troque o filtro acima para ver as outras questões.';

      emptyBox.append(emptyTitle, emptySub);
      gabaritoDetalhesEl.appendChild(emptyBox);
      return;
    }

    const { page, pageSize } = gabaritoPagination.getState();
    const totalPages = Math.max(1, Math.ceil(totalFiltradas / pageSize));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const startIdx = (safePage - 1) * pageSize;
    const endIdx = Math.min(startIdx + pageSize, totalFiltradas);
    const pageItems = filtradas.slice(startIdx, endIdx);

    gabaritoPagination.update({
      page: safePage,
      pageSize,
      total: totalFiltradas,
      totalPages,
    });

    pageItems.forEach((item) => {
      const qNum = item.originalNumber;
      const emBranco = !item.alternativa_marcada;
      const card = document.createElement('article');
      card.className = item.correta
        ? 'surface-card questao-option-correct p-4 sm:p-6 space-y-4 min-w-0'
        : emBranco
          ? 'surface-card bg-theme-muted p-4 sm:p-6 space-y-4 min-w-0'
          : 'surface-card questao-option-wrong p-4 sm:p-6 space-y-4 min-w-0';

      const top = document.createElement('div');
      top.className = 'flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-carbon/8';

      const numLabel = document.createElement('span');
      numLabel.className = 'font-poppins font-bold text-sm text-carbon';
      numLabel.textContent = `Questão ${qNum}`;

      const badges = document.createElement('div');
      badges.className = 'flex flex-wrap items-center gap-2';

      const statusPill = document.createElement('span');
      if (item.correta) {
        statusPill.className = 'badge badge-success';
        statusPill.append(createIcon('check-circle', 'w-3.5 h-3.5'), document.createTextNode('Acertou'));
      } else if (emBranco) {
        statusPill.className = 'badge badge-neutral';
        statusPill.append(
          createIcon('alert-triangle', 'w-3.5 h-3.5'),
          document.createTextNode('Em branco')
        );
      } else {
        statusPill.className = 'badge badge-danger';
        statusPill.append(
          createIcon('x-circle', 'w-3.5 h-3.5'),
          document.createTextNode(`Sua resposta: ${item.alternativa_marcada}`)
        );
      }

      const gabPill = document.createElement('span');
      gabPill.className = 'badge badge-primary';
      gabPill.textContent = `Gabarito: ${item.gabarito}`;

      badges.append(statusPill, gabPill);
      top.append(numLabel, badges);

      const enunWrap = document.createElement('div');
      const enun = document.createElement('h3');
      enun.className = 'font-inter font-semibold text-base text-carbon leading-relaxed';
      enun.textContent = item.enunciado;
      enunWrap.appendChild(enun);

      const enunImg = createSafeZoomableImage(
        item.enunciado_imagem_url,
        `Imagem da questão ${qNum}`,
        'max-h-72'
      );
      if (enunImg) enunWrap.appendChild(enunImg);

      const altsWrap = document.createElement('div');
      altsWrap.className = 'grid grid-cols-1 md:grid-cols-2 gap-2.5 text-sm';

      const alts = [
        ['A', item.alternativa_a, item.alternativa_a_imagem_url],
        ['B', item.alternativa_b, item.alternativa_b_imagem_url],
        ['C', item.alternativa_c, item.alternativa_c_imagem_url],
        ['D', item.alternativa_d, item.alternativa_d_imagem_url],
      ];

      alts.forEach(([letra, texto, imgUrl]) => {
        const isGabarito = item.gabarito === letra;
        const isMarcada = item.alternativa_marcada === letra;

        const row = document.createElement('div');
        if (isGabarito) {
          row.className =
            'p-3.5 rounded-xl border-2 questao-option-correct text-theme-primary font-medium';
        } else if (isMarcada && !isGabarito) {
          row.className =
            'p-3.5 rounded-xl border-2 questao-option-wrong text-theme-primary font-medium';
        } else {
          row.className = 'p-3.5 rounded-xl border questao-option text-theme-muted';
        }

        const textLine = document.createElement('div');
        textLine.className = 'flex items-start gap-2.5';

        const letterChip = document.createElement('span');
        letterChip.className = isGabarito
          ? 'w-6 h-6 rounded-lg bg-emerald-600 text-white font-poppins font-bold text-xs flex items-center justify-center shrink-0 mt-0.5'
          : isMarcada
            ? 'w-6 h-6 rounded-lg bg-red-600 text-white font-poppins font-bold text-xs flex items-center justify-center shrink-0 mt-0.5'
            : 'w-6 h-6 rounded-lg bg-theme-muted text-theme-muted font-poppins font-bold text-xs flex items-center justify-center shrink-0 mt-0.5';
        letterChip.textContent = letra;

        const textNodeWrap = document.createElement('span');
        textNodeWrap.className = 'flex-1 leading-relaxed';
        textNodeWrap.textContent = texto;

        textLine.append(letterChip, textNodeWrap);
        row.appendChild(textLine);

        const altImg = createSafeZoomableImage(
          imgUrl,
          `Imagem da alternativa ${letra} (Questão ${qNum})`,
          'max-h-40'
        );
        if (altImg) row.appendChild(altImg);

        altsWrap.appendChild(row);
      });

      const comentarioBox = document.createElement('div');
      comentarioBox.className =
        'p-4 gabarito-comentario-box text-xs sm:text-sm leading-relaxed space-y-2 min-w-0 break-words';

      const comHeader = document.createElement('div');
      comHeader.className =
        'inline-flex items-center gap-1.5 font-poppins font-bold text-xs uppercase tracking-wide text-primary';
      comHeader.append(
        createIcon('book-open', 'w-4 h-4'),
        document.createTextNode('Comentário')
      );

      const comBody = document.createElement('p');
      comBody.className = 'text-theme-primary leading-relaxed break-words';
      comBody.textContent = item.comentario;

      comentarioBox.append(comHeader, comBody);

      const comImg = createSafeZoomableImage(
        item.comentario_imagem_url,
        `Imagem do comentário técnico (Questão ${qNum})`,
        'max-h-72'
      );
      if (comImg) comentarioBox.appendChild(comImg);

      if (item.referencia) {
        const refEl = document.createElement('p');
        refEl.className = 'text-[11px] font-medium text-theme-muted pt-1 border-t border-theme';
        refEl.textContent = `Referência: ${item.referencia}`;
        comentarioBox.appendChild(refEl);
      }

      card.append(top, enunWrap, altsWrap, comentarioBox);
      gabaritoDetalhesEl.appendChild(card);
    });
  }

  async function finalizarSimulado(autoExpired = false) {
    if (isFinalizing) return;

    if (!autoExpired) {
      const emBranco = questoes.filter((q) => !respostas[q.id]).length;
      const msg =
        emBranco > 0
          ? `Você ainda tem ${emBranco} ${
              emBranco === 1 ? 'questão em branco' : 'questões em branco'
            } (elas contam como incorretas). Deseja encerrar e corrigir agora?`
          : 'Todas as questões foram respondidas. Deseja encerrar e corrigir agora?';

      const confirmed = await confirmAction({
        title: emBranco > 0 ? 'Corrigir com questões em branco?' : 'Corrigir prova?',
        message: msg,
        confirmText: 'Corrigir prova',
        cancelText: 'Voltar',
        variant: emBranco > 0 ? 'warning' : 'primary',
      });

      if (!confirmed) {
        return;
      }
    } else {
      showAviso(
        'Tempo encerrado. A prova foi enviada para correção.',
        'warning'
      );
      showToast('Tempo encerrado. Corrigindo prova...', 'warning');
    }

    isFinalizing = true;
    stopTimer();
    if (btnFinalizar) btnFinalizar.disabled = true;
    if (btnFinalizarLabel) btnFinalizarLabel.textContent = 'Corrigindo...';

    try {
      const data = await apiRequest(`/simulados/${encodeURIComponent(simuladoId)}/finalizar`, {
        method: 'POST',
        body: JSON.stringify({ respostas }),
      });

      simuladoAtual = data.simulado;
      renderResultado(data.simulado, data.revisao || []);
      showToast('Prova corrigida.', 'success');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      isFinalizing = false;
      if (btnFinalizar) btnFinalizar.disabled = false;
      if (btnFinalizarLabel) btnFinalizarLabel.textContent = 'Corrigir prova';
      showAviso(err.message || 'Não foi possível finalizar o simulado. Tente novamente.', 'error');
    }
  }

  btnAnterior?.addEventListener('click', () => {
    if (currentIndex > 0) {
      currentIndex -= 1;
      renderCurrentQuestion();
    }
  });

  btnProxima?.addEventListener('click', () => {
    if (currentIndex < questoes.length - 1) {
      currentIndex += 1;
      renderCurrentQuestion();
    }
  });

  gabaritoFiltroStatus?.addEventListener('change', () => {
    gabaritoStatusFilter = gabaritoFiltroStatus.value || 'all';
    gabaritoPagination.reset();
    renderGabaritoPage();
  });

  btnFinalizar?.addEventListener('click', () => finalizarSimulado(false));

  async function initSimulado() {
    const params = new URLSearchParams(window.location.search);
    simuladoId = params.get('id')?.trim() || '';
    if (!simuladoId) {
      window.location.href = './dashboard.html';
      return;
    }

    try {
      const me = await apiRequest('/auth/me', { method: 'GET' });
      if (!me?.usuario) {
        window.location.href = './login.html';
        return;
      }

      initNavbar(me.usuario);

      const data = await apiRequest(`/simulados/${encodeURIComponent(simuladoId)}`, {
        method: 'GET',
      });

      simuladoAtual = data?.simulado;
      if (!simuladoAtual) {
        showFatalError('Simulado não encontrado.');
        return;
      }

      loadingEl?.classList.add('hidden');
      mainEl?.classList.remove('hidden');

      if (simuladoAtual.status === 'FINALIZADO') {
        renderResultado(simuladoAtual, data.revisao || []);
        return;
      }

      questoes = data.questoes || [];
      if (!questoes.length) {
        showFatalError('Este simulado não possui questões vinculadas.');
        return;
      }

      respostas = loadLocalRespostas();
      questoes.forEach((q) => {
        if (q.alternativa_marcada && !respostas[q.id]) {
          respostas[q.id] = q.alternativa_marcada;
        }
      });

      if (simuladoBancaEl) {
        simuladoBancaEl.textContent = `${simuladoAtual.categoria_licenca} • ${simuladoAtual.categoria_materia}`;
      }

      if (data.aviso) {
        showAviso(data.aviso, 'info');
      }

      modoExecucao?.classList.remove('hidden');
      examHudBar?.classList.remove('hidden');
      enableExamNavigationGuard();
      currentIndex = 0;
      renderCurrentQuestion();

      const segundosRestantes =
        simuladoAtual.tempo_restante_segundos ?? simuladoAtual.tempo_limite_minutos * 60;
      startCountdown(segundosRestantes);
    } catch (err) {
      showFatalError(err.message || 'Erro ao carregar o simulado.');
    }
  }

  initSimulado();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapSimulado);
} else {
  bootstrapSimulado();
}
