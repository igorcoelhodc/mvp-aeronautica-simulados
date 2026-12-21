# Aero Design System — Guia de Preparação para Migração React + TypeScript

Este documento consolida o contrato visual e estrutural estabelecido nas Fatias **27A** e **27B** (`frontend/design-tokens.json`, `frontend/css/theme.css` e primitivas `.aero-*`) para viabilizar uma migração incremental do front-end estático atual para **React + Vite + TypeScript** sem alterar contratos da API Go nem interromper a operação.

---

## 1. Catálogo de Primitivas `.aero-*` → Componentes React

Todas as primitivas CSS utilizam atributos `data-variant`, `data-size` e `data-state` para mapear diretamente para props tipadas em React:

| Primitiva CSS (`theme.css`) | Componente React | Props Principais (`variant`, `size`, `state`) | Observações / Acessibilidade |
| :--- | :--- | :--- | :--- |
| `.aero-shell`, `.aero-main` | `<AppShell>` | `maxWidth?: '4xl' \| '7xl'`, `children` | Container principal com `pb-24 md:pb-16` para acomodar a Bottom Nav mobile. |
| `#app-navbar` (`navbar.js`) | `<TopBar>` | `user`, `activeRoute`, `onOpenThemeModal` | Preservar `data-tour="nav-estudos"` (`./estudos.html`) e `data-tour="menu-aparencia"`. |
| `.aero-bottom-nav` (`navbar.js`) | `<BottomNav>` | `items`, `activeRoute` | Alvos mínimos `44×44px`, oculto em `md+`. |
| `.aero-btn` | `<Button>` | `variant: 'primary' \| 'secondary' \| 'ghost' \| 'danger' \| 'nominal' \| 'caution'`, `size?: 'sm' \| 'md' \| 'lg'`, `loading?: boolean` | `min-height: 44px` garantido; spinner acessível sem layout shift. |
| `.aero-icon-btn` | `<IconButton>` | `ariaLabel: string`, `variant?: 'ghost' \| 'secondary'`, `onClick` | Hit target mínimo `44×44px`. |
| `.aero-segmented` | `<SegmentedControl>` | `options`, `value`, `onChange` | `role="tablist"` / `aria-selected`, usado em Login/Cadastro. |
| `.aero-panel`, `.aero-surface`, `.aero-surface-glass` | `<Card>` | `variant: 'panel' \| 'surface' \| 'glass'`, `padding?: 'sm' \| 'md' \| 'lg'` | Superfícies em camadas semânticas (Apple HIG × Garmin Cockpit). |
| `.aero-badge` | `<Badge>` | `variant: 'accent' \| 'nominal' \| 'caution' \| 'warning' \| 'neutral'`, `wrap?: boolean` | Contraste WCAG AA validado nos 5 temas; `data-wrap="true"` permite quebra limpa em mobile estreito. |
| `.aero-kpi`, `.aero-kpi-value`, `.aero-kpi-label` | `<KPICard>` | `label`, `value`, `detail?`, `tone?: 'primary' \| 'accent' \| 'nominal'` | Usa `tabular-nums` + stack monoespaçada/técnica. |
| `.aero-meter`, `.aero-meter-fill` | `<Meter>` | `valuePct: number`, `tone: 'accent' \| 'nominal' \| 'caution' \| 'warning'` | Barra de progresso pura CSS (sem libs externas). |
| `.aero-table-wrap`, `.aero-table`, `.aero-table-fade` | `<DataTable>` | `columns`, `rows`, `emptyState` | Scroll horizontal contido com fade lateral; `tabular-nums` via `.aero-readout`. |
| `.flashcard-stack-wrap`, `.flashcard-3d-scene`, `.flashcard-3d-inner` | `<FlashcardStage>` | `card`, `flipped`, `onFlip`, `onPrev`, `onNext`, `onEvaluate` | Palco de altura fixa (`overscroll-behavior: contain`, reset de `scrollTop`), botões ancorados (`Errei · Quase · Sei`), `data-tour="estudos-card"`. |
| `.aero-modal-backdrop`, `.aero-modal` | `<Modal>` | `open`, `onClose`, `title`, `size?: 'sm' \| 'md' \| 'lg'` | Foco preso (`focus trap`), fechamento por `Esc` e backdrop (`display` isolado via `:where()`). |
| `.aero-toast` (`confirm.js` / `estudos.js`) | `<Toast>` | `message`, `variant: 'info' \| 'nominal' \| 'caution' \| 'warning'` | Região `aria-live="polite"` não bloqueante. |
| `.aero-empty` | `<EmptyState>` | `icon`, `title`, `description`, `action?` | Borda tracejada semântica + CTA opcional. |
| `.aero-field`, `.aero-input`, `.aero-select`, `.aero-textarea` | `<Input>`, `<Select>`, `<Textarea>` | `label`, `error?`, `size?: 'sm' \| 'md'` | `font-size: 16px` em `< 640px` (evita auto-zoom iOS Safari); `.aero-field` isolado com `:where()` para respeitar `.hidden`. |
| `.aero-reading` | `<ReadingColumn>` | `children` | Limita largura de leitura (`max-width: 65ch`) em enunciados e gabaritos. |
| `.aero-deck-grid`, `.aero-deck-readout` | `<DeckGrid>`, `<DeckReadout>` | `decks`, `originLabel`, `counterLabel` | Grade unificada (`1`/`2`/`3` cols) com `min-width: 0` nos filhos e readout compacto do palco de estudo (`tabular-nums`). |
| `.aero-master-detail`, `.aero-deck-list-item` | `<DeckMasterDetail>` | `view: 'list' \| 'detail'`, `items` | Layout master–detail (`320px 1fr` em `>= 1024px`) com troca fluida lista/editor no mobile via `data-view`. |
| `.aero-community-grid`, `.aero-community-card` | `<CommunityDeckGrid>`, `<CommunityDeckCard>` | `decks`, `onPreview`, `onToggleSave` | Grade simétrica (`1`/`2` cols) com rodapé ancorado (`margin-top: auto`) e `overflow-wrap: break-word` (Regra 35 via `:where()`). |

