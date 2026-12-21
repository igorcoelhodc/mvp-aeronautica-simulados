package study

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"aeronautica-simulados/backend/internal/auth"
)

const (
	testUserID  = "11111111-1111-4111-8111-111111111111"
	otherUserID = "22222222-2222-4222-8222-222222222222"
	testCatMet  = "550e8400-e29b-41d4-a716-446655440000"
	testCatNav  = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"
)

type fakeRepository struct {
	stats             SummaryRawStats
	candidates        []QuestionCandidate
	upsertFn          func(ctx context.Context, usuarioID string, input ReviewInput) (ReviewOutput, error)
	lastCategorias    []string
	lastWindow        int
	listCandidateCall int
	decksByUser       map[string][]SavedDeck
	deckSeq           int
	cardsByDeck       map[string][]DeckCard
	cardSeq           int
	savedByUser       map[string][]string
	reports           map[string]map[string]CreateDenunciaInput
	usersMeta         map[string]struct{ nome, perfil string }
}

func (f *fakeRepository) GetUserSummaryStats(_ context.Context, _ string) (SummaryRawStats, error) {
	return f.stats, nil
}

func (f *fakeRepository) ListQuestionCandidates(
	_ context.Context,
	_ string,
	categoriaIDs []string,
	ultimosSimulados int,
) ([]QuestionCandidate, error) {
	f.listCandidateCall++
	f.lastCategorias = categoriaIDs
	f.lastWindow = ultimosSimulados
	return f.candidates, nil
}

func (f *fakeRepository) UpsertReview(ctx context.Context, usuarioID string, input ReviewInput) (ReviewOutput, error) {
	if f.upsertFn != nil {
		return f.upsertFn(ctx, usuarioID, input)
	}
	return ReviewOutput{
		QuestaoID:       input.QuestaoID,
		UltimoResultado: input.Resultado,
		TotalRevisoes:   1,
		AcertosSeguidos: 0,
		RevisadoEm:      time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC),
	}, nil
}

func (f *fakeRepository) ListSavedDecks(_ context.Context, usuarioID string) ([]SavedDeck, error) {
	if f.decksByUser == nil {
		return []SavedDeck{}, nil
	}
	items := f.decksByUser[usuarioID]
	out := make([]SavedDeck, len(items))
	copy(out, items)
	return out, nil
}

func (f *fakeRepository) CreateSavedDeck(_ context.Context, usuarioID string, nome string, filtros SavedDeckFilters, maxFiltro int) (SavedDeck, error) {
	if f.decksByUser == nil {
		f.decksByUser = make(map[string][]SavedDeck)
	}
	filtroCount := 0
	for _, d := range f.decksByUser[usuarioID] {
		if d.Tipo != DeckTipoAutoral {
			filtroCount++
		}
	}
	if filtroCount >= maxFiltro {
		return SavedDeck{}, ErrDeckLimitReached
	}
	f.deckSeq++
	now := time.Date(2026, 12, 13, 12, 0, f.deckSeq, 0, time.UTC)
	deck := SavedDeck{
		ID:              fmt.Sprintf("aaaaaaaa-aaaa-4aaa-8aaa-%012d", f.deckSeq),
		Tipo:            DeckTipoFiltro,
		Nome:            nome,
		Filtros:         filtros,
		Visibilidade:    VisibilidadePrivado,
		StatusModeracao: ModeracaoAtivo,
		EhDono:          true,
		CriadoEm:        now,
		AtualizadoEm:    now,
	}
	f.decksByUser[usuarioID] = append([]SavedDeck{deck}, f.decksByUser[usuarioID]...)
	return deck, nil
}

func (f *fakeRepository) DeleteSavedDeck(_ context.Context, usuarioID string, deckID string, isAdmin bool) error {
	if f.decksByUser == nil {
		return ErrDeckNotFound
	}
	for uid, items := range f.decksByUser {
		if !isAdmin && uid != usuarioID {
			continue
		}
		for i, d := range items {
			if d.ID == deckID {
				f.decksByUser[uid] = append(items[:i], items[i+1:]...)
				return nil
			}
		}
	}
	return ErrDeckNotFound
}

