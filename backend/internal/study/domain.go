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

	DeckTipoFiltro  = "FILTRO"
	DeckTipoAutoral = "AUTORAL"

	VisibilidadePrivado = "PRIVADO"
	VisibilidadeLink    = "LINK"
	VisibilidadePublico = "PUBLICO"

	ModeracaoAtivo    = "ATIVO"
	ModeracaoPendente = "PENDENTE"
	ModeracaoOculto   = "OCULTO"

	AcessoGratuito = "GRATUITO"
	AcessoCompra   = "COMPRA"
	AcessoCortesia = "CORTESIA"

	DenunciaErroTecnico        = "erro_tecnico"
	DenunciaConteudoInadequado = "conteudo_inadequado"
	DenunciaDireitosAutorais   = "direitos_autorais"
	DenunciaSpam               = "spam"

	DenunciaAberta     = "ABERTA"
	DenunciaRevisada   = "REVISADA"
	DenunciaDescartada = "DESCARTADA"

	QuotaAlunoFiltro      = 2
	QuotaAlunoAutoral     = 3
	QuotaAlunoCartas      = 50
	QuotaAlunoSalvos      = 5
	QuotaInstrutorFiltro  = 10
	QuotaInstrutorAutoral = 20
	QuotaInstrutorCartas  = 150
	QuotaInstrutorSalvos  = 20

	MaxDeckDescLength        = 280
	MaxCardFrontLength       = 500
	MaxCardBackLength        = 1000
	MaxCardRefLength         = 160
	MaxDenunciaDetalheLength = 280
	ShareCodeLength          = 10
)

var (
	ErrQuestionNotFound       = errors.New("questão não encontrada no histórico de simulados finalizados do usuário")
	ErrDeckLimitReached       = errors.New("limite máximo de decks atingido")
	ErrDeckNotFound           = errors.New("deck não encontrado")
	ErrForbidden              = errors.New("acesso negado ao recurso")
	ErrCardNotFound           = errors.New("carta não encontrada")
	ErrCardLimitReached       = errors.New("limite máximo de cartas no deck atingido")
	ErrSavedDeckLimitReached  = errors.New("limite máximo de decks salvos de terceiros atingido")
	ErrCannotSaveOwnDeck      = errors.New("não é possível salvar o próprio deck na lista de terceiros")
	ErrAlreadyReported        = errors.New("você já denunciou este deck")
	ErrDeckHiddenByModeration = errors.New("deck ocultado pela moderação")
	ErrShareCodeConflict      = errors.New("conflito ao gerar código de compartilhamento")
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

// SavedDeckFilters guarda a configuração simplificada de um deck salvo por filtro.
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
	ID               string           `json:"id"`
	Tipo             string           `json:"tipo"`
	Nome             string           `json:"nome"`
	Descricao        string           `json:"descricao"`
	CursoID          *string          `json:"curso_id,omitempty"`
	CursoNome        string           `json:"curso_nome,omitempty"`
	Filtros          SavedDeckFilters `json:"filtros"`
	Visibilidade     string           `json:"visibilidade"`
	ShareCode        *string          `json:"share_code,omitempty"`
	StatusModeracao  string           `json:"status_moderacao"`
	PrecoCentavos    int              `json:"preco_centavos"`
	SalvosCount      int              `json:"salvos_count"`
	TotalCartas      int              `json:"total_cartas"`
	AutorNomePublico string           `json:"autor_nome_publico,omitempty"`
	AutorSelo        string           `json:"autor_selo,omitempty"`
	EhDono           bool             `json:"eh_dono"`
	JaSalvo          bool             `json:"ja_salvo"`
	CriadoEm         time.Time        `json:"criado_em"`
	AtualizadoEm     time.Time        `json:"atualizado_em"`
}

