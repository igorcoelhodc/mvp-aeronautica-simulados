// navbar.js — Navbar padronizada, fluida, baseada na sessão e responsiva para todas as páginas

import { apiRequest, logoutSession } from './api.js';
import { createIcon } from './icons.js';
import { onInstallAvailabilityChange, triggerPwaInstall } from './pwa.js';
import { initTelemetry } from './telemetry.js';
import { openThemeModal, syncThemeFromUser } from './theme.js';

let beforeNavigateGuard = null;
let activeScrollHandler = null;
let bottomNavHiddenOverride = null;

export function setBottomNavVisible(visible) {
  bottomNavHiddenOverride = !visible;
  const bottomNav = document.getElementById('app-bottom-nav');
  if (!bottomNav) return;
  bottomNav.classList.toggle('hidden', !visible);
}

/**
 * Permite que páginas como simulado.html registrem uma confirmação antes de sair.
 * O callback pode retornar boolean síncrono ou Promise<boolean>.
 */
export function setBeforeNavigateGuard(fn) {
  beforeNavigateGuard = typeof fn === 'function' ? fn : null;
}

function detectActivePage(mountEl) {
  const fromAttr = mountEl?.dataset?.page?.trim();
  if (fromAttr) return fromAttr;

  const path = window.location.pathname.toLowerCase();
  if (path.endsWith('/login.html')) return 'login';
  if (path.endsWith('/dashboard.html')) return 'dashboard';
  if (path.endsWith('/estudos.html')) return 'estudos';
  if (path.endsWith('/simulado.html')) return 'simulado';
  if (path.endsWith('/admin.html')) return 'admin';
  return 'index';
}

async function guardAction(callback) {
  if (beforeNavigateGuard) {
    try {
      const allowed = await Promise.resolve(beforeNavigateGuard());
      if (!allowed) return false;
    } catch {
      return false;
    }
  }
  callback();
  return true;
}

function bindGuardedLink(linkEl, onNavigateCallback = null) {
  linkEl.addEventListener('click', async (event) => {
    if (!beforeNavigateGuard) {
      if (typeof onNavigateCallback === 'function') {
        onNavigateCallback();
      }
      return;
    }

    // Cancela sincronamente antes do await para suportar modais assíncronos
    event.preventDefault();
    const targetHref = linkEl.getAttribute('href') || './index.html';

    try {
      const allowed = await Promise.resolve(beforeNavigateGuard());
      if (allowed) {
        if (typeof onNavigateCallback === 'function') {
          onNavigateCallback();
        }
        window.location.href = targetHref;
      }
    } catch {
      // Navegação cancelada
    }
  });
}

