// theme.js — Gerenciador central de temas, sincronização multi-dispositivo e modal Aparência

import { apiRequest } from './api.js';
import { createIcon, showToast } from './icons.js';

export const THEME_STORAGE_KEY = 'aa_theme';

export const THEME_CATALOG = [
  {
    id: 'padrao',
    name: 'Padrão ANAC',
    description: 'Claro limpo estilo daylight cockpit com Strato Blue',
    themeColor: '#0B6BCB',
    preview: {
      bg: '#F5F7FA',
      surface: '#FFFFFF',
      primary: '#0B6BCB',
      accent: '#FF6D00',
      text: '#182230',
      onPrimary: '#FFFFFF',
      border: 'rgba(24, 34, 48, 0.14)',
      radius: '10px',
    },
  },
  {
    id: 'noturna',
    name: 'Cabine Noturna',
    description: 'Grafite profundo estilo Garmin G1000 noturno',
    themeColor: '#0B111B',
    preview: {
      bg: '#0B111B',
      surface: '#131C2B',
      primary: '#38BDF8',
      accent: '#FB923C',
      text: '#E8EEF5',
      onPrimary: '#08111D',
      border: 'rgba(148, 163, 184, 0.22)',
      radius: '10px',
    },
  },
  {
    id: 'radar',
    name: 'Radar Esmeralda',
    description: 'Base clara verde-gelo com leitura esmeralda',
    themeColor: '#047857',
    preview: {
      bg: '#F4FAF7',
      surface: '#FFFFFF',
      primary: '#047857',
      accent: '#F59E0B',
      text: '#142620',
      onPrimary: '#FFFFFF',
      border: 'rgba(15, 118, 110, 0.18)',
      radius: '12px',
    },
  },
  {
    id: 'patrouille',
    name: 'Patrouille de France',
    description: 'Creme editorial com azul aeronáutico e carmim',
    themeColor: '#1D4ED8',
    preview: {
      bg: '#FAF8F5',
      surface: '#FFFFFF',
      primary: '#1D4ED8',
      accent: '#C81E1E',
      text: '#182234',
      onPrimary: '#FFFFFF',
      border: 'rgba(24, 34, 52, 0.16)',
      radius: '9px',
    },
  },
  {
    id: 'fumaca',
    name: 'Esquadrilha da Fumaça',
    description: 'Verde esquadrilha com azul e âmbar calibrados',
    themeColor: '#15803D',
    preview: {
      bg: '#F6FAF7',
      surface: '#FFFFFF',
      primary: '#15803D',
      accent: '#F59E0B',
      text: '#16261C',
      onPrimary: '#FFFFFF',
      border: 'rgba(21, 128, 61, 0.18)',
      radius: '10px',
    },
  },
];

const VALID_THEMES = new Map(THEME_CATALOG.map((item) => [item.id, item]));

let hasAuthenticatedSession = false;
let activeModalCleanup = null;

export function normalizeThemeSlug(slug) {
  return VALID_THEMES.has(slug) ? slug : 'padrao';
}

export function getActiveTheme() {
  return normalizeThemeSlug(document.documentElement.dataset.theme);
}

function writeThemeToDomAndStorage(slug) {
  const safeSlug = normalizeThemeSlug(slug);
  const themeMeta = VALID_THEMES.get(safeSlug);

  document.documentElement.dataset.theme = safeSlug;

  try {
    localStorage.setItem(THEME_STORAGE_KEY, safeSlug);
  } catch {
    // Ignora falha de storage em modo privado restrito
  }

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && themeMeta) {
    meta.setAttribute('content', themeMeta.themeColor);
  }

  window.dispatchEvent(
    new CustomEvent('aa:theme-changed', {
      detail: { theme: safeSlug },
    })
  );

  return safeSlug;
}

export function syncThemeFromLogin(temaPreferido) {
  hasAuthenticatedSession = true;
  if (!temaPreferido || !VALID_THEMES.has(temaPreferido)) {
    return getActiveTheme();
  }
  return writeThemeToDomAndStorage(temaPreferido);
}

export function syncThemeFromUser(usuario) {
  if (!usuario) {
    hasAuthenticatedSession = false;
    return getActiveTheme();
  }

  hasAuthenticatedSession = true;
  if (usuario.tema_preferido && VALID_THEMES.has(usuario.tema_preferido)) {
    if (getActiveTheme() !== usuario.tema_preferido) {
      return writeThemeToDomAndStorage(usuario.tema_preferido);
    }
  }
  return getActiveTheme();
}

export async function applyTheme(slug, options = {}) {
  const { persist = true } = options;
  const safeSlug = writeThemeToDomAndStorage(slug);

  if (!persist || !hasAuthenticatedSession) {
    return safeSlug;
  }

  try {
    await apiRequest('/me/preferencias', {
      method: 'PATCH',
      body: JSON.stringify({ tema_preferido: safeSlug }),
    });
  } catch {
    showToast('Não foi possível salvar o tema na sua conta.', 'warning');
  }

  return safeSlug;
}

