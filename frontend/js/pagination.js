// pagination.js — Helper reutilizável de paginação espelhada (Topo + Rodapé) sem IDs duplicados

/**
 * Cria controles de paginação espelhados no topo e no rodapé de uma lista.
 * Toda interatividade usa referências diretas de DOM (zero handlers inline e zero IDs duplicados).
 */
export function createMirroredPagination({
  topContainer = null,
  bottomContainer = null,
  scrollTarget = null,
  pageSizes = [5, 10, 20],
  defaultPageSize = 10,
  itemLabel = ['item', 'itens'],
  onChange = () => {},
} = {}) {
  const normalizedSizes = Array.isArray(pageSizes) && pageSizes.length ? pageSizes : [10];
  const minPageSize = Math.min(...normalizedSizes);

  let state = {
    page: 1,
    pageSize: normalizedSizes.includes(defaultPageSize) ? defaultPageSize : normalizedSizes[0],
    total: 0,
    totalPages: 0,
  };

  function formatCountLabel(total) {
    const [singular, plural] = itemLabel;
    return `${total} ${total === 1 ? singular : plural}`;
  }

  function buildBar(position) {
    const wrap = document.createElement('div');
    wrap.className =
      position === 'top'
        ? 'flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-theme min-w-0'
        : 'flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-theme min-w-0';

    const infoEl = document.createElement('p');
    infoEl.className = 'text-xs sm:text-sm font-medium text-theme-muted tabular-nums m-0';

    const controls = document.createElement('div');
    controls.className = 'flex flex-wrap items-center gap-2 min-w-0';

    const sizeWrap = document.createElement('label');
    sizeWrap.className = 'inline-flex items-center gap-2 text-xs font-poppins font-semibold text-theme-muted';

    const sizeText = document.createElement('span');
    sizeText.textContent = 'Por página:';

    const sizeSelect = document.createElement('select');
    sizeSelect.className = 'aero-select !w-auto !py-1.5 !px-3 tabular-nums';
    sizeSelect.setAttribute('aria-label', 'Selecionar itens por página');
    normalizedSizes.forEach((sz) => {
      const opt = document.createElement('option');
      opt.value = String(sz);
      opt.textContent = String(sz);
      if (sz === state.pageSize) opt.selected = true;
      sizeSelect.appendChild(opt);
    });

    sizeWrap.append(sizeText, sizeSelect);

    const navBtns = document.createElement('div');
    navBtns.className = 'flex items-center gap-2 flex-1 sm:flex-initial';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'aero-btn flex-1 sm:flex-initial !px-3.5';
    prevBtn.dataset.variant = 'secondary';
    prevBtn.dataset.size = 'sm';
    prevBtn.setAttribute('aria-label', 'Página anterior');
    prevBtn.textContent = 'Anterior';

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'aero-btn flex-1 sm:flex-initial !px-3.5';
    nextBtn.dataset.variant = 'secondary';
    nextBtn.dataset.size = 'sm';
    nextBtn.setAttribute('aria-label', 'Próxima página');
    nextBtn.textContent = 'Próxima';

    navBtns.append(prevBtn, nextBtn);
    controls.append(sizeWrap, navBtns);
    wrap.append(infoEl, controls);

    sizeSelect.addEventListener('change', () => {
      const nextSize = Number(sizeSelect.value) || state.pageSize;
      state.pageSize = nextSize;
      state.page = 1;
      syncBars();
      onChange({ page: state.page, pageSize: state.pageSize, source: position });
      if (position === 'bottom') {
        scrollTarget?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    prevBtn.addEventListener('click', () => {
      if (state.page <= 1) return;
      state.page -= 1;
      syncBars();
      onChange({ page: state.page, pageSize: state.pageSize, source: position });
      if (position === 'bottom') {
        scrollTarget?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    nextBtn.addEventListener('click', () => {
      if (state.page >= state.totalPages) return;
      state.page += 1;
      syncBars();
      onChange({ page: state.page, pageSize: state.pageSize, source: position });
      if (position === 'bottom') {
        scrollTarget?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    return { wrap, infoEl, sizeSelect, prevBtn, nextBtn };
  }

  const bars = [];
  if (topContainer) {
    const bar = buildBar('top');
    topContainer.replaceChildren(bar.wrap);
    topContainer.classList.add('hidden');
    bars.push({ container: topContainer, ...bar });
  }
  if (bottomContainer) {
    const bar = buildBar('bottom');
    bottomContainer.replaceChildren(bar.wrap);
    bottomContainer.classList.add('hidden');
    bars.push({ container: bottomContainer, ...bar });
  }

  function syncBars() {
    const shouldShow =
      state.total > 0 && (state.totalPages > 1 || state.total > minPageSize);

    bars.forEach(({ container, infoEl, sizeSelect, prevBtn, nextBtn }) => {
      container.classList.toggle('hidden', !shouldShow);
      if (!shouldShow) return;

      const safeTotalPages = Math.max(1, state.totalPages);
      infoEl.textContent = `Página ${state.page} de ${safeTotalPages} • ${formatCountLabel(state.total)}`;
      sizeSelect.value = String(state.pageSize);
      prevBtn.disabled = state.page <= 1;
      nextBtn.disabled = state.page >= safeTotalPages;
    });
  }

  return {
    getState() {
      return {
        page: state.page,
        pageSize: state.pageSize,
        total: state.total,
        totalPages: state.totalPages,
      };
    },
    reset() {
      state.page = 1;
    },
    setPage(nextPage) {
      state.page = Math.max(1, Number(nextPage) || 1);
    },
    update({ page = state.page, pageSize = state.pageSize, total = 0, totalPages = null } = {}) {
      state.pageSize = Number(pageSize) || state.pageSize;
      state.total = Math.max(0, Number(total) || 0);
      const computedPages =
        totalPages !== null && totalPages !== undefined
          ? Number(totalPages)
          : state.total > 0
            ? Math.ceil(state.total / state.pageSize)
            : 0;
      state.totalPages = Math.max(0, computedPages);
      state.page = state.totalPages > 0 ? Math.min(Math.max(1, Number(page) || 1), state.totalPages) : 1;
      syncBars();
    },
  };
}
