package study

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"aeronautica-simulados/backend/internal/auth"
	"aeronautica-simulados/backend/internal/observability"

	"github.com/go-chi/chi/v5"
)

func (f *fakeRepository) ensureUserMeta(uid string) (string, string) {
	if f.usersMeta != nil {
		if m, ok := f.usersMeta[uid]; ok {
			return m.nome, m.perfil
		}
	}
	return "Piloto Teste", "ALUNO"
}

func (f *fakeRepository) ListThirdPartySavedDecks(_ context.Context, usuarioID string) ([]SavedDeck, error) {
	if f.savedByUser == nil {
		return []SavedDeck{}, nil
	}
	ids := f.savedByUser[usuarioID]
	out := make([]SavedDeck, 0, len(ids))
	for _, did := range ids {
		d, ownerID, err := f.GetDeckByID(context.Background(), did)
		if err != nil || d.StatusModeracao == ModeracaoOculto || d.Visibilidade == VisibilidadePrivado {
			continue
		}
		nome, perfil := f.ensureUserMeta(ownerID)
		d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(nome, perfil)
		d.JaSalvo = true
		d.EhDono = false
		out = append(out, d)
	}
	return out, nil
}

func (f *fakeRepository) CreateAuthorialDeck(_ context.Context, usuarioID string, input CreateAuthorialDeckInput, statusModeracao string, shareCode *string, maxAutoral int) (SavedDeck, error) {
	if f.decksByUser == nil {
		f.decksByUser = make(map[string][]SavedDeck)
	}
	autoralCount := 0
	for _, d := range f.decksByUser[usuarioID] {
		if d.Tipo == DeckTipoAutoral {
			autoralCount++
		}
	}
	if autoralCount >= maxAutoral {
		return SavedDeck{}, ErrDeckLimitReached
	}
	if shareCode != nil {
		for _, list := range f.decksByUser {
			for _, existing := range list {
				if existing.ShareCode != nil && *existing.ShareCode == *shareCode {
					return SavedDeck{}, ErrShareCodeConflict
				}
			}
		}
	}
	f.deckSeq++
	now := time.Date(2026, 12, 21, 12, 0, f.deckSeq, 0, time.UTC)
	d := SavedDeck{
		ID:              fmt.Sprintf("bbbbbbbb-bbbb-4bbb-8bbb-%012d", f.deckSeq),
		Tipo:            DeckTipoAutoral,
		Nome:            input.Nome,
		Descricao:       input.Descricao,
		CursoID:         input.CursoID,
		Visibilidade:    input.Visibilidade,
		ShareCode:       shareCode,
		StatusModeracao: statusModeracao,
		EhDono:          true,
		CriadoEm:        now,
		AtualizadoEm:    now,
	}
	f.decksByUser[usuarioID] = append([]SavedDeck{d}, f.decksByUser[usuarioID]...)
	return d, nil
}

func (f *fakeRepository) GetDeckByID(_ context.Context, deckID string) (SavedDeck, string, error) {
	for uid, list := range f.decksByUser {
		for _, d := range list {
			if d.ID == deckID {
				d.TotalCartas = len(f.cardsByDeck[d.ID])
				return d, uid, nil
			}
		}
	}
	return SavedDeck{}, "", ErrDeckNotFound
}

func (f *fakeRepository) UpdateAuthorialDeck(_ context.Context, usuarioID string, deckID string, input UpdateDeckInput, statusModeracao string, shareCode *string) (SavedDeck, error) {
	list := f.decksByUser[usuarioID]
	for i, d := range list {
		if d.ID == deckID && d.Tipo == DeckTipoAutoral {
			d.Nome = input.Nome
			d.Descricao = input.Descricao
			d.CursoID = input.CursoID
			d.Visibilidade = input.Visibilidade
			d.StatusModeracao = statusModeracao
			d.ShareCode = shareCode
			d.EhDono = true
			list[i] = d
			return d, nil
		}
	}
	return SavedDeck{}, ErrDeckNotFound
}

func (f *fakeRepository) ListDeckCards(_ context.Context, _ string, deckID string) ([]DeckCard, error) {
	if f.cardsByDeck == nil {
		return []DeckCard{}, nil
	}
	cards := f.cardsByDeck[deckID]
	out := make([]DeckCard, len(cards))
	copy(out, cards)
	return out, nil
}

