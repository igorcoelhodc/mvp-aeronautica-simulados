package study

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func isForeignKeyViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23503"
}

func (r *PostgresRepository) ListThirdPartySavedDecks(ctx context.Context, usuarioID string) ([]SavedDeck, error) {
	rows, err := r.pool.Query(
		ctx,
		`SELECT d.id::text,
		        d.tipo,
		        d.nome,
		        d.descricao,
		        d.curso_id::text,
		        COALESCE(c.nome, ''),
		        d.visibilidade,
		        d.share_code,
		        d.status_moderacao,
		        d.preco_centavos,
		        d.salvos_count,
		        (SELECT COUNT(*)::int FROM public.estudo_deck_cartas dc WHERE dc.deck_id = d.id) AS total_cartas,
		        u.nome,
		        u.perfil,
		        d.criado_em,
		        d.atualizado_em
		 FROM public.estudo_deck_acessos a
		 JOIN public.estudo_decks d ON d.id = a.deck_id
		 JOIN public.usuarios u ON u.id = d.usuario_id
		 LEFT JOIN public.cursos c ON c.id = d.curso_id
		 WHERE a.usuario_id = $1::uuid
		   AND d.status_moderacao <> 'OCULTO'
		   AND d.visibilidade IN ('LINK', 'PUBLICO')
		 ORDER BY a.criado_em DESC, d.id DESC`,
		usuarioID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	decks := make([]SavedDeck, 0)
	for rows.Next() {
		var d SavedDeck
		var autorNome, autorPerfil string
		if err := rows.Scan(
			&d.ID,
			&d.Tipo,
			&d.Nome,
			&d.Descricao,
			&d.CursoID,
			&d.CursoNome,
			&d.Visibilidade,
			&d.ShareCode,
			&d.StatusModeracao,
			&d.PrecoCentavos,
			&d.SalvosCount,
			&d.TotalCartas,
			&autorNome,
			&autorPerfil,
			&d.CriadoEm,
			&d.AtualizadoEm,
		); err != nil {
			return nil, err
		}
		d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(autorNome, autorPerfil)
		d.JaSalvo = true
		decks = append(decks, d)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return decks, nil
}

func (r *PostgresRepository) CreateAuthorialDeck(ctx context.Context, usuarioID string, input CreateAuthorialDeckInput, statusModeracao string, shareCode *string, maxAutoral int) (SavedDeck, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return SavedDeck{}, err
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var lockedUserID string
	if err := tx.QueryRow(
		ctx,
		`SELECT id::text FROM public.usuarios WHERE id = $1::uuid FOR UPDATE`,
		usuarioID,
	).Scan(&lockedUserID); err != nil {
		return SavedDeck{}, err
	}

	var total int
	if err := tx.QueryRow(
		ctx,
		`SELECT COUNT(*)::int FROM public.estudo_decks WHERE usuario_id = $1::uuid AND tipo = 'AUTORAL'`,
		usuarioID,
	).Scan(&total); err != nil {
		return SavedDeck{}, err
	}
	if total >= maxAutoral {
		return SavedDeck{}, ErrDeckLimitReached
	}

	var created SavedDeck
	err = tx.QueryRow(
		ctx,
		`INSERT INTO public.estudo_decks (
		    usuario_id,
		    tipo,
		    nome,
		    descricao,
		    curso_id,
		    visibilidade,
		    share_code,
		    status_moderacao
		)
		VALUES (
		    $1::uuid,
		    'AUTORAL',
		    $2::varchar(60),
		    $3::varchar(280),
		    $4::uuid,
		    $5::varchar(16),
		    $6::varchar(16),
		    $7::varchar(16)
		)
		RETURNING id::text, tipo, nome, descricao, curso_id::text, visibilidade, share_code, status_moderacao, preco_centavos, salvos_count, criado_em, atualizado_em`,
		usuarioID,
		input.Nome,
		input.Descricao,
		input.CursoID,
		input.Visibilidade,
		shareCode,
		statusModeracao,
	).Scan(
		&created.ID,
		&created.Tipo,
		&created.Nome,
		&created.Descricao,
		&created.CursoID,
		&created.Visibilidade,
		&created.ShareCode,
		&created.StatusModeracao,
		&created.PrecoCentavos,
		&created.SalvosCount,
		&created.CriadoEm,
		&created.AtualizadoEm,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return SavedDeck{}, ErrShareCodeConflict
		}
		if isForeignKeyViolation(err) {
			return SavedDeck{}, &ValidationError{Message: "Curso informado não encontrado."}
		}
		return SavedDeck{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return SavedDeck{}, err
	}
	created.EhDono = true
	return created, nil
}

func (r *PostgresRepository) GetDeckByID(ctx context.Context, deckID string) (SavedDeck, string, error) {
	var d SavedDeck
	var ownerID string
	err := r.pool.QueryRow(
		ctx,
		`SELECT d.id::text,
		        d.usuario_id::text,
		        d.tipo,
		        d.nome,
		        d.descricao,
		        d.curso_id::text,
		        COALESCE(c.nome, ''),
		        d.visibilidade,
		        d.share_code,
		        d.status_moderacao,
		        d.preco_centavos,
		        d.salvos_count,
		        (SELECT COUNT(*)::int FROM public.estudo_deck_cartas dc WHERE dc.deck_id = d.id) AS total_cartas,
		        d.criado_em,
		        d.atualizado_em
		 FROM public.estudo_decks d
		 LEFT JOIN public.cursos c ON c.id = d.curso_id
		 WHERE d.id = $1::uuid`,
		deckID,
	).Scan(
		&d.ID,
		&ownerID,
		&d.Tipo,
		&d.Nome,
		&d.Descricao,
		&d.CursoID,
		&d.CursoNome,
		&d.Visibilidade,
		&d.ShareCode,
		&d.StatusModeracao,
		&d.PrecoCentavos,
		&d.SalvosCount,
		&d.TotalCartas,
		&d.CriadoEm,
		&d.AtualizadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return SavedDeck{}, "", ErrDeckNotFound
		}
		return SavedDeck{}, "", err
	}
	return d, ownerID, nil
}

func (r *PostgresRepository) UpdateAuthorialDeck(ctx context.Context, usuarioID string, deckID string, input UpdateDeckInput, statusModeracao string, shareCode *string) (SavedDeck, error) {
	var d SavedDeck
	err := r.pool.QueryRow(
		ctx,
		`UPDATE public.estudo_decks
		 SET nome = $3::varchar(60),
		     descricao = $4::varchar(280),
		     curso_id = $5::uuid,
		     visibilidade = $6::varchar(16),
		     status_moderacao = $7::varchar(16),
		     share_code = $8::varchar(16),
		     atualizado_em = NOW()
		 WHERE id = $1::uuid
		   AND usuario_id = $2::uuid
		   AND tipo = 'AUTORAL'
		 RETURNING id::text, tipo, nome, descricao, curso_id::text, visibilidade, share_code, status_moderacao, preco_centavos, salvos_count, criado_em, atualizado_em`,
		deckID,
		usuarioID,
		input.Nome,
		input.Descricao,
		input.CursoID,
		input.Visibilidade,
		statusModeracao,
		shareCode,
	).Scan(
		&d.ID,
		&d.Tipo,
		&d.Nome,
		&d.Descricao,
		&d.CursoID,
		&d.Visibilidade,
		&d.ShareCode,
		&d.StatusModeracao,
		&d.PrecoCentavos,
		&d.SalvosCount,
		&d.CriadoEm,
		&d.AtualizadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return SavedDeck{}, ErrDeckNotFound
		}
		if isUniqueViolation(err) {
			return SavedDeck{}, ErrShareCodeConflict
		}
		if isForeignKeyViolation(err) {
			return SavedDeck{}, &ValidationError{Message: "Curso informado não encontrado."}
		}
		return SavedDeck{}, err
	}
	d.EhDono = true
	return d, nil
}