func strPtr(v string) *string {
	return &v
}

func TestClassifyDifficulty(t *testing.T) {
	cases := []struct {
		name      string
		tent      int
		erros     int
		historico []bool
		wantDif   string
		wantOK    bool
	}{
		{
			name:      "sem erros retorna falso",
			tent:      3,
			erros:     0,
			historico: []bool{true, true, true},
			wantDif:   "",
			wantOK:    false,
		},
		{
			name:      "alta quando taxa de erro >= 60% (2 de 3)",
			tent:      3,
			erros:     2,
			historico: []bool{true, false, false},
			wantDif:   DifficultyAlta,
			wantOK:    true,
		},
		{
			name:      "alta quando multiplos erros consecutivos recentes mesmo com taxa < 60%",
			tent:      5,
			erros:     2,
			historico: []bool{false, false, true, true, true},
			wantDif:   DifficultyAlta,
			wantOK:    true,
		},
		{
			name:      "alta quando 1 erro em 1 tentativa (100%)",
			tent:      1,
			erros:     1,
			historico: []bool{false},
			wantDif:   DifficultyAlta,
			wantOK:    true,
		},
		{
			name:      "media quando erro na tentativa mais recente com taxa < 60% (1 de 2)",
			tent:      2,
			erros:     1,
			historico: []bool{false, true},
			wantDif:   DifficultyMedia,
			wantOK:    true,
		},
		{
			name:      "media quando desempenho misto com multiplos erros alternados (2 de 4)",
			tent:      4,
			erros:     2,
			historico: []bool{true, false, true, false},
			wantDif:   DifficultyMedia,
			wantOK:    true,
		},
		{
			name:      "baixa quando ja errou antes mas acertou na tentativa mais recente (1 de 2)",
			tent:      2,
			erros:     1,
			historico: []bool{true, false},
			wantDif:   DifficultyBaixa,
			wantOK:    true,
		},
		{
			name:      "baixa quando errou la atras e acertou nas duas mais recentes (1 de 3)",
			tent:      3,
			erros:     1,
			historico: []bool{true, true, false},
			wantDif:   DifficultyBaixa,
			wantOK:    true,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			gotDif, gotOK := ClassifyDifficulty(tc.tent, tc.erros, tc.historico)
			if gotOK != tc.wantOK || gotDif != tc.wantDif {
				t.Fatalf("ClassifyDifficulty(%d, %d, %v) = (%q, %v); esperava (%q, %v)",
					tc.tent, tc.erros, tc.historico, gotDif, gotOK, tc.wantDif, tc.wantOK)
			}
		})
	}
}

