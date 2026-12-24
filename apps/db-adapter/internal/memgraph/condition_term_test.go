package memgraph_test

import (
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
)

func TestNormalizeName(t *testing.T) {
	for raw, want := range map[string]string{
		"Mellrák":                   "mellrak",
		"  TÜDŐ   gyulladás":        "tudo gyulladas",
		"Mellra\u0301k":             "mellrak",
		"Crohn's disease":           "crohn's disease",
		"Crohn\u2019s":              "crohn's",
		"Crohn\u00b4s":              "crohn's",
		"Guillain\u2013Barr\u00e9":  "guillain-barre",
		"a\u2212b\u2011c":           "a-b-c",
		"Gie\u00df":                 "giess",
		"\u1e9e":                    "ss",
		"K\u0131rg\u0131z":          "kirgiz",
		"\u0141\u00f3d\u017a":       "lodz",
		"\u0110ura\u0111":           "durad",
		"\uff26\uff4c\uff55 \u2167": "flu viii",
	} {
		require.Equal(t, want, memgraph.NormalizeName(raw))
	}
}
