package study

import (
	"context"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"unicode/utf8"
)

const maxCategoriaIDsFilter = 100

var uuidRegex = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// Service concentra a regra de negócio pura de classificação de dificuldade e montagem de baralhos.
type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

func isValidUUID(v string) bool {
	return uuidRegex.MatchString(v)
}

// ValidateWindow valida estritamente a janela de últimos simulados finalizados (0 = todos, 3, 5 ou 10).
func ValidateWindow(ultimosSimulados int) error {
	switch ultimosSimulados {
	case 0, 3, 5, 10:
		return nil
	default:
		return &ValidationError{Message: "Janela de simulados inválida. Valores aceitos: 3, 5, 10 ou 0 (todos)."}
	}
}

// NormalizeDeckFilter valida e higieniza os filtros recebidos na geração do baralho.
func NormalizeDeckFilter(raw DeckFilter) (DeckFilter, error) {
	if err := ValidateWindow(raw.UltimosSimulados); err != nil {
		return DeckFilter{}, err
	}

	switch raw.Quantidade {
	case 5, 10, 20, 30:
	default:
		return DeckFilter{}, &ValidationError{Message: "Quantidade de cartas inválida. Valores aceitos: 5, 10, 20 ou 30."}
	}

	dif := strings.ToLower(strings.TrimSpace(raw.Dificuldade))
	if dif == "" {
		dif = DifficultyMista
	}
	switch dif {
	case DifficultyAlta, DifficultyMedia, DifficultyBaixa, DifficultyMista:
	default:
		return DeckFilter{}, &ValidationError{Message: "Dificuldade inválida. Valores aceitos: alta, media, baixa ou mista."}
	}

	if len(raw.CategoriaIDs) > maxCategoriaIDsFilter {
		return DeckFilter{}, &ValidationError{Message: "Quantidade excessiva de disciplinas selecionadas."}
	}

	seen := make(map[string]struct{}, len(raw.CategoriaIDs))
	categorias := make([]string, 0, len(raw.CategoriaIDs))
	for _, id := range raw.CategoriaIDs {
		clean := strings.ToLower(strings.TrimSpace(id))
		if !isValidUUID(clean) {
			return DeckFilter{}, &ValidationError{Message: "Identificador de disciplina inválido."}
		}
		if _, exists := seen[clean]; exists {
			continue
		}
		seen[clean] = struct{}{}
		categorias = append(categorias, clean)
	}

	return DeckFilter{
		UltimosSimulados: raw.UltimosSimulados,
		CategoriaIDs:     categorias,
		Quantidade:       raw.Quantidade,
		Dificuldade:      dif,
	}, nil
}

// NormalizeReviewInput valida o payload de autoavaliação de revisão de flashcard.
func NormalizeReviewInput(raw ReviewInput) (ReviewInput, error) {
	qid := strings.ToLower(strings.TrimSpace(raw.QuestaoID))
	if !isValidUUID(qid) {
		return ReviewInput{}, &ValidationError{Message: "ID da questão inválido."}
	}

	res := strings.ToLower(strings.TrimSpace(raw.Resultado))
	switch res {
	case ReviewErro, ReviewDificil, ReviewDominei:
	default:
		return ReviewInput{}, &ValidationError{Message: "Resultado de revisão inválido. Valores aceitos: erro, dificil ou dominei."}
	}

	return ReviewInput{
		QuestaoID: qid,
		Resultado: res,
	}, nil
}

func countLeadingErrors(historicoRecente []bool) int {
	count := 0
	for _, correta := range historicoRecente {
		if correta {
			break
		}
		count++
	}
	return count
}

// ClassifyDifficulty classifica a dificuldade pessoal de uma questão a partir do histórico recente do aluno.
// Retorna ("", false) quando não houve nenhum erro registrado na janela analisada.
func ClassifyDifficulty(tentativas, erros int, historicoRecente []bool) (string, bool) {
	if tentativas <= 0 || erros <= 0 {
		return "", false
	}

	taxaErro := float64(erros) / float64(tentativas)
	errosRecentesSeguidos := countLeadingErrors(historicoRecente)

	// Alta: taxa de erro >= 60% ou múltiplos erros/brancos consecutivos recentes.
	if taxaErro >= 0.60 || errosRecentesSeguidos >= 2 {
		return DifficultyAlta, true
	}

	// Média: erro na tentativa mais recente (com taxa < 60%) ou desempenho misto com múltiplos erros.
	errouNaMaisRecente := len(historicoRecente) > 0 && !historicoRecente[0]
	if errouNaMaisRecente || erros >= 2 {
		return DifficultyMedia, true
	}

	// Baixa: já errou antes, mas acertou na tentativa mais recente (reforço).
	return DifficultyBaixa, true
}

