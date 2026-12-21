package study

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"aeronautica-simulados/backend/internal/observability"

	"github.com/go-chi/chi/v5"
)

func handleStudyError(w http.ResponseWriter, err error, fallbackMsg string) {
	var valErr *ValidationError
	if errors.As(err, &valErr) {
		writeJSONError(w, http.StatusBadRequest, valErr.Message)
		return
	}
	switch {
	case errors.Is(err, ErrDeckNotFound), errors.Is(err, ErrCardNotFound):
		writeJSONError(w, http.StatusNotFound, "Recurso não encontrado.")
	case errors.Is(err, ErrForbidden):
		writeJSONError(w, http.StatusForbidden, "Você não tem permissão para acessar ou alterar este deck.")
	case errors.Is(err, ErrDeckHiddenByModeration):
		writeJSONError(w, http.StatusForbidden, "Este deck foi ocultado pela moderação e não pode ser compartilhado.")
	case errors.Is(err, ErrDeckLimitReached), errors.Is(err, ErrCardLimitReached), errors.Is(err, ErrSavedDeckLimitReached), errors.Is(err, ErrAlreadyReported), errors.Is(err, ErrShareCodeConflict):
		writeJSONError(w, http.StatusConflict, err.Error())
	case errors.Is(err, ErrCannotSaveOwnDeck):
		writeJSONError(w, http.StatusBadRequest, err.Error())
	default:
		writeJSONError(w, http.StatusInternalServerError, fallbackMsg)
	}
}

// CreateAuthorialDeck trata POST /api/estudos/decks/autorais.
func (h *Handler) CreateAuthorialDeck(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var req CreateAuthorialDeckInput
	if err := decodeStrictJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	deck, err := h.service.CreateAuthorialDeck(r.Context(), claims.Subject, claims.Perfil, req)
	if err != nil {
		handleStudyError(w, err, "Erro ao criar deck autoral.")
		return
	}

	writeJSON(w, http.StatusCreated, deck)
}

// UpdateAuthorialDeck trata PUT /api/estudos/decks/{id}.
func (h *Handler) UpdateAuthorialDeck(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var req UpdateDeckInput
	if err := decodeStrictJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	deckID := chi.URLParam(r, "id")
	deck, err := h.service.UpdateAuthorialDeck(r.Context(), claims.Subject, claims.Perfil, deckID, req)
	if err != nil {
		handleStudyError(w, err, "Erro ao atualizar deck autoral.")
		return
	}

	writeJSON(w, http.StatusOK, deck)
}

