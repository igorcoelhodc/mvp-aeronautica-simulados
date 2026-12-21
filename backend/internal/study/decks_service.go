package study

import (
	"context"
	"crypto/rand"
	"errors"
	"math/big"
	"strings"
	"unicode/utf8"
)

const shareCodeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"

// QuotasForRole retorna os limites configuráveis de decks e cartas conforme o perfil do usuário.
func QuotasForRole(perfil string) DeckQuotas {
	p := strings.ToUpper(strings.TrimSpace(perfil))
	if p == "INSTRUTOR" || p == "ADMIN" {
		return DeckQuotas{
			FiltroLimite:        QuotaInstrutorFiltro,
			AutoralLimite:       QuotaInstrutorAutoral,
			SalvosLimite:        QuotaInstrutorSalvos,
			CartasPorDeckLimite: QuotaInstrutorCartas,
		}
	}
	return DeckQuotas{
		FiltroLimite:        QuotaAlunoFiltro,
		AutoralLimite:       QuotaAlunoAutoral,
		SalvosLimite:        QuotaAlunoSalvos,
		CartasPorDeckLimite: QuotaAlunoCartas,
	}
}

// GenerateShareCode gera um código alfanumérico curto de 10 caracteres sem ambiguidade (0/O/1/I) usando crypto/rand.
func GenerateShareCode() (string, error) {
	maxIdx := big.NewInt(int64(len(shareCodeAlphabet)))
	buf := make([]byte, ShareCodeLength)
	for i := 0; i < ShareCodeLength; i++ {
		n, err := rand.Int(rand.Reader, maxIdx)
		if err != nil {
			return "", err
		}
		buf[i] = shareCodeAlphabet[n.Int64()]
	}
	return string(buf), nil
}