func (r *PostgresRepository) ListDeckCards(ctx context.Context, usuarioID string, deckID string) ([]DeckCard, error) {
	rows, err := r.pool.Query(
		ctx,
		`SELECT c.id::text,
		        c.deck_id::text,
		        c.frente,
		        c.verso,
		        c.referencia,
		        c.ordem,
		        p.ultimo_resultado,
		        COALESCE(p.total_revisoes, 0),
		        COALESCE(p.acertos_seguidos, 0),
		        c.criado_em,
		        c.atualizado_em
		 FROM public.estudo_deck_cartas c
		 LEFT JOIN public.estudo_deck_progresso_autoral p
		   ON p.carta_id = c.id
		  AND p.usuario_id = $2::uuid
		 WHERE c.deck_id = $1::uuid
		 ORDER BY c.ordem ASC, c.criado_em ASC, c.id ASC`,
		deckID,
		usuarioID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	cards := make([]DeckCard, 0)
	for rows.Next() {
		var c DeckCard
		if err := rows.Scan(
			&c.ID,
			&c.DeckID,
			&c.Frente,
			&c.Verso,
			&c.Referencia,
			&c.Ordem,
			&c.UltimoResultado,
			&c.TotalRevisoes,
			&c.AcertosSeguidos,
			&c.CriadoEm,
			&c.AtualizadoEm,
		); err != nil {
			return nil, err
		}
		cards = append(cards, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return cards, nil
}

func (r *PostgresRepository) CreateDeckCard(ctx context.Context, deckID string, input DeckCardInput, maxCartas int) (DeckCard, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return DeckCard{}, err
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var lockedDeckID string
	if err := tx.QueryRow(
		ctx,
		`SELECT id::text FROM public.estudo_decks WHERE id = $1::uuid FOR UPDATE`,
		deckID,
	).Scan(&lockedDeckID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return DeckCard{}, ErrDeckNotFound
		}
		return DeckCard{}, err
	}

	var total int
	var nextOrdem int
	if err := tx.QueryRow(
		ctx,
		`SELECT COUNT(*)::int, COALESCE(MAX(ordem) + 1, 0)::int
		 FROM public.estudo_deck_cartas
		 WHERE deck_id = $1::uuid`,
		deckID,
	).Scan(&total, &nextOrdem); err != nil {
		return DeckCard{}, err
	}
	if total >= maxCartas {
		return DeckCard{}, ErrCardLimitReached
	}

	ordem := input.Ordem
	if ordem == 0 && total > 0 {
		ordem = nextOrdem
	}

	var created DeckCard
	if err := tx.QueryRow(
		ctx,
		`INSERT INTO public.estudo_deck_cartas (deck_id, frente, verso, referencia, ordem)
		 VALUES ($1::uuid, $2::varchar(500), $3::varchar(1000), $4::varchar(160), $5::int)
		 RETURNING id::text, deck_id::text, frente, verso, referencia, ordem, criado_em, atualizado_em`,
		deckID,
		input.Frente,
		input.Verso,
		input.Referencia,
		ordem,
	).Scan(
		&created.ID,
		&created.DeckID,
		&created.Frente,
		&created.Verso,
		&created.Referencia,
		&created.Ordem,
		&created.CriadoEm,
		&created.AtualizadoEm,
	); err != nil {
		return DeckCard{}, err
	}

	if _, err := tx.Exec(
		ctx,
		`UPDATE public.estudo_decks SET atualizado_em = NOW() WHERE id = $1::uuid`,
		deckID,
	); err != nil {
		return DeckCard{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return DeckCard{}, err
	}
	return created, nil
}

func (r *PostgresRepository) UpdateDeckCard(ctx context.Context, deckID string, cartaID string, input DeckCardInput) (DeckCard, error) {
	var updated DeckCard
	err := r.pool.QueryRow(
		ctx,
		`UPDATE public.estudo_deck_cartas
		 SET frente = $3::varchar(500),
		     verso = $4::varchar(1000),
		     referencia = $5::varchar(160),
		     ordem = $6::int,
		     atualizado_em = NOW()
		 WHERE id = $1::uuid
		   AND deck_id = $2::uuid
		 RETURNING id::text, deck_id::text, frente, verso, referencia, ordem, criado_em, atualizado_em`,
		cartaID,
		deckID,
		input.Frente,
		input.Verso,
		input.Referencia,
		input.Ordem,
	).Scan(
		&updated.ID,
		&updated.DeckID,
		&updated.Frente,
		&updated.Verso,
		&updated.Referencia,
		&updated.Ordem,
		&updated.CriadoEm,
		&updated.AtualizadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return DeckCard{}, ErrCardNotFound
		}
		return DeckCard{}, err
	}
	_, _ = r.pool.Exec(ctx, `UPDATE public.estudo_decks SET atualizado_em = NOW() WHERE id = $1::uuid`, deckID)
	return updated, nil
}

func (r *PostgresRepository) DeleteDeckCard(ctx context.Context, deckID string, cartaID string) error {
	tag, err := r.pool.Exec(
		ctx,
		`DELETE FROM public.estudo_deck_cartas
		 WHERE id = $1::uuid
		   AND deck_id = $2::uuid`,
		cartaID,
		deckID,
	)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrCardNotFound
	}
	_, _ = r.pool.Exec(ctx, `UPDATE public.estudo_decks SET atualizado_em = NOW() WHERE id = $1::uuid`, deckID)
	return nil
}

func (r *PostgresRepository) GetSharedDeckPreview(ctx context.Context, usuarioID string, shareCode string) (SharedDeckPreview, error) {
	var d SavedDeck
	var ownerID, autorNome, autorPerfil string
	err := r.pool.QueryRow(
		ctx,
		`SELECT d.id::text,
		        d.usuario_id::text,
		        d.tipo,
		        d.nome,
		        d.descricao,
		        d.curso_id::text,
		        COALESCE(c.nome, ''),
		        d.visibilidade,
		        d.share_code,
		        d.status_moderacao,
		        d.preco_centavos,
		        d.salvos_count,
		        (SELECT COUNT(*)::int FROM public.estudo_deck_cartas dc WHERE dc.deck_id = d.id) AS total_cartas,
		        u.nome,
		        u.perfil,
		        EXISTS (
		            SELECT 1 FROM public.estudo_deck_acessos a
		             WHERE a.deck_id = d.id AND a.usuario_id = $2::uuid
		        ) AS ja_salvo,
		        d.criado_em,
		        d.atualizado_em
		 FROM public.estudo_decks d
		 JOIN public.usuarios u ON u.id = d.usuario_id
		 LEFT JOIN public.cursos c ON c.id = d.curso_id
		 WHERE d.share_code = $1::varchar(16)
		   AND d.tipo = 'AUTORAL'`,
		shareCode,
		usuarioID,
	).Scan(
		&d.ID,
		&ownerID,
		&d.Tipo,
		&d.Nome,
		&d.Descricao,
		&d.CursoID,
		&d.CursoNome,
		&d.Visibilidade,
		&d.ShareCode,
		&d.StatusModeracao,
		&d.PrecoCentavos,
		&d.SalvosCount,
		&d.TotalCartas,
		&autorNome,
		&autorPerfil,
		&d.JaSalvo,
		&d.CriadoEm,
		&d.AtualizadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return SharedDeckPreview{}, ErrDeckNotFound
		}
		return SharedDeckPreview{}, err
	}

	d.EhDono = ownerID == usuarioID
	if !d.EhDono {
		if d.StatusModeracao == ModeracaoOculto || d.Visibilidade == VisibilidadePrivado {
			return SharedDeckPreview{}, ErrDeckNotFound
		}
	}
	d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(autorNome, autorPerfil)

	rows, err := r.pool.Query(
		ctx,
		`SELECT id::text, deck_id::text, frente, verso, referencia, ordem, criado_em, atualizado_em
		 FROM public.estudo_deck_cartas
		 WHERE deck_id = $1::uuid
		 ORDER BY ordem ASC, criado_em ASC, id ASC
		 LIMIT 3`,
		d.ID,
	)
	if err != nil {
		return SharedDeckPreview{}, err
	}
	defer rows.Close()

	amostra := make([]DeckCard, 0, 3)
	for rows.Next() {
		var c DeckCard
		if err := rows.Scan(&c.ID, &c.DeckID, &c.Frente, &c.Verso, &c.Referencia, &c.Ordem, &c.CriadoEm, &c.AtualizadoEm); err != nil {
			return SharedDeckPreview{}, err
		}
		amostra = append(amostra, c)
	}
	if err := rows.Err(); err != nil {
		return SharedDeckPreview{}, err
	}

	return SharedDeckPreview{
		Deck:          d,
		AmostraCartas: amostra,
	}, nil
}