// PriorityScore calcula a pontuação de ordenação da carta dentro de sua faixa de dificuldade,
// aplicando boost para revisões marcadas como "erro" e redução para revisões marcadas como "dominei".
func PriorityScore(c QuestionCandidate) float64 {
	if c.Tentativas <= 0 {
		return 0
	}

	taxaErro := float64(c.Erros) / float64(c.Tentativas)
	errosRecentes := countLeadingErrors(c.HistoricoRecente)

	score := (taxaErro * 100.0) + (float64(errosRecentes) * 15.0) + (float64(c.Erros) * 5.0)

	if c.UltimoResultado != nil {
		switch strings.ToLower(strings.TrimSpace(*c.UltimoResultado)) {
		case ReviewErro:
			score += 100.0
		case ReviewDificil:
			score += 20.0
		case ReviewDominei:
			streak := c.AcertosSeguidos
			if streak < 0 {
				streak = 0
			} else if streak > 5 {
				streak = 5
			}
			score -= 100.0 + float64(streak)*10.0
		}
	}

	return score
}

type scoredFlashcard struct {
	card              Flashcard
	score             float64
	ultimaTentativaEm int64
}

func sortScoredCards(items []scoredFlashcard) {
	sort.Slice(items, func(i, j int) bool {
		if items[i].score != items[j].score {
			return items[i].score > items[j].score
		}
		if items[i].ultimaTentativaEm != items[j].ultimaTentativaEm {
			return items[i].ultimaTentativaEm > items[j].ultimaTentativaEm
		}
		return items[i].card.QuestaoID < items[j].card.QuestaoID
	})
}

func candidateToFlashcard(c QuestionCandidate, dificuldade string) Flashcard {
	var ultimoRes *string
	if c.UltimoResultado != nil {
		clean := strings.ToLower(strings.TrimSpace(*c.UltimoResultado))
		if clean != "" {
			ultimoRes = &clean
		}
	}

	return Flashcard{
		QuestaoID:          c.QuestaoID,
		CategoriaID:        c.CategoriaID,
		Licenca:            c.Licenca,
		Materia:            c.Materia,
		Enunciado:          c.Enunciado,
		EnunciadoImagemURL: c.EnunciadoImagemURL,
		AlternativaCorreta: FlashcardAlternative{
			Letra:     strings.ToUpper(strings.TrimSpace(c.Gabarito)),
			Texto:     c.AlternativaCorretaTexto,
			ImagemURL: c.AlternativaCorretaImagemURL,
		},
		Comentario:          c.Comentario,
		ComentarioImagemURL: c.ComentarioImagemURL,
		Referencia:          c.Referencia,
		Estatistica: FlashcardStats{
			Erros:       c.Erros,
			Tentativas:  c.Tentativas,
			Dificuldade: dificuldade,
		},
		Revisao: FlashcardReview{
			UltimoResultado: ultimoRes,
			TotalRevisoes:   c.TotalRevisoes,
			AcertosSeguidos: c.AcertosSeguidos,
		},
	}
}

// GetSummary retorna o panorama de estudos do aluno autenticado para a janela solicitada.
func (s *Service) GetSummary(ctx context.Context, usuarioID string, ultimosSimulados int) (StudySummary, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return StudySummary{}, &ValidationError{Message: "Usuário inválido."}
	}
	if err := ValidateWindow(ultimosSimulados); err != nil {
		return StudySummary{}, err
	}

	stats, err := s.repo.GetUserSummaryStats(ctx, uid)
	if err != nil {
		return StudySummary{}, err
	}

	disciplinas := stats.Disciplinas
	if disciplinas == nil {
		disciplinas = make([]DisciplineSummary, 0)
	}

	summary := StudySummary{
		TotalSimuladosFinalizados: stats.TotalSimuladosFinalizados,
		UltimosSimuladosJanela:    ultimosSimulados,
		TotalRevisoes:             stats.TotalRevisoes,
		QuestoesRevisadas:         stats.QuestoesRevisadas,
		Disciplinas:               disciplinas,
	}

	if stats.TotalSimuladosFinalizados == 0 {
		return summary, nil
	}

	candidates, err := s.repo.ListQuestionCandidates(ctx, uid, nil, ultimosSimulados)
	if err != nil {
		return StudySummary{}, err
	}

	for _, c := range candidates {
		dif, ok := ClassifyDifficulty(c.Tentativas, c.Erros, c.HistoricoRecente)
		if !ok {
			continue
		}
		switch dif {
		case DifficultyAlta:
			summary.ContagemDificuldade.Alta++
		case DifficultyMedia:
			summary.ContagemDificuldade.Media++
		case DifficultyBaixa:
			summary.ContagemDificuldade.Baixa++
		}
	}
	summary.ContagemDificuldade.Total =
		summary.ContagemDificuldade.Alta +
			summary.ContagemDificuldade.Media +
			summary.ContagemDificuldade.Baixa

	return summary, nil
}

