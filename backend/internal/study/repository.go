package study

import (
	"context"
	"encoding/json"

	"github.com/jackc/pgx/v5/pgxpool"
)

// PostgresRepository implementa Repository usando pgxpool com queries 100% parametrizadas.
type PostgresRepository struct {
	pool *pgxpool.Pool
}

func NewPostgresRepository(pool *pgxpool.Pool) *PostgresRepository {
	return &PostgresRepository{pool: pool}
}

func (r *PostgresRepository) GetUserSummaryStats(ctx context.Context, usuarioID string) (SummaryRawStats, error) {
	var stats SummaryRawStats

	err := r.pool.QueryRow(
		ctx,
		`SELECT
			(SELECT COUNT(*)::int
			   FROM public.simulados s
			  WHERE s.usuario_id = $1::uuid
			    AND s.status = 'FINALIZADO') AS total_finalizados,
			(SELECT COALESCE(SUM(er.total_revisoes), 0)::int
			   FROM public.estudo_revisoes er
			  WHERE er.usuario_id = $1::uuid) AS total_revisoes,
			(SELECT COUNT(*)::int
			   FROM public.estudo_revisoes er
			  WHERE er.usuario_id = $1::uuid) AS questoes_revisadas`,
		usuarioID,
	).Scan(&stats.TotalSimuladosFinalizados, &stats.TotalRevisoes, &stats.QuestoesRevisadas)
	if err != nil {
		return SummaryRawStats{}, err
	}

	stats.Disciplinas = make([]DisciplineSummary, 0)
	if stats.TotalSimuladosFinalizados == 0 {
		return stats, nil
	}

	rows, err := r.pool.Query(
		ctx,
		`SELECT c.id::text,
		        c.licenca,
		        c.materia,
		        c.curso_id::text,
		        cur.nome,
		        cur.tipo,
		        COUNT(s.id)::int AS total_simulados
		   FROM public.simulados s
		   JOIN public.categorias c ON c.id = s.categoria_id
		   LEFT JOIN public.cursos cur ON cur.id = c.curso_id
		  WHERE s.usuario_id = $1::uuid
		    AND s.status = 'FINALIZADO'
		  GROUP BY c.id, c.licenca, c.materia, c.curso_id, cur.nome, cur.tipo
		  ORDER BY c.licenca ASC, c.materia ASC`,
		usuarioID,
	)
	if err != nil {
		return SummaryRawStats{}, err
	}
	defer rows.Close()

	for rows.Next() {
		var d DisciplineSummary
		if err := rows.Scan(&d.CategoriaID, &d.Licenca, &d.Materia, &d.CursoID, &d.CursoNome, &d.CursoTipo, &d.TotalSimulados); err != nil {
			return SummaryRawStats{}, err
		}
		stats.Disciplinas = append(stats.Disciplinas, d)
	}
	if err := rows.Err(); err != nil {
		return SummaryRawStats{}, err
	}

	return stats, nil
}