func (r *PostgresRepository) SaveSharedDeck(ctx context.Context, usuarioID string, shareCode string, maxSalvos int) (SavedDeck, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return SavedDeck{}, err
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var lockedUserID string
	if err := tx.QueryRow(
		ctx,
		`SELECT id::text FROM public.usuarios WHERE id = $1::uuid FOR UPDATE`,
		usuarioID,
	).Scan(&lockedUserID); err != nil {
		return SavedDeck{}, err
	}

	var d SavedDeck
	var ownerID, autorNome, autorPerfil string
	err = tx.QueryRow(
		ctx,
		`SELECT d.id::text,
		        d.usuario_id::text,
		        d.tipo,
		        d.nome,
		        d.descricao,
		        d.curso_id::text,
		        COALESCE(c.nome, ''),
		        d.visibilidade,
		        d.share_code,
		        d.status_moderacao,
		        d.preco_centavos,
		        d.salvos_count,
		        (SELECT COUNT(*)::int FROM public.estudo_deck_cartas dc WHERE dc.deck_id = d.id) AS total_cartas,
		        u.nome,
		        u.perfil,
		        d.criado_em,
		        d.atualizado_em
		 FROM public.estudo_decks d
		 JOIN public.usuarios u ON u.id = d.usuario_id
		 LEFT JOIN public.cursos c ON c.id = d.curso_id
		 WHERE d.share_code = $1::varchar(16)
		   AND d.tipo = 'AUTORAL'
		 FOR UPDATE OF d`,
		shareCode,
	).Scan(
		&d.ID,
		&ownerID,
		&d.Tipo,
		&d.Nome,
		&d.Descricao,
		&d.CursoID,
		&d.CursoNome,
		&d.Visibilidade,
		&d.ShareCode,
		&d.StatusModeracao,
		&d.PrecoCentavos,
		&d.SalvosCount,
		&d.TotalCartas,
		&autorNome,
		&autorPerfil,
		&d.CriadoEm,
		&d.AtualizadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return SavedDeck{}, ErrDeckNotFound
		}
		return SavedDeck{}, err
	}

	if ownerID == usuarioID {
		return SavedDeck{}, ErrCannotSaveOwnDeck
	}
	if d.StatusModeracao == ModeracaoOculto || d.Visibilidade == VisibilidadePrivado {
		return SavedDeck{}, ErrForbidden
	}

	var alreadyExists bool
	if err := tx.QueryRow(
		ctx,
		`SELECT EXISTS(
		    SELECT 1 FROM public.estudo_deck_acessos WHERE deck_id = $1::uuid AND usuario_id = $2::uuid
		)`,
		d.ID,
		usuarioID,
	).Scan(&alreadyExists); err != nil {
		return SavedDeck{}, err
	}

	if !alreadyExists {
		var totalSalvos int
		if err := tx.QueryRow(
			ctx,
			`SELECT COUNT(*)::int FROM public.estudo_deck_acessos WHERE usuario_id = $1::uuid`,
			usuarioID,
		).Scan(&totalSalvos); err != nil {
			return SavedDeck{}, err
		}
		if totalSalvos >= maxSalvos {
			return SavedDeck{}, ErrSavedDeckLimitReached
		}
	}

	tag, err := tx.Exec(
		ctx,
		`INSERT INTO public.estudo_deck_acessos (deck_id, usuario_id, tipo_acesso)
		 VALUES ($1::uuid, $2::uuid, 'GRATUITO')
		 ON CONFLICT (deck_id, usuario_id) DO NOTHING`,
		d.ID,
		usuarioID,
	)
	if err != nil {
		return SavedDeck{}, err
	}
	if tag.RowsAffected() == 1 {
		if err := tx.QueryRow(
			ctx,
			`UPDATE public.estudo_decks
			 SET salvos_count = salvos_count + 1
			 WHERE id = $1::uuid
			 RETURNING salvos_count`,
			d.ID,
		).Scan(&d.SalvosCount); err != nil {
			return SavedDeck{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return SavedDeck{}, err
	}
	d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(autorNome, autorPerfil)
	d.JaSalvo = true
	return d, nil
}

func (r *PostgresRepository) RemoveThirdPartySavedDeck(ctx context.Context, usuarioID string, deckID string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	tag, err := tx.Exec(
		ctx,
		`DELETE FROM public.estudo_deck_acessos
		 WHERE deck_id = $1::uuid
		   AND usuario_id = $2::uuid`,
		deckID,
		usuarioID,
	)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrDeckNotFound
	}

	if _, err := tx.Exec(
		ctx,
		`UPDATE public.estudo_decks
		 SET salvos_count = GREATEST(salvos_count - 1, 0)
		 WHERE id = $1::uuid`,
		deckID,
	); err != nil {
		return err
	}

	return tx.Commit(ctx)
}