type DeckQuotas struct {
	FiltroUsados        int `json:"filtro_usados"`
	FiltroLimite        int `json:"filtro_limite"`
	AutoralUsados       int `json:"autoral_usados"`
	AutoralLimite       int `json:"autoral_limite"`
	SalvosUsados        int `json:"salvos_usados"`
	SalvosLimite        int `json:"salvos_limite"`
	CartasPorDeckLimite int `json:"cartas_por_deck_limite"`
}

type ListDecksResponse struct {
	Decks       []SavedDeck `json:"decks"`
	MeusDecks   []SavedDeck `json:"meus_decks"`
	DecksSalvos []SavedDeck `json:"decks_salvos"`
	Cotas       DeckQuotas  `json:"cotas"`
}

type CreateAuthorialDeckInput struct {
	Nome         string  `json:"nome"`
	Descricao    string  `json:"descricao"`
	CursoID      *string `json:"curso_id"`
	Visibilidade string  `json:"visibilidade"`
}

type UpdateDeckInput struct {
	Nome         string  `json:"nome"`
	Descricao    string  `json:"descricao"`
	CursoID      *string `json:"curso_id"`
	Visibilidade string  `json:"visibilidade"`
}

type DeckCard struct {
	ID              string    `json:"id"`
	DeckID          string    `json:"deck_id"`
	Frente          string    `json:"frente"`
	Verso           string    `json:"verso"`
	Referencia      string    `json:"referencia,omitempty"`
	Ordem           int       `json:"ordem"`
	UltimoResultado *string   `json:"ultimo_resultado,omitempty"`
	TotalRevisoes   int       `json:"total_revisoes"`
	AcertosSeguidos int       `json:"acertos_seguidos"`
	CriadoEm        time.Time `json:"criado_em"`
	AtualizadoEm    time.Time `json:"atualizado_em"`
}

type DeckCardInput struct {
	Frente     string `json:"frente"`
	Verso      string `json:"verso"`
	Referencia string `json:"referencia"`
	Ordem      int    `json:"ordem"`
}

type SharedDeckPreview struct {
	Deck          SavedDeck  `json:"deck"`
	AmostraCartas []DeckCard `json:"amostra_cartas"`
}

type CommunityDeckFilter struct {
	CursoID     string
	AutorPerfil string
	Query       string
	Page        int
	PageSize    int
}

type CommunityDeckListResponse struct {
	Decks      []SavedDeck `json:"decks"`
	Page       int         `json:"page"`
	PageSize   int         `json:"page_size"`
	Total      int         `json:"total"`
	TotalPages int         `json:"total_pages"`
}

type StudyAuthorialDeckResponse struct {
	Deck   SavedDeck  `json:"deck"`
	Cartas []DeckCard `json:"cartas"`
}

type AuthorialReviewInput struct {
	Resultado string `json:"resultado"`
}

type AuthorialReviewOutput struct {
	CartaID         string    `json:"carta_id"`
	UltimoResultado string    `json:"ultimo_resultado"`
	TotalRevisoes   int       `json:"total_revisoes"`
	AcertosSeguidos int       `json:"acertos_seguidos"`
	RevisadoEm      time.Time `json:"revisado_em"`
}

type CreateDenunciaInput struct {
	Motivo  string `json:"motivo"`
	Detalhe string `json:"detalhe"`
}

type AdminDeckFilter struct {
	Status       string
	ComDenuncias bool
	Page         int
	PageSize     int
}

type AdminDeckDenuncia struct {
	ID       string    `json:"id"`
	Motivo   string    `json:"motivo"`
	Detalhe  string    `json:"detalhe"`
	Status   string    `json:"status"`
	CriadoEm time.Time `json:"criado_em"`
}

type AdminDeckItem struct {
	Deck             SavedDeck           `json:"deck"`
	AutorNome        string              `json:"autor_nome"`
	AutorPerfil      string              `json:"autor_perfil"`
	DenunciasAbertas int                 `json:"denuncias_abertas"`
	Denuncias        []AdminDeckDenuncia `json:"denuncias"`
}