func (r *PostgresRepository) ListQuestionCandidates(
	ctx context.Context,
	usuarioID string,
	categoriaIDs []string,
	ultimosSimulados int,
) ([]QuestionCandidate, error) {
	if categoriaIDs == nil {
		categoriaIDs = []string{}
	}

	rows, err := r.pool.Query(
		ctx,
		`WITH simulados_janela AS (
		    SELECT s.id,
		           COALESCE(s.finalizado_em, s.iniciado_em) AS ref_em
		      FROM public.simulados s
		     WHERE s.usuario_id = $1::uuid
		       AND s.status = 'FINALIZADO'
		       AND (CARDINALITY($2::uuid[]) = 0 OR s.categoria_id = ANY($2::uuid[]))
		     ORDER BY COALESCE(s.finalizado_em, s.iniciado_em) DESC, s.id DESC
		     LIMIT NULLIF($3::int, 0)
		),
		agregado_questoes AS (
		    SELECT sr.questao_id,
		           COUNT(*)::int AS tentativas,
		           COUNT(*) FILTER (WHERE NOT COALESCE(sr.correta, FALSE))::int AS erros,
		           ARRAY_AGG(
		               COALESCE(sr.correta, FALSE)
		               ORDER BY sj.ref_em DESC, sj.id DESC
		           ) AS historico_recente,
		           MAX(sj.ref_em) AS ultima_tentativa_em
		      FROM simulados_janela sj
		      JOIN public.simulado_respostas sr ON sr.simulado_id = sj.id
		     GROUP BY sr.questao_id
		    HAVING COUNT(*) FILTER (WHERE NOT COALESCE(sr.correta, FALSE)) >= 1
		)
		SELECT q.id::text AS questao_id,
		       c.id::text AS categoria_id,
		       c.licenca,
		       c.materia,
		       q.enunciado,
		       q.enunciado_imagem_url,
		       TRIM(q.gabarito) AS gabarito,
		       CASE TRIM(q.gabarito)
		           WHEN 'A' THEN q.alternativa_a
		           WHEN 'B' THEN q.alternativa_b
		           WHEN 'C' THEN q.alternativa_c
		           ELSE q.alternativa_d
		       END AS alternativa_correta_texto,
		       CASE TRIM(q.gabarito)
		           WHEN 'A' THEN q.alternativa_a_imagem_url
		           WHEN 'B' THEN q.alternativa_b_imagem_url
		           WHEN 'C' THEN q.alternativa_c_imagem_url
		           ELSE q.alternativa_d_imagem_url
		       END AS alternativa_correta_imagem_url,
		       q.comentario,
		       q.comentario_imagem_url,
		       q.referencia,
		       aq.tentativas,
		       aq.erros,
		       aq.historico_recente,
		       aq.ultima_tentativa_em,
		       er.ultimo_resultado,
		       COALESCE(er.total_revisoes, 0) AS total_revisoes,
		       COALESCE(er.acertos_seguidos, 0) AS acertos_seguidos,
		       er.revisado_em
		  FROM agregado_questoes aq
		  JOIN public.questoes q ON q.id = aq.questao_id AND q.ativa = TRUE
		  JOIN public.categorias c ON c.id = q.categoria_id
		  LEFT JOIN public.estudo_revisoes er
		         ON er.usuario_id = $1::uuid
		        AND er.questao_id = q.id`,
		usuarioID,
		categoriaIDs,
		ultimosSimulados,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	candidates := make([]QuestionCandidate, 0)
	for rows.Next() {
		var c QuestionCandidate
		if err := rows.Scan(
			&c.QuestaoID,
			&c.CategoriaID,
			&c.Licenca,
			&c.Materia,
			&c.Enunciado,
			&c.EnunciadoImagemURL,
			&c.Gabarito,
			&c.AlternativaCorretaTexto,
			&c.AlternativaCorretaImagemURL,
			&c.Comentario,
			&c.ComentarioImagemURL,
			&c.Referencia,
			&c.Tentativas,
			&c.Erros,
			&c.HistoricoRecente,
			&c.UltimaTentativaEm,
			&c.UltimoResultado,
			&c.TotalRevisoes,
			&c.AcertosSeguidos,
			&c.RevisadoEm,
		); err != nil {
			return nil, err
		}
		candidates = append(candidates, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return candidates, nil
}

func (r *PostgresRepository) UpsertReview(ctx context.Context, usuarioID string, input ReviewInput) (ReviewOutput, error) {
	var inHistory bool
	err := r.pool.QueryRow(
		ctx,
		`SELECT EXISTS (
		    SELECT 1
		      FROM public.simulado_respostas sr
		      JOIN public.simulados s ON s.id = sr.simulado_id
		     WHERE s.usuario_id = $1::uuid
		       AND s.status = 'FINALIZADO'
		       AND sr.questao_id = $2::uuid
		)`,
		usuarioID,
		input.QuestaoID,
	).Scan(&inHistory)
	if err != nil {
		return ReviewOutput{}, err
	}
	if !inHistory {
		return ReviewOutput{}, ErrQuestionNotFound
	}

	out := ReviewOutput{
		QuestaoID: input.QuestaoID,
	}
	err = r.pool.QueryRow(
		ctx,
		`INSERT INTO public.estudo_revisoes (
		    usuario_id,
		    questao_id,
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
		ON CONFLICT (usuario_id, questao_id) DO UPDATE
		SET ultimo_resultado = EXCLUDED.ultimo_resultado,
		    total_revisoes   = public.estudo_revisoes.total_revisoes + 1,
		    acertos_seguidos = CASE
		        WHEN EXCLUDED.ultimo_resultado = 'dominei'
		            THEN public.estudo_revisoes.acertos_seguidos + 1
		        ELSE 0
		    END,
		    revisado_em      = NOW()
		RETURNING ultimo_resultado, total_revisoes, acertos_seguidos, revisado_em`,
		usuarioID,
		input.QuestaoID,
		input.Resultado,
	).Scan(&out.UltimoResultado, &out.TotalRevisoes, &out.AcertosSeguidos, &out.RevisadoEm)
	if err != nil {
		return ReviewOutput{}, err
	}

	return out, nil
}

func (r *PostgresRepository) ListSavedDecks(ctx context.Context, usuarioID string) ([]SavedDeck, error) {
	rows, err := r.pool.Query(
		ctx,
		`SELECT d.id::text,
		        d.tipo,
		        d.nome,
		        d.descricao,
		        d.curso_id::text,
		        COALESCE(c.nome, ''),
		        d.filtros,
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
		 WHERE d.usuario_id = $1::uuid
		 ORDER BY d.atualizado_em DESC, d.criado_em DESC, d.id DESC`,
		usuarioID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	decks := make([]SavedDeck, 0)
	for rows.Next() {
		var d SavedDeck
		var rawFiltros []byte
		if err := rows.Scan(
			&d.ID,
			&d.Tipo,
			&d.Nome,
			&d.Descricao,
			&d.CursoID,
			&d.CursoNome,
			&rawFiltros,
			&d.Visibilidade,
			&d.ShareCode,
			&d.StatusModeracao,
			&d.PrecoCentavos,
			&d.SalvosCount,
			&d.TotalCartas,
			&d.CriadoEm,
			&d.AtualizadoEm,
		); err != nil {
			return nil, err
		}
		d.EhDono = true
		if len(rawFiltros) > 0 {
			if err := json.Unmarshal(rawFiltros, &d.Filtros); err != nil {
				return nil, err
			}
		}
		if d.Tipo == DeckTipoFiltro {
			if d.Filtros.Quantidade == 0 {
				d.Filtros.Quantidade = DefaultDeckSize
			}
			if d.Filtros.FiltroDificuldade == "" {
				d.Filtros.FiltroDificuldade = DifficultyMista
			}
		}
		decks = append(decks, d)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	return decks, nil
}

func (r *PostgresRepository) CreateSavedDeck(ctx context.Context, usuarioID string, nome string, filtros SavedDeckFilters, maxFiltro int) (SavedDeck, error) {
	filtrosJSON, err := json.Marshal(filtros)
	if err != nil {
		return SavedDeck{}, err
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return SavedDeck{}, err
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	// Lock na linha do usuário garante atomicidade mesmo sob requisições concorrentes.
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
		`SELECT COUNT(*)::int FROM public.estudo_decks WHERE usuario_id = $1::uuid AND tipo = 'FILTRO'`,
		usuarioID,
	).Scan(&total); err != nil {
		return SavedDeck{}, err
	}
	if total >= maxFiltro {
		return SavedDeck{}, ErrDeckLimitReached
	}

	var created SavedDeck
	var rawFiltros []byte
	if err := tx.QueryRow(
		ctx,
		`INSERT INTO public.estudo_decks (usuario_id, tipo, nome, filtros)
		 VALUES ($1::uuid, 'FILTRO', $2::varchar(60), $3::jsonb)
		 RETURNING id::text, tipo, nome, descricao, curso_id::text, filtros, visibilidade, share_code, status_moderacao, preco_centavos, salvos_count, criado_em, atualizado_em`,
		usuarioID,
		nome,
		filtrosJSON,
	).Scan(
		&created.ID,
		&created.Tipo,
		&created.Nome,
		&created.Descricao,
		&created.CursoID,
		&rawFiltros,
		&created.Visibilidade,
		&created.ShareCode,
		&created.StatusModeracao,
		&created.PrecoCentavos,
		&created.SalvosCount,
		&created.CriadoEm,
		&created.AtualizadoEm,
	); err != nil {
		return SavedDeck{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return SavedDeck{}, err
	}

	created.EhDono = true
	if len(rawFiltros) > 0 {
		if err := json.Unmarshal(rawFiltros, &created.Filtros); err != nil {
			return SavedDeck{}, err
		}
	}
	return created, nil
}

func (r *PostgresRepository) DeleteSavedDeck(ctx context.Context, usuarioID string, deckID string, isAdmin bool) error {
	var (
		tag interface{ RowsAffected() int64 }
		err error
	)
	if isAdmin {
		tag, err = r.pool.Exec(
			ctx,
			`DELETE FROM public.estudo_decks WHERE id = $1::uuid`,
			deckID,
		)
	} else {
		tag, err = r.pool.Exec(
			ctx,
			`DELETE FROM public.estudo_decks
			 WHERE id = $1::uuid
			   AND usuario_id = $2::uuid`,
			deckID,
			usuarioID,
		)
	}
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrDeckNotFound
	}
	return nil
}