func (r *PostgresRepository) ListCommunityDecks(ctx context.Context, usuarioID string, filter CommunityDeckFilter) (CommunityDeckListResponse, error) {
	where := []string{
		"d.tipo = 'AUTORAL'",
		"d.visibilidade = 'PUBLICO'",
		"d.status_moderacao = 'ATIVO'",
	}
	args := []any{usuarioID}
	argIdx := 2

	if filter.CursoID != "" {
		where = append(where, fmt.Sprintf("d.curso_id = $%d::uuid", argIdx))
		args = append(args, filter.CursoID)
		argIdx++
	}
	if filter.AutorPerfil == "INSTRUTOR" {
		where = append(where, "u.perfil IN ('INSTRUTOR', 'ADMIN')")
	} else if filter.AutorPerfil == "ALUNO" {
		where = append(where, "u.perfil = 'ALUNO'")
	}
	if filter.Query != "" {
		pattern := "%" + EscapeILIKE(filter.Query) + "%"
		where = append(where, fmt.Sprintf(`(d.nome ILIKE $%d ESCAPE '\' OR d.descricao ILIKE $%d ESCAPE '\')`, argIdx, argIdx))
		args = append(args, pattern)
		argIdx++
	}

	whereSQL := strings.Join(where, " AND ")
	return r.listCommunityWithWhere(ctx, usuarioID, whereSQL, args, filter)
}

