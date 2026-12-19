// tour.js — Modal de Novidades (2026-12-v2) e Spotlight Contextual de 2 passos (estudos_v1)
// Autocontido (zero CDN, zero dependências externas, compatível com <script defer>)

(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var NOVIDADE_VERSION = '2026-12-v2';
  var TOUR_ESTUDOS_SLUG = 'estudos_v1';
  var STORAGE_PREFIX = 'aa_onboarding_';
  var VIEWPORT_MARGIN = 12;

  var ICON_SHAPES = {
    sparkles: [
      ['path', { d: 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z' }],
      ['path', { d: 'M20 3v4' }],
      ['path', { d: 'M22 5h-4' }],
    ],
    bookOpen: [
      ['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }],
      ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }],
    ],
    palette: [
      ['circle', { cx: '13.5', cy: '6.5', r: '.5', fill: 'currentColor' }],
      ['circle', { cx: '17.5', cy: '10.5', r: '.5', fill: 'currentColor' }],
      ['circle', { cx: '8.5', cy: '7.5', r: '.5', fill: 'currentColor' }],
      ['circle', { cx: '6.5', cy: '12.5', r: '.5', fill: 'currentColor' }],
      ['path', { d: 'M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z' }],
    ],
    x: [
      ['path', { d: 'M18 6 6 18' }],
      ['path', { d: 'm6 6 12 12' }],
    ],
    arrowRight: [
      ['path', { d: 'M5 12h14' }],
      ['path', { d: 'm12 5 7 7-7 7' }],
    ],
  };

  var currentUser = null;
  var pageReady = false;
  var orchestratedForUser = null;
  var activeCleanup = null;

  function prefersReducedMotion() {
    try {
      return Boolean(
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (_e) {
      return false;
    }
  }

  function detectPageKind() {
    var path = (window.location.pathname || '').toLowerCase();
    if (path.endsWith('/simulado.html')) return 'simulado';
    if (path.endsWith('/dashboard.html')) return 'dashboard';
    if (path.endsWith('/estudos.html')) return 'estudos';
    if (path.endsWith('/admin.html')) return 'admin';
    return 'other';
  }

  function createSvgIcon(name, className) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', className ? 'aa-icon ' + className : 'aa-icon w-5 h-5');

    var shapes = ICON_SHAPES[name] || ICON_SHAPES.sparkles;
    for (var i = 0; i < shapes.length; i += 1) {
      var tag = shapes[i][0];
      var attrs = shapes[i][1];
      var node = document.createElementNS(SVG_NS, tag);
      var keys = Object.keys(attrs);
      for (var k = 0; k < keys.length; k += 1) {
        node.setAttribute(keys[k], attrs[keys[k]]);
      }
      svg.appendChild(node);
    }
    return svg;
  }

  function storageKeyForUser(userId) {
    return STORAGE_PREFIX + String(userId || '').trim();
  }

  function sanitizeToursList(list) {
    if (!Array.isArray(list)) return [];
    var seen = {};
    var out = [];
    for (var i = 0; i < list.length && out.length < 20; i += 1) {
      var slug = String(list[i] || '').trim();
      if (/^[a-zA-Z0-9_]{1,48}$/.test(slug) && !seen[slug]) {
        seen[slug] = true;
        out.push(slug);
      }
    }
    return out;
  }

  function readLocalState(userId) {
    if (!userId) return { novidade_vista: '', tours_vistos: [] };
    try {
      var raw = localStorage.getItem(storageKeyForUser(userId));
      if (!raw) return { novidade_vista: '', tours_vistos: [] };
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return { novidade_vista: '', tours_vistos: [] };
      }
      var nv = typeof parsed.novidade_vista === 'string' ? parsed.novidade_vista.trim() : '';
      return {
        novidade_vista: nv.length <= 32 ? nv : '',
        tours_vistos: sanitizeToursList(parsed.tours_vistos),
      };
    } catch (_e) {
      return { novidade_vista: '', tours_vistos: [] };
    }
  }

  function writeLocalState(userId, state) {
    if (!userId) return;
    try {
      localStorage.setItem(
        storageKeyForUser(userId),
        JSON.stringify({
          novidade_vista: state.novidade_vista || '',
          tours_vistos: sanitizeToursList(state.tours_vistos),
        })
      );
    } catch (_e) {
      // Ignora restrição de quota/storage privado
    }
  }

  function mergeOnboardingState(user) {
    var userId = user && user.id ? String(user.id) : '';
    var local = readLocalState(userId);
    var remote = (user && user.onboarding_estado) || {};
    var remoteNV = typeof remote.novidade_vista === 'string' ? remote.novidade_vista.trim() : '';
    var remoteTours = sanitizeToursList(remote.tours_vistos);

    var mergedNV = remoteNV || local.novidade_vista || '';
    if (local.novidade_vista === NOVIDADE_VERSION || remoteNV === NOVIDADE_VERSION) {
      mergedNV = NOVIDADE_VERSION;
    }

    var mergedTours = sanitizeToursList(remoteTours.concat(local.tours_vistos));
    var merged = {
      novidade_vista: mergedNV,
      tours_vistos: mergedTours,
    };

    writeLocalState(userId, merged);
    return merged;
  }

  function persistOnboardingPatch(userId, statePatch) {
    var current = readLocalState(userId);
    var nextNV =
      typeof statePatch.novidade_vista === 'string'
        ? statePatch.novidade_vista
        : current.novidade_vista;
    var nextTours = sanitizeToursList(
      (current.tours_vistos || []).concat(statePatch.tours_vistos || [])
    );

    var nextState = {
      novidade_vista: nextNV,
      tours_vistos: nextTours,
    };

    writeLocalState(userId, nextState);

    var apiPayload = {
      onboarding_estado: {},
    };
    if (typeof statePatch.novidade_vista === 'string') {
      apiPayload.onboarding_estado.novidade_vista = nextNV;
    }
    if (Array.isArray(statePatch.tours_vistos)) {
      apiPayload.onboarding_estado.tours_vistos = nextTours;
    }

    fetch('/api/me/preferencias', {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(apiPayload),
    }).catch(function () {
      // Fallback local já salvo em aa_onboarding_${userId}
    });

    return nextState;
  }

  function isElementVisible(el) {
    if (!el || el.classList.contains('hidden')) return false;
    var style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    var rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function hasBlockingOverlayOpen() {
    if (document.getElementById('theme-selector-modal')) return true;
    if (document.getElementById('aero-confirm-title')) return true;
    var altSenha = document.getElementById('alterar-senha-modal');
    if (altSenha && !altSenha.classList.contains('hidden')) return true;
    var lightbox = document.getElementById('image-lightbox');
    if (lightbox && !lightbox.classList.contains('hidden')) return true;
    return false;
  }

  function isEstudosInActiveSession() {
    var sessao = document.getElementById('estudos-sessao');
    var resumo = document.getElementById('estudos-resumo-final');
    if (sessao && !sessao.classList.contains('hidden')) return true;
    if (resumo && !resumo.classList.contains('hidden')) return true;
    return false;
  }

  function openNovidadesModal(userId, onAfterClose) {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
    }

    var reducedMotion = prefersReducedMotion();
    var previouslyFocused = document.activeElement;

    var backdrop = document.createElement('div');
    backdrop.id = 'aa-novidades-modal';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'aa-novidades-title');
    backdrop.className = reducedMotion
      ? 'aa-novidades-backdrop aa-no-motion'
      : 'aa-novidades-backdrop modal-backdrop-anim';

    var panel = document.createElement('div');
    panel.className = reducedMotion
      ? 'aa-novidades-panel space-y-5'
      : 'aa-novidades-panel space-y-5 modal-panel-anim';

    var header = document.createElement('div');
    header.className = 'flex items-start justify-between gap-3';

    var titleGroup = document.createElement('div');
    titleGroup.className = 'space-y-1.5';

    var badge = document.createElement('span');
    badge.className = 'aero-badge';
    badge.dataset.variant = 'active';
    badge.append(
      createSvgIcon('sparkles', 'w-3.5 h-3.5'),
      document.createTextNode('Novidades na plataforma')
    );

    var title = document.createElement('h2');
    title.id = 'aa-novidades-title';
    title.className = 'font-poppins font-bold text-xl sm:text-2xl text-theme-primary';
    title.textContent = 'Revisão ativa dos erros e novos temas';

    var subtitle = document.createElement('p');
    subtitle.className = 'text-xs sm:text-sm text-theme-muted leading-relaxed';
    subtitle.textContent =
      'Dois recursos novos para acelerar sua preparação entre os simulados da banca.';

    titleGroup.append(badge, title, subtitle);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Fechar novidades');
    closeBtn.className = 'aero-icon-btn';
    closeBtn.appendChild(createSvgIcon('x', 'w-5 h-5'));

    header.append(titleGroup, closeBtn);

    var cardsList = document.createElement('div');
    cardsList.className = 'space-y-3';

    // Item 1: Decks Active Recall
    var cardStudy = document.createElement('div');
    cardStudy.className = 'aa-novidades-card';

    var iconStudy = document.createElement('div');
    iconStudy.className = 'aa-novidades-icon-primary';
    iconStudy.appendChild(createSvgIcon('bookOpen', 'w-5 h-5'));

    var bodyStudy = document.createElement('div');
    bodyStudy.className = 'space-y-1 min-w-0';

    var hStudy = document.createElement('h3');
    hStudy.className = 'font-poppins font-semibold text-sm sm:text-base text-theme-primary';
    hStudy.textContent = 'Decks de revisão (Active Recall)';

    var pStudy = document.createElement('p');
    pStudy.className = 'text-xs sm:text-sm text-theme-muted leading-relaxed';
    pStudy.textContent =
      'Monte Decks com as questões que você errou nos simulados, salve até 2 favoritos e revise rápido no celular ou no PC.';

    bodyStudy.append(hStudy, pStudy);
    cardStudy.append(iconStudy, bodyStudy);

    // Item 2: 5 Temas Visuais
    var cardTheme = document.createElement('div');
    cardTheme.className = 'aa-novidades-card';

    var iconTheme = document.createElement('div');
    iconTheme.className = 'aa-novidades-icon-accent';
    iconTheme.appendChild(createSvgIcon('palette', 'w-5 h-5'));

    var bodyTheme = document.createElement('div');
    bodyTheme.className = 'space-y-1 min-w-0';

    var hTheme = document.createElement('h3');
    hTheme.className = 'font-poppins font-semibold text-sm sm:text-base text-theme-primary';
    hTheme.textContent = '5 Temas Visuais sincronizados';

    var pTheme = document.createElement('p');
    pTheme.className = 'text-xs sm:text-sm text-theme-muted leading-relaxed';
    pTheme.textContent =
      'Alterne no botão Aparência entre Padrão ANAC, Cabine Noturna, Radar Esmeralda, Patrouille e Esquadrilha da Fumaça.';

    bodyTheme.append(hTheme, pTheme);
    cardTheme.append(iconTheme, bodyTheme);

    cardsList.append(cardStudy, cardTheme);

    var footer = document.createElement('div');
    footer.className =
      'pt-3 border-t border-theme flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5';

    var dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'aero-btn order-3 sm:order-1';
    dismissBtn.dataset.variant = 'ghost';
    dismissBtn.dataset.size = 'sm';
    dismissBtn.textContent = 'Agora não';

    var rightActions = document.createElement('div');
    rightActions.className =
      'flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 order-1 sm:order-2';

    var chooseThemeBtn = document.createElement('button');
    chooseThemeBtn.type = 'button';
    chooseThemeBtn.className = 'aero-btn';
    chooseThemeBtn.dataset.variant = 'secondary';
    chooseThemeBtn.dataset.size = 'sm';
    chooseThemeBtn.append(
      createSvgIcon('palette', 'w-4 h-4 text-primary'),
      document.createTextNode('Escolher tema')
    );

    var exploreStudyBtn = document.createElement('button');
    exploreStudyBtn.type = 'button';
    exploreStudyBtn.className = 'aero-btn !px-4';
    exploreStudyBtn.dataset.variant = 'accent';
    exploreStudyBtn.dataset.size = 'sm';
    exploreStudyBtn.append(
      document.createTextNode('Explorar Decks'),
      createSvgIcon('arrowRight', 'w-4 h-4')
    );

    rightActions.append(chooseThemeBtn, exploreStudyBtn);
    footer.append(dismissBtn, rightActions);

    panel.append(header, cardsList, footer);
    backdrop.appendChild(panel);

    var closed = false;
    function finishModal(actionType) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
      if (activeCleanup === cleanupOnly) {
        activeCleanup = null;
      }

      persistOnboardingPatch(userId, { novidade_vista: NOVIDADE_VERSION });

      if (actionType === 'explore') {
        if (detectPageKind() !== 'estudos') {
          window.location.href = './estudos.html';
          return;
        }
        if (typeof onAfterClose === 'function') {
          onAfterClose();
        }
        return;
      }

      if (actionType === 'theme') {
        if (typeof onAfterClose === 'function') {
          var onThemeClosed = function () {
            window.removeEventListener('aa:theme-modal-closed', onThemeClosed);
            onAfterClose();
          };
          window.addEventListener('aa:theme-modal-closed', onThemeClosed);
        }
        window.dispatchEvent(new CustomEvent('aa:open-theme-modal'));
        return;
      }

      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        try {
          previouslyFocused.focus();
        } catch (_e) {
          // Ignora foco removido
        }
      }
      if (typeof onAfterClose === 'function') {
        onAfterClose();
      }
    }

    function cleanupOnly() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        finishModal('dismiss');
      }
    }

    closeBtn.addEventListener('click', function () {
      finishModal('dismiss');
    });
    dismissBtn.addEventListener('click', function () {
      finishModal('dismiss');
    });
    chooseThemeBtn.addEventListener('click', function () {
      finishModal('theme');
    });
    exploreStudyBtn.addEventListener('click', function () {
      finishModal('explore');
    });
    backdrop.addEventListener('click', function (event) {
      if (event.target === backdrop) {
        finishModal('dismiss');
      }
    });

    activeCleanup = cleanupOnly;
    document.addEventListener('keydown', onKeyDown);
    document.body.appendChild(backdrop);
    exploreStudyBtn.focus();
  }

  function resolveEstudosSpotlightSteps() {
    var step1Target = document.querySelector('[data-tour="estudos-filtros"]');
    if (!isElementVisible(step1Target)) {
      return null;
    }

    return [
      {
        getTarget: function () {
          return document.querySelector('[data-tour="estudos-filtros"]');
        },
        title: 'Monte ou salve seu Deck',
        description:
          'Escolha a disciplina, a janela de provas e a dificuldade. Você também pode salvar até 2 Decks para abrir em 1 clique.',
      },
      {
        getTarget: function () {
          var cardEl = document.querySelector('[data-tour="estudos-card"]');
          if (isElementVisible(cardEl)) {
            return cardEl;
          }
          return document.getElementById('btn-gerar-baralho') || step1Target;
        },
        getTitle: function () {
          return 'Active Recall na prática';
        },
        getDescription: function () {
          var cardEl = document.querySelector('[data-tour="estudos-card"]');
          if (isElementVisible(cardEl)) {
            return 'Tente lembrar a resposta antes de virar a carta e marque Errei, Quase ou Sei para priorizar suas próximas revisões.';
          }
          return 'Ao iniciar o Deck, cada carta mostra primeiro o enunciado na frente para você puxar da memória antes de conferir o gabarito e marcar Errei, Quase ou Sei.';
        },
      },
    ];
  }

  function startEstudosSpotlight(userId) {
    if (isEstudosInActiveSession() || hasBlockingOverlayOpen()) return;

    var steps = resolveEstudosSpotlightSteps();
    if (!steps || !steps.length) return;

    if (typeof activeCleanup === 'function') {
      activeCleanup();
    }

    var reducedMotion = prefersReducedMotion();
    var stepIndex = 0;
    var rafId = 0;
    var previouslyFocused = document.activeElement;

    var root = document.createElement('div');
    root.id = 'aa-spotlight-root';
    root.className = reducedMotion ? 'aa-spotlight-root aa-no-motion' : 'aa-spotlight-root';

    var ring = document.createElement('div');
    ring.className = 'aa-spotlight-ring';
    ring.setAttribute('aria-hidden', 'true');

    var popover = document.createElement('div');
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-modal', 'false');
    popover.setAttribute('aria-labelledby', 'aa-spotlight-title');
    popover.className = 'aa-spotlight-popover space-y-3';

    var topRow = document.createElement('div');
    topRow.className = 'flex items-center justify-between gap-2';

    var stepBadge = document.createElement('span');
    stepBadge.className = 'aero-badge tabular-nums';
    stepBadge.dataset.variant = 'active';

    var skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'aero-btn !px-3 !text-xs';
    skipBtn.dataset.variant = 'ghost';
    skipBtn.dataset.size = 'sm';
    skipBtn.textContent = 'Pular';

    topRow.append(stepBadge, skipBtn);

    var titleEl = document.createElement('h3');
    titleEl.id = 'aa-spotlight-title';
    titleEl.className = 'font-poppins font-bold text-base text-theme-primary';

    var descEl = document.createElement('p');
    descEl.className = 'text-xs sm:text-sm text-theme-muted leading-relaxed';

    var actionsRow = document.createElement('div');
    actionsRow.className = 'pt-1 flex items-center justify-end gap-2';

    var nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'aero-btn !px-4';
    nextBtn.dataset.variant = 'primary';
    nextBtn.dataset.size = 'sm';

    actionsRow.appendChild(nextBtn);
    popover.append(topRow, titleEl, descEl, actionsRow);
    root.append(ring, popover);

    function positionSpotlight() {
      var step = steps[stepIndex];
      if (!step) return;
      var target = step.getTarget();
      if (!isElementVisible(target)) {
        finishSpotlight();
        return;
      }

      var rect = target.getBoundingClientRect();
      var pad = 6;
      var vw = window.innerWidth;
      var vh = window.innerHeight;

      var ringLeft = Math.max(4, rect.left - pad);
      var ringTop = Math.max(4, rect.top - pad);
      var ringWidth = Math.min(vw - ringLeft - 4, rect.width + pad * 2);
      var ringHeight = Math.min(vh - ringTop - 4, rect.height + pad * 2);

      ring.style.left = Math.round(ringLeft) + 'px';
      ring.style.top = Math.round(ringTop) + 'px';
      ring.style.width = Math.round(Math.max(32, ringWidth)) + 'px';
      ring.style.height = Math.round(Math.max(32, ringHeight)) + 'px';

      var popRect = popover.getBoundingClientRect();
      var popW = popRect.width || Math.min(352, vw - VIEWPORT_MARGIN * 2);
      var popH = popRect.height || 190;

      var left = rect.left;
      if (left + popW > vw - VIEWPORT_MARGIN) {
        left = vw - popW - VIEWPORT_MARGIN;
      }
      if (left < VIEWPORT_MARGIN) {
        left = VIEWPORT_MARGIN;
      }

      var spaceBelow = vh - (ringTop + ringHeight) - VIEWPORT_MARGIN;
      var spaceAbove = ringTop - VIEWPORT_MARGIN;
      var top;

      if (spaceBelow >= popH + 10 || spaceBelow >= spaceAbove) {
        top = Math.min(vh - popH - VIEWPORT_MARGIN, ringTop + ringHeight + 10);
      } else {
        top = Math.max(VIEWPORT_MARGIN, ringTop - popH - 10);
      }
      top = Math.max(VIEWPORT_MARGIN, Math.min(top, vh - popH - VIEWPORT_MARGIN));

      popover.style.left = Math.round(left) + 'px';
      popover.style.top = Math.round(top) + 'px';
    }

    function schedulePosition() {
      if (rafId) return;
      rafId = window.requestAnimationFrame(function () {
        rafId = 0;
        positionSpotlight();
      });
    }

    function renderStep() {
      var step = steps[stepIndex];
      if (!step) {
        finishSpotlight();
        return;
      }

      var target = step.getTarget();
      if (!isElementVisible(target)) {
        finishSpotlight();
        return;
      }

      stepBadge.textContent = stepIndex + 1 + ' de ' + steps.length;
      titleEl.textContent = step.getTitle ? step.getTitle() : step.title;
      descEl.textContent = step.getDescription ? step.getDescription() : step.description;
      nextBtn.textContent = stepIndex + 1 < steps.length ? 'Próximo' : 'Concluir';

      try {
        target.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: reducedMotion ? 'auto' : 'smooth',
        });
      } catch (_e) {
        target.scrollIntoView(false);
      }

      positionSpotlight();
      window.setTimeout(positionSpotlight, reducedMotion ? 10 : 260);
      nextBtn.focus({ preventScroll: true });
    }

    var ended = false;
    function cleanupSpotlight() {
      if (ended) return;
      ended = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener('resize', schedulePosition);
      window.removeEventListener('scroll', schedulePosition, true);
      document.removeEventListener('keydown', onKeyDown);
      root.remove();
      if (activeCleanup === cleanupSpotlight) {
        activeCleanup = null;
      }
    }

    function finishSpotlight() {
      if (ended) return;
      cleanupSpotlight();
      persistOnboardingPatch(userId, { tours_vistos: [TOUR_ESTUDOS_SLUG] });
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        try {
          previouslyFocused.focus({ preventScroll: true });
        } catch (_e) {
          // Ignora foco removido
        }
      }
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        finishSpotlight();
      }
    }

    skipBtn.addEventListener('click', finishSpotlight);
    nextBtn.addEventListener('click', function () {
      if (stepIndex + 1 < steps.length) {
        stepIndex += 1;
        renderStep();
      } else {
        finishSpotlight();
      }
    });

    activeCleanup = cleanupSpotlight;
    window.addEventListener('resize', schedulePosition, { passive: true });
    window.addEventListener('scroll', schedulePosition, true);
    document.addEventListener('keydown', onKeyDown);

    document.body.appendChild(root);
    renderStep();
  }

  function maybeRunOnboarding() {
    var page = detectPageKind();
    if (page === 'simulado' || page === 'other') return;
    if (!currentUser || !currentUser.id) return;

    if (page === 'admin') {
      mergeOnboardingState(currentUser);
      return;
    }

    if (!pageReady) return;
    if (orchestratedForUser === currentUser.id) return;
    if (hasBlockingOverlayOpen() || isEstudosInActiveSession()) return;

    orchestratedForUser = currentUser.id;
    var state = mergeOnboardingState(currentUser);
    var needsNovidade = state.novidade_vista !== NOVIDADE_VERSION;
    var needsEstudosTour =
      page === 'estudos' && state.tours_vistos.indexOf(TOUR_ESTUDOS_SLUG) === -1;

    if (needsNovidade) {
      openNovidadesModal(currentUser.id, function () {
        if (page === 'estudos') {
          var refreshed = readLocalState(currentUser.id);
          if (refreshed.tours_vistos.indexOf(TOUR_ESTUDOS_SLUG) === -1) {
            window.setTimeout(function () {
              startEstudosSpotlight(currentUser.id);
            }, 120);
          }
        }
      });
      return;
    }

    if (needsEstudosTour) {
      startEstudosSpotlight(currentUser.id);
    }
  }

  window.addEventListener('aa:user-ready', function (event) {
    var usr = event && event.detail ? event.detail.usuario : null;
    if (usr && usr.id) {
      currentUser = usr;
      maybeRunOnboarding();
    }
  });

  window.addEventListener('aa:page-ready', function (event) {
    pageReady = true;
    var usr = event && event.detail ? event.detail.usuario : null;
    if (usr && usr.id) {
      currentUser = usr;
    }
    maybeRunOnboarding();
  });

  function checkInitialDomReady() {
    if (window.__aaAuthUser && window.__aaAuthUser.id) {
      currentUser = window.__aaAuthUser;
    }
    var page = detectPageKind();
    if (page === 'dashboard') {
      var dashLoading = document.getElementById('dashboard-loading');
      if (!dashLoading || dashLoading.classList.contains('hidden')) {
        pageReady = true;
      }
    } else if (page === 'estudos') {
      var estLoading = document.getElementById('estudos-loading');
      if (!estLoading || estLoading.classList.contains('hidden')) {
        pageReady = true;
      }
    } else if (page === 'admin') {
      pageReady = true;
    }
    maybeRunOnboarding();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkInitialDomReady);
  } else {
    checkInitialDomReady();
  }
})();