func (f *fakeRepository) CreateDeckCard(_ context.Context, deckID string, input DeckCardInput, maxCartas int) (DeckCard, error) {
	if f.cardsByDeck == nil {
		f.cardsByDeck = make(map[string][]DeckCard)
	}
	if len(f.cardsByDeck[deckID]) >= maxCartas {
		return DeckCard{}, ErrCardLimitReached
	}
	f.cardSeq++
	now := time.Date(2026, 12, 21, 12, 1, f.cardSeq, 0, time.UTC)
	c := DeckCard{
		ID:           fmt.Sprintf("cccccccc-cccc-4ccc-8ccc-%012d", f.cardSeq),
		DeckID:       deckID,
		Frente:       input.Frente,
		Verso:        input.Verso,
		Referencia:   input.Referencia,
		Ordem:        input.Ordem,
		CriadoEm:     now,
		AtualizadoEm: now,
	}
	f.cardsByDeck[deckID] = append(f.cardsByDeck[deckID], c)
	return c, nil
}

func (f *fakeRepository) UpdateDeckCard(_ context.Context, deckID string, cartaID string, input DeckCardInput) (DeckCard, error) {
	cards := f.cardsByDeck[deckID]
	for i, c := range cards {
		if c.ID == cartaID {
			c.Frente = input.Frente
			c.Verso = input.Verso
			c.Referencia = input.Referencia
			c.Ordem = input.Ordem
			cards[i] = c
			return c, nil
		}
	}
	return DeckCard{}, ErrCardNotFound
}

func (f *fakeRepository) DeleteDeckCard(_ context.Context, deckID string, cartaID string) error {
	cards := f.cardsByDeck[deckID]
	for i, c := range cards {
		if c.ID == cartaID {
			f.cardsByDeck[deckID] = append(cards[:i], cards[i+1:]...)
			return nil
		}
	}
	return ErrCardNotFound
}

func (f *fakeRepository) GetSharedDeckPreview(_ context.Context, usuarioID string, shareCode string) (SharedDeckPreview, error) {
	for ownerID, list := range f.decksByUser {
		for _, d := range list {
			if d.ShareCode != nil && *d.ShareCode == shareCode {
				if ownerID != usuarioID && (d.StatusModeracao == ModeracaoOculto || d.Visibilidade == VisibilidadePrivado) {
					return SharedDeckPreview{}, ErrDeckNotFound
				}
				nome, perfil := f.ensureUserMeta(ownerID)
				d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(nome, perfil)
				d.EhDono = ownerID == usuarioID
				cards := f.cardsByDeck[d.ID]
				if len(cards) > 3 {
					cards = cards[:3]
				}
				d.TotalCartas = len(f.cardsByDeck[d.ID])
				return SharedDeckPreview{Deck: d, AmostraCartas: cards}, nil
			}
		}
	}
	return SharedDeckPreview{}, ErrDeckNotFound
}

func (f *fakeRepository) SaveSharedDeck(_ context.Context, usuarioID string, shareCode string, maxSalvos int) (SavedDeck, error) {
	for ownerID, list := range f.decksByUser {
		for i, d := range list {
			if d.ShareCode != nil && *d.ShareCode == shareCode {
				if ownerID == usuarioID {
					return SavedDeck{}, ErrCannotSaveOwnDeck
				}
				if d.StatusModeracao == ModeracaoOculto || d.Visibilidade == VisibilidadePrivado {
					return SavedDeck{}, ErrForbidden
				}
				if f.savedByUser == nil {
					f.savedByUser = make(map[string][]string)
				}
				for _, id := range f.savedByUser[usuarioID] {
					if id == d.ID {
						d.JaSalvo = true
						return d, nil
					}
				}
				if len(f.savedByUser[usuarioID]) >= maxSalvos {
					return SavedDeck{}, ErrSavedDeckLimitReached
				}
				f.savedByUser[usuarioID] = append(f.savedByUser[usuarioID], d.ID)
				list[i].SalvosCount++
				d.SalvosCount = list[i].SalvosCount
				d.JaSalvo = true
				nome, perfil := f.ensureUserMeta(ownerID)
				d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(nome, perfil)
				return d, nil
			}
		}
	}
	return SavedDeck{}, ErrDeckNotFound
}