// ListDeckCards trata GET /api/estudos/decks/{id}/cartas.
func (h *Handler) ListDeckCards(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	deckID := chi.URLParam(r, "id")
	cards, err := h.service.ListDeckCards(r.Context(), claims.Subject, deckID)
	if err != nil {
		handleStudyError(w, err, "Erro ao listar cartas do deck.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{"cartas": cards})
}

// CreateDeckCard trata POST /api/estudos/decks/{id}/cartas.
func (h *Handler) CreateDeckCard(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var req DeckCardInput
	if err := decodeStrictJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	deckID := chi.URLParam(r, "id")
	card, err := h.service.CreateDeckCard(r.Context(), claims.Subject, claims.Perfil, deckID, req)
	if err != nil {
		handleStudyError(w, err, "Erro ao adicionar carta ao deck.")
		return
	}

	writeJSON(w, http.StatusCreated, card)
}

// UpdateDeckCard trata PUT /api/estudos/decks/{id}/cartas/{cartaId}.
func (h *Handler) UpdateDeckCard(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var req DeckCardInput
	if err := decodeStrictJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	deckID := chi.URLParam(r, "id")
	cartaID := chi.URLParam(r, "cartaId")
	card, err := h.service.UpdateDeckCard(r.Context(), claims.Subject, deckID, cartaID, req)
	if err != nil {
		handleStudyError(w, err, "Erro ao atualizar carta.")
		return
	}

	writeJSON(w, http.StatusOK, card)
}

// DeleteDeckCard trata DELETE /api/estudos/decks/{id}/cartas/{cartaId}.
func (h *Handler) DeleteDeckCard(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	deckID := chi.URLParam(r, "id")
	cartaID := chi.URLParam(r, "cartaId")
	if err := h.service.DeleteDeckCard(r.Context(), claims.Subject, deckID, cartaID); err != nil {
		handleStudyError(w, err, "Erro ao remover carta.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

// GetSharedDeckPreview trata GET /api/estudos/decks/compartilhados/{shareCode}.
func (h *Handler) GetSharedDeckPreview(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	shareCode := chi.URLParam(r, "shareCode")
	preview, err := h.service.GetSharedDeckPreview(r.Context(), claims.Subject, shareCode)
	if err != nil {
		handleStudyError(w, err, "Erro ao consultar deck compartilhado.")
		return
	}

	writeJSON(w, http.StatusOK, preview)
}

// SaveSharedDeck trata POST /api/estudos/decks/compartilhados/{shareCode}/salvar.
func (h *Handler) SaveSharedDeck(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	shareCode := chi.URLParam(r, "shareCode")
	deck, err := h.service.SaveSharedDeck(r.Context(), claims.Subject, claims.Perfil, shareCode)
	if err != nil {
		handleStudyError(w, err, "Erro ao salvar deck compartilhado.")
		return
	}

	writeJSON(w, http.StatusOK, deck)
}

// RemoveThirdPartySavedDeck trata DELETE /api/estudos/decks/salvos/{deckId}.
func (h *Handler) RemoveThirdPartySavedDeck(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	deckID := chi.URLParam(r, "deckId")
	if err := h.service.RemoveThirdPartySavedDeck(r.Context(), claims.Subject, deckID); err != nil {
		handleStudyError(w, err, "Erro ao remover deck salvo.")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"status": "removed"})
}

// ListCommunityDecks trata GET /api/estudos/decks/comunidade.
func (h *Handler) ListCommunityDecks(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	page := 1
	if rawPage := strings.TrimSpace(r.URL.Query().Get("page")); rawPage != "" {
		parsed, err := strconv.Atoi(rawPage)
		if err != nil || parsed < 1 {
			writeJSONError(w, http.StatusBadRequest, "Parâmetro page inválido.")
			return
		}
		page = parsed
	}

	resp, err := h.service.ListCommunityDecks(r.Context(), claims.Subject, CommunityDeckFilter{
		CursoID:     r.URL.Query().Get("curso_id"),
		AutorPerfil: r.URL.Query().Get("autor_perfil"),
		Query:       r.URL.Query().Get("q"),
		Page:        page,
		PageSize:    12,
	})
	if err != nil {
		handleStudyError(w, err, "Erro ao listar decks da comunidade.")
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

// StudyAuthorialDeck trata POST /api/estudos/decks/{id}/estudar.
func (h *Handler) StudyAuthorialDeck(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	deckID := chi.URLParam(r, "id")
	resp, err := h.service.StudyAuthorialDeck(r.Context(), claims.Subject, deckID)
	if err != nil {
		handleStudyError(w, err, "Erro ao carregar deck para estudo.")
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

// SaveAuthorialCardReview trata POST /api/estudos/decks/cartas/{cartaId}/avaliar.
func (h *Handler) SaveAuthorialCardReview(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var req AuthorialReviewInput
	if err := decodeStrictJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	cartaID := chi.URLParam(r, "cartaId")
	out, err := h.service.SaveAuthorialCardReview(r.Context(), claims.Subject, cartaID, req)
	if err != nil {
		handleStudyError(w, err, "Erro ao salvar avaliação da carta.")
		return
	}

	writeJSON(w, http.StatusOK, out)
}

// ReportDeck trata POST /api/estudos/decks/{id}/denunciar.
func (h *Handler) ReportDeck(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var req CreateDenunciaInput
	if err := decodeStrictJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	deckID := chi.URLParam(r, "id")
	if err := h.service.ReportDeck(r.Context(), claims.Subject, deckID, req); err != nil {
		handleStudyError(w, err, "Erro ao registrar denúncia.")
		return
	}

	observability.LogSecurityEvent(
		r,
		"deck_reported",
		slog.String("deck_id", deckID),
		slog.String("reporter_id", claims.Subject),
		slog.String("motivo", strings.ToLower(strings.TrimSpace(req.Motivo))),
	)

	writeJSON(w, http.StatusCreated, map[string]string{"status": "reported"})
}

// ListAdminDecks trata GET /api/admin/decks.
func (h *Handler) ListAdminDecks(w http.ResponseWriter, r *http.Request) {
	page := 1
	if rawPage := strings.TrimSpace(r.URL.Query().Get("page")); rawPage != "" {
		parsed, err := strconv.Atoi(rawPage)
		if err != nil || parsed < 1 {
			writeJSONError(w, http.StatusBadRequest, "Parâmetro page inválido.")
			return
		}
		page = parsed
	}

	comDenuncias := strings.EqualFold(strings.TrimSpace(r.URL.Query().Get("com_denuncias")), "true")
	resp, err := h.service.ListAdminDecks(r.Context(), AdminDeckFilter{
		Status:       r.URL.Query().Get("status"),
		ComDenuncias: comDenuncias,
		Page:         page,
		PageSize:     20,
	})
	if err != nil {
		handleStudyError(w, err, "Erro ao listar decks para moderação.")
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

// ModerateDeck trata PUT /api/admin/decks/{id}/moderacao.
func (h *Handler) ModerateDeck(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var req AdminModerateDeckInput
	if err := decodeStrictJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	deckID := chi.URLParam(r, "id")
	res, err := h.service.ModerateDeck(r.Context(), deckID, req)
	if err != nil {
		handleStudyError(w, err, "Erro ao moderar deck.")
		return
	}

	observability.LogSecurityEvent(
		r,
		"deck_moderated",
		slog.String("admin_id", claims.Subject),
		slog.String("deck_id", res.DeckID),
		slog.String("status_anterior", res.StatusAnterior),
		slog.String("status_novo", res.StatusNovo),
		slog.String("acao_denuncias", strings.ToUpper(strings.TrimSpace(req.AcaoDenuncias))),
		slog.Int("denuncias_atualizadas", res.DenunciasAtualizadas),
	)

	writeJSON(w, http.StatusOK, res)
}