func TestGenerateDeck_MistaOrderingLimitAndReviewPriority(t *testing.T) {
	now := time.Date(2026, 12, 6, 10, 0, 0, 0, time.UTC)

	repo := &fakeRepository{
		stats: SummaryRawStats{
			TotalSimuladosFinalizados: 6,
			TotalRevisoes:             4,
			QuestoesRevisadas:         3,
		},
		candidates: []QuestionCandidate{
			// Baixa: 1 erro antigo em 3 tentativas
			{
				QuestaoID:               "00000000-0000-4000-8000-000000000001",
				CategoriaID:             testCatMet,
				Licenca:                 "PPA",
				Materia:                 "Meteorologia",
				Enunciado:               "Questão Baixa 1",
				Gabarito:                "A",
				AlternativaCorretaTexto: "Alt A",
				Comentario:              "Com 1",
				Tentativas:              3,
				Erros:                   1,
				HistoricoRecente:        []bool{true, true, false},
				UltimaTentativaEm:       now,
			},
			// Alta marcada como dominei (deve ficar atrás das outras altas)
			{
				QuestaoID:               "00000000-0000-4000-8000-000000000002",
				CategoriaID:             testCatMet,
				Licenca:                 "PPA",
				Materia:                 "Meteorologia",
				Enunciado:               "Questão Alta Dominei",
				Gabarito:                "B",
				AlternativaCorretaTexto: "Alt B",
				Comentario:              "Com 2",
				Tentativas:              3,
				Erros:                   3,
				HistoricoRecente:        []bool{false, false, false},
				UltimaTentativaEm:       now,
				UltimoResultado:         strPtr(ReviewDominei),
				TotalRevisoes:           2,
				AcertosSeguidos:         2,
			},
			// Alta sem revisão (deve vir antes da dominei, mas depois da marcada como erro)
			{
				QuestaoID:               "00000000-0000-4000-8000-000000000003",
				CategoriaID:             testCatMet,
				Licenca:                 "PPA",
				Materia:                 "Meteorologia",
				Enunciado:               "Questão Alta Neutro",
				Gabarito:                "C",
				AlternativaCorretaTexto: "Alt C",
				Comentario:              "Com 3",
				Tentativas:              3,
				Erros:                   2,
				HistoricoRecente:        []bool{false, true, false},
				UltimaTentativaEm:       now,
			},
			// Alta marcada como erro (deve receber boost e ficar em 1º lugar!)
			{
				QuestaoID:               "00000000-0000-4000-8000-000000000004",
				CategoriaID:             testCatNav,
				Licenca:                 "PPA",
				Materia:                 "Navegação",
				Enunciado:               "Questão Alta Boost Erro",
				Gabarito:                "D",
				AlternativaCorretaTexto: "Alt D",
				Comentario:              "Com 4",
				Tentativas:              3,
				Erros:                   2,
				HistoricoRecente:        []bool{true, false, false},
				UltimaTentativaEm:       now.Add(-time.Hour),
				UltimoResultado:         strPtr(ReviewErro),
				TotalRevisoes:           1,
			},
			// Média 1 (marcada como dificil)
			{
				QuestaoID:               "00000000-0000-4000-8000-000000000005",
				CategoriaID:             testCatNav,
				Licenca:                 "PPA",
				Materia:                 "Navegação",
				Enunciado:               "Questão Média Dificil",
				Gabarito:                "A",
				AlternativaCorretaTexto: "Alt A",
				Comentario:              "Com 5",
				Tentativas:              2,
				Erros:                   1,
				HistoricoRecente:        []bool{false, true},
				UltimaTentativaEm:       now,
				UltimoResultado:         strPtr(ReviewDificil),
				TotalRevisoes:           1,
			},
			// Baixa 2 (extra que será cortada pelo limite quantidade=5)
			{
				QuestaoID:               "00000000-0000-4000-8000-000000000006",
				CategoriaID:             testCatMet,
				Licenca:                 "PPA",
				Materia:                 "Meteorologia",
				Enunciado:               "Questão Baixa Extra",
				Gabarito:                "B",
				AlternativaCorretaTexto: "Alt B",
				Comentario:              "Com 6",
				Tentativas:              4,
				Erros:                   1,
				HistoricoRecente:        []bool{true, true, true, false},
				UltimaTentativaEm:       now.Add(-2 * time.Hour),
			},
		},
	}

	svc := NewService(repo)

	deck, err := svc.GenerateDeck(context.Background(), testUserID, DeckFilter{
		UltimosSimulados: 5,
		CategoriaIDs:     []string{testCatMet, testCatNav, testCatMet}, // testa deduplicação também
		Quantidade:       5,
		Dificuldade:      DifficultyMista,
	})
	if err != nil {
		t.Fatalf("GenerateDeck retornou erro inesperado: %v", err)
	}

	if len(repo.lastCategorias) != 2 {
		t.Fatalf("esperava 2 categoria_ids deduplicados, obteve %d", len(repo.lastCategorias))
	}
	if deck.TotalGerado != 5 || len(deck.Cartas) != 5 {
		t.Fatalf("esperava 5 cartas geradas, obteve %d", len(deck.Cartas))
	}
	if deck.TotalDisponivelFiltro != 6 {
		t.Fatalf("esperava total_disponivel_filtro=6, obteve %d", deck.TotalDisponivelFiltro)
	}
	if deck.Aviso == "" {
		// Com 6 disponíveis e 5 solicitadas, não deve exibir aviso de falta
	} else {
		t.Fatalf("não esperava aviso quando há cartas suficientes, obteve: %q", deck.Aviso)
	}

	expectedOrder := []string{
		"00000000-0000-4000-8000-000000000004", // Alta + boost erro
		"00000000-0000-4000-8000-000000000003", // Alta neutra
		"00000000-0000-4000-8000-000000000002", // Alta penalizada por dominei
		"00000000-0000-4000-8000-000000000005", // Média
		"00000000-0000-4000-8000-000000000001", // Baixa mais prioritária (33.3% > 25%)
	}
	for i, wantID := range expectedOrder {
		if deck.Cartas[i].QuestaoID != wantID {
			t.Fatalf("posição %d: esperava questao_id %s, obteve %s", i, wantID, deck.Cartas[i].QuestaoID)
		}
	}
}

