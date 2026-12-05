package curadoria

import "testing"

func TestParsePagination(t *testing.T) {
	t.Run("usa padrões 1 e 20 quando vazio", func(t *testing.T) {
		page, size, offset, errMsg := parsePagination("", "")
		if errMsg != "" || page != 1 || size != 20 || offset != 0 {
			t.Fatalf("resultado inesperado: page=%d size=%d offset=%d err=%q", page, size, offset, errMsg)
		}
	})

	t.Run("calcula offset corretamente", func(t *testing.T) {
		page, size, offset, errMsg := parsePagination("3", "25")
		if errMsg != "" || page != 3 || size != 25 || offset != 50 {
			t.Fatalf("resultado inesperado: page=%d size=%d offset=%d err=%q", page, size, offset, errMsg)
		}
	})

	t.Run("rejeita page ou page_size inválidos", func(t *testing.T) {
		if _, _, _, errMsg := parsePagination("0", "20"); errMsg == "" {
			t.Fatal("esperava erro para page=0")
		}
		if _, _, _, errMsg := parsePagination("abc", "20"); errMsg == "" {
			t.Fatal("esperava erro para page não numérico")
		}
		if _, _, _, errMsg := parsePagination("1", "0"); errMsg == "" {
			t.Fatal("esperava erro para page_size=0")
		}
		if _, _, _, errMsg := parsePagination("1", "101"); errMsg == "" {
			t.Fatal("esperava erro para page_size > 100")
		}
	})
}

func TestCalcTotalPages(t *testing.T) {
	if got := calcTotalPages(0, 20); got != 0 {
		t.Fatalf("esperava 0, obteve %d", got)
	}
	if got := calcTotalPages(105, 20); got != 6 {
		t.Fatalf("esperava 6, obteve %d", got)
	}
	if got := calcTotalPages(40, 20); got != 2 {
		t.Fatalf("esperava 2, obteve %d", got)
	}
}