---

## 2. Consumo de `frontend/design-tokens.json` no Vite + React

O arquivo `frontend/design-tokens.json` é validado 1:1 contra `frontend/css/theme.css` por `scripts/check-design-tokens.py`.

### 2.1 Importação em TypeScript / Vite
Como o Vite suporta importação direta de JSON com tree-shaking e tipagem inferida:

```ts
// src/theme/tokens.ts
import rawTokens from '../../../frontend/design-tokens.json';

export type ThemeSlug = keyof typeof rawTokens.themes;
export const THEME_SLUGS: ThemeSlug[] = ['padrao', 'noturna', 'radar', 'patrouille', 'fumaca'];

export function applyTheme(slug: ThemeSlug): void {
  const theme = rawTokens.themes[slug] ?? rawTokens.themes.padrao;
  if (slug === 'padrao') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', slug);
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && theme.themeColor) {
    meta.setAttribute('content', theme.themeColor);
  }
}
```

### 2.2 Uso em CSS Variables / Tailwind CSS
- **CSS Variables:** importar `frontend/css/theme.css` no `main.tsx` garante compatibilidade imediata com todos os 5 temas (`padrao`, `noturna`, `radar`, `patrouille`, `fumaca`) sem duplicar regras.
- **Tailwind (`tailwind.config.js`):** mapear cores semânticas para `var(--aero-*)` (ex.: `primary: 'var(--aero-primary)'`, `surface: 'var(--aero-bg-surface)'`) mantendo `theme.css` como única fonte de verdade em runtime.
- **Gráficos Canvas (`dashboard.js`, `admin.js`):** ler tokens computados via `getComputedStyle(document.documentElement).getPropertyValue('--aero-primary')` para adaptar cores automaticamente ao trocar de tema.

---

## 3. Inventário de Endpoints `/api/*` por Página

Todos os endpoints utilizam sessão via cookie `HttpOnly` + header `X-CSRF-Token` / `X-Requested-With: XMLHttpRequest` nas rotas mutáveis (`POST`, `PUT`, `PATCH`, `DELETE`):