func TestGenerateDeck_EmptyHistoryAndPartialFallback(t *testing.T) {
	t.Run("aluno com 0 simulados finalizados", func(t *testing.T) {
		repo := &fakeRepository{
			stats: SummaryRawStats{TotalSimuladosFinalizados: 0},
		}
		svc := NewService(repo)

		summary, err := svc.GetSummary(context.Background(), testUserID, 5)
		if err != nil {
			t.Fatalf("GetSummary falhou: %v", err)
		}
		if summary.TotalSimuladosFinalizados != 0 || len(summary.Disciplinas) != 0 || summary.ContagemDificuldade.Total != 0 {
			t.Fatalf("resumo inesperado para histórico vazio: %+v", summary)
		}
		if repo.listCandidateCall != 0 {
			t.Fatalf("não deveria consultar candidatos quando total_simulados_finalizados == 0")
		}

		deck, err := svc.GenerateDeck(context.Background(), testUserID, DeckFilter{
			UltimosSimulados: 5,
			Quantidade:       10,
			Dificuldade:      DifficultyMista,
		})
		if err != nil {
			t.Fatalf("GenerateDeck falhou: %v", err)
		}
		if deck.TotalGerado != 0 || len(deck.Cartas) != 0 || deck.Aviso == "" {
			t.Fatalf("fallback inesperado para 0 simulados: %+v", deck)
		}
	})

	t.Run("poucas questões disponíveis no filtro retorna todas com aviso", func(t *testing.T) {
		repo := &fakeRepository{
			stats: SummaryRawStats{TotalSimuladosFinalizados: 2},
			candidates: []QuestionCandidate{
				{
					QuestaoID:               "00000000-0000-4000-8000-000000000010",
					CategoriaID:             testCatMet,
					Licenca:                 "PPA",
					Materia:                 "Meteorologia",
					Enunciado:               "Única questão errada",
					Gabarito:                "C",
					AlternativaCorretaTexto: "Texto C",
					Comentario:              "Comentário C",
					Tentativas:              1,
					Erros:                   1,
					HistoricoRecente:        []bool{false},
					UltimaTentativaEm:       time.Now(),
				},
			},
		}
		svc := NewService(repo)

		deck, err := svc.GenerateDeck(context.Background(), testUserID, DeckFilter{
			UltimosSimulados: 5,
			Quantidade:       10,
			Dificuldade:      DifficultyAlta,
		})
		if err != nil {
			t.Fatalf("GenerateDeck falhou: %v", err)
		}
		if deck.TotalGerado != 1 || len(deck.Cartas) != 1 || deck.Aviso == "" {
			t.Fatalf("esperava 1 carta com aviso informativo, obteve: %+v", deck)
		}
	})
}