export function openThemeModal() {
  if (typeof activeModalCleanup === 'function') {
    activeModalCleanup();
  }

  const previouslyFocused = document.activeElement;
  const backdrop = document.createElement('div');
  backdrop.id = 'theme-selector-modal';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'theme-modal-title');
  backdrop.className = 'aero-modal-backdrop modal-backdrop-anim';

  const panel = document.createElement('div');
  panel.className = 'aero-modal max-w-2xl p-5 sm:p-6 space-y-5 modal-panel-anim';

  const header = document.createElement('div');
  header.className = 'flex items-start justify-between gap-3';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'space-y-1';

  const title = document.createElement('h2');
  title.id = 'theme-modal-title';
  title.className = 'font-poppins font-bold text-lg sm:text-xl text-theme-primary';
  title.textContent = 'Aparência';

  const subtitle = document.createElement('p');
  subtitle.className = 'text-xs sm:text-sm text-theme-muted';
  subtitle.textContent = hasAuthenticatedSession
    ? 'A escolha fica salva na sua conta.'
    : 'A escolha fica salva neste navegador.';

  titleWrap.append(title, subtitle);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Fechar seletor de aparência');
  closeBtn.className = 'aero-icon-btn';
  closeBtn.appendChild(createIcon('x', 'w-5 h-5'));

  header.append(titleWrap, closeBtn);

  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';

  const cardButtons = new Map();

  const updateActiveIndicators = (selectedSlug) => {
    for (const [id, refs] of cardButtons.entries()) {
      const isSelected = id === selectedSlug;
      refs.button.setAttribute('aria-pressed', String(isSelected));
      refs.button.dataset.state = isSelected ? 'active' : 'idle';
      refs.badge.classList.toggle('hidden', !isSelected);
    }
  };

  for (const theme of THEME_CATALOG) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.themeOption = theme.id;
    btn.className = 'aero-theme-option';

    // Miniatura visual real do tema
    const previewBox = document.createElement('div');
    previewBox.className = 'w-full p-2.5 border flex flex-col gap-2';
    previewBox.style.backgroundColor = theme.preview.bg;
    previewBox.style.borderColor = theme.preview.border;
    previewBox.style.borderRadius = theme.preview.radius;

    const previewTop = document.createElement('div');
    previewTop.className = 'flex items-center justify-between gap-2 px-2.5 py-1.5 border';
    previewTop.style.backgroundColor = theme.preview.surface;
    previewTop.style.borderColor = theme.preview.border;
    previewTop.style.borderRadius = theme.preview.radius;
    previewTop.style.borderTop =
      theme.id === 'fumaca' || theme.id === 'patrouille' || theme.id === 'radar'
        ? `2.5px solid ${theme.preview.accent}`
        : `1px solid ${theme.preview.border}`;

    const previewTitle = document.createElement('span');
    previewTitle.className = 'text-xs font-poppins font-bold truncate';
    previewTitle.style.color = theme.preview.text;
    previewTitle.textContent = 'AA Simulados';

    const previewPill = document.createElement('span');
    previewPill.className = 'px-2 py-0.5 text-xs font-poppins font-semibold';
    previewPill.style.backgroundColor = theme.preview.primary;
    previewPill.style.color = theme.preview.onPrimary;
    previewPill.style.borderRadius = theme.preview.radius;
    previewPill.textContent = 'Iniciar';

    previewTop.append(previewTitle, previewPill);

    const previewBars = document.createElement('div');
    previewBars.className = 'flex items-center gap-1.5 px-1';
    const bar1 = document.createElement('span');
    bar1.className = 'h-1.5 w-1/2 rounded-full opacity-75';
    bar1.style.backgroundColor = theme.preview.text;
    const bar2 = document.createElement('span');
    bar2.className = 'h-1.5 w-1/4 rounded-full';
    bar2.style.backgroundColor = theme.preview.accent;
    previewBars.append(bar1, bar2);

    previewBox.append(previewTop, previewBars);

    // Rótulo do tema
    const metaRow = document.createElement('div');
    metaRow.className = 'flex items-center justify-between gap-2';

    const textCol = document.createElement('div');
    textCol.className = 'min-w-0';

    const nameEl = document.createElement('p');
    nameEl.className = 'text-sm font-poppins font-bold text-theme-primary truncate';
    nameEl.textContent = theme.name;

    const descEl = document.createElement('p');
    descEl.className = 'text-xs text-theme-muted truncate';
    descEl.textContent = theme.description;

    textCol.append(nameEl, descEl);

    const activeBadge = document.createElement('span');
    activeBadge.className = 'aero-badge shrink-0 hidden';
    activeBadge.dataset.variant = 'active';
    activeBadge.textContent = 'Ativo';

    metaRow.append(textCol, activeBadge);
    btn.append(previewBox, metaRow);

    btn.addEventListener('click', () => {
      updateActiveIndicators(theme.id);
      applyTheme(theme.id, { persist: true });
    });

    cardButtons.set(theme.id, { button: btn, badge: activeBadge });
    grid.appendChild(btn);
  }

  updateActiveIndicators(getActiveTheme());

  const closeModal = () => {
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    if (activeModalCleanup === closeModal) {
      activeModalCleanup = null;
    }
    if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
      try {
        previouslyFocused.focus();
      } catch {
        // Ignora caso o foco anterior tenha sido removido
      }
    }
    window.dispatchEvent(new CustomEvent('aa:theme-modal-closed'));
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
    }
  };

  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) closeModal();
  });

  activeModalCleanup = closeModal;
  document.addEventListener('keydown', onKeyDown);

  panel.append(header, grid);
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);
  closeBtn.focus();
}

window.addEventListener('aa:open-theme-modal', () => {
  openThemeModal();
});
