package curadoria

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"strings"
	"time"

	"aeronautica-simulados/backend/internal/observability"
)

// EngajamentoDecksMetricas agrupa indicadores de adoção do módulo de Decks/Active Recall.
type EngajamentoDecksMetricas struct {
	UsuariosComRevisao int     `json:"usuarios_com_revisao"`
	TaxaEngajamentoPct float64 `json:"taxa_engajamento_pct"`
	TotalDecksSalvos   int     `json:"total_decks_salvos"`
}

// VolumePeriodoMetricas agrupa contagens absolutas de estudo na janela selecionada.
type VolumePeriodoMetricas struct {
	SimuladosFinalizados int `json:"simulados_finalizados"`
	QuestoesRespondidas  int `json:"questoes_respondidas"`
	RevisoesFlashcards   int `json:"revisoes_flashcards"`
}

// EvolucaoNotaMetricas compara o desempenho no 1º simulado vs 3º+ simulado finalizado.
type EvolucaoNotaMetricas struct {
	MediaPrimeiroSimuladoPct float64 `json:"media_primeiro_simulado_pct"`
	MediaTerceiroOuMaisPct   float64 `json:"media_terceiro_ou_mais_pct"`
	DeltaPct                 float64 `json:"delta_pct"`
	AmostraPrimeiro          int     `json:"amostra_primeiro"`
	AmostraTerceiroOuMais    int     `json:"amostra_terceiro_ou_mais"`
}

// UsoPorCursoItem representa o volume de uso agregado por curso (Banca ANAC / Ground School).
type UsoPorCursoItem struct {
	CursoNome            string `json:"curso_nome"`
	CursoTipo            string `json:"curso_tipo"`
	SimuladosFinalizados int    `json:"simulados_finalizados"`
	QuestoesRespondidas  int    `json:"questoes_respondidas"`
}

// ProdutoMetricas concentra os KPIs first-party de tração, retenção e eficácia do produto.
type ProdutoMetricas struct {
	TotalUsuarios         int                      `json:"total_usuarios"`
	NovosUsuariosPeriodo  int                      `json:"novos_usuarios_periodo"`
	UsuariosAtivados      int                      `json:"usuarios_ativados"`
	TaxaAtivacaoPct       float64                  `json:"taxa_ativacao_pct"`
	UsuariosAtivosPeriodo int                      `json:"usuarios_ativos_periodo"`
	RetencaoMultiDia      int                      `json:"retencao_multi_dia"`
	TaxaRetencaoPct       float64                  `json:"taxa_retencao_pct"`
	EngajamentoDecks      EngajamentoDecksMetricas `json:"engajamento_decks"`
	VolumePeriodo         VolumePeriodoMetricas    `json:"volume_periodo"`
	EvolucaoNota          EvolucaoNotaMetricas     `json:"evolucao_nota"`
	UsoPorCurso           []UsoPorCursoItem        `json:"uso_por_curso"`
}

// AdminMetricasResponse é o payload completo de GET /api/admin/metricas.
type AdminMetricasResponse struct {
	PeriodoDias int                                  `json:"periodo_dias"`
	GeradoEm    time.Time                            `json:"gerado_em"`
	Produto     ProdutoMetricas                      `json:"produto"`
	Saude       observability.RuntimeMetricsSnapshot `json:"saude"`
}

func parseMetricasDias(raw string) (int, error) {
	cleaned := strings.TrimSpace(raw)
	if cleaned == "" {
		return 30, nil
	}
	switch cleaned {
	case "7":
		return 7, nil
	case "30":
		return 30, nil
	case "90":
		return 90, nil
	default:
		return 0, fmt.Errorf("parâmetro 'dias' inválido; valores permitidos: 7, 30 ou 90")
	}
}

func calcPct(numerator, denominator int) float64 {
	if denominator <= 0 || numerator <= 0 {
		return 0
	}
	return round1((float64(numerator) / float64(denominator)) * 100.0)
}