func TestValidation_InvalidFiltersAndReviews(t *testing.T) {
	svc := NewService(&fakeRepository{})

	invalidDeckFilters := []struct {
		name   string
		filter DeckFilter
	}{
		{"janela invalida", DeckFilter{UltimosSimulados: 7, Quantidade: 10, Dificuldade: "mista"}},
		{"quantidade invalida", DeckFilter{UltimosSimulados: 5, Quantidade: 12, Dificuldade: "mista"}},
		{"dificuldade invalida", DeckFilter{UltimosSimulados: 5, Quantidade: 10, Dificuldade: "impossivel"}},
		{"categoria_id nao-uuid", DeckFilter{UltimosSimulados: 5, Quantidade: 10, Dificuldade: "mista", CategoriaIDs: []string{"123"}}},
	}

	for _, tc := range invalidDeckFilters {
		t.Run(tc.name, func(t *testing.T) {
			_, err := svc.GenerateDeck(context.Background(), testUserID, tc.filter)
			var valErr *ValidationError
			if !errors.As(err, &valErr) {
				t.Fatalf("esperava ValidationError para %s, obteve: %v", tc.name, err)
			}
		})
	}

	invalidReviews := []struct {
		name  string
		input ReviewInput
	}{
		{"questao_id invalido", ReviewInput{QuestaoID: "abc", Resultado: "dominei"}},
		{"resultado invalido", ReviewInput{QuestaoID: testCatMet, Resultado: "facil"}},
	}

	for _, tc := range invalidReviews {
		t.Run(tc.name, func(t *testing.T) {
			_, err := svc.SaveReview(context.Background(), testUserID, tc.input)
			var valErr *ValidationError
			if !errors.As(err, &valErr) {
				t.Fatalf("esperava ValidationError para %s, obteve: %v", tc.name, err)
			}
		})
	}
}

func TestHTTPHandlers_ContractsAndIsolation(t *testing.T) {
	origClaimsFn := claimsFromCtx
	defer func() { claimsFromCtx = origClaimsFn }()

	claimsFromCtx = func(_ context.Context) (*auth.Claims, bool) {
		c := &auth.Claims{Perfil: "ALUNO"}
		c.Subject = testUserID
		return c, true
	}

	repo := &fakeRepository{
		stats: SummaryRawStats{
			TotalSimuladosFinalizados: 3,
			TotalRevisoes:             5,
			QuestoesRevisadas:         4,
			Disciplinas: []DisciplineSummary{
				{CategoriaID: testCatMet, Licenca: "PPA", Materia: "Meteorologia", TotalSimulados: 3},
			},
		},
		candidates: []QuestionCandidate{
			{
				QuestaoID:               "00000000-0000-4000-8000-000000000099",
				CategoriaID:             testCatMet,
				Licenca:                 "PPA",
				Materia:                 "Meteorologia",
				Enunciado:               "Enunciado METAR",
				Gabarito:                "B",
				AlternativaCorretaTexto: "Resposta B",
				Comentario:              "Explicação",
				Tentativas:              2,
				Erros:                   2,
				HistoricoRecente:        []bool{false, false},
				UltimaTentativaEm:       time.Now(),
			},
		},
		upsertFn: func(_ context.Context, _ string, input ReviewInput) (ReviewOutput, error) {
			if input.QuestaoID == "00000000-0000-4000-8000-000000000404" {
				return ReviewOutput{}, ErrQuestionNotFound
			}
			return ReviewOutput{
				QuestaoID:       input.QuestaoID,
				UltimoResultado: input.Resultado,
				TotalRevisoes:   2,
				AcertosSeguidos: 1,
				RevisadoEm:      time.Now().UTC(),
			}, nil
		},
	}

	h := NewHandler(NewService(repo))

	t.Run("GET /api/estudos/resumo retorna 200", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/estudos/resumo?ultimos_simulados=5", nil)
		rec := httptest.NewRecorder()
		h.GetResumo(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("esperava 200, obteve %d: %s", rec.Code, rec.Body.String())
		}
		var body StudySummary
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("JSON inválido: %v", err)
		}
		if body.ContagemDificuldade.Alta != 1 || body.TotalSimuladosFinalizados != 3 {
			t.Fatalf("payload inesperado: %+v", body)
		}
	})

	t.Run("POST /api/estudos/flashcards/gerar rejeita campo desconhecido com 400", func(t *testing.T) {
		req := httptest.NewRequest(
			http.MethodPost,
			"/api/estudos/flashcards/gerar",
			bytes.NewBufferString(`{"ultimos_simulados":5,"quantidade":10,"dificuldade":"mista","usuario_id":"outro"}`),
		)
		rec := httptest.NewRecorder()
		h.GerarFlashcards(rec, req)

		if rec.Code != http.StatusBadRequest {
			t.Fatalf("esperava 400 para campo desconhecido, obteve %d", rec.Code)
		}
	})

	t.Run("POST /api/estudos/revisoes retorna 404 se questao fora do historico do aluno", func(t *testing.T) {
		req := httptest.NewRequest(
			http.MethodPost,
			"/api/estudos/revisoes",
			bytes.NewBufferString(`{"questao_id":"00000000-0000-4000-8000-000000000404","resultado":"dominei"}`),
		)
		rec := httptest.NewRecorder()
		h.SalvarRevisao(rec, req)

		if rec.Code != http.StatusNotFound {
			t.Fatalf("esperava 404, obteve %d: %s", rec.Code, rec.Body.String())
		}
	})

	t.Run("POST /api/estudos/decks cria até 2 e bloqueia o 3o com 409 Conflict", func(t *testing.T) {
		for i := 1; i <= 2; i++ {
			payload := fmt.Sprintf(`{"nome":"Deck %d","filtros":{"categoria_id":%q,"janela_simulados":5,"filtro_dificuldade":"mista","quantidade":10}}`, i, testCatMet)
			req := httptest.NewRequest(http.MethodPost, "/api/estudos/decks", bytes.NewBufferString(payload))
			rec := httptest.NewRecorder()
			h.CreateDeck(rec, req)
			if rec.Code != http.StatusCreated {
				t.Fatalf("esperava 201 no deck %d, obteve %d: %s", i, rec.Code, rec.Body.String())
			}
		}

		req3 := httptest.NewRequest(
			http.MethodPost,
			"/api/estudos/decks",
			bytes.NewBufferString(`{"nome":"Deck 3","filtros":{"janela_simulados":5,"filtro_dificuldade":"mista","quantidade":10}}`),
		)
		rec3 := httptest.NewRecorder()
		h.CreateDeck(rec3, req3)
		if rec3.Code != http.StatusConflict {
			t.Fatalf("esperava 409 Conflict no 3o deck, obteve %d: %s", rec3.Code, rec3.Body.String())
		}
	})
}