func (f *fakeRepository) RemoveThirdPartySavedDeck(_ context.Context, usuarioID string, deckID string) error {
	if f.savedByUser == nil {
		return ErrDeckNotFound
	}
	ids := f.savedByUser[usuarioID]
	for i, id := range ids {
		if id == deckID {
			f.savedByUser[usuarioID] = append(ids[:i], ids[i+1:]...)
			return nil
		}
	}
	return ErrDeckNotFound
}

func (f *fakeRepository) ListCommunityDecks(_ context.Context, usuarioID string, filter CommunityDeckFilter) (CommunityDeckListResponse, error) {
	out := make([]SavedDeck, 0)
	for ownerID, list := range f.decksByUser {
		nome, perfil := f.ensureUserMeta(ownerID)
		for _, d := range list {
			if d.Tipo == DeckTipoAutoral && d.Visibilidade == VisibilidadePublico && d.StatusModeracao == ModeracaoAtivo {
				d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(nome, perfil)
				d.EhDono = ownerID == usuarioID
				out = append(out, d)
			}
		}
	}
	return CommunityDeckListResponse{Decks: out, Page: filter.Page, PageSize: filter.PageSize, Total: len(out), TotalPages: 1}, nil
}

func (f *fakeRepository) GetAuthorialDeckForStudy(_ context.Context, usuarioID string, deckID string) (StudyAuthorialDeckResponse, error) {
	d, ownerID, err := f.GetDeckByID(context.Background(), deckID)
	if err != nil {
		return StudyAuthorialDeckResponse{}, err
	}
	if ownerID != usuarioID && (d.StatusModeracao == ModeracaoOculto || d.Visibilidade == VisibilidadePrivado) {
		return StudyAuthorialDeckResponse{}, ErrForbidden
	}
	nome, perfil := f.ensureUserMeta(ownerID)
	d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(nome, perfil)
	d.EhDono = ownerID == usuarioID
	return StudyAuthorialDeckResponse{Deck: d, Cartas: f.cardsByDeck[deckID]}, nil
}

func (f *fakeRepository) UpsertAuthorialCardReview(_ context.Context, _ string, cartaID string, resultado string) (AuthorialReviewOutput, error) {
	for _, cards := range f.cardsByDeck {
		for _, c := range cards {
			if c.ID == cartaID {
				streak := 0
				if resultado == ReviewDominei {
					streak = 1
				}
				return AuthorialReviewOutput{
					CartaID:         cartaID,
					UltimoResultado: resultado,
					TotalRevisoes:   1,
					AcertosSeguidos: streak,
					RevisadoEm:      time.Date(2026, 12, 21, 12, 5, 0, 0, time.UTC),
				}, nil
			}
		}
	}
	return AuthorialReviewOutput{}, ErrCardNotFound
}

func (f *fakeRepository) CreateDeckReport(_ context.Context, usuarioID string, deckID string, input CreateDenunciaInput) error {
	d, ownerID, err := f.GetDeckByID(context.Background(), deckID)
	if err != nil {
		return err
	}
	if ownerID == usuarioID {
		return &ValidationError{Message: "Você não pode denunciar seu próprio deck."}
	}
	if d.Visibilidade == VisibilidadePrivado || d.StatusModeracao == ModeracaoOculto {
		return ErrForbidden
	}
	if f.reports == nil {
		f.reports = make(map[string]map[string]CreateDenunciaInput)
	}
	if f.reports[deckID] == nil {
		f.reports[deckID] = make(map[string]CreateDenunciaInput)
	}
	if _, dup := f.reports[deckID][usuarioID]; dup {
		return ErrAlreadyReported
	}
	f.reports[deckID][usuarioID] = input
	return nil
}

func (f *fakeRepository) ListAdminDecks(_ context.Context, filter AdminDeckFilter) (AdminDeckListResponse, error) {
	items := make([]AdminDeckItem, 0)
	for ownerID, list := range f.decksByUser {
		nome, perfil := f.ensureUserMeta(ownerID)
		for _, d := range list {
			if d.Tipo != DeckTipoAutoral {
				continue
			}
			if filter.Status != "" && d.StatusModeracao != filter.Status {
				continue
			}
			items = append(items, AdminDeckItem{Deck: d, AutorNome: nome, AutorPerfil: perfil})
		}
	}
	return AdminDeckListResponse{Decks: items, Page: filter.Page, PageSize: filter.PageSize, Total: len(items), TotalPages: 1}, nil
}

