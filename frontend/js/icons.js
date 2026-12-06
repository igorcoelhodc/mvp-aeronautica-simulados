// icons.js — Iconografia vetorial padronizada (24x24, stroke 1.75) e utilitários visuais seguros (DOM puro)

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Catálogo de ícones vetoriais minimalistas (24x24, traço fino 1.75).
 * Cada entrada é uma lista de descritores de elementos SVG [tag, attrs].
 */
const ICON_PATHS = {
  airplane: [
    ['path', { d: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z' }],
  ],
  home: [
    ['path', { d: 'm3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }],
    ['polyline', { points: '9 22 9 12 15 12 15 22' }],
  ],
  gauge: [
    ['path', { d: 'm12 14 4-4' }],
    ['path', { d: 'M3.34 19a10 10 0 1 1 17.32 0' }],
  ],
  shield: [
    ['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }],
    ['path', { d: 'm9 12 2 2 4-4' }],
  ],
  layers: [
    ['path', { d: 'm12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z' }],
    ['path', { d: 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65' }],
    ['path', { d: 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65' }],
  ],
  'plus-circle': [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['path', { d: 'M8 12h8' }],
    ['path', { d: 'M12 8v8' }],
  ],
  database: [
    ['ellipse', { cx: '12', cy: '5', rx: '9', ry: '3' }],
    ['path', { d: 'M3 5v14a9 3 0 0 0 18 0V5' }],
    ['path', { d: 'M3 12a9 3 0 0 0 18 0' }],
  ],
  users: [
    ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }],
    ['circle', { cx: '9', cy: '7', r: '4' }],
    ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }],
    ['path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }],
  ],
  user: [
    ['path', { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' }],
    ['circle', { cx: '12', cy: '7', r: '4' }],
  ],
  'user-check': [
    ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }],
    ['circle', { cx: '9', cy: '7', r: '4' }],
    ['polyline', { points: '16 11 18 13 22 9' }],
  ],
  'user-x': [
    ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }],
    ['circle', { cx: '9', cy: '7', r: '4' }],
    ['line', { x1: '17', y1: '8', x2: '22', y2: '13' }],
    ['line', { x1: '22', y1: '8', x2: '17', y2: '13' }],
  ],
  chart: [
    ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16' }],
    ['path', { d: 'm19 9-5 5-4-4-3 3' }],
  ],
  logout: [
    ['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }],
    ['polyline', { points: '16 17 21 12 16 7' }],
    ['line', { x1: '21', y1: '12', x2: '9', y2: '12' }],
  ],
  login: [
    ['path', { d: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4' }],
    ['polyline', { points: '10 17 15 12 10 7' }],
    ['line', { x1: '15', y1: '12', x2: '3', y2: '12' }],
  ],
  lock: [
    ['rect', { width: '18', height: '11', x: '3', y: '11', rx: '2', ry: '2' }],
    ['path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }],
  ],
  key: [
    ['path', { d: 'm15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4' }],
    ['path', { d: 'm21 2-9.6 9.6' }],
    ['circle', { cx: '7.5', cy: '15.5', r: '5.5' }],
  ],
  eye: [
    ['path', { d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0' }],
    ['circle', { cx: '12', cy: '12', r: '3' }],
  ],
  'eye-off': [
    ['path', { d: 'M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49' }],
    ['path', { d: 'M14.084 14.158a3 3 0 0 1-4.242-4.242' }],
    ['path', { d: 'M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143' }],
    ['path', { d: 'm2 2 20 20' }],
  ],
  edit: [
    ['path', { d: 'M12 20h9' }],
    ['path', { d: 'M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z' }],
  ],
  trash: [
    ['path', { d: 'M3 6h18' }],
    ['path', { d: 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6' }],
    ['path', { d: 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2' }],
    ['line', { x1: '10', y1: '11', x2: '10', y2: '17' }],
    ['line', { x1: '14', y1: '11', x2: '14', y2: '17' }],
  ],
  search: [
    ['circle', { cx: '11', cy: '11', r: '8' }],
    ['path', { d: 'm21 21-4.3-4.3' }],
  ],
  copy: [
    ['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2', ry: '2' }],
    ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }],
  ],
  check: [
    ['path', { d: 'M20 6 9 17l-5-5' }],
  ],
  'check-circle': [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['path', { d: 'm9 12 2 2 4-4' }],
  ],
  'x-circle': [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['path', { d: 'm15 9-6 6' }],
    ['path', { d: 'm9 9 6 6' }],
  ],
  'alert-triangle': [
    ['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }],
    ['path', { d: 'M12 9v4' }],
    ['path', { d: 'M12 17h.01' }],
  ],
  info: [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['path', { d: 'M12 16v-4' }],
    ['path', { d: 'M12 8h.01' }],
  ],
  clock: [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['polyline', { points: '12 6 12 12 16 14' }],
  ],
  'zoom-in': [
    ['circle', { cx: '11', cy: '11', r: '8' }],
    ['line', { x1: '21', y1: '21', x2: '16.65', y2: '16.65' }],
    ['line', { x1: '11', y1: '8', x2: '11', y2: '14' }],
    ['line', { x1: '8', y1: '11', x2: '14', y2: '11' }],
  ],
  'chevron-down': [
    ['path', { d: 'm6 9 6 6 6-6' }],
  ],
  'chevron-left': [
    ['path', { d: 'm15 18-6-6 6-6' }],
  ],
  'chevron-right': [
    ['path', { d: 'm9 18 6-6-6-6' }],
  ],
  'arrow-right': [
    ['path', { d: 'M5 12h14' }],
    ['path', { d: 'm12 5 7 7-7 7' }],
  ],
  'arrow-left': [
    ['path', { d: 'm12 19-7-7 7-7' }],
    ['path', { d: 'M19 12H5' }],
  ],
  x: [
    ['path', { d: 'M18 6 6 18' }],
    ['path', { d: 'm6 6 12 12' }],
  ],
  refresh: [
    ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }],
    ['path', { d: 'M21 3v5h-5' }],
    ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }],
    ['path', { d: 'M8 16H3v5' }],
  ],
  sparkles: [
    ['path', { d: 'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z' }],
    ['path', { d: 'M20 3v4' }],
    ['path', { d: 'M22 5h-4' }],
  ],
  upload: [
    ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }],
    ['polyline', { points: '17 8 12 3 7 8' }],
    ['line', { x1: '12', y1: '3', x2: '12', y2: '15' }],
  ],
  image: [
    ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2' }],
    ['circle', { cx: '9', cy: '9', r: '2' }],
    ['path', { d: 'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21' }],
  ],
  menu: [
    ['line', { x1: '4', y1: '6', x2: '20', y2: '6' }],
    ['line', { x1: '4', y1: '12', x2: '20', y2: '12' }],
    ['line', { x1: '4', y1: '18', x2: '20', y2: '18' }],
  ],
  mail: [
    ['rect', { width: '20', height: '16', x: '2', y: '4', rx: '2' }],
    ['path', { d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7' }],
  ],
  instagram: [
    ['rect', { width: '20', height: '20', x: '2', y: '2', rx: '5', ry: '5' }],
    ['path', { d: 'M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z' }],
    ['line', { x1: '17.5', y1: '6.5', x2: '17.51', y2: '6.5' }],
  ],
  heart: [
    ['path', { d: 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z' }],
  ],
  award: [
    ['path', { d: 'm15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526' }],
    ['circle', { cx: '12', cy: '8', r: '6' }],
  ],
  'book-open': [
    ['path', { d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z' }],
    ['path', { d: 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z' }],
  ],
  devices: [
    ['rect', { width: '14', height: '10', x: '2', y: '4', rx: '2' }],
    ['path', { d: 'M6 18h4' }],
    ['path', { d: 'M8 14v4' }],
    ['rect', { width: '6', height: '11', x: '16', y: '9', rx: '1.5' }],
  ],
  play: [
    ['polygon', { points: '6 3 20 12 6 21 6 3' }],
  ],
  'file-text': [
    ['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }],
    ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }],
    ['path', { d: 'M10 9H8' }],
    ['path', { d: 'M16 13H8' }],
    ['path', { d: 'M16 17H8' }],
  ],
  palette: [
    ['circle', { cx: '13.5', cy: '6.5', r: '.5', fill: 'currentColor' }],
    ['circle', { cx: '17.5', cy: '10.5', r: '.5', fill: 'currentColor' }],
    ['circle', { cx: '8.5', cy: '7.5', r: '.5', fill: 'currentColor' }],
    ['circle', { cx: '6.5', cy: '12.5', r: '.5', fill: 'currentColor' }],
    ['path', { d: 'M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z' }],
  ],
};

/**
 * Cria um elemento SVG inline padronizado de forma 100% segura via DOM.
 */
export function createIcon(name, className = 'w-5 h-5') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className ? `aa-icon ${className}` : 'aa-icon');

  const shapes = ICON_PATHS[name] || ICON_PATHS.info;
  for (const [tag, attrs] of shapes) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [attr, val] of Object.entries(attrs)) {
      node.setAttribute(attr, val);
    }
    svg.appendChild(node);
  }

  return svg;
}

/**
 * Renderiza um banner de feedback contextual com ícone SVG e texto seguro (textContent).
 */
export function renderFeedbackBanner(el, message, type = 'error') {
  if (!el) return;

  if (!message) {
    el.classList.add('hidden');
    el.replaceChildren();
    return;
  }

  el.classList.remove(
    'hidden',
    'feedback-banner-error',
    'feedback-banner-success',
    'feedback-banner-warning',
    'feedback-banner-info',
    'bg-red-50',
    'text-red-700',
    'border-red-200',
    'bg-emerald-50',
    'text-emerald-700',
    'border-emerald-200',
    'bg-amber-50',
    'text-amber-800',
    'border-amber-200'
  );
  el.classList.add('feedback-banner');

  let iconName = 'alert-triangle';
  if (type === 'success') {
    el.classList.add('feedback-banner-success');
    iconName = 'check-circle';
  } else if (type === 'warning') {
    el.classList.add('feedback-banner-warning');
    iconName = 'alert-triangle';
  } else if (type === 'info') {
    el.classList.add('feedback-banner-info');
    iconName = 'info';
  } else {
    el.classList.add('feedback-banner-error');
    iconName = 'x-circle';
  }

  const iconEl = createIcon(iconName, 'w-5 h-5 shrink-0 mt-0.5');
  const textSpan = document.createElement('span');
  textSpan.className = 'flex-1';
  textSpan.textContent = message;

  el.replaceChildren(iconEl, textSpan);
}

/**
 * Adiciona botão mostrar/ocultar senha em qualquer input[type="password"] de forma idempotente.
 */
export function attachPasswordToggle(inputEl) {
  if (!inputEl || inputEl.dataset.passwordToggleBound === '1') {
    return;
  }
  inputEl.dataset.passwordToggleBound = '1';
  inputEl.classList.add('password-toggle-input');

  const parent = inputEl.parentElement;
  if (!parent) return;

  let wrapper = parent;
  if (!parent.classList.contains('password-toggle-wrap')) {
    wrapper = document.createElement('div');
    wrapper.className = 'password-toggle-wrap';
    parent.insertBefore(wrapper, inputEl);
    wrapper.appendChild(inputEl);
  }

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'password-toggle-btn';
  toggleBtn.setAttribute('aria-label', 'Mostrar senha');
  toggleBtn.setAttribute('title', 'Mostrar senha');
  toggleBtn.appendChild(createIcon('eye', 'w-4 h-4'));

  toggleBtn.addEventListener('click', () => {
    const isHidden = inputEl.type === 'password';
    inputEl.type = isHidden ? 'text' : 'password';
    toggleBtn.setAttribute('aria-label', isHidden ? 'Ocultar senha' : 'Mostrar senha');
    toggleBtn.setAttribute('title', isHidden ? 'Ocultar senha' : 'Mostrar senha');
    toggleBtn.replaceChildren(createIcon(isHidden ? 'eye-off' : 'eye', 'w-4 h-4'));
  });

  wrapper.appendChild(toggleBtn);
}

/**
 * Sistema de Toasts flutuantes discretos (sem bloquear a interface).
 */
let toastViewportEl = null;

function ensureToastViewport() {
  if (toastViewportEl && document.body.contains(toastViewportEl)) {
    return toastViewportEl;
  }
  toastViewportEl = document.createElement('div');
  toastViewportEl.className = 'toast-viewport';
  toastViewportEl.setAttribute('aria-live', 'polite');
  toastViewportEl.setAttribute('aria-atomic', 'false');
  document.body.appendChild(toastViewportEl);
  return toastViewportEl;
}

export function showToast(message, type = 'info', duration = 3800) {
  if (!message) return;
  const viewport = ensureToastViewport();

  const card = document.createElement('div');
  card.setAttribute('role', 'status');

  let iconName = 'info';
  let iconColorClass = 'text-primary';
  let variantClass = 'toast-card-info';

  if (type === 'success') {
    iconName = 'check-circle';
    iconColorClass = 'text-emerald-600';
    variantClass = 'toast-card-success';
  } else if (type === 'error') {
    iconName = 'x-circle';
    iconColorClass = 'text-red-600';
    variantClass = 'toast-card-error';
  } else if (type === 'warning') {
    iconName = 'alert-triangle';
    iconColorClass = 'text-amber-600';
    variantClass = 'toast-card-warning';
  }

  card.className = `toast-card ${variantClass}`;

  const iconWrap = document.createElement('span');
  iconWrap.className = `shrink-0 mt-0.5 ${iconColorClass}`;
  iconWrap.appendChild(createIcon(iconName, 'w-5 h-5'));

  const msgEl = document.createElement('p');
  msgEl.className = 'flex-1 text-carbon m-0';
  msgEl.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'shrink-0 text-carbon/40 hover:text-carbon transition-colors p-0.5 rounded';
  closeBtn.setAttribute('aria-label', 'Fechar notificação');
  closeBtn.appendChild(createIcon('x', 'w-4 h-4'));

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    card.classList.add('is-leaving');
    window.setTimeout(() => {
      card.remove();
    }, 190);
  };

  closeBtn.addEventListener('click', dismiss);
  card.append(iconWrap, msgEl, closeBtn);
  viewport.appendChild(card);

  if (duration > 0) {
    window.setTimeout(dismiss, duration);
  }
}

/**
 * Modal de Confirmação acessível (substitui window.confirm nativo).
 * Garante instância única, fecha com Escape/backdrop resolvendo false e limpa DOM + listeners.
 */
let activeConfirmCleanup = null;

export function confirmAction({
  title = 'Confirmar ação',
  message = 'Deseja realmente prosseguir?',
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  variant = 'primary',
} = {}) {
  if (typeof activeConfirmCleanup === 'function') {
    activeConfirmCleanup(false);
  }

  return new Promise((resolve) => {
    const previouslyFocused = document.activeElement;

    const backdrop = document.createElement('div');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'aero-confirm-title');
    backdrop.className =
      'fixed inset-0 z-[150] bg-carbon/70 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 modal-backdrop-anim';

    const panel = document.createElement('div');
    panel.className =
      'relative w-full max-w-md glass-strong rounded-[1.75rem] p-6 sm:p-7 shadow-2xl border border-white/80 space-y-4 modal-panel-anim';

    const header = document.createElement('div');
    header.className = 'flex items-start gap-3.5';

    const iconBadge = document.createElement('div');
    const isDanger = variant === 'danger';
    const isWarning = variant === 'warning';
    iconBadge.className = isDanger
      ? 'w-11 h-11 rounded-2xl bg-red-50 text-red-600 border border-red-100 flex items-center justify-center shrink-0'
      : isWarning
        ? 'w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center shrink-0'
        : 'w-11 h-11 rounded-2xl bg-primary/10 text-primary border border-primary/15 flex items-center justify-center shrink-0';
    iconBadge.appendChild(
      createIcon(isDanger || isWarning ? 'alert-triangle' : 'info', 'w-5 h-5')
    );

    const textCol = document.createElement('div');
    textCol.className = 'space-y-1 flex-1';

    const titleEl = document.createElement('h3');
    titleEl.id = 'aero-confirm-title';
    titleEl.className = 'font-poppins font-bold text-lg text-carbon leading-snug';
    titleEl.textContent = title;

    const msgEl = document.createElement('p');
    msgEl.className = 'text-sm text-carbon/75 leading-relaxed';
    msgEl.textContent = message;

    textCol.append(titleEl, msgEl);
    header.append(iconBadge, textCol);

    const actions = document.createElement('div');
    actions.className = 'flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-secondary';
    cancelBtn.textContent = cancelText;

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = isDanger
      ? 'btn btn-danger-solid'
      : isWarning
        ? 'btn btn-accent'
        : 'btn btn-primary';
    confirmBtn.textContent = confirmText;

    actions.append(cancelBtn, confirmBtn);
    panel.append(header, actions);
    backdrop.appendChild(panel);

    let settled = false;
    const closeAndResolve = (result) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
      if (activeConfirmCleanup === closeAndResolve) {
        activeConfirmCleanup = null;
      }
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        try {
          previouslyFocused.focus();
        } catch {
          // Ignora se o elemento anterior não estiver mais no DOM
        }
      }
      resolve(result);
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeAndResolve(false);
      }
    };

    cancelBtn.addEventListener('click', () => closeAndResolve(false));
    confirmBtn.addEventListener('click', () => closeAndResolve(true));
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) {
        closeAndResolve(false);
      }
    });

    activeConfirmCleanup = closeAndResolve;
    document.addEventListener('keydown', onKeyDown);
    document.body.appendChild(backdrop);
    confirmBtn.focus();
  });
}