// GenerateDeck monta o baralho personalizado de flashcards conforme os filtros e o histórico do aluno.
func (s *Service) GenerateDeck(ctx context.Context, usuarioID string, rawFilter DeckFilter) (DeckResponse, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return DeckResponse{}, &ValidationError{Message: "Usuário inválido."}
	}

	filter, err := NormalizeDeckFilter(rawFilter)
	if err != nil {
		return DeckResponse{}, err
	}

	stats, err := s.repo.GetUserSummaryStats(ctx, uid)
	if err != nil {
		return DeckResponse{}, err
	}

	if stats.TotalSimuladosFinalizados == 0 {
		return DeckResponse{
			TotalGerado:           0,
			QuantidadeSolicitada:  filter.Quantidade,
			TotalDisponivelFiltro: 0,
			Aviso:                 "Conclua pelo menos um simulado para gerar flashcards com base nas suas dificuldades.",
			Cartas:                make([]Flashcard, 0),
		}, nil
	}

	candidates, err := s.repo.ListQuestionCandidates(ctx, uid, filter.CategoriaIDs, filter.UltimosSimulados)
	if err != nil {
		return DeckResponse{}, err
	}

	buckets := map[string][]scoredFlashcard{
		DifficultyAlta:  make([]scoredFlashcard, 0),
		DifficultyMedia: make([]scoredFlashcard, 0),
		DifficultyBaixa: make([]scoredFlashcard, 0),
	}

	for _, c := range candidates {
		dif, ok := ClassifyDifficulty(c.Tentativas, c.Erros, c.HistoricoRecente)
		if !ok {
			continue
		}
		buckets[dif] = append(buckets[dif], scoredFlashcard{
			card:              candidateToFlashcard(c, dif),
			score:             PriorityScore(c),
			ultimaTentativaEm: c.UltimaTentativaEm.UnixNano(),
		})
	}

	sortScoredCards(buckets[DifficultyAlta])
	sortScoredCards(buckets[DifficultyMedia])
	sortScoredCards(buckets[DifficultyBaixa])

	var ordered []scoredFlashcard
	if filter.Dificuldade == DifficultyMista {
		totalCap := len(buckets[DifficultyAlta]) + len(buckets[DifficultyMedia]) + len(buckets[DifficultyBaixa])
		ordered = make([]scoredFlashcard, 0, totalCap)
		ordered = append(ordered, buckets[DifficultyAlta]...)
		ordered = append(ordered, buckets[DifficultyMedia]...)
		ordered = append(ordered, buckets[DifficultyBaixa]...)
	} else {
		ordered = buckets[filter.Dificuldade]
	}

	totalDisponivel := len(ordered)
	if totalDisponivel == 0 {
		return DeckResponse{
			TotalGerado:           0,
			QuantidadeSolicitada:  filter.Quantidade,
			TotalDisponivelFiltro: 0,
			Aviso:                 "Nenhuma questão com erro encontrada para este filtro. Amplie a janela de simulados, selecione dificuldade Mista ou conclua novos simulados.",
			Cartas:                make([]Flashcard, 0),
		}, nil
	}

	limit := filter.Quantidade
	if totalDisponivel < limit {
		limit = totalDisponivel
	}

	cartas := make([]Flashcard, 0, limit)
	for i := 0; i < limit; i++ {
		cartas = append(cartas, ordered[i].card)
	}

	resp := DeckResponse{
		TotalGerado:           len(cartas),
		QuantidadeSolicitada:  filter.Quantidade,
		TotalDisponivelFiltro: totalDisponivel,
		Cartas:                cartas,
	}

	if totalDisponivel < filter.Quantidade {
		noun := "questões"
		if totalDisponivel == 1 {
			noun = "questão"
		}
		resp.Aviso = fmt.Sprintf(
			"Encontramos %d %s para este filtro (solicitado: %d).",
			totalDisponivel,
			noun,
			filter.Quantidade,
		)
	}

	return resp, nil
}

