// theme.js — Gerenciador central de temas, sincronização multi-dispositivo e modal Aparência

import { apiRequest } from './api.js';
import { createIcon, showToast } from './icons.js';

export const THEME_STORAGE_KEY = 'aa_theme';

export const THEME_CATALOG = [
  {
    id: 'padrao',
    name: 'Padrão',
    description: 'Claro equilibrado com azul aeronáutico',
    themeColor: '#1E88E5',
    preview: {
      bg: '#F8FAFC',
      surface: '#FFFFFF',
      primary: '#1E88E5',
      accent: '#FF6D00',
      text: '#2C3E50',
      border: '#E2E8F0',
      radius: '8px',
      mono: false,
    },
  },
  {
    id: 'radar',
    name: 'Radar Verde Esmeralda',
    description: 'Instrumento escuro de alto contraste',
    themeColor: '#06100C',
    preview: {
      bg: '#06100C',
      surface: '#0B1A14',
      primary: '#10B981',
      accent: '#34D399',
      text: '#D1FAE5',
      border: '#14532D',
      radius: '3px',
      mono: true,
    },
  },
  {
    id: 'noturna',
    name: 'Cabine Noturna',
    description: 'Escuro confortável para estudo noturno',
    themeColor: '#0B1120',
    preview: {
      bg: '#0B1120',
      surface: '#111827',
      primary: '#38BDF8',
      accent: '#F59E0B',
      text: '#E2E8F0',
      border: '#1E293B',
      radius: '7px',
      mono: false,
    },
  },
  {
    id: 'fumaca',
    name: 'Esquadrilha da Fumaça',
    description: 'Base clara com verde esquadrilha',
    themeColor: '#0F5132',
    preview: {
      bg: '#F8FAFC',
      surface: '#FFFFFF',
      primary: '#0F5132',
      accent: '#D97706',
      text: '#1E293B',
      border: '#CBD5E1',
      radius: '6px',
      mono: false,
    },
  },
  {
    id: 'patrouille',
    name: 'Patrouille de France',
    description: 'Editorial com marinho e filete carmim',
    themeColor: '#0B1F4B',
    preview: {
      bg: '#F7F8FA',
      surface: '#FFFFFF',
      primary: '#0B1F4B',
      accent: '#C8102E',
      text: '#0F172A',
      border: '#CBD5E1',
      radius: '4px',
      mono: false,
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
  backdrop.className =
    'fixed inset-0 z-[130] bg-carbon/55 backdrop-blur-sm flex items-center justify-center p-4 modal-backdrop-anim';

  const panel = document.createElement('div');
  panel.className =
    'surface-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5 modal-panel-anim';

  const header = document.createElement('div');
  header.className = 'flex items-start justify-between gap-3';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'space-y-1';

  const title = document.createElement('h2');
  title.id = 'theme-modal-title';
  title.className = 'font-poppins font-bold text-lg sm:text-xl text-carbon';
  title.textContent = 'Aparência';

  const subtitle = document.createElement('p');
  subtitle.className = 'text-xs sm:text-sm text-carbon/70';
  subtitle.textContent = hasAuthenticatedSession
    ? 'A escolha fica salva na sua conta.'
    : 'A escolha fica salva neste navegador.';

  titleWrap.append(title, subtitle);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Fechar seletor de aparência');
  closeBtn.className = 'btn btn-ghost btn-sm min-h-[44px] min-w-[44px] shrink-0';
  closeBtn.appendChild(createIcon('x', 'w-5 h-5'));

  header.append(titleWrap, closeBtn);

  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';

  const cardButtons = new Map();

  const updateActiveIndicators = (selectedSlug) => {
    for (const [id, refs] of cardButtons.entries()) {
      const isSelected = id === selectedSlug;
      refs.button.setAttribute('aria-pressed', String(isSelected));
      refs.button.style.borderColor = isSelected ? 'var(--color-primary)' : 'var(--border-color)';
      refs.button.style.boxShadow = isSelected ? '0 0 0 2px var(--color-primary-soft)' : 'none';
      refs.badge.classList.toggle('hidden', !isSelected);
    }
  };

  for (const theme of THEME_CATALOG) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.themeOption = theme.id;
    btn.className =
      'text-left p-3.5 rounded-xl border transition-all min-h-[44px] flex flex-col gap-3 bg-white hover:opacity-95 focus-visible:outline-none';
    btn.style.backgroundColor = 'var(--bg-surface)';
    btn.style.color = 'var(--text-primary)';

    // Miniatura visual real do tema
    const previewBox = document.createElement('div');
    previewBox.className = 'w-full p-2.5 border flex flex-col gap-2';
    previewBox.style.backgroundColor = theme.preview.bg;
    previewBox.style.borderColor = theme.preview.border;
    previewBox.style.borderRadius = theme.preview.radius;

    const previewTop = document.createElement('div');
    previewTop.className = 'flex items-center justify-between gap-2 px-2 py-1.5 border';
    previewTop.style.backgroundColor = theme.preview.surface;
    previewTop.style.borderColor = theme.preview.border;
    previewTop.style.borderRadius = theme.preview.radius;
    previewTop.style.borderTop =
      theme.id === 'fumaca' || theme.id === 'patrouille' || theme.id === 'radar'
        ? `2.5px solid ${theme.preview.accent}`
        : `1px solid ${theme.preview.border}`;

    const previewTitle = document.createElement('span');
    previewTitle.className = 'text-[11px] font-bold truncate';
    previewTitle.style.color = theme.preview.text;
    previewTitle.style.fontFamily = theme.preview.mono
      ? 'var(--font-mono)'
      : "'Poppins', sans-serif";
    previewTitle.textContent = 'AA Simulados';

    const previewPill = document.createElement('span');
    previewPill.className = 'px-2 py-0.5 text-[10px] font-semibold';
    previewPill.style.backgroundColor = theme.preview.primary;
    previewPill.style.color =
      theme.id === 'radar' || theme.id === 'noturna' ? theme.preview.bg : '#FFFFFF';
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
    nameEl.className = 'text-sm font-poppins font-bold truncate';
    nameEl.style.color = 'var(--text-primary)';
    nameEl.textContent = theme.name;

    const descEl = document.createElement('p');
    descEl.className = 'text-xs truncate';
    descEl.style.color = 'var(--text-secondary)';
    descEl.textContent = theme.description;

    textCol.append(nameEl, descEl);

    const activeBadge = document.createElement('span');
    activeBadge.className = 'badge badge-primary shrink-0 hidden';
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