func (r *PostgresRepository) listCommunityWithWhere(ctx context.Context, usuarioID string, whereSQL string, args []any, filter CommunityDeckFilter) (CommunityDeckListResponse, error) {
	// Inclui $1::uuid no countSQL como no-op seguro para manter todos os placeholders $2..$N idênticos.
	countSQL := fmt.Sprintf(
		`SELECT COUNT(*)::int
		 FROM public.estudo_decks d
		 JOIN public.usuarios u ON u.id = d.usuario_id
		 WHERE ($1::uuid IS NOT NULL) AND %s`,
		whereSQL,
	)
	var total int
	if err := r.pool.QueryRow(ctx, countSQL, args...).Scan(&total); err != nil {
		return CommunityDeckListResponse{}, err
	}

	offset := (filter.Page - 1) * filter.PageSize
	limitIdx := len(args) + 1
	offsetIdx := len(args) + 2
	listArgs := append(args, filter.PageSize, offset)

	listSQL := fmt.Sprintf(
		`SELECT d.id::text,
		        d.usuario_id::text,
		        d.tipo,
		        d.nome,
		        d.descricao,
		        d.curso_id::text,
		        COALESCE(c.nome, ''),
		        d.visibilidade,
		        d.share_code,
		        d.status_moderacao,
		        d.preco_centavos,
		        d.salvos_count,
		        (SELECT COUNT(*)::int FROM public.estudo_deck_cartas dc WHERE dc.deck_id = d.id) AS total_cartas,
		        u.nome,
		        u.perfil,
		        EXISTS (
		            SELECT 1 FROM public.estudo_deck_acessos a
		             WHERE a.deck_id = d.id AND a.usuario_id = $1::uuid
		        ) AS ja_salvo,
		        d.criado_em,
		        d.atualizado_em
		 FROM public.estudo_decks d
		 JOIN public.usuarios u ON u.id = d.usuario_id
		 LEFT JOIN public.cursos c ON c.id = d.curso_id
		 WHERE %s
		 ORDER BY (CASE WHEN u.perfil IN ('INSTRUTOR', 'ADMIN') THEN 0 ELSE 1 END) ASC,
		          d.salvos_count DESC,
		          d.atualizado_em DESC,
		          d.id DESC
		 LIMIT $%d OFFSET $%d`,
		whereSQL,
		limitIdx,
		offsetIdx,
	)

	rows, err := r.pool.Query(ctx, listSQL, listArgs...)
	if err != nil {
		return CommunityDeckListResponse{}, err
	}
	defer rows.Close()

	decks := make([]SavedDeck, 0, filter.PageSize)
	for rows.Next() {
		var d SavedDeck
		var ownerID, autorNome, autorPerfil string
		if err := rows.Scan(
			&d.ID,
			&ownerID,
			&d.Tipo,
			&d.Nome,
			&d.Descricao,
			&d.CursoID,
			&d.CursoNome,
			&d.Visibilidade,
			&d.ShareCode,
			&d.StatusModeracao,
			&d.PrecoCentavos,
			&d.SalvosCount,
			&d.TotalCartas,
			&autorNome,
			&autorPerfil,
			&d.JaSalvo,
			&d.CriadoEm,
			&d.AtualizadoEm,
		); err != nil {
			return CommunityDeckListResponse{}, err
		}
		d.EhDono = ownerID == usuarioID
		d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(autorNome, autorPerfil)
		decks = append(decks, d)
	}
	if err := rows.Err(); err != nil {
		return CommunityDeckListResponse{}, err
	}

	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(filter.PageSize)))
	}

	return CommunityDeckListResponse{
		Decks:      decks,
		Page:       filter.Page,
		PageSize:   filter.PageSize,
		Total:      total,
		TotalPages: totalPages,
	}, nil
}