type AdminDeckListResponse struct {
	Decks      []AdminDeckItem `json:"decks"`
	Page       int             `json:"page"`
	PageSize   int             `json:"page_size"`
	Total      int             `json:"total"`
	TotalPages int             `json:"total_pages"`
}

type AdminModerateDeckInput struct {
	StatusModeracao string `json:"status_moderacao"`
	AcaoDenuncias   string `json:"acao_denuncias"`
}

type AdminModerateDeckResult struct {
	DeckID               string `json:"deck_id"`
	StatusAnterior       string `json:"status_anterior"`
	StatusNovo           string `json:"status_novo"`
	DenunciasAtualizadas int    `json:"denuncias_atualizadas"`
}

// Repository define o contrato de acesso a dados do módulo de estudos.
type Repository interface {
	GetUserSummaryStats(ctx context.Context, usuarioID string) (SummaryRawStats, error)
	ListQuestionCandidates(ctx context.Context, usuarioID string, categoriaIDs []string, ultimosSimulados int) ([]QuestionCandidate, error)
	UpsertReview(ctx context.Context, usuarioID string, input ReviewInput) (ReviewOutput, error)

	// Decks de filtro e autorais do usuário
	ListSavedDecks(ctx context.Context, usuarioID string) ([]SavedDeck, error)
	ListThirdPartySavedDecks(ctx context.Context, usuarioID string) ([]SavedDeck, error)
	CreateSavedDeck(ctx context.Context, usuarioID string, nome string, filtros SavedDeckFilters, maxFiltro int) (SavedDeck, error)
	CreateAuthorialDeck(ctx context.Context, usuarioID string, input CreateAuthorialDeckInput, statusModeracao string, shareCode *string, maxAutoral int) (SavedDeck, error)
	GetDeckByID(ctx context.Context, deckID string) (SavedDeck, string, error) // retorna deck, ownerID
	UpdateAuthorialDeck(ctx context.Context, usuarioID string, deckID string, input UpdateDeckInput, statusModeracao string, shareCode *string) (SavedDeck, error)
	DeleteSavedDeck(ctx context.Context, usuarioID string, deckID string, isAdmin bool) error

	// Cartas autorais
	ListDeckCards(ctx context.Context, usuarioID string, deckID string) ([]DeckCard, error)
	CreateDeckCard(ctx context.Context, deckID string, input DeckCardInput, maxCartas int) (DeckCard, error)
	UpdateDeckCard(ctx context.Context, deckID string, cartaID string, input DeckCardInput) (DeckCard, error)
	DeleteDeckCard(ctx context.Context, deckID string, cartaID string) error

	// Compartilhamento, comunidade, estudo autoral e denúncias
	GetSharedDeckPreview(ctx context.Context, usuarioID string, shareCode string) (SharedDeckPreview, error)
	SaveSharedDeck(ctx context.Context, usuarioID string, shareCode string, maxSalvos int) (SavedDeck, error)
	RemoveThirdPartySavedDeck(ctx context.Context, usuarioID string, deckID string) error
	ListCommunityDecks(ctx context.Context, usuarioID string, filter CommunityDeckFilter) (CommunityDeckListResponse, error)
	GetAuthorialDeckForStudy(ctx context.Context, usuarioID string, deckID string) (StudyAuthorialDeckResponse, error)
	UpsertAuthorialCardReview(ctx context.Context, usuarioID string, cartaID string, resultado string) (AuthorialReviewOutput, error)
	CreateDeckReport(ctx context.Context, usuarioID string, deckID string, input CreateDenunciaInput) error

	// Moderação Admin
	ListAdminDecks(ctx context.Context, filter AdminDeckFilter) (AdminDeckListResponse, error)
	ModerateDeck(ctx context.Context, deckID string, input AdminModerateDeckInput) (AdminModerateDeckResult, error)
}