// SaveReview valida e persiste de forma idempotente o resultado de autoavaliação de uma carta.
func (s *Service) SaveReview(ctx context.Context, usuarioID string, rawInput ReviewInput) (ReviewOutput, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return ReviewOutput{}, &ValidationError{Message: "Usuário inválido."}
	}

	input, err := NormalizeReviewInput(rawInput)
	if err != nil {
		return ReviewOutput{}, err
	}

	return s.repo.UpsertReview(ctx, uid, input)
}

// NormalizeCreateDeckInput valida nome (1..60 chars) e filtros permitidos de um deck salvo.
func NormalizeCreateDeckInput(raw CreateDeckInput) (string, SavedDeckFilters, error) {
	nome := strings.TrimSpace(raw.Nome)
	if nome == "" {
		return "", SavedDeckFilters{}, &ValidationError{Message: "Informe um nome para o deck."}
	}
	if utf8.RuneCountInString(nome) > MaxDeckNameLength {
		return "", SavedDeckFilters{}, &ValidationError{Message: "O nome do deck deve ter no máximo 60 caracteres."}
	}

	catID := strings.ToLower(strings.TrimSpace(raw.Filtros.CategoriaID))
	var categoriaIDs []string
	if catID != "" {
		if !isValidUUID(catID) {
			return "", SavedDeckFilters{}, &ValidationError{Message: "Identificador de disciplina inválido."}
		}
		categoriaIDs = []string{catID}
	}

	qty := raw.Filtros.Quantidade
	if qty == 0 {
		qty = DefaultDeckSize
	}

	normalizedFilter, err := NormalizeDeckFilter(DeckFilter{
		UltimosSimulados: raw.Filtros.JanelaSimulados,
		CategoriaIDs:     categoriaIDs,
		Quantidade:       qty,
		Dificuldade:      raw.Filtros.FiltroDificuldade,
	})
	if err != nil {
		return "", SavedDeckFilters{}, err
	}

	return nome, SavedDeckFilters{
		CategoriaID:       catID,
		JanelaSimulados:   normalizedFilter.UltimosSimulados,
		FiltroDificuldade: normalizedFilter.Dificuldade,
		Quantidade:        normalizedFilter.Quantidade,
	}, nil
}

// ListDecks retorna os decks salvos do usuário autenticado (máx. 2).
func (s *Service) ListDecks(ctx context.Context, usuarioID string) ([]SavedDeck, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return nil, &ValidationError{Message: "Usuário inválido."}
	}

	decks, err := s.repo.ListSavedDecks(ctx, uid)
	if err != nil {
		return nil, err
	}
	if decks == nil {
		decks = make([]SavedDeck, 0)
	}
	return decks, nil
}

// CreateDeck valida e cria um novo deck de filtro respeitando a cota do perfil.
func (s *Service) CreateDeck(ctx context.Context, usuarioID string, perfil string, raw CreateDeckInput) (SavedDeck, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return SavedDeck{}, &ValidationError{Message: "Usuário inválido."}
	}

	nome, filtros, err := NormalizeCreateDeckInput(raw)
	if err != nil {
		return SavedDeck{}, err
	}

	quotas := QuotasForRole(perfil)
	return s.repo.CreateSavedDeck(ctx, uid, nome, filtros, quotas.FiltroLimite)
}

// DeleteDeck exclui um deck pertencente ao usuário autenticado (ou qualquer deck se ADMIN).
func (s *Service) DeleteDeck(ctx context.Context, usuarioID string, perfil string, deckID string) error {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return &ValidationError{Message: "Usuário inválido."}
	}

	did := strings.ToLower(strings.TrimSpace(deckID))
	if !isValidUUID(did) {
		return &ValidationError{Message: "ID do deck inválido."}
	}

	isAdmin := strings.EqualFold(strings.TrimSpace(perfil), "ADMIN")
	return s.repo.DeleteSavedDeck(ctx, uid, did, isAdmin)
}