function extractInitials(nome = '') {
  const parts = String(nome).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function createBrandLink() {
  const link = document.createElement('a');
  link.href = './index.html';
  link.className = 'flex items-center gap-2 sm:gap-2.5 group focus:outline-none rounded-xl min-w-0 max-w-full overflow-hidden';

  const iconBox = document.createElement('div');
  iconBox.className =
    'w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-xl shadow-sm flex items-center justify-center transform group-hover:rotate-6 group-hover:scale-105 transition-transform duration-300';
  iconBox.style.backgroundColor = 'var(--color-primary)';
  iconBox.style.color = 'var(--text-on-primary)';
  iconBox.appendChild(createIcon('airplane', 'w-5 h-5'));

  const label = document.createElement('span');
  label.className = 'font-poppins font-bold text-base sm:text-xl text-carbon tracking-tight min-w-0 truncate';
  label.append(document.createTextNode('Aeronáutica'));

  const accentWord = document.createElement('span');
  accentWord.className = 'text-primary ml-0.5';
  accentWord.textContent = 'Simulados';
  label.appendChild(accentWord);

  link.append(iconBox, label);
  bindGuardedLink(link);

  return link;
}

function createNavLink(href, labelText, iconName, isActive, isMobile = false, onNavigate = null) {
  const link = document.createElement('a');
  link.href = href;
  if (isActive) {
    link.setAttribute('aria-current', 'page');
  }

  if (isMobile) {
    link.className = isActive
      ? 'flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-primary/10 text-primary font-poppins font-semibold text-sm border border-primary/15 min-w-0 max-w-full box-border'
      : 'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-carbon/80 font-medium text-sm hover:bg-primary/5 hover:text-primary transition-colors min-w-0 max-w-full box-border';
  } else {
    link.className = isActive ? 'nav-link nav-link-active' : 'nav-link';
  }

  if (iconName) {
    link.appendChild(createIcon(iconName, 'w-4 h-4 shrink-0'));
  }
  const textSpan = document.createElement('span');
  textSpan.className = isMobile ? 'min-w-0 truncate' : '';
  textSpan.textContent = labelText;
  link.appendChild(textSpan);

  bindGuardedLink(link, onNavigate);
  return link;
}

function createUserChip(usuario, isCurador) {
  const isAdmin = usuario?.perfil === 'ADMIN';
  const isInstrutor = usuario?.perfil === 'INSTRUTOR';
  const chip = document.createElement('div');
  chip.className =
    'inline-flex items-center gap-2.5 pl-1.5 pr-3 py-1 rounded-full surface-card shadow-xs max-w-[240px] min-w-0';

  const avatar = document.createElement('span');
  avatar.className = isCurador
    ? 'w-7 h-7 rounded-full bg-accent/15 text-accent font-poppins font-bold text-xs flex items-center justify-center shrink-0'
    : 'w-7 h-7 rounded-full bg-primary/12 text-primary font-poppins font-bold text-xs flex items-center justify-center shrink-0';
  avatar.textContent = extractInitials(usuario.nome);

  const nameSpan = document.createElement('span');
  nameSpan.className = 'text-xs font-semibold text-carbon truncate max-w-[115px] min-w-0';
  const firstName = String(usuario.nome || '').trim().split(/\s+/)[0] || usuario.nome;
  nameSpan.textContent = firstName;
  nameSpan.title = usuario.nome;

  const roleBadge = document.createElement('span');
  roleBadge.className = isCurador
    ? 'px-2 py-0.5 rounded-full bg-accent/12 text-accent font-poppins font-bold text-[10px] tracking-wide uppercase shrink-0'
    : 'px-2 py-0.5 rounded-full bg-primary/10 text-primary font-poppins font-semibold text-[10px] tracking-wide uppercase shrink-0';
  roleBadge.textContent = isAdmin ? 'Admin' : isInstrutor ? 'Instrutor' : 'Aluno';

  chip.append(avatar, nameSpan, roleBadge);
  return chip;
}

function buildNavbarDOM(mountEl, activePage, usuario) {
  const isAuthenticated = Boolean(usuario);
  const isAdmin = usuario?.perfil === 'ADMIN';
  const isInstrutor = usuario?.perfil === 'INSTRUTOR';
  const isCurador = isAdmin || isInstrutor;
  const isLanding = activePage === 'index';

  const nav = document.createElement('nav');
  nav.id = 'navbar';
  nav.setAttribute('aria-label', 'Navegação principal');
  nav.className = isLanding
    ? 'navbar-shell fixed top-0 left-0 right-0 w-full max-w-full box-border z-50 py-3.5 sm:py-4'
    : 'navbar-shell fixed top-0 left-0 right-0 w-full max-w-full box-border z-50 py-2.5 navbar-scrolled';

  const inner = document.createElement('div');
  inner.className =
    'w-full max-w-7xl mx-auto px-3 sm:px-6 flex justify-between items-center gap-2 sm:gap-4 min-w-0 box-border';

  const brand = createBrandLink();

  // Links centrais (Desktop — estritamente ocultos em mobile)
  const desktopLinks = document.createElement('div');
  desktopLinks.className =
    'hidden md:flex items-center gap-1.5 px-2 py-1 rounded-full bg-theme-muted border border-theme min-w-0';

  desktopLinks.appendChild(
    createNavLink('./index.html', 'Início', 'home', activePage === 'index', false)
  );

  if (isLanding && !isAuthenticated) {
    desktopLinks.appendChild(
      createNavLink('#recursos', 'Recursos', 'sparkles', false, false)
    );
  }

  if (isAuthenticated) {
    desktopLinks.appendChild(
      createNavLink(
        './dashboard.html',
        'Painel',
        'gauge',
        activePage === 'dashboard' || activePage === 'simulado',
        false
      )
    );

    const desktopEstudosLink = createNavLink(
      './estudos.html',
      'Estudos',
      'book-open',
      activePage === 'estudos',
      false
    );
    desktopEstudosLink.dataset.tour = 'nav-estudos';
    desktopLinks.appendChild(desktopEstudosLink);
  }

  if (isCurador) {
    desktopLinks.appendChild(
      createNavLink('./admin.html', isAdmin ? 'Administração' : 'Questões', 'shield', activePage === 'admin', false)
    );
  }

  // Ações à direita (Desktop — estritamente ocultas em mobile)
  const desktopActions = document.createElement('div');
  desktopActions.className = 'hidden md:flex items-center gap-2.5 min-w-0';

  const handleLogout = () => {
    guardAction(async () => {
      await logoutSession();
      window.location.href = './login.html';
    });
  };

  if (isAuthenticated) {
    const userChip = createUserChip(usuario, isCurador);

    const themeBtn = document.createElement('button');
    themeBtn.type = 'button';
    themeBtn.className = 'btn btn-secondary btn-sm !rounded-full';
    themeBtn.setAttribute('aria-label', 'Aparência');
    themeBtn.dataset.tour = 'menu-aparencia';
    themeBtn.append(createIcon('palette', 'w-4 h-4'), document.createTextNode('Aparência'));
    themeBtn.addEventListener('click', () => openThemeModal());

    const logoutBtn = document.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.className = 'btn btn-danger btn-sm !rounded-full';
    logoutBtn.append(createIcon('logout', 'w-4 h-4'), document.createTextNode('Sair'));
    logoutBtn.addEventListener('click', handleLogout);

    desktopActions.append(userChip, themeBtn, logoutBtn);
  } else {
    const authBtn = document.createElement('a');
    authBtn.href = './login.html';
    authBtn.className =
      activePage === 'login'
        ? 'btn btn-primary btn-sm !rounded-full !px-5'
        : 'btn btn-accent btn-sm !rounded-full !px-5';
    authBtn.append(createIcon('login', 'w-4 h-4'), document.createTextNode('Entrar / Cadastrar'));
    bindGuardedLink(authBtn);
    desktopActions.appendChild(authBtn);
  }

  // Botão hambúrguer (Mobile — único item com shrink-0 na barra mobile)
  const mobileBtn = document.createElement('button');
  mobileBtn.id = 'mobile-menu-btn';
  mobileBtn.type = 'button';
  mobileBtn.setAttribute('aria-label', 'Abrir menu de navegação');
  mobileBtn.setAttribute('aria-expanded', 'false');
  mobileBtn.setAttribute('aria-controls', 'mobile-menu');
  mobileBtn.className =
    'md:hidden shrink-0 w-10 h-10 rounded-xl surface-card text-carbon hover:text-primary flex items-center justify-center transition-colors';
  mobileBtn.appendChild(createIcon('menu', 'w-5 h-5'));

  inner.append(brand, desktopLinks, desktopActions, mobileBtn);

  // Drawer Mobile animado (sem estourar clientWidth)
  const mobileMenu = document.createElement('div');
  mobileMenu.id = 'mobile-menu';
  mobileMenu.className =
    'mobile-nav-drawer md:hidden absolute top-full left-0 right-0 w-full max-w-full overflow-x-hidden box-border glass-strong border-t border-carbon/10 shadow-xl';

  const mobileMenuInner = document.createElement('div');
  mobileMenuInner.className =
    'w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 flex flex-col gap-1.5 min-w-0 box-border';

  let isMenuOpen = false;
  const setMobileMenuState = (open) => {
    isMenuOpen = open;
    mobileMenu.classList.toggle('is-open', open);
    mobileBtn.setAttribute('aria-expanded', String(open));
    mobileBtn.setAttribute('aria-label', open ? 'Fechar menu de navegação' : 'Abrir menu de navegação');
    mobileBtn.replaceChildren(createIcon(open ? 'x' : 'menu', 'w-5 h-5'));
  };

  const closeMobileMenu = () => setMobileMenuState(false);

  mobileMenuInner.appendChild(
    createNavLink('./index.html', 'Início', 'home', activePage === 'index', true, closeMobileMenu)
  );

  if (isLanding && !isAuthenticated) {
    mobileMenuInner.appendChild(
      createNavLink('#recursos', 'Recursos', 'sparkles', false, true, closeMobileMenu)
    );
  }

  if (isAuthenticated) {
    mobileMenuInner.appendChild(
      createNavLink(
        './dashboard.html',
        'Painel',
        'gauge',
        activePage === 'dashboard' || activePage === 'simulado',
        true,
        closeMobileMenu
      )
    );

    const mobileEstudosLink = createNavLink(
      './estudos.html',
      'Estudos',
      'book-open',
      activePage === 'estudos',
      true,
      closeMobileMenu
    );
    mobileEstudosLink.dataset.tour = 'nav-estudos';
    mobileMenuInner.appendChild(mobileEstudosLink);
  }

  if (isCurador) {
    mobileMenuInner.appendChild(
      createNavLink('./admin.html', isAdmin ? 'Administração' : 'Questões', 'shield', activePage === 'admin', true, closeMobileMenu)
    );
  }

  if (isAuthenticated) {
    const mobileThemeBtn = document.createElement('button');
    mobileThemeBtn.type = 'button';
    mobileThemeBtn.className = 'btn btn-ghost btn-sm w-full justify-start text-carbon';
    mobileThemeBtn.dataset.tour = 'menu-aparencia';
    mobileThemeBtn.append(createIcon('palette', 'w-4 h-4 shrink-0'), document.createTextNode('Aparência'));
    mobileThemeBtn.addEventListener('click', () => {
      closeMobileMenu();
      openThemeModal();
    });
    mobileMenuInner.appendChild(mobileThemeBtn);

    const mobileInstallBtn = document.createElement('button');
    mobileInstallBtn.type = 'button';
    mobileInstallBtn.className = 'btn btn-ghost btn-sm w-full justify-start text-primary hidden';
    mobileInstallBtn.append(createIcon('airplane', 'w-4 h-4 shrink-0'), document.createTextNode('Instalar aplicativo'));
    mobileInstallBtn.addEventListener('click', async () => {
      closeMobileMenu();
      await triggerPwaInstall();
    });
    onInstallAvailabilityChange((available) => {
      mobileInstallBtn.classList.toggle('hidden', !available);
    });
    mobileMenuInner.appendChild(mobileInstallBtn);

    const mobileUserRow = document.createElement('div');
    mobileUserRow.className =
      'mt-2 pt-3 border-t border-carbon/10 flex items-center justify-between gap-2.5 min-w-0 max-w-full box-border';

    const userMeta = document.createElement('div');
    userMeta.className = 'flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden';

    const avatar = document.createElement('span');
    avatar.className = isCurador
      ? 'w-8 h-8 rounded-full bg-accent/15 text-accent font-poppins font-bold text-xs flex items-center justify-center shrink-0'
      : 'w-8 h-8 rounded-full bg-primary/12 text-primary font-poppins font-bold text-xs flex items-center justify-center shrink-0';
    avatar.textContent = extractInitials(usuario.nome);

    const textCol = document.createElement('div');
    textCol.className = 'min-w-0 flex-1 overflow-hidden';

    const uName = document.createElement('p');
    uName.className = 'text-sm font-semibold text-carbon truncate';
    uName.textContent = usuario.nome;

    const uRole = document.createElement('p');
    uRole.className = 'text-[11px] font-poppins font-semibold uppercase tracking-wide text-carbon/55 truncate';
    uRole.textContent = isAdmin ? 'Administrador' : isInstrutor ? 'Instrutor' : 'Aluno';

    textCol.append(uName, uRole);
    userMeta.append(avatar, textCol);

    const mobileLogoutBtn = document.createElement('button');
    mobileLogoutBtn.type = 'button';
    mobileLogoutBtn.className = 'btn btn-danger btn-sm shrink-0';
    mobileLogoutBtn.append(createIcon('logout', 'w-4 h-4 shrink-0'), document.createTextNode('Sair'));
    mobileLogoutBtn.addEventListener('click', () => {
      closeMobileMenu();
      handleLogout();
    });

    mobileUserRow.append(userMeta, mobileLogoutBtn);
    mobileMenuInner.appendChild(mobileUserRow);

    const mobileLegalRow = document.createElement('div');
    mobileLegalRow.className =
      'pt-2 flex items-center justify-center gap-4 text-xs text-carbon/60';

    const termosLink = document.createElement('a');
    termosLink.href = './termos.html';
    termosLink.className = 'hover:text-primary transition-colors py-1';
    termosLink.textContent = 'Termos';
    bindGuardedLink(termosLink, closeMobileMenu);

    const sep = document.createElement('span');
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '•';

    const privLink = document.createElement('a');
    privLink.href = './privacidade.html';
    privLink.className = 'hover:text-primary transition-colors py-1';
    privLink.textContent = 'Privacidade';
    bindGuardedLink(privLink, closeMobileMenu);

    mobileLegalRow.append(termosLink, sep, privLink);
    mobileMenuInner.appendChild(mobileLegalRow);
  } else {
    const mobileAuthLink = document.createElement('a');
    mobileAuthLink.href = './login.html';
    mobileAuthLink.className = 'btn btn-accent w-full max-w-full min-w-0 box-border mt-2';
    const authText = document.createElement('span');
    authText.className = 'min-w-0 truncate';
    authText.textContent = 'Entrar / Cadastrar';
    mobileAuthLink.append(createIcon('login', 'w-4 h-4 shrink-0'), authText);
    bindGuardedLink(mobileAuthLink, closeMobileMenu);
    mobileMenuInner.appendChild(mobileAuthLink);
  }

  mobileMenu.appendChild(mobileMenuInner);

  mobileBtn.addEventListener('click', () => {
    setMobileMenuState(!isMenuOpen);
  });

  nav.append(inner, mobileMenu);
  mountEl.replaceChildren(nav);

  // Bottom Navigation fixa no mobile (< md) para áreas autenticadas da aplicação
  const existingBottomNav = document.getElementById('app-bottom-nav');
  if (existingBottomNav) existingBottomNav.remove();

  const shouldRenderBottomNav =
    isAuthenticated &&
    (activePage === 'dashboard' ||
      activePage === 'estudos' ||
      activePage === 'admin' ||
      activePage === 'simulado');

  if (shouldRenderBottomNav) {
    const bottomNav = document.createElement('nav');
    bottomNav.id = 'app-bottom-nav';
    bottomNav.setAttribute('aria-label', 'Navegação rápida');

    const startHidden =
      bottomNavHiddenOverride !== null ? bottomNavHiddenOverride : activePage === 'simulado';

    bottomNav.className = `md:hidden fixed bottom-0 inset-x-0 z-40 surface-elevated border-t border-theme shadow-lg${
      startHidden ? ' hidden' : ''
    }`;
    bottomNav.style.paddingBottom = 'env(safe-area-inset-bottom)';

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-4 h-16 max-w-lg mx-auto px-1.5';

    const createBottomTab = (href, label, iconName, isActive, tourId = '') => {
      const tab = document.createElement('a');
      tab.href = href;
      tab.className = `flex flex-col items-center justify-center gap-1 min-h-[44px] rounded-lg text-[11px] font-poppins font-semibold transition-colors ${
        isActive ? 'text-primary' : 'text-carbon/65 hover:text-primary'
      }`;
      if (isActive) tab.setAttribute('aria-current', 'page');
      if (tourId) tab.dataset.tour = tourId;

      const icon = createIcon(iconName, 'w-5 h-5 shrink-0');
      const text = document.createElement('span');
      text.className = 'truncate max-w-full';
      text.textContent = label;
      tab.append(icon, text);
      bindGuardedLink(tab);
      return tab;
    };

    grid.appendChild(createBottomTab('./index.html', 'Início', 'home', false));
    grid.appendChild(
      createBottomTab(
        './dashboard.html',
        'Painel',
        'gauge',
        activePage === 'dashboard' || activePage === 'simulado'
      )
    );
    grid.appendChild(
      createBottomTab(
        './estudos.html',
        'Estudos',
        'book-open',
        activePage === 'estudos',
        'nav-estudos'
      )
    );

    if (isCurador) {
      grid.appendChild(
        createBottomTab('./admin.html', isAdmin ? 'Admin' : 'Questões', 'shield', activePage === 'admin')
      );
    } else {
      grid.appendChild(
        createBottomTab('./dashboard.html#historico-lista', 'Histórico', 'chart', false)
      );
    }

    bottomNav.appendChild(grid);
    document.body.appendChild(bottomNav);
  }

  // Efeito fluido ao rolar a página (sem acumular listeners)
  if (activeScrollHandler) {
    window.removeEventListener('scroll', activeScrollHandler);
    activeScrollHandler = null;
  }

  activeScrollHandler = () => {
    const scrolled = window.scrollY > 16;
    if (isLanding) {
      nav.classList.toggle('navbar-scrolled', scrolled);
      nav.classList.toggle('py-2.5', scrolled);
      nav.classList.toggle('py-3.5', !scrolled);
      nav.classList.toggle('sm:py-4', !scrolled);
    } else {
      nav.classList.toggle('shadow-md', scrolled);
    }
  };
  window.addEventListener('scroll', activeScrollHandler, { passive: true });
  activeScrollHandler();
}

function publishAuthUser(usuario) {
  window.__aaAuthUser = usuario || null;
  if (usuario) {
    window.dispatchEvent(
      new CustomEvent('aa:user-ready', {
        detail: { usuario },
      })
    );
  }
}

export async function initNavbar(preloadedUser = undefined) {
  const mountEl = document.getElementById('app-navbar');
  if (!mountEl) return;

  mountEl.classList.add('relative', 'z-50', 'w-full', 'max-w-full');
  const activePage = detectActivePage(mountEl);

  if (preloadedUser !== undefined) {
    syncThemeFromUser(preloadedUser);
    buildNavbarDOM(mountEl, activePage, preloadedUser);
    publishAuthUser(preloadedUser);
    return;
  }

  // Renderização imediata como Visitante para evitar layout shift
  buildNavbarDOM(mountEl, activePage, null);

  try {
    const data = await apiRequest('/auth/me', { method: 'GET' });
    if (data?.usuario) {
      syncThemeFromUser(data.usuario);
      buildNavbarDOM(mountEl, activePage, data.usuario);
      publishAuthUser(data.usuario);
    } else {
      syncThemeFromUser(null);
      buildNavbarDOM(mountEl, activePage, null);
      publishAuthUser(null);
    }
  } catch {
    syncThemeFromUser(null);
    buildNavbarDOM(mountEl, activePage, null);
    publishAuthUser(null);
  }
}

function bootstrapSharedHeader() {
  initNavbar();
  initTelemetry();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapSharedHeader);
} else {
  bootstrapSharedHeader();
}