func (f *fakeRepository) ModerateDeck(_ context.Context, deckID string, input AdminModerateDeckInput) (AdminModerateDeckResult, error) {
	for uid, list := range f.decksByUser {
		for i, d := range list {
			if d.ID == deckID {
				prev := d.StatusModeracao
				if input.StatusModeracao != "" {
					list[i].StatusModeracao = input.StatusModeracao
				}
				return AdminModerateDeckResult{
					DeckID:               deckID,
					StatusAnterior:       prev,
					StatusNovo:           list[i].StatusModeracao,
					DenunciasAtualizadas: len(f.reports[deckID]),
				}, nil
			}
			_ = uid
		}
	}
	return AdminModerateDeckResult{}, ErrDeckNotFound
}

func TestQuotasAndShareCodeHelpers(t *testing.T) {
	qAluno := QuotasForRole("ALUNO")
	if qAluno.FiltroLimite != 2 || qAluno.AutoralLimite != 3 || qAluno.CartasPorDeckLimite != 50 || qAluno.SalvosLimite != 5 {
		t.Fatalf("cotas ALUNO inesperadas: %+v", qAluno)
	}
	qInst := QuotasForRole("INSTRUTOR")
	if qInst.FiltroLimite != 10 || qInst.AutoralLimite != 20 || qInst.CartasPorDeckLimite != 150 || qInst.SalvosLimite != 20 {
		t.Fatalf("cotas INSTRUTOR inesperadas: %+v", qInst)
	}

	seen := make(map[string]struct{}, 50)
	for i := 0; i < 50; i++ {
		code, err := GenerateShareCode()
		if err != nil {
			t.Fatalf("erro ao gerar share_code: %v", err)
		}
		if len(code) != ShareCodeLength {
			t.Fatalf("share_code tamanho inesperado: %q", code)
		}
		if strings.ContainsAny(code, "0O1I") {
			t.Fatalf("share_code contém caractere ambíguo: %q", code)
		}
		seen[code] = struct{}{}
	}
	if len(seen) < 49 {
		t.Fatalf("baixa entropia nos códigos gerados")
	}

	norm, err := NormalizeShareCode("  ab23cd45ef  ")
	if err != nil || norm != "AB23CD45EF" {
		t.Fatalf("normalização falhou: %q, err=%v", norm, err)
	}

	if got := EscapeILIKE(`100%_test\ok`); got != `100\%\_test\\ok` {
		t.Fatalf("EscapeILIKE inesperado: %q", got)
	}

	nomePub, seloAdmin := PublicAuthorDisplay("Igor Coelho", "ADMIN")
	if nomePub != "Igor" || seloAdmin != "Instrutor" {
		t.Fatalf("PublicAuthorDisplay ADMIN expôs role ou falhou: %q, %q", nomePub, seloAdmin)
	}
	_, seloAluno := PublicAuthorDisplay("Maria Silva", "ALUNO")
	if seloAluno != "Aluno" {
		t.Fatalf("selo aluno inesperado: %q", seloAluno)
	}
}