func TestSavedDecks_ValidationLimitAndIsolation(t *testing.T) {
	ctx := context.Background()
	svc := NewService(&fakeRepository{})

	t.Run("valida nome vazio e maior que 60 caracteres", func(t *testing.T) {
		_, err := svc.CreateDeck(ctx, testUserID, "ALUNO", CreateDeckInput{
			Nome:    "   ",
			Filtros: SavedDeckFilters{JanelaSimulados: 5, FiltroDificuldade: "mista", Quantidade: 10},
		})
		var valErr *ValidationError
		if !errors.As(err, &valErr) {
			t.Fatalf("esperava ValidationError para nome vazio, obteve %v", err)
		}

		longName := "1234567890123456789012345678901234567890123456789012345678901" // 61 chars
		_, err = svc.CreateDeck(ctx, testUserID, "ALUNO", CreateDeckInput{
			Nome:    longName,
			Filtros: SavedDeckFilters{JanelaSimulados: 5, FiltroDificuldade: "mista", Quantidade: 10},
		})
		if !errors.As(err, &valErr) {
			t.Fatalf("esperava ValidationError para nome > 60 chars, obteve %v", err)
		}
	})

	t.Run("respeita limite de 2 decks por usuario e isola entre usuarios", func(t *testing.T) {
		d1, err := svc.CreateDeck(ctx, testUserID, "ALUNO", CreateDeckInput{
			Nome:    "  Meteorologia IFR  ",
			Filtros: SavedDeckFilters{CategoriaID: testCatMet, JanelaSimulados: 5, FiltroDificuldade: "alta", Quantidade: 10},
		})
		if err != nil {
			t.Fatalf("erro inesperado ao criar deck 1: %v", err)
		}
		if d1.Nome != "Meteorologia IFR" {
			t.Fatalf("nome deveria ter sido higienizado, obteve %q", d1.Nome)
		}

		_, err = svc.CreateDeck(ctx, testUserID, "ALUNO", CreateDeckInput{
			Nome:    "Navegação Geral",
			Filtros: SavedDeckFilters{JanelaSimulados: 10, FiltroDificuldade: "mista", Quantidade: 20},
		})
		if err != nil {
			t.Fatalf("erro inesperado ao criar deck 2: %v", err)
		}

		_, err = svc.CreateDeck(ctx, testUserID, "ALUNO", CreateDeckInput{
			Nome:    "Terceiro Deck",
			Filtros: SavedDeckFilters{JanelaSimulados: 5, FiltroDificuldade: "mista", Quantidade: 10},
		})
		if !errors.Is(err, ErrDeckLimitReached) {
			t.Fatalf("esperava ErrDeckLimitReached no 3o deck, obteve %v", err)
		}

		// Outro usuário pode criar normalmente e não consegue excluir deck do primeiro usuário
		otherDeck, err := svc.CreateDeck(ctx, otherUserID, "ALUNO", CreateDeckInput{
			Nome:    "Deck Outro Usuário",
			Filtros: SavedDeckFilters{JanelaSimulados: 3, FiltroDificuldade: "mista", Quantidade: 10},
		})
		if err != nil {
			t.Fatalf("erro inesperado ao criar deck para outro usuário: %v", err)
		}
		if err := svc.DeleteDeck(ctx, otherUserID, "ALUNO", d1.ID); !errors.Is(err, ErrDeckNotFound) {
			t.Fatalf("outro usuário não deveria excluir deck alheio, obteve %v", err)
		}

		// Excluir 1 libera vaga para criar novamente
		if err := svc.DeleteDeck(ctx, testUserID, "ALUNO", d1.ID); err != nil {
			t.Fatalf("erro inesperado ao excluir deck próprio: %v", err)
		}
		if _, err := svc.CreateDeck(ctx, testUserID, "ALUNO", CreateDeckInput{
			Nome:    "Novo Deck na Vaga",
			Filtros: SavedDeckFilters{JanelaSimulados: 0, FiltroDificuldade: "mista", Quantidade: 10},
		}); err != nil {
			t.Fatalf("deveria permitir criar após excluir, obteve %v", err)
		}

		otherList, err := svc.ListDecks(ctx, otherUserID)
		if err != nil || len(otherList) != 1 || otherList[0].ID != otherDeck.ID {
			t.Fatalf("isolamento por usuário falhou: %+v, err=%v", otherList, err)
		}
	})
}