func (r *PostgresRepository) GetAuthorialDeckForStudy(ctx context.Context, usuarioID string, deckID string) (StudyAuthorialDeckResponse, error) {
	var d SavedDeck
	var ownerID, autorNome, autorPerfil string
	var jaSalvo bool
	err := r.pool.QueryRow(
		ctx,
		`SELECT d.id::text,
		        d.usuario_id::text,
		        d.tipo,
		        d.nome,
		        d.descricao,
		        d.curso_id::text,
		        COALESCE(c.nome, ''),
		        d.visibilidade,
		        d.share_code,
		        d.status_moderacao,
		        d.preco_centavos,
		        d.salvos_count,
		        (SELECT COUNT(*)::int FROM public.estudo_deck_cartas dc WHERE dc.deck_id = d.id) AS total_cartas,
		        u.nome,
		        u.perfil,
		        EXISTS (
		            SELECT 1 FROM public.estudo_deck_acessos a
		             WHERE a.deck_id = d.id AND a.usuario_id = $2::uuid
		        ) AS ja_salvo,
		        d.criado_em,
		        d.atualizado_em
		 FROM public.estudo_decks d
		 JOIN public.usuarios u ON u.id = d.usuario_id
		 LEFT JOIN public.cursos c ON c.id = d.curso_id
		 WHERE d.id = $1::uuid
		   AND d.tipo = 'AUTORAL'`,
		deckID,
		usuarioID,
	).Scan(
		&d.ID,
		&ownerID,
		&d.Tipo,
		&d.Nome,
		&d.Descricao,
		&d.CursoID,
		&d.CursoNome,
		&d.Visibilidade,
		&d.ShareCode,
		&d.StatusModeracao,
		&d.PrecoCentavos,
		&d.SalvosCount,
		&d.TotalCartas,
		&autorNome,
		&autorPerfil,
		&jaSalvo,
		&d.CriadoEm,
		&d.AtualizadoEm,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return StudyAuthorialDeckResponse{}, ErrDeckNotFound
		}
		return StudyAuthorialDeckResponse{}, err
	}

	d.EhDono = ownerID == usuarioID
	d.JaSalvo = jaSalvo
	if !d.EhDono {
		if d.StatusModeracao == ModeracaoOculto || d.Visibilidade == VisibilidadePrivado {
			return StudyAuthorialDeckResponse{}, ErrForbidden
		}
	}
	d.AutorNomePublico, d.AutorSelo = PublicAuthorDisplay(autorNome, autorPerfil)

	cards, err := r.ListDeckCards(ctx, usuarioID, d.ID)
	if err != nil {
		return StudyAuthorialDeckResponse{}, err
	}

	return StudyAuthorialDeckResponse{
		Deck:   d,
		Cartas: cards,
	}, nil
}

