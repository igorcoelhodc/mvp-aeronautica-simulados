// footer.js — Rodapé padronizado e refinado compartilhado entre todas as páginas (DOM seguro + SVGs)

import { createIcon } from './icons.js';

function createFooterLink(href, labelText, iconName = '') {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.href = href;
  a.className = iconName
    ? 'inline-flex items-center gap-2 text-white/65 hover:text-secondary transition-colors duration-200'
    : 'inline-flex items-center text-white/65 hover:text-white transition-colors duration-200';

  if (iconName) {
    a.appendChild(createIcon(iconName, 'w-4 h-4 text-primary shrink-0'));
  }
  a.appendChild(document.createTextNode(labelText));
  li.appendChild(a);
  return li;
}

export function initFooter() {
  const mountEl = document.getElementById('app-footer');
  if (!mountEl) return;

  const path = window.location.pathname.toLowerCase();
  const isAppShell =
    path.endsWith('/dashboard.html') ||
    path.endsWith('/estudos.html') ||
    path.endsWith('/simulado.html') ||
    path.endsWith('/admin.html');

  mountEl.className =
    `w-full bg-[#1E2B38] text-white pt-14 pb-8 border-t border-white/10 relative z-20 mt-auto${
      isAppShell ? ' footer-app-shell' : ''
    }`;

  const container = document.createElement('div');
  container.className = 'max-w-7xl mx-auto px-4 sm:px-6';

  // Grid principal (12 colunas em md+ para equilíbrio visual)
  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 md:grid-cols-12 gap-10 pb-10';

  // Coluna 1 (6 cols): Marca e propósito
  const brandCol = document.createElement('div');
  brandCol.className = 'md:col-span-6 space-y-4';

  const brandLink = document.createElement('a');
  brandLink.href = './index.html';
  brandLink.className = 'inline-flex items-center gap-2.5 group';

  const iconBadge = document.createElement('span');
  iconBadge.className =
    'w-9 h-9 rounded-xl bg-primary/20 border border-primary/30 text-secondary flex items-center justify-center group-hover:scale-105 transition-transform';
  iconBadge.appendChild(createIcon('airplane', 'w-5 h-5'));

  const brandName = document.createElement('span');
  brandName.className = 'font-poppins font-bold text-xl text-white tracking-tight';
  brandName.append(document.createTextNode('Aeronáutica'));

  const brandHighlight = document.createElement('span');
  brandHighlight.className = 'text-secondary ml-0.5';
  brandHighlight.textContent = 'Simulados';
  brandName.appendChild(brandHighlight);

  brandLink.append(iconBadge, brandName);

  const desc = document.createElement('p');
  desc.className = 'text-white/60 text-sm max-w-md leading-relaxed';
  desc.textContent =
    'Simulados preparatórios para provas teóricas da ANAC (PP, PC, PLA, IFR e MMA).';

  brandCol.append(brandLink, desc);

  // Coluna 2 (3 cols): Navegação rápida
  const platCol = document.createElement('div');
  platCol.className = 'md:col-span-3';

  const platTitle = document.createElement('h4');
  platTitle.className =
    'font-poppins font-semibold text-xs uppercase tracking-wider text-white/90 mb-4';
  platTitle.textContent = 'Plataforma';

  const platList = document.createElement('ul');
  platList.className = 'space-y-2.5 text-sm';
  platList.append(
    createFooterLink('./index.html', 'Início'),
    createFooterLink('./login.html', 'Entrar ou criar conta'),
    createFooterLink('./dashboard.html', 'Painel de simulados'),
    createFooterLink('./estudos.html', 'Estudos (Flashcards)')
  );
  platCol.append(platTitle, platList);

  // Coluna 3 (3 cols): Contato
  const contactCol = document.createElement('div');
  contactCol.className = 'md:col-span-3';

  const contactTitle = document.createElement('h4');
  contactTitle.className =
    'font-poppins font-semibold text-xs uppercase tracking-wider text-white/90 mb-4';
  contactTitle.textContent = 'Contato';

  const contactList = document.createElement('ul');
  contactList.className = 'space-y-2.5 text-sm';
  contactList.append(
    createFooterLink(
      'mailto:ola@aeronauticasimulados.com.br',
      'ola@aeronauticasimulados.com.br',
      'mail'
    ),
    createFooterLink('#', '@aeronauticasimulados', 'instagram')
  );
  contactCol.append(contactTitle, contactList);

  grid.append(brandCol, platCol, contactCol);

  // Barra inferior com separador sutil
  const bottomBar = document.createElement('div');
  bottomBar.className =
    'border-t border-white/10 pt-6 flex flex-col sm:flex-row justify-between items-center gap-4 text-xs text-white/45';

  const copy = document.createElement('p');
  copy.className = 'inline-flex items-center flex-wrap justify-center sm:justify-start gap-1.5';
  copy.append(
    document.createTextNode('© 2026 Aeronáutica Simulados • Feito com'),
    createIcon('heart', 'w-3.5 h-3.5 text-accent inline-block'),
    document.createTextNode('em Goiânia, Brasil.')
  );

  const legal = document.createElement('div');
  legal.className = 'flex items-center gap-5';

  const termos = document.createElement('a');
  termos.href = './termos.html';
  termos.className = 'hover:text-white/85 transition-colors';
  termos.textContent = 'Termos de Uso';

  const dot = document.createElement('span');
  dot.className = 'text-white/20';
  dot.textContent = '•';

  const privacidade = document.createElement('a');
  privacidade.href = './privacidade.html';
  privacidade.className = 'hover:text-white/85 transition-colors';
  privacidade.textContent = 'Política de Privacidade';

  legal.append(termos, dot, privacidade);
  bottomBar.append(copy, legal);

  container.append(grid, bottomBar);
  mountEl.replaceChildren(container);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initFooter);
} else {
  initFooter();
}