func TestAuthorialVisibilityModerationAntiBypassAndSharing(t *testing.T) {
	ctx := context.Background()
	repo := &fakeRepository{
		usersMeta: map[string]struct{ nome, perfil string }{
			testUserID:  {nome: "Igor Coelho", perfil: "ALUNO"},
			otherUserID: {nome: "Carlos Instrutor", perfil: "ADMIN"},
		},
	}
	svc := NewService(repo)

	// 1. ALUNO cria deck PUBLICO -> PENDENTE; INSTRUTOR cria PUBLICO -> ATIVO
	alunoDeck, err := svc.CreateAuthorialDeck(ctx, testUserID, "ALUNO", CreateAuthorialDeckInput{
		Nome:         "Emergências C172",
		Descricao:    "Checklist de falha elétrica",
		Visibilidade: VisibilidadePublico,
	})
	if err != nil {
		t.Fatalf("erro ao criar deck autoral aluno: %v", err)
	}
	if alunoDeck.StatusModeracao != ModeracaoPendente || alunoDeck.ShareCode == nil {
		t.Fatalf("deck público de aluno deve nascer PENDENTE com share_code: %+v", alunoDeck)
	}

	instDeck, err := svc.CreateAuthorialDeck(ctx, otherUserID, "ADMIN", CreateAuthorialDeckInput{
		Nome:         "Regulamentos IFR",
		Visibilidade: VisibilidadePublico,
	})
	if err != nil || instDeck.StatusModeracao != ModeracaoAtivo {
		t.Fatalf("deck público de instrutor/admin deve nascer ATIVO: %+v, err=%v", instDeck, err)
	}

	// 2. Cota autoral de ALUNO = 3
	for i := 0; i < 2; i++ {
		if _, err := svc.CreateAuthorialDeck(ctx, testUserID, "ALUNO", CreateAuthorialDeckInput{
			Nome: fmt.Sprintf("Deck %d", i+2),
		}); err != nil {
			t.Fatalf("erro ao criar deck %d: %v", i+2, err)
		}
	}
	if _, err := svc.CreateAuthorialDeck(ctx, testUserID, "ALUNO", CreateAuthorialDeckInput{
		Nome: "Deck Excedente",
	}); !errors.Is(err, ErrDeckLimitReached) {
		t.Fatalf("esperava ErrDeckLimitReached no 4o autoral de ALUNO, obteve %v", err)
	}

	// 3. Aprovação pelo Admin -> editar título não rebaixa de ATIVO para PENDENTE
	if _, err := svc.ModerateDeck(ctx, alunoDeck.ID, AdminModerateDeckInput{StatusModeracao: ModeracaoAtivo}); err != nil {
		t.Fatalf("erro ao aprovar deck: %v", err)
	}
	edited, err := svc.UpdateAuthorialDeck(ctx, testUserID, "ALUNO", alunoDeck.ID, UpdateDeckInput{
		Nome:         "Emergências C172S",
		Visibilidade: VisibilidadePublico,
	})
	if err != nil || edited.StatusModeracao != ModeracaoAtivo {
		t.Fatalf("editar deck já ATIVO não pode rebaixar para PENDENTE: %+v, err=%v", edited, err)
	}

	// 4. Ocultar pelo Admin -> anti-bypass impede autor de reexpor em LINK ou PUBLICO
	if _, err := svc.ModerateDeck(ctx, alunoDeck.ID, AdminModerateDeckInput{StatusModeracao: ModeracaoOculto}); err != nil {
		t.Fatalf("erro ao ocultar deck: %v", err)
	}
	if _, err := svc.UpdateAuthorialDeck(ctx, testUserID, "ALUNO", alunoDeck.ID, UpdateDeckInput{
		Nome:         "Tentativa Bypass",
		Visibilidade: VisibilidadeLink,
	}); !errors.Is(err, ErrDeckHiddenByModeration) {
		t.Fatalf("esperava ErrDeckHiddenByModeration ao tentar reexpor deck OCULTO, obteve %v", err)
	}

	// 5. Terceiro não pode editar cartas nem salvar próprio deck
	if _, err := svc.CreateDeckCard(ctx, testUserID, "ALUNO", instDeck.ID, DeckCardInput{
		Frente: "Frente", Verso: "Verso",
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("esperava ErrForbidden ao tentar criar carta em deck alheio, obteve %v", err)
	}
	if _, err := svc.SaveSharedDeck(ctx, otherUserID, "ADMIN", *instDeck.ShareCode); !errors.Is(err, ErrCannotSaveOwnDeck) {
		t.Fatalf("esperava ErrCannotSaveOwnDeck ao salvar próprio deck, obteve %v", err)
	}

	// 6. Prévia compartilhada não expõe e-mail nem role ADMIN
	card, err := svc.CreateDeckCard(ctx, otherUserID, "ADMIN", instDeck.ID, DeckCardInput{
		Frente: "Altitude de transição?", Verso: "Conforme carta.", Referencia: "ICA 100-12",
	})
	if err != nil {
		t.Fatalf("erro ao criar carta: %v", err)
	}
	preview, err := svc.GetSharedDeckPreview(ctx, testUserID, strings.ToLower(*instDeck.ShareCode))
	if err != nil {
		t.Fatalf("erro na prévia compartilhada: %v", err)
	}
	if preview.Deck.AutorSelo != "Instrutor" || preview.Deck.AutorNomePublico != "Carlos" {
		t.Fatalf("dados públicos de autor incorretos: %+v", preview.Deck)
	}

	// 7. Avaliação autoral e denúncia duplicada
	rev, err := svc.SaveAuthorialCardReview(ctx, testUserID, card.ID, AuthorialReviewInput{Resultado: ReviewDominei})
	if err != nil || rev.AcertosSeguidos != 1 {
		t.Fatalf("progresso autoral falhou: %+v, err=%v", rev, err)
	}
	if err := svc.ReportDeck(ctx, testUserID, instDeck.ID, CreateDenunciaInput{Motivo: DenunciaErroTecnico, Detalhe: "Teste"}); err != nil {
		t.Fatalf("erro ao denunciar deck: %v", err)
	}
	if err := svc.ReportDeck(ctx, testUserID, instDeck.ID, CreateDenunciaInput{Motivo: DenunciaSpam}); !errors.Is(err, ErrAlreadyReported) {
		t.Fatalf("esperava ErrAlreadyReported na segunda denúncia, obteve %v", err)
	}
}

func TestAuthorialHandlersAndModerationSecurityEvent(t *testing.T) {
	observability.ResetRuntimeMetricsForTest()
	origClaimsFn := claimsFromCtx
	defer func() { claimsFromCtx = origClaimsFn }()

	currentUID := testUserID
	currentPerfil := "ALUNO"
	claimsFromCtx = func(_ context.Context) (*auth.Claims, bool) {
		c := &auth.Claims{Perfil: currentPerfil}
		c.Subject = currentUID
		return c, true
	}

	repo := &fakeRepository{}
	svc := NewService(repo)
	h := NewHandler(svc)

	// GET /api/estudos/decks retorna "decks" (retrocompatível), "meus_decks", "decks_salvos" e "cotas"
	reqList := httptest.NewRequest(http.MethodGet, "/api/estudos/decks", nil)
	recList := httptest.NewRecorder()
	h.ListDecks(recList, reqList)
	if recList.Code != http.StatusOK {
		t.Fatalf("ListDecks status=%d, body=%s", recList.Code, recList.Body.String())
	}
	var listPayload map[string]any
	if err := json.Unmarshal(recList.Body.Bytes(), &listPayload); err != nil {
		t.Fatalf("JSON inválido em ListDecks: %v", err)
	}
	for _, key := range []string{"decks", "meus_decks", "decks_salvos", "cotas"} {
		if _, ok := listPayload[key]; !ok {
			t.Fatalf("chave obrigatória %q ausente em ListDecks: %+v", key, listPayload)
		}
	}

	// POST /api/estudos/decks/autorais
	body, _ := json.Marshal(CreateAuthorialDeckInput{Nome: "Deck Handler", Visibilidade: VisibilidadeLink})
	reqCreate := httptest.NewRequest(http.MethodPost, "/api/estudos/decks/autorais", bytes.NewReader(body))
	recCreate := httptest.NewRecorder()
	h.CreateAuthorialDeck(recCreate, reqCreate)
	if recCreate.Code != http.StatusCreated {
		t.Fatalf("CreateAuthorialDeck status=%d, body=%s", recCreate.Code, recCreate.Body.String())
	}
	var created SavedDeck
	_ = json.Unmarshal(recCreate.Body.Bytes(), &created)

	// Admin oculta via chi param e emite evento deck_moderated
	currentUID = otherUserID
	currentPerfil = "ADMIN"
	modBody, _ := json.Marshal(AdminModerateDeckInput{StatusModeracao: ModeracaoOculto})
	reqMod := httptest.NewRequest(http.MethodPut, "/api/admin/decks/"+created.ID+"/moderacao", bytes.NewReader(modBody))
	rctx := chi.NewRouteContext()
	rctx.URLParams.Add("id", created.ID)
	reqMod = reqMod.WithContext(context.WithValue(reqMod.Context(), chi.RouteCtxKey, rctx))
	recMod := httptest.NewRecorder()
	h.ModerateDeck(recMod, reqMod)
	if recMod.Code != http.StatusOK {
		t.Fatalf("ModerateDeck status=%d, body=%s", recMod.Code, recMod.Body.String())
	}

	snap := observability.GetRuntimeMetrics()
	if snap.SecurityCounts["deck_moderated"] != 1 {
		t.Fatalf("esperava evento deck_moderated registrado em observability, obteve %+v", snap.SecurityCounts)
	}
}