func (r *PostgresRepository) UpsertAuthorialCardReview(ctx context.Context, usuarioID string, cartaID string, resultado string) (AuthorialReviewOutput, error) {
	var ownerID, visibilidade, statusModeracao string
	err := r.pool.QueryRow(
		ctx,
		`SELECT d.usuario_id::text, d.visibilidade, d.status_moderacao
		 FROM public.estudo_deck_cartas c
		 JOIN public.estudo_decks d ON d.id = c.deck_id
		 WHERE c.id = $1::uuid
		   AND d.tipo = 'AUTORAL'`,
		cartaID,
	).Scan(&ownerID, &visibilidade, &statusModeracao)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return AuthorialReviewOutput{}, ErrCardNotFound
		}
		return AuthorialReviewOutput{}, err
	}

	if ownerID != usuarioID {
		if statusModeracao == ModeracaoOculto || visibilidade == VisibilidadePrivado {
			return AuthorialReviewOutput{}, ErrForbidden
		}
	}

	out := AuthorialReviewOutput{CartaID: cartaID}
	err = r.pool.QueryRow(
		ctx,
		`INSERT INTO public.estudo_deck_progresso_autoral (
		    usuario_id,
		    carta_id,
		    ultimo_resultado,
		    total_revisoes,
		    acertos_seguidos,
		    revisado_em
		)
		VALUES (
		    $1::uuid,
		    $2::uuid,
		    $3::varchar(16),
		    1,
		    CASE WHEN $3::varchar(16) = 'dominei' THEN 1 ELSE 0 END,
		    NOW()
		)
		ON CONFLICT (usuario_id, carta_id) DO UPDATE
		SET ultimo_resultado = EXCLUDED.ultimo_resultado,
		    total_revisoes   = public.estudo_deck_progresso_autoral.total_revisoes + 1,
		    acertos_seguidos = CASE
		        WHEN EXCLUDED.ultimo_resultado = 'dominei'
		            THEN public.estudo_deck_progresso_autoral.acertos_seguidos + 1
		        ELSE 0
		    END,
		    revisado_em      = NOW()
		RETURNING ultimo_resultado, total_revisoes, acertos_seguidos, revisado_em`,
		usuarioID,
		cartaID,
		resultado,
	).Scan(&out.UltimoResultado, &out.TotalRevisoes, &out.AcertosSeguidos, &out.RevisadoEm)
	if err != nil {
		return AuthorialReviewOutput{}, err
	}
	return out, nil
}

func (r *PostgresRepository) CreateDeckReport(ctx context.Context, usuarioID string, deckID string, input CreateDenunciaInput) error {
	var ownerID, visibilidade, statusModeracao string
	err := r.pool.QueryRow(
		ctx,
		`SELECT usuario_id::text, visibilidade, status_moderacao
		 FROM public.estudo_decks
		 WHERE id = $1::uuid
		   AND tipo = 'AUTORAL'`,
		deckID,
	).Scan(&ownerID, &visibilidade, &statusModeracao)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrDeckNotFound
		}
		return err
	}
	if ownerID == usuarioID {
		return &ValidationError{Message: "Você não pode denunciar seu próprio deck."}
	}
	if visibilidade == VisibilidadePrivado || statusModeracao == ModeracaoOculto {
		return ErrForbidden
	}

	_, err = r.pool.Exec(
		ctx,
		`INSERT INTO public.estudo_deck_denuncias (deck_id, usuario_id, motivo, detalhe)
		 VALUES ($1::uuid, $2::uuid, $3::varchar(32), $4::varchar(280))`,
		deckID,
		usuarioID,
		input.Motivo,
		input.Detalhe,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return ErrAlreadyReported
		}
		return err
	}
	return nil
}

