package study

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"aeronautica-simulados/backend/internal/auth"
)

const maxStudyBodyBytes int64 = 1 << 20 // 1 MiB

var claimsFromCtx = auth.ClaimsFromContext

// Handler expõe os endpoints HTTP finos de estudos (resumo, geração de flashcards e revisões).
type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// GetResumo trata GET /api/estudos/resumo.
func (h *Handler) GetResumo(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	window := DefaultWindowSimulados
	if rawWindow := strings.TrimSpace(r.URL.Query().Get("ultimos_simulados")); rawWindow != "" {
		parsed, err := strconv.Atoi(rawWindow)
		if err != nil {
			writeJSONError(w, http.StatusBadRequest, "Parâmetro ultimos_simulados inválido.")
			return
		}
		window = parsed
	}

	summary, err := h.service.GetSummary(r.Context(), claims.Subject, window)
	if err != nil {
		var valErr *ValidationError
		if errors.As(err, &valErr) {
			writeJSONError(w, http.StatusBadRequest, valErr.Message)
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao consultar resumo de estudos.")
		return
	}

	writeJSON(w, http.StatusOK, summary)
}

// GerarFlashcards trata POST /api/estudos/flashcards/gerar.
func (h *Handler) GerarFlashcards(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var req DeckFilter
	if err := decodeStrictJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	deck, err := h.service.GenerateDeck(r.Context(), claims.Subject, req)
	if err != nil {
		var valErr *ValidationError
		if errors.As(err, &valErr) {
			writeJSONError(w, http.StatusBadRequest, valErr.Message)
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao gerar baralho de estudos.")
		return
	}

	writeJSON(w, http.StatusOK, deck)
}

// SalvarRevisao trata POST /api/estudos/revisoes.
func (h *Handler) SalvarRevisao(w http.ResponseWriter, r *http.Request) {
	claims, ok := claimsFromCtx(r.Context())
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "Usuário não autenticado.")
		return
	}

	var req ReviewInput
	if err := decodeStrictJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "Corpo JSON inválido.")
		return
	}

	out, err := h.service.SaveReview(r.Context(), claims.Subject, req)
	if err != nil {
		var valErr *ValidationError
		if errors.As(err, &valErr) {
			writeJSONError(w, http.StatusBadRequest, valErr.Message)
			return
		}
		if errors.Is(err, ErrQuestionNotFound) {
			writeJSONError(w, http.StatusNotFound, "Questão não encontrada no seu histórico de simulados.")
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "Erro ao registrar revisão da questão.")
		return
	}

	writeJSON(w, http.StatusOK, out)
}

func decodeStrictJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxStudyBodyBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		return errors.New("payload contém múltiplos objetos JSON")
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeJSONError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
