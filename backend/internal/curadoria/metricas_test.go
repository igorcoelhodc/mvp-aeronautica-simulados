package curadoria

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"aeronautica-simulados/backend/internal/observability"
)

func TestParseMetricasDias(t *testing.T) {
	cases := []struct {
		in      string
		want    int
		wantErr bool
	}{
		{"", 30, false},
		{"  ", 30, false},
		{"7", 7, false},
		{"30", 30, false},
		{"90", 90, false},
		{"15", 0, true},
		{"365", 0, true},
		{"abc", 0, true},
	}

	for _, tc := range cases {
		got, err := parseMetricasDias(tc.in)
		if (err != nil) != tc.wantErr {
			t.Errorf("parseMetricasDias(%q) err=%v, wantErr=%v", tc.in, err, tc.wantErr)
			continue
		}
		if got != tc.want {
			t.Errorf("parseMetricasDias(%q) = %d, want %d", tc.in, got, tc.want)
		}
	}
}

func TestCalcPct_ZeroDivisionSafe(t *testing.T) {
	if got := calcPct(0, 0); got != 0 {
		t.Fatalf("calcPct(0, 0) = %v, want 0", got)
	}
	if got := calcPct(5, 0); got != 0 {
		t.Fatalf("calcPct(5, 0) = %v, want 0", got)
	}
	if got := calcPct(3, 4); got != 75.0 {
		t.Fatalf("calcPct(3, 4) = %v, want 75.0", got)
	}
	if got := calcPct(2, 3); got != 66.7 {
		t.Fatalf("calcPct(2, 3) = %v, want 66.7", got)
	}
}

func TestGetAdminMetricas_RejectsInvalidDias(t *testing.T) {
	h := &Handler{}
	req := httptest.NewRequest(http.MethodGet, "/api/admin/metricas?dias=14", nil)
	rec := httptest.NewRecorder()

	h.GetAdminMetricas(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", rec.Code)
	}
}

func TestAdminMetricasResponse_JSONContract(t *testing.T) {
	observability.ResetRuntimeMetricsForTest()
	observability.RecordSecurityEvent(observability.SecurityEventRecord{
		Event:    "rbac_denied",
		ClientIP: "198.51.100.9",
		Method:   http.MethodGet,
		Path:     "/api/admin/metricas",
		Reason:   "required:ADMIN",
	})

	resp := AdminMetricasResponse{
		PeriodoDias: 30,
		GeradoEm:    time.Date(2026, 12, 13, 12, 0, 0, 0, time.UTC),
		Produto: ProdutoMetricas{
			UsoPorCurso: []UsoPorCursoItem{},
		},
		Saude: observability.GetRuntimeMetrics(),
	}

	raw, err := json.Marshal(resp)
	if err != nil {
		t.Fatalf("erro ao serializar AdminMetricasResponse: %v", err)
	}

	var decoded map[string]any
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatalf("erro ao decodificar JSON: %v", err)
	}

	if _, ok := decoded["produto"]; !ok {
		t.Fatalf("campo 'produto' ausente no JSON")
	}
	saude, ok := decoded["saude"].(map[string]any)
	if !ok {
		t.Fatalf("campo 'saude' ausente ou inválido no JSON")
	}
	if _, ok := saude["security_counts"]; !ok {
		t.Fatalf("campo 'saude.security_counts' ausente no JSON")
	}
	if _, ok := saude["recent_events"]; !ok {
		t.Fatalf("campo 'saude.recent_events' ausente no JSON")
	}
}