func (r *PostgresRepository) ListAdminDecks(ctx context.Context, filter AdminDeckFilter) (AdminDeckListResponse, error) {
	where := []string{"d.tipo = 'AUTORAL'"}
	args := make([]any, 0, 4)
	argIdx := 1

	if filter.Status != "" {
		where = append(where, fmt.Sprintf("d.status_moderacao = $%d::varchar(16)", argIdx))
		args = append(args, filter.Status)
		argIdx++
	}
	if filter.ComDenuncias {
		where = append(where, "EXISTS (SELECT 1 FROM public.estudo_deck_denuncias dn WHERE dn.deck_id = d.id AND dn.status = 'ABERTA')")
	}
	whereSQL := strings.Join(where, " AND ")

	var total int
	countSQL := fmt.Sprintf(`SELECT COUNT(*)::int FROM public.estudo_decks d WHERE %s`, whereSQL)
	if err := r.pool.QueryRow(ctx, countSQL, args...).Scan(&total); err != nil {
		return AdminDeckListResponse{}, err
	}

	offset := (filter.Page - 1) * filter.PageSize
	limitIdx := len(args) + 1
	offsetIdx := len(args) + 2
	listArgs := append(args, filter.PageSize, offset)

	listSQL := fmt.Sprintf(
		`SELECT d.id::text,
		        d.tipo,
		        d.nome,
		        d.descricao,
		        d.curso_id::text,
		        COALESCE(c.nome, ''),
		        d.visibilidade,
		        d.share_code,
		        d.status_moderacao,
		        d.preco_centavos,
		        d.salvos_count,
		        (SELECT COUNT(*)::int FROM public.estudo_deck_cartas dc WHERE dc.deck_id = d.id) AS total_cartas,
		        u.nome,
		        u.perfil,
		        (SELECT COUNT(*)::int FROM public.estudo_deck_denuncias dn WHERE dn.deck_id = d.id AND dn.status = 'ABERTA') AS denuncias_abertas,
		        d.criado_em,
		        d.atualizado_em
		 FROM public.estudo_decks d
		 JOIN public.usuarios u ON u.id = d.usuario_id
		 LEFT JOIN public.cursos c ON c.id = d.curso_id
		 WHERE %s
		 ORDER BY denuncias_abertas DESC,
		          (CASE WHEN d.status_moderacao = 'PENDENTE' THEN 0 ELSE 1 END) ASC,
		          d.atualizado_em DESC
		 LIMIT $%d OFFSET $%d`,
		whereSQL,
		limitIdx,
		offsetIdx,
	)

	rows, err := r.pool.Query(ctx, listSQL, listArgs...)
	if err != nil {
		return AdminDeckListResponse{}, err
	}
	defer rows.Close()

	items := make([]AdminDeckItem, 0, filter.PageSize)
	deckIdx := make(map[string]int)
	deckIDs := make([]string, 0, filter.PageSize)

	for rows.Next() {
		var item AdminDeckItem
		if err := rows.Scan(
			&item.Deck.ID,
			&item.Deck.Tipo,
			&item.Deck.Nome,
			&item.Deck.Descricao,
			&item.Deck.CursoID,
			&item.Deck.CursoNome,
			&item.Deck.Visibilidade,
			&item.Deck.ShareCode,
			&item.Deck.StatusModeracao,
			&item.Deck.PrecoCentavos,
			&item.Deck.SalvosCount,
			&item.Deck.TotalCartas,
			&item.AutorNome,
			&item.AutorPerfil,
			&item.DenunciasAbertas,
			&item.Deck.CriadoEm,
			&item.Deck.AtualizadoEm,
		); err != nil {
			return AdminDeckListResponse{}, err
		}
		item.Denuncias = make([]AdminDeckDenuncia, 0)
		deckIdx[item.Deck.ID] = len(items)
		deckIDs = append(deckIDs, item.Deck.ID)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return AdminDeckListResponse{}, err
	}

	if len(deckIDs) > 0 {
		dRows, err := r.pool.Query(
			ctx,
			`SELECT deck_id::text, id::text, motivo, detalhe, status, criado_em
			 FROM public.estudo_deck_denuncias
			 WHERE deck_id = ANY($1::uuid[])
			 ORDER BY (CASE WHEN status = 'ABERTA' THEN 0 ELSE 1 END) ASC, criado_em DESC`,
			deckIDs,
		)
		if err != nil {
			return AdminDeckListResponse{}, err
		}
		defer dRows.Close()

		for dRows.Next() {
			var dID string
			var den AdminDeckDenuncia
			if err := dRows.Scan(&dID, &den.ID, &den.Motivo, &den.Detalhe, &den.Status, &den.CriadoEm); err != nil {
				return AdminDeckListResponse{}, err
			}
			if idx, ok := deckIdx[dID]; ok {
				items[idx].Denuncias = append(items[idx].Denuncias, den)
			}
		}
		if err := dRows.Err(); err != nil {
			return AdminDeckListResponse{}, err
		}
	}

	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(filter.PageSize)))
	}

	return AdminDeckListResponse{
		Decks:      items,
		Page:       filter.Page,
		PageSize:   filter.PageSize,
		Total:      total,
		TotalPages: totalPages,
	}, nil
}

func (r *PostgresRepository) ModerateDeck(ctx context.Context, deckID string, input AdminModerateDeckInput) (AdminModerateDeckResult, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return AdminModerateDeckResult{}, err
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var currentStatus string
	if err := tx.QueryRow(
		ctx,
		`SELECT status_moderacao FROM public.estudo_decks WHERE id = $1::uuid FOR UPDATE`,
		deckID,
	).Scan(&currentStatus); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return AdminModerateDeckResult{}, ErrDeckNotFound
		}
		return AdminModerateDeckResult{}, err
	}

	newStatus := currentStatus
	if input.StatusModeracao != "" {
		newStatus = input.StatusModeracao
		if _, err := tx.Exec(
			ctx,
			`UPDATE public.estudo_decks
			 SET status_moderacao = $2::varchar(16),
			     atualizado_em = NOW()
			 WHERE id = $1::uuid`,
			deckID,
			newStatus,
		); err != nil {
			return AdminModerateDeckResult{}, err
		}
	}

	var denunciasAtualizadas int
	if input.AcaoDenuncias != "" {
		tag, err := tx.Exec(
			ctx,
			`UPDATE public.estudo_deck_denuncias
			 SET status = $2::varchar(16)
			 WHERE deck_id = $1::uuid
			   AND status = 'ABERTA'`,
			deckID,
			input.AcaoDenuncias,
		)
		if err != nil {
			return AdminModerateDeckResult{}, err
		}
		denunciasAtualizadas = int(tag.RowsAffected())
	}

	if err := tx.Commit(ctx); err != nil {
		return AdminModerateDeckResult{}, err
	}

	return AdminModerateDeckResult{
		DeckID:               deckID,
		StatusAnterior:       currentStatus,
		StatusNovo:           newStatus,
		DenunciasAtualizadas: denunciasAtualizadas,
	}, nil
}