func TestGenerateDeckPreservesReferencia(t *testing.T) {
	repo := &fakeRepository{
		stats: SummaryRawStats{TotalSimuladosFinalizados: 2},
		candidates: []QuestionCandidate{
			{
				QuestaoID:               "33333333-3333-4333-8333-333333333333",
				CategoriaID:             testCatMet,
				Licenca:                 "PPA",
				Materia:                 "Meteorologia",
				Enunciado:               "Qual é a velocidade máxima de extensão dos flaps?",
				Gabarito:                "A",
				AlternativaCorretaTexto: "85 KIAS",
				Comentario:              "Conforme limitações operacionais.",
				Referencia:              "POH C172S Seção 2 — Limitações",
				Tentativas:              2,
				Erros:                   2,
				HistoricoRecente:        []bool{false, false},
				UltimaTentativaEm:       time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC),
			},
		},
	}

	svc := NewService(repo)
	deck, err := svc.GenerateDeck(context.Background(), testUserID, DeckFilter{
		UltimosSimulados: 5,
		Quantidade:       10,
		Dificuldade:      DifficultyMista,
	})
	if err != nil {
		t.Fatalf("erro inesperado ao gerar baralho: %v", err)
	}
	if len(deck.Cartas) != 1 {
		t.Fatalf("esperava 1 carta, obteve %d", len(deck.Cartas))
	}
	if deck.Cartas[0].Referencia != "POH C172S Seção 2 — Limitações" {
		t.Fatalf("referencia não preservada: obteve %q", deck.Cartas[0].Referencia)
	}
}