// NormalizeShareCode normaliza e valida um código de compartilhamento recebido na URL.
func NormalizeShareCode(raw string) (string, error) {
	clean := strings.ToUpper(strings.TrimSpace(raw))
	if len(clean) < 6 || len(clean) > 16 {
		return "", &ValidationError{Message: "Código de compartilhamento inválido."}
	}
	for i := 0; i < len(clean); i++ {
		ch := clean[i]
		if !((ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9')) {
			return "", &ValidationError{Message: "Código de compartilhamento inválido."}
		}
	}
	return clean, nil
}

// PublicAuthorDisplay deriva primeiro nome e selo público sem expor e-mail nem role ADMIN.
func PublicAuthorDisplay(nomeCompleto string, perfil string) (string, string) {
	fields := strings.Fields(strings.TrimSpace(nomeCompleto))
	primeiroNome := "Piloto"
	if len(fields) > 0 {
		primeiroNome = fields[0]
	}

	p := strings.ToUpper(strings.TrimSpace(perfil))
	if p == "INSTRUTOR" || p == "ADMIN" {
		return primeiroNome, "Instrutor"
	}
	return primeiroNome, "Aluno"
}

// EscapeILIKE escapa \, % e _ antes de montar o padrão ILIKE parametrizado com ESCAPE '\'.
func EscapeILIKE(q string) string {
	replacer := strings.NewReplacer(
		`\`, `\\`,
		`%`, `\%`,
		`_`, `\_`,
	)
	return replacer.Replace(strings.TrimSpace(q))
}

func normalizeVisibility(raw string) (string, error) {
	vis := strings.ToUpper(strings.TrimSpace(raw))
	if vis == "" {
		return VisibilidadePrivado, nil
	}
	switch vis {
	case VisibilidadePrivado, VisibilidadeLink, VisibilidadePublico:
		return vis, nil
	default:
		return "", &ValidationError{Message: "Visibilidade inválida. Valores aceitos: PRIVADO, LINK ou PUBLICO."}
	}
}

func normalizeAuthorialMeta(nome string, descricao string, cursoID *string, visibilidade string) (string, string, *string, string, error) {
	cleanNome := strings.TrimSpace(nome)
	if cleanNome == "" {
		return "", "", nil, "", &ValidationError{Message: "Informe um título para o deck."}
	}
	if utf8.RuneCountInString(cleanNome) > MaxDeckNameLength {
		return "", "", nil, "", &ValidationError{Message: "O título do deck deve ter no máximo 60 caracteres."}
	}

	cleanDesc := strings.TrimSpace(descricao)
	if utf8.RuneCountInString(cleanDesc) > MaxDeckDescLength {
		return "", "", nil, "", &ValidationError{Message: "A descrição do deck deve ter no máximo 280 caracteres."}
	}

	var cleanCursoID *string
	if cursoID != nil {
		cid := strings.ToLower(strings.TrimSpace(*cursoID))
		if cid != "" {
			if !isValidUUID(cid) {
				return "", "", nil, "", &ValidationError{Message: "Identificador de curso inválido."}
			}
			cleanCursoID = &cid
		}
	}

	vis, err := normalizeVisibility(visibilidade)
	if err != nil {
		return "", "", nil, "", err
	}

	return cleanNome, cleanDesc, cleanCursoID, vis, nil
}

func normalizeDeckCardInput(raw DeckCardInput) (DeckCardInput, error) {
	frente := strings.TrimSpace(raw.Frente)
	if frente == "" {
		return DeckCardInput{}, &ValidationError{Message: "Informe a frente da carta."}
	}
	if utf8.RuneCountInString(frente) > MaxCardFrontLength {
		return DeckCardInput{}, &ValidationError{Message: "A frente da carta deve ter no máximo 500 caracteres."}
	}

	verso := strings.TrimSpace(raw.Verso)
	if verso == "" {
		return DeckCardInput{}, &ValidationError{Message: "Informe o verso da carta."}
	}
	if utf8.RuneCountInString(verso) > MaxCardBackLength {
		return DeckCardInput{}, &ValidationError{Message: "O verso da carta deve ter no máximo 1000 caracteres."}
	}

	ref := strings.TrimSpace(raw.Referencia)
	if utf8.RuneCountInString(ref) > MaxCardRefLength {
		return DeckCardInput{}, &ValidationError{Message: "A referência da carta deve ter no máximo 160 caracteres."}
	}

	ordem := raw.Ordem
	if ordem < 0 {
		ordem = 0
	}

	return DeckCardInput{
		Frente:     frente,
		Verso:      verso,
		Referencia: ref,
		Ordem:      ordem,
	}, nil
}

// ListDecksWithQuotas retorna meus_decks, decks_salvos, cotas e mantém "decks" retrocompatível.
func (s *Service) ListDecksWithQuotas(ctx context.Context, usuarioID string, perfil string) (ListDecksResponse, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return ListDecksResponse{}, &ValidationError{Message: "Usuário inválido."}
	}

	meusDecks, err := s.repo.ListSavedDecks(ctx, uid)
	if err != nil {
		return ListDecksResponse{}, err
	}
	if meusDecks == nil {
		meusDecks = make([]SavedDeck, 0)
	}

	decksSalvos, err := s.repo.ListThirdPartySavedDecks(ctx, uid)
	if err != nil {
		return ListDecksResponse{}, err
	}
	if decksSalvos == nil {
		decksSalvos = make([]SavedDeck, 0)
	}

	quotas := QuotasForRole(perfil)
	for _, d := range meusDecks {
		if d.Tipo == DeckTipoAutoral {
			quotas.AutoralUsados++
		} else {
			quotas.FiltroUsados++
		}
	}
	quotas.SalvosUsados = len(decksSalvos)

	return ListDecksResponse{
		Decks:       meusDecks,
		MeusDecks:   meusDecks,
		DecksSalvos: decksSalvos,
		Cotas:       quotas,
	}, nil
}

// CreateAuthorialDeck cria um deck autoral com regras de visibilidade, share_code e moderação.
func (s *Service) CreateAuthorialDeck(ctx context.Context, usuarioID string, perfil string, raw CreateAuthorialDeckInput) (SavedDeck, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return SavedDeck{}, &ValidationError{Message: "Usuário inválido."}
	}

	nome, desc, cursoID, vis, err := normalizeAuthorialMeta(raw.Nome, raw.Descricao, raw.CursoID, raw.Visibilidade)
	if err != nil {
		return SavedDeck{}, err
	}

	statusMod := ModeracaoAtivo
	isCurador := strings.EqualFold(strings.TrimSpace(perfil), "INSTRUTOR") || strings.EqualFold(strings.TrimSpace(perfil), "ADMIN")
	if vis == VisibilidadePublico && !isCurador {
		statusMod = ModeracaoPendente
	}

	quotas := QuotasForRole(perfil)
	input := CreateAuthorialDeckInput{
		Nome:         nome,
		Descricao:    desc,
		CursoID:      cursoID,
		Visibilidade: vis,
	}

	for attempt := 0; attempt < 3; attempt++ {
		var shareCode *string
		if vis == VisibilidadeLink || vis == VisibilidadePublico {
			code, genErr := GenerateShareCode()
			if genErr != nil {
				return SavedDeck{}, genErr
			}
			shareCode = &code
		}
		created, createErr := s.repo.CreateAuthorialDeck(ctx, uid, input, statusMod, shareCode, quotas.AutoralLimite)
		if errors.Is(createErr, ErrShareCodeConflict) && shareCode != nil {
			continue
		}
		return created, createErr
	}

	return SavedDeck{}, ErrShareCodeConflict
}

// UpdateAuthorialDeck atualiza metadados e visibilidade de um deck autoral com proteção anti-bypass de moderação.
func (s *Service) UpdateAuthorialDeck(ctx context.Context, usuarioID string, perfil string, deckID string, raw UpdateDeckInput) (SavedDeck, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return SavedDeck{}, &ValidationError{Message: "Usuário inválido."}
	}
	did := strings.ToLower(strings.TrimSpace(deckID))
	if !isValidUUID(did) {
		return SavedDeck{}, &ValidationError{Message: "ID do deck inválido."}
	}

	nome, desc, cursoID, vis, err := normalizeAuthorialMeta(raw.Nome, raw.Descricao, raw.CursoID, raw.Visibilidade)
	if err != nil {
		return SavedDeck{}, err
	}

	current, ownerID, err := s.repo.GetDeckByID(ctx, did)
	if err != nil {
		return SavedDeck{}, err
	}
	if ownerID != uid {
		return SavedDeck{}, ErrForbidden
	}
	if current.Tipo != DeckTipoAutoral {
		return SavedDeck{}, &ValidationError{Message: "Apenas decks autorais podem ser editados."}
	}

	// Anti-bypass: deck OCULTO pela moderação não pode ser reexposto pelo autor.
	if current.StatusModeracao == ModeracaoOculto {
		if vis == VisibilidadeLink || vis == VisibilidadePublico || vis != current.Visibilidade {
			return SavedDeck{}, ErrDeckHiddenByModeration
		}
	}

	isCurador := strings.EqualFold(strings.TrimSpace(perfil), "INSTRUTOR") || strings.EqualFold(strings.TrimSpace(perfil), "ADMIN")
	nextStatus := current.StatusModeracao
	if current.StatusModeracao != ModeracaoOculto {
		switch vis {
		case VisibilidadePublico:
			if isCurador {
				nextStatus = ModeracaoAtivo
			} else if current.Visibilidade == VisibilidadePublico && current.StatusModeracao == ModeracaoAtivo {
				// Editar título/descrição de um deck já ATIVO não o rebaixa para PENDENTE.
				nextStatus = ModeracaoAtivo
			} else {
				nextStatus = ModeracaoPendente
			}
		case VisibilidadePrivado, VisibilidadeLink:
			nextStatus = ModeracaoAtivo
		}
	}

	input := UpdateDeckInput{
		Nome:         nome,
		Descricao:    desc,
		CursoID:      cursoID,
		Visibilidade: vis,
	}

	needsNewCode := (vis == VisibilidadeLink || vis == VisibilidadePublico) && current.ShareCode == nil
	for attempt := 0; attempt < 3; attempt++ {
		shareCode := current.ShareCode
		if needsNewCode {
			code, genErr := GenerateShareCode()
			if genErr != nil {
				return SavedDeck{}, genErr
			}
			shareCode = &code
		}
		updated, updErr := s.repo.UpdateAuthorialDeck(ctx, uid, did, input, nextStatus, shareCode)
		if errors.Is(updErr, ErrShareCodeConflict) && needsNewCode {
			continue
		}
		return updated, updErr
	}

	return SavedDeck{}, ErrShareCodeConflict
}

func (s *Service) assertAuthorialOwner(ctx context.Context, usuarioID string, deckID string) (string, string, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return "", "", &ValidationError{Message: "Usuário inválido."}
	}
	did := strings.ToLower(strings.TrimSpace(deckID))
	if !isValidUUID(did) {
		return "", "", &ValidationError{Message: "ID do deck inválido."}
	}

	deck, ownerID, err := s.repo.GetDeckByID(ctx, did)
	if err != nil {
		return "", "", err
	}
	if ownerID != uid {
		return "", "", ErrForbidden
	}
	if deck.Tipo != DeckTipoAutoral {
		return "", "", &ValidationError{Message: "Apenas decks autorais possuem cartas próprias."}
	}
	return uid, did, nil
}

func (s *Service) ListDeckCards(ctx context.Context, usuarioID string, deckID string) ([]DeckCard, error) {
	uid, did, err := s.assertAuthorialOwner(ctx, usuarioID, deckID)
	if err != nil {
		return nil, err
	}
	cards, err := s.repo.ListDeckCards(ctx, uid, did)
	if err != nil {
		return nil, err
	}
	if cards == nil {
		cards = make([]DeckCard, 0)
	}
	return cards, nil
}

func (s *Service) CreateDeckCard(ctx context.Context, usuarioID string, perfil string, deckID string, raw DeckCardInput) (DeckCard, error) {
	_, did, err := s.assertAuthorialOwner(ctx, usuarioID, deckID)
	if err != nil {
		return DeckCard{}, err
	}
	input, err := normalizeDeckCardInput(raw)
	if err != nil {
		return DeckCard{}, err
	}
	quotas := QuotasForRole(perfil)
	return s.repo.CreateDeckCard(ctx, did, input, quotas.CartasPorDeckLimite)
}

func (s *Service) UpdateDeckCard(ctx context.Context, usuarioID string, deckID string, cartaID string, raw DeckCardInput) (DeckCard, error) {
	_, did, err := s.assertAuthorialOwner(ctx, usuarioID, deckID)
	if err != nil {
		return DeckCard{}, err
	}
	cid := strings.ToLower(strings.TrimSpace(cartaID))
	if !isValidUUID(cid) {
		return DeckCard{}, &ValidationError{Message: "ID da carta inválido."}
	}
	input, err := normalizeDeckCardInput(raw)
	if err != nil {
		return DeckCard{}, err
	}
	return s.repo.UpdateDeckCard(ctx, did, cid, input)
}

func (s *Service) DeleteDeckCard(ctx context.Context, usuarioID string, deckID string, cartaID string) error {
	_, did, err := s.assertAuthorialOwner(ctx, usuarioID, deckID)
	if err != nil {
		return err
	}
	cid := strings.ToLower(strings.TrimSpace(cartaID))
	if !isValidUUID(cid) {
		return &ValidationError{Message: "ID da carta inválido."}
	}
	return s.repo.DeleteDeckCard(ctx, did, cid)
}

func (s *Service) GetSharedDeckPreview(ctx context.Context, usuarioID string, rawShareCode string) (SharedDeckPreview, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return SharedDeckPreview{}, &ValidationError{Message: "Usuário inválido."}
	}
	code, err := NormalizeShareCode(rawShareCode)
	if err != nil {
		return SharedDeckPreview{}, err
	}
	preview, err := s.repo.GetSharedDeckPreview(ctx, uid, code)
	if err != nil {
		return SharedDeckPreview{}, err
	}
	if preview.AmostraCartas == nil {
		preview.AmostraCartas = make([]DeckCard, 0)
	}
	return preview, nil
}

func (s *Service) SaveSharedDeck(ctx context.Context, usuarioID string, perfil string, rawShareCode string) (SavedDeck, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return SavedDeck{}, &ValidationError{Message: "Usuário inválido."}
	}
	code, err := NormalizeShareCode(rawShareCode)
	if err != nil {
		return SavedDeck{}, err
	}
	quotas := QuotasForRole(perfil)
	return s.repo.SaveSharedDeck(ctx, uid, code, quotas.SalvosLimite)
}

func (s *Service) RemoveThirdPartySavedDeck(ctx context.Context, usuarioID string, deckID string) error {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return &ValidationError{Message: "Usuário inválido."}
	}
	did := strings.ToLower(strings.TrimSpace(deckID))
	if !isValidUUID(did) {
		return &ValidationError{Message: "ID do deck inválido."}
	}
	return s.repo.RemoveThirdPartySavedDeck(ctx, uid, did)
}

func (s *Service) ListCommunityDecks(ctx context.Context, usuarioID string, filter CommunityDeckFilter) (CommunityDeckListResponse, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return CommunityDeckListResponse{}, &ValidationError{Message: "Usuário inválido."}
	}

	cid := strings.ToLower(strings.TrimSpace(filter.CursoID))
	if cid != "" && !isValidUUID(cid) {
		return CommunityDeckListResponse{}, &ValidationError{Message: "Curso inválido."}
	}

	ap := strings.ToUpper(strings.TrimSpace(filter.AutorPerfil))
	if ap != "" && ap != "INSTRUTOR" && ap != "ALUNO" {
		return CommunityDeckListResponse{}, &ValidationError{Message: "Filtro de autor inválido."}
	}

	q := strings.TrimSpace(filter.Query)
	if utf8.RuneCountInString(q) > 80 {
		q = string([]rune(q)[:80])
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	pageSize := filter.PageSize
	if pageSize < 1 || pageSize > 30 {
		pageSize = 12
	}

	resp, err := s.repo.ListCommunityDecks(ctx, uid, CommunityDeckFilter{
		CursoID:     cid,
		AutorPerfil: ap,
		Query:       q,
		Page:        page,
		PageSize:    pageSize,
	})
	if err != nil {
		return CommunityDeckListResponse{}, err
	}
	if resp.Decks == nil {
		resp.Decks = make([]SavedDeck, 0)
	}
	return resp, nil
}

func (s *Service) StudyAuthorialDeck(ctx context.Context, usuarioID string, deckID string) (StudyAuthorialDeckResponse, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return StudyAuthorialDeckResponse{}, &ValidationError{Message: "Usuário inválido."}
	}
	did := strings.ToLower(strings.TrimSpace(deckID))
	if !isValidUUID(did) {
		return StudyAuthorialDeckResponse{}, &ValidationError{Message: "ID do deck inválido."}
	}

	resp, err := s.repo.GetAuthorialDeckForStudy(ctx, uid, did)
	if err != nil {
		return StudyAuthorialDeckResponse{}, err
	}
	if resp.Cartas == nil {
		resp.Cartas = make([]DeckCard, 0)
	}
	return resp, nil
}

func (s *Service) SaveAuthorialCardReview(ctx context.Context, usuarioID string, cartaID string, raw AuthorialReviewInput) (AuthorialReviewOutput, error) {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return AuthorialReviewOutput{}, &ValidationError{Message: "Usuário inválido."}
	}
	cid := strings.ToLower(strings.TrimSpace(cartaID))
	if !isValidUUID(cid) {
		return AuthorialReviewOutput{}, &ValidationError{Message: "ID da carta inválido."}
	}

	res := strings.ToLower(strings.TrimSpace(raw.Resultado))
	switch res {
	case ReviewErro, ReviewDificil, ReviewDominei:
	default:
		return AuthorialReviewOutput{}, &ValidationError{Message: "Resultado de revisão inválido. Valores aceitos: erro, dificil ou dominei."}
	}

	return s.repo.UpsertAuthorialCardReview(ctx, uid, cid, res)
}

func (s *Service) ReportDeck(ctx context.Context, usuarioID string, deckID string, raw CreateDenunciaInput) error {
	uid := strings.ToLower(strings.TrimSpace(usuarioID))
	if !isValidUUID(uid) {
		return &ValidationError{Message: "Usuário inválido."}
	}
	did := strings.ToLower(strings.TrimSpace(deckID))
	if !isValidUUID(did) {
		return &ValidationError{Message: "ID do deck inválido."}
	}

	motivo := strings.ToLower(strings.TrimSpace(raw.Motivo))
	switch motivo {
	case DenunciaErroTecnico, DenunciaConteudoInadequado, DenunciaDireitosAutorais, DenunciaSpam:
	default:
		return &ValidationError{Message: "Motivo de denúncia inválido."}
	}

	detalhe := strings.TrimSpace(raw.Detalhe)
	if utf8.RuneCountInString(detalhe) > MaxDenunciaDetalheLength {
		return &ValidationError{Message: "O detalhe da denúncia deve ter no máximo 280 caracteres."}
	}

	return s.repo.CreateDeckReport(ctx, uid, did, CreateDenunciaInput{
		Motivo:  motivo,
		Detalhe: detalhe,
	})
}

func (s *Service) ListAdminDecks(ctx context.Context, filter AdminDeckFilter) (AdminDeckListResponse, error) {
	status := strings.ToUpper(strings.TrimSpace(filter.Status))
	if status != "" && status != ModeracaoPendente && status != ModeracaoAtivo && status != ModeracaoOculto {
		return AdminDeckListResponse{}, &ValidationError{Message: "Status de moderação inválido."}
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	pageSize := filter.PageSize
	if pageSize < 1 || pageSize > 50 {
		pageSize = 20
	}

	resp, err := s.repo.ListAdminDecks(ctx, AdminDeckFilter{
		Status:       status,
		ComDenuncias: filter.ComDenuncias,
		Page:         page,
		PageSize:     pageSize,
	})
	if err != nil {
		return AdminDeckListResponse{}, err
	}
	if resp.Decks == nil {
		resp.Decks = make([]AdminDeckItem, 0)
	}
	return resp, nil
}

func (s *Service) ModerateDeck(ctx context.Context, deckID string, raw AdminModerateDeckInput) (AdminModerateDeckResult, error) {
	did := strings.ToLower(strings.TrimSpace(deckID))
	if !isValidUUID(did) {
		return AdminModerateDeckResult{}, &ValidationError{Message: "ID do deck inválido."}
	}

	status := strings.ToUpper(strings.TrimSpace(raw.StatusModeracao))
	if status != "" && status != ModeracaoAtivo && status != ModeracaoPendente && status != ModeracaoOculto {
		return AdminModerateDeckResult{}, &ValidationError{Message: "Status de moderação inválido."}
	}

	acao := strings.ToUpper(strings.TrimSpace(raw.AcaoDenuncias))
	if acao != "" && acao != DenunciaRevisada && acao != DenunciaDescartada {
		return AdminModerateDeckResult{}, &ValidationError{Message: "Ação de denúncia inválida."}
	}

	if status == "" && acao == "" {
		return AdminModerateDeckResult{}, &ValidationError{Message: "Informe o novo status de moderação ou a ação nas denúncias."}
	}

	return s.repo.ModerateDeck(ctx, did, AdminModerateDeckInput{
		StatusModeracao: status,
		AcaoDenuncias:   acao,
	})
}
