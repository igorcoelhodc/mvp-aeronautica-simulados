// footer.js — Rodapé semântico (.aero-footer) compartilhado entre todas as páginas (zero cores hardcoded)

import { createIcon } from './icons.js';

function createFooterLink(href, labelText, iconName = '') {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.href = href;
  a.className = 'aero-footer-link';

  if (iconName) {
    a.appendChild(createIcon(iconName, 'w-4 h-4 shrink-0 aero-footer-brand-accent'));
  }
  const labelSpan = document.createElement('span');
  labelSpan.className = 'min-w-0';
  labelSpan.textContent = labelText;
  a.appendChild(labelSpan);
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

  mountEl.className = `aero-footer${isAppShell ? ' footer-app-shell' : ''}`;

  const container = document.createElement('div');
  container.className = 'aero-shell';

  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 md:grid-cols-12 gap-10 pb-10';

  // Coluna 1 (5 cols): Marca e propósito
  const brandCol = document.createElement('div');
  brandCol.className = 'md:col-span-5 min-w-0 space-y-4';

  const brandLink = document.createElement('a');
  brandLink.href = './index.html';
  brandLink.className = 'inline-flex items-center gap-2.5 min-h-[44px] group no-underline';

  const iconBadge = document.createElement('span');
  iconBadge.className = 'aero-footer-brand-badge';
  iconBadge.appendChild(createIcon('airplane', 'w-5 h-5'));

  const brandName = document.createElement('span');
  brandName.className = 'font-poppins font-bold text-xl tracking-tight';
  brandName.append(document.createTextNode('Aeronáutica'));

  const brandHighlight = document.createElement('span');
  brandHighlight.className = 'aero-footer-brand-accent ml-0.5';
  brandHighlight.textContent = 'Simulados';
  brandName.appendChild(brandHighlight);

  brandLink.append(iconBadge, brandName);

  const desc = document.createElement('p');
  desc.className = 'aero-footer-muted text-sm max-w-md leading-relaxed';
  desc.textContent =
    'Simulados preparatórios e Decks de revisão para provas teóricas da ANAC e Ground School de aeronaves.';

  brandCol.append(brandLink, desc);

  // Coluna 2 (3 cols): Navegação rápida
  const platCol = document.createElement('div');
  platCol.className = 'md:col-span-3 min-w-0';

  const platTitle = document.createElement('h4');
  platTitle.className = 'aero-footer-heading';
  platTitle.textContent = 'Plataforma';

  const platList = document.createElement('ul');
  platList.className = 'space-y-1.5 text-sm list-none p-0 m-0';
  platList.append(
    createFooterLink('./index.html', 'Início'),
    createFooterLink('./login.html', 'Entrar ou criar conta'),
    createFooterLink('./dashboard.html', 'Painel de simulados'),
    createFooterLink('./estudos.html', 'Decks')
  );
  platCol.append(platTitle, platList);

  // Coluna 3 (4 cols): Contato
  const contactCol = document.createElement('div');
  contactCol.className = 'md:col-span-4 min-w-0';

  const contactTitle = document.createElement('h4');
  contactTitle.className = 'aero-footer-heading';
  contactTitle.textContent = 'Contato';

  const contactList = document.createElement('ul');
  contactList.className = 'space-y-1.5 text-sm list-none p-0 m-0';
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

  // Barra inferior
  const bottomBar = document.createElement('div');
  bottomBar.className =
    'aero-footer-divider pt-6 flex flex-col sm:flex-row justify-between items-center gap-4 text-xs aero-footer-muted';

  const copy = document.createElement('p');
  copy.className = 'inline-flex items-center flex-wrap justify-center sm:justify-start gap-1.5 m-0';
  copy.append(
    document.createTextNode('© 2026 Aeronáutica Simulados • Feito com'),
    createIcon('heart', 'w-3.5 h-3.5 aero-footer-brand-accent inline-block'),
    document.createTextNode('em Goiânia, Brasil.')
  );

  const legal = document.createElement('div');
  legal.className = 'flex items-center gap-4';

  const termos = document.createElement('a');
  termos.href = './termos.html';
  termos.className = 'aero-footer-link min-h-[44px]';
  termos.textContent = 'Termos de Uso';

  const dot = document.createElement('span');
  dot.setAttribute('aria-hidden', 'true');
  dot.textContent = '•';

  const privacidade = document.createElement('a');
  privacidade.href = './privacidade.html';
  privacidade.className = 'aero-footer-link min-h-[44px]';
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
