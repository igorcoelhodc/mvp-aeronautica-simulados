package study

import (
	"context"
	"errors"
	"time"
)

const (
	DifficultyAlta  = "alta"
	DifficultyMedia = "media"
	DifficultyBaixa = "baixa"
	DifficultyMista = "mista"

	ReviewErro    = "erro"
	ReviewDificil = "dificil"
	ReviewDominei = "dominei"

	DefaultWindowSimulados = 5
	DefaultDeckSize        = 10

	MaxSavedDecksPerUser = 2
	MaxDeckNameLength    = 60
)

var (
	ErrQuestionNotFound = errors.New("questão não encontrada no histórico de simulados finalizados do usuário")
	ErrDeckLimitReached = errors.New("limite máximo de 2 decks salvos atingido")
	ErrDeckNotFound     = errors.New("deck não encontrado")
)

// ValidationError representa um erro de validação de entrada seguro para exibição ao cliente HTTP (400).
type ValidationError struct {
	Message string
}

func (e *ValidationError) Error() string {
	return e.Message
}

// DeckFilter define os parâmetros configuráveis para geração de baralho de flashcards.
type DeckFilter struct {
	UltimosSimulados int      `json:"ultimos_simulados"`
	CategoriaIDs     []string `json:"categoria_ids"`
	Quantidade       int      `json:"quantidade"`
	Dificuldade      string   `json:"dificuldade"`
}

// QuestionCandidate representa os dados agregados de uma questão com erro no histórico do aluno,
// desacoplando o cálculo de dificuldade/prioridade da camada de persistência SQL.
type QuestionCandidate struct {
	QuestaoID                   string
	CategoriaID                 string
	Licenca                     string
	Materia                     string
	Enunciado                   string
	EnunciadoImagemURL          *string
	Gabarito                    string
	AlternativaCorretaTexto     string
	AlternativaCorretaImagemURL *string
	Comentario                  string
	ComentarioImagemURL         *string
	Referencia                  string
	Tentativas                  int
	Erros                       int
	HistoricoRecente            []bool
	UltimaTentativaEm           time.Time
	UltimoResultado             *string
	TotalRevisoes               int
	AcertosSeguidos             int
	RevisadoEm                  *time.Time
}

type FlashcardAlternative struct {
	Letra     string  `json:"letra"`
	Texto     string  `json:"texto"`
	ImagemURL *string `json:"imagem_url"`
}

type FlashcardStats struct {
	Erros       int    `json:"erros"`
	Tentativas  int    `json:"tentativas"`
	Dificuldade string `json:"dificuldade"`
}

type FlashcardReview struct {
	UltimoResultado *string `json:"ultimo_resultado"`
	TotalRevisoes   int     `json:"total_revisoes"`
	AcertosSeguidos int     `json:"acertos_seguidos"`
}

// Flashcard representa uma carta pronta para sessão de Active Recall (frente e verso).
type Flashcard struct {
	QuestaoID           string               `json:"questao_id"`
	CategoriaID         string               `json:"categoria_id"`
	Licenca             string               `json:"licenca"`
	Materia             string               `json:"materia"`
	Enunciado           string               `json:"enunciado"`
	EnunciadoImagemURL  *string              `json:"enunciado_imagem_url"`
	AlternativaCorreta  FlashcardAlternative `json:"alternativa_correta"`
	Comentario          string               `json:"comentario"`
	ComentarioImagemURL *string              `json:"comentario_imagem_url"`
	Referencia          string               `json:"referencia,omitempty"`
	Estatistica         FlashcardStats       `json:"estatistica"`
	Revisao             FlashcardReview      `json:"revisao"`
}

// DeckResponse é o contrato de saída de POST /api/estudos/flashcards/gerar.
type DeckResponse struct {
	TotalGerado           int         `json:"total_gerado"`
	QuantidadeSolicitada  int         `json:"quantidade_solicitada"`
	TotalDisponivelFiltro int         `json:"total_disponivel_filtro"`
	Aviso                 string      `json:"aviso,omitempty"`
	Cartas                []Flashcard `json:"cartas"`
}

type DifficultyCount struct {
	Alta  int `json:"alta"`
	Media int `json:"media"`
	Baixa int `json:"baixa"`
	Total int `json:"total"`
}

type DisciplineSummary struct {
	CategoriaID    string  `json:"categoria_id"`
	Licenca        string  `json:"licenca"`
	Materia        string  `json:"materia"`
	CursoID        *string `json:"curso_id"`
	CursoNome      *string `json:"curso_nome"`
	CursoTipo      *string `json:"curso_tipo"`
	TotalSimulados int     `json:"total_simulados"`
}

// StudySummary é o contrato de saída de GET /api/estudos/resumo.
type StudySummary struct {
	TotalSimuladosFinalizados int                 `json:"total_simulados_finalizados"`
	UltimosSimuladosJanela    int                 `json:"ultimos_simulados_janela"`
	TotalRevisoes             int                 `json:"total_revisoes"`
	QuestoesRevisadas         int                 `json:"questoes_revisadas"`
	ContagemDificuldade       DifficultyCount     `json:"contagem_dificuldade"`
	Disciplinas               []DisciplineSummary `json:"disciplinas"`
}

// SummaryRawStats agrupa métricas globais do histórico do usuário vindas do banco.
type SummaryRawStats struct {
	TotalSimuladosFinalizados int
	TotalRevisoes             int
	QuestoesRevisadas         int
	Disciplinas               []DisciplineSummary
}

type ReviewInput struct {
	QuestaoID string `json:"questao_id"`
	Resultado string `json:"resultado"`
}

type ReviewOutput struct {
	QuestaoID       string    `json:"questao_id"`
	UltimoResultado string    `json:"ultimo_resultado"`
	TotalRevisoes   int       `json:"total_revisoes"`
	AcertosSeguidos int       `json:"acertos_seguidos"`
	RevisadoEm      time.Time `json:"revisado_em"`
}

// SavedDeckFilters guarda a configuração simplificada de um deck salvo pelo usuário.
type SavedDeckFilters struct {
	CategoriaID       string `json:"categoria_id"`
	JanelaSimulados   int    `json:"janela_simulados"`
	FiltroDificuldade string `json:"filtro_dificuldade"`
	Quantidade        int    `json:"quantidade"`
}

type CreateDeckInput struct {
	Nome    string           `json:"nome"`
	Filtros SavedDeckFilters `json:"filtros"`
}

type SavedDeck struct {
	ID           string           `json:"id"`
	Nome         string           `json:"nome"`
	Filtros      SavedDeckFilters `json:"filtros"`
	CriadoEm     time.Time        `json:"criado_em"`
	AtualizadoEm time.Time        `json:"atualizado_em"`
}

// Repository define o contrato de acesso a dados do módulo de estudos.
type Repository interface {
	GetUserSummaryStats(ctx context.Context, usuarioID string) (SummaryRawStats, error)
	ListQuestionCandidates(ctx context.Context, usuarioID string, categoriaIDs []string, ultimosSimulados int) ([]QuestionCandidate, error)
	UpsertReview(ctx context.Context, usuarioID string, input ReviewInput) (ReviewOutput, error)
	ListSavedDecks(ctx context.Context, usuarioID string) ([]SavedDeck, error)
	CreateSavedDeck(ctx context.Context, usuarioID string, nome string, filtros SavedDeckFilters) (SavedDeck, error)
	DeleteSavedDeck(ctx context.Context, usuarioID string, deckID string) error
}