func round1(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return math.Round(v*10.0) / 10.0
}

// GetAdminMetricas retorna métricas first-party de produto (PostgreSQL) e telemetria de segurança/saúde em memória.
func (h *Handler) GetAdminMetricas(w http.ResponseWriter, r *http.Request) {
	dias, err := parseMetricasDias(r.URL.Query().Get("dias"))
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}

	produto, err := h.queryProdutoMetricas(r.Context(), dias)
	if err != nil {
		writeJSONError(w, http.StatusInternalServerError, "Erro ao consultar métricas de produto.")
		return
	}

	resp := AdminMetricasResponse{
		PeriodoDias: dias,
		GeradoEm:    time.Now().UTC(),
		Produto:     produto,
		Saude:       observability.GetRuntimeMetrics(),
	}

	writeJSON(w, http.StatusOK, resp)
}

func (h *Handler) queryProdutoMetricas(ctx context.Context, dias int) (ProdutoMetricas, error) {
	out := ProdutoMetricas{
		UsoPorCurso: []UsoPorCursoItem{},
	}

	err := h.pool.QueryRow(ctx, `
		WITH corte AS (
			SELECT NOW() - make_interval(days => $1::int) AS inicio
		),
		ativados AS (
			SELECT DISTINCT s.usuario_id
			FROM public.simulados s
			WHERE s.status = 'FINALIZADO'
		),
		atividades_periodo AS (
			SELECT s.usuario_id,
			       DATE_TRUNC('day', COALESCE(s.finalizado_em, s.iniciado_em))::date AS dia
			FROM public.simulados s, corte c
			WHERE s.status = 'FINALIZADO'
			  AND COALESCE(s.finalizado_em, s.iniciado_em) >= c.inicio
			UNION
			SELECT er.usuario_id,
			       DATE_TRUNC('day', er.revisado_em)::date AS dia
			FROM public.estudo_revisoes er, corte c
			WHERE er.revisado_em >= c.inicio
		),
		dias_por_usuario AS (
			SELECT usuario_id, COUNT(DISTINCT dia)::int AS total_dias
			FROM atividades_periodo
			GROUP BY usuario_id
		),
		revisores AS (
			SELECT DISTINCT er.usuario_id
			FROM public.estudo_revisoes er
		)
		SELECT
			(SELECT COUNT(*)::int FROM public.usuarios),
			(SELECT COUNT(*)::int FROM public.usuarios u, corte c WHERE u.criado_em >= c.inicio),
			(SELECT COUNT(*)::int FROM ativados),
			(SELECT COUNT(*)::int FROM dias_por_usuario),
			(SELECT COUNT(*)::int FROM dias_por_usuario WHERE total_dias >= 2),
			(SELECT COUNT(*)::int FROM revisores r JOIN ativados a ON a.usuario_id = r.usuario_id),
			(SELECT COUNT(*)::int FROM public.estudo_decks),
			(SELECT COUNT(*)::int FROM public.simulados s, corte c WHERE s.status = 'FINALIZADO' AND COALESCE(s.finalizado_em, s.iniciado_em) >= c.inicio),
			(SELECT COUNT(*)::int
			 FROM public.simulado_respostas sr
			 JOIN public.simulados s ON s.id = sr.simulado_id
			 CROSS JOIN corte c
			 WHERE s.status = 'FINALIZADO'
			   AND COALESCE(s.finalizado_em, s.iniciado_em) >= c.inicio),
			(SELECT COUNT(*)::int FROM public.estudo_revisoes er, corte c WHERE er.revisado_em >= c.inicio)
	`, dias).Scan(
		&out.TotalUsuarios,
		&out.NovosUsuariosPeriodo,
		&out.UsuariosAtivados,
		&out.UsuariosAtivosPeriodo,
		&out.RetencaoMultiDia,
		&out.EngajamentoDecks.UsuariosComRevisao,
		&out.EngajamentoDecks.TotalDecksSalvos,
		&out.VolumePeriodo.SimuladosFinalizados,
		&out.VolumePeriodo.QuestoesRespondidas,
		&out.VolumePeriodo.RevisoesFlashcards,
	)
	if err != nil {
		return out, err
	}

	out.TaxaAtivacaoPct = calcPct(out.UsuariosAtivados, out.TotalUsuarios)
	out.TaxaRetencaoPct = calcPct(out.RetencaoMultiDia, out.UsuariosAtivosPeriodo)
	out.EngajamentoDecks.TaxaEngajamentoPct = calcPct(out.EngajamentoDecks.UsuariosComRevisao, out.UsuariosAtivados)

	var media1, media3 float64
	err = h.pool.QueryRow(ctx, `
		WITH ordenados AS (
			SELECT s.nota_percentual::float8 AS nota,
			       ROW_NUMBER() OVER (
			           PARTITION BY s.usuario_id
			           ORDER BY COALESCE(s.finalizado_em, s.iniciado_em) ASC, s.id ASC
			       ) AS seq
			FROM public.simulados s
			WHERE s.status = 'FINALIZADO'
			  AND s.nota_percentual IS NOT NULL
		)
		SELECT
			COALESCE(AVG(nota) FILTER (WHERE seq = 1), 0)::float8,
			COUNT(*) FILTER (WHERE seq = 1)::int,
			COALESCE(AVG(nota) FILTER (WHERE seq >= 3), 0)::float8,
			COUNT(*) FILTER (WHERE seq >= 3)::int
		FROM ordenados
	`).Scan(
		&media1,
		&out.EvolucaoNota.AmostraPrimeiro,
		&media3,
		&out.EvolucaoNota.AmostraTerceiroOuMais,
	)
	if err != nil {
		return out, err
	}

	out.EvolucaoNota.MediaPrimeiroSimuladoPct = round1(media1)
	out.EvolucaoNota.MediaTerceiroOuMaisPct = round1(media3)
	if out.EvolucaoNota.AmostraPrimeiro > 0 && out.EvolucaoNota.AmostraTerceiroOuMais > 0 {
		out.EvolucaoNota.DeltaPct = round1(media3 - media1)
	}

	rows, err := h.pool.Query(ctx, `
		WITH corte AS (
			SELECT NOW() - make_interval(days => $1::int) AS inicio
		)
		SELECT
			COALESCE(c.nome, 'Sem curso vinculado') AS curso_nome,
			COALESCE(c.tipo, 'OUTROS') AS curso_tipo,
			COUNT(DISTINCT s.id)::int AS simulados_finalizados,
			COUNT(sr.id)::int AS questoes_respondidas
		FROM public.simulados s
		CROSS JOIN corte ct
		JOIN public.categorias cat ON cat.id = s.categoria_id
		LEFT JOIN public.cursos c ON c.id = cat.curso_id
		LEFT JOIN public.simulado_respostas sr ON sr.simulado_id = s.id
		WHERE s.status = 'FINALIZADO'
		  AND COALESCE(s.finalizado_em, s.iniciado_em) >= ct.inicio
		GROUP BY COALESCE(c.nome, 'Sem curso vinculado'), COALESCE(c.tipo, 'OUTROS')
		ORDER BY simulados_finalizados DESC, questoes_respondidas DESC, curso_nome ASC
	`, dias)
	if err != nil {
		return out, err
	}
	defer rows.Close()

	for rows.Next() {
		var item UsoPorCursoItem
		if scanErr := rows.Scan(
			&item.CursoNome,
			&item.CursoTipo,
			&item.SimuladosFinalizados,
			&item.QuestoesRespondidas,
		); scanErr != nil {
			return out, scanErr
		}
		out.UsoPorCurso = append(out.UsoPorCurso, item)
	}
	if rowsErr := rows.Err(); rowsErr != nil {
		return out, rowsErr
	}

	return out, nil
}