| Página Atual | Endpoints Consumidos | Observações |
| :--- | :--- | :--- |
| **Global (Shell / Auth / Tour)** | `GET /api/auth/me`, `POST /api/auth/logout`, `PATCH /api/me/preferencias`, `POST /api/analytics/pageview` | `preferencias` persiste `tema_preferido` e `onboarding_estado` (`novidade_vista`, `tours_vistos`). |
| **`login.html` (`auth.js`)** | `POST /api/auth/login`, `POST /api/auth/register` | Alternância Login/Cadastro; redireciona `ADMIN`/`INSTRUTOR` ou `ALUNO` ao `dashboard.html`. |
| **`dashboard.html` (`dashboard.js`)** | `GET /api/cursos`, `GET /api/categorias`, `GET /api/simulados`, `GET /api/simulados/resumo-categorias`, `POST /api/simulados`, `POST /api/auth/change-password` | Filtro cascata Curso → Licença → Matéria; histórico paginado e evolução em canvas. |
| **`simulado.html` (`simulado.js`)** | `GET /api/simulados/{id}`, `POST /api/simulados/{id}/finalizar` | Modos `EM_ANDAMENTO` (cronômetro regressivo + mapa de questões + persistência local) e `FINALIZADO` (gabarito comentado + `referencia`). |
| **`estudos.html` (`estudos.js` — Deck)** | `GET /api/cursos`, `GET /api/estudos/resumo`, `GET /api/estudos/decks`, `POST /api/estudos/decks`, `POST /api/estudos/decks/autorais`, `PUT/DELETE /api/estudos/decks/{id}`, `GET/POST/PUT/DELETE /api/estudos/decks/{id}/cartas*`, `GET /api/estudos/decks/comunidade`, `GET/POST /api/estudos/decks/compartilhados/{shareCode}*`, `DELETE /api/estudos/decks/salvos/{deckId}`, `POST /api/estudos/decks/{id}/estudar`, `POST /api/estudos/decks/cartas/{cartaId}/avaliar`, `POST /api/estudos/decks/{id}/denunciar`, `POST /api/estudos/flashcards/gerar`, `POST /api/estudos/revisoes` | Rótulo isolado **Deck** na navegação/título e plural com complemento (`Meus Decks`, `Decks da Comunidade`, `Decks salvos`); cotas por perfil; fila local resiliente para `/revisoes`; imagens `/uploads/` validadas antes do lightbox. |
| **`admin.html` (`admin.js`)** | `GET/POST/PUT/DELETE /api/admin/cursos`, `GET/POST/PATCH /api/admin/categorias`, `GET/POST/PUT/PATCH/DELETE /api/admin/questoes`, `POST /api/admin/upload`, `GET/POST/PATCH /api/admin/alunos`, `GET /api/admin/analytics/resumo`, `GET /api/admin/metricas?dias=7\|30\|90`, `GET /api/admin/decks`, `PUT /api/admin/decks/{id}/moderacao` | Painéis restritos a `ADMIN` (`categorias`, `alunos`, `metricas`, `metricas-saude`, `admin-decks-moderacao`) vs `INSTRUTOR` (`nova-questao`, `banco-questoes` sem disparar `GET /api/admin/decks`). |

---

## 4. Checklist de Migração Incremental (Zero Downtime)

1. **Setup do pacote Vite (`frontend-react/`):** configurar build gerando bundle estático compatível com `Caddyfile.prod` (`script-src 'self'`, zero CDN, zero inline scripts).
2. **Camada de API (`src/api/client.ts`):** centralizar `credentials: 'same-origin'`, injeção automática de `X-CSRF-Token` e tratamento padronizado de `401`/`403`/`409`.
3. **Migração por rota (ordem sugerida de menor risco):**
   - Fase R1: `login` + Shell (`<AppShell>`, `<TopBar>`, `<BottomNav>`, `<ThemeModal>`).
   - Fase R2: `dashboard` + `estudos` (Deck, preservando palco fixo, `overscroll-behavior: contain` e contratos `data-tour`).
   - Fase R3: `simulado` (preservando rascunho em `localStorage`, timer e lightbox `/uploads/`).
   - Fase R4: `admin` (6 módulos incluindo `Métricas & Saúde`).
4. **Gate contínuo de qualidade:** manter `python3 scripts/check-design-tokens.py` e suíte Playwright (5 temas × 3 breakpoints × CSP estrita) no CI antes de substituir os `.html` estáticos no `Caddyfile`.
