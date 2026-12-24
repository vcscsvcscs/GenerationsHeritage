package integration_tests

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const (
	keyCategory   = "category"
	keyLanguage   = "language"
	english       = "en"
	hungarian     = "hu"
	anyCondition  = "condition"
	searchResults = 20
	nameTooLong   = 81
	extraNames    = 18
)

func (f *family) searchTerms(t *testing.T, userId int, query, category string) []api.ConditionTerm {
	t.Helper()

	payload := map[string]any{"q": query}
	if category != "" {
		payload[keyCategory] = category
	}
	var found api.ConditionTerms
	f.call(t, http.MethodPost, "/condition-terms/search", userId, http.StatusOK, payload, &found)

	return found.Terms
}

func (f *family) createTerm(t *testing.T, category, name string, wantStatus int) api.ConditionTerm {
	t.Helper()

	var answer struct {
		Term *api.ConditionTerm `json:"term"`
		api.ConditionTerm
	}
	f.call(t, http.MethodPost, "/condition-terms", f.me, wantStatus,
		map[string]any{keyCategory: category, keyName: name, keyLanguage: hungarian}, &answer)
	if answer.Term != nil {
		return *answer.Term
	}

	return answer.ConditionTerm
}

func (f *family) addName(t *testing.T, termId, name string, wantStatus int) {
	t.Helper()

	f.call(t, http.MethodPost, "/condition-terms/"+termId+"/names", f.outsider, wantStatus,
		map[string]any{keyName: name, keyLanguage: english}, nil)
}

func termIds(terms []api.ConditionTerm) []string {
	ids := []string{}
	for i := range terms {
		ids = append(ids, terms[i].Id)
	}

	return ids
}

func testConditionTerms(t *testing.T, f *family) {
	// Letters only, so that nothing else in the database matches.
	token := strings.ReplaceAll(uuid.NewString(), "-", "")[:12]

	accented := f.createTerm(t, "cancer", "  Mellrák   "+token, http.StatusOK)
	require.Equal(t, []api.ConditionName{{Name: "Mellrák " + token, Language: api.HungarianName}}, accented.Names)
	for _, query := range []string{"mellrak " + token, "MELLRÁK " + token, "rák  " + token, token} {
		require.Equal(t, []string{accented.Id}, termIds(f.searchTerms(t, f.outsider, query, "")), query)
	}
	require.Contains(t, termIds(f.searchTerms(t, f.me, "mellrak", "cancer")), accented.Id)
	require.Empty(t, f.searchTerms(t, f.me, token, "allergy"))
	require.Empty(t, f.searchTerms(t, f.me, "cancer:", ""), "the category is no part of a name")

	// The same name in the same category, however it is written.
	require.Equal(t, accented, f.createTerm(t, "cancer", "MELLRAK "+token, http.StatusConflict))
	other := f.createTerm(t, anyCondition, "Mellrák "+token, http.StatusOK)
	require.NotEqual(t, accented.Id, other.Id)

	f.addName(t, accented.Id, "Breast cancer "+token, http.StatusOK)
	f.addName(t, accented.Id, "breast CANCER "+token, http.StatusConflict)
	found := f.searchTerms(t, f.me, "breast cancer "+token, "")
	require.Len(t, found, 1)
	require.Len(t, found[0].Names, 2)
	f.addName(t, "unknown", "Name "+token, http.StatusNotFound)
	for i := range extraNames {
		f.addName(t, accented.Id, fmt.Sprintf("Alias %d %s", i, token), http.StatusOK)
	}
	f.addName(t, accented.Id, "One too many "+token, http.StatusBadRequest)

	testTermRanking(t, f)
	testTermInput(t, f)
	testConcurrentTerms(t, f)
}

func testTermRanking(t *testing.T, f *family) {
	token := "r" + strings.ReplaceAll(uuid.NewString(), "-", "")[:12]
	contains := f.createTerm(t, anyCondition, "a "+token, http.StatusOK)
	prefix := f.createTerm(t, anyCondition, token+" b", http.StatusOK)
	exact := f.createTerm(t, anyCondition, token, http.StatusOK)
	require.Equal(t, []string{exact.Id, prefix.Id, contains.Id}, termIds(f.searchTerms(t, f.me, token, "")))

	for i := range searchResults {
		f.createTerm(t, anyCondition, fmt.Sprintf("many %d %s", i, token), http.StatusOK)
	}
	found := f.searchTerms(t, f.me, token, "")
	require.Len(t, found, searchResults)
	require.Equal(t, []string{exact.Id, prefix.Id}, termIds(found)[:2])
}

func testTermInput(t *testing.T, f *family) {
	for _, name := range []string{"a", "  a  ", strings.Repeat("a", nameTooLong), "two\nlines"} {
		f.createTerm(t, anyCondition, name, http.StatusBadRequest)
	}
	f.createTerm(t, "disease", "Some name", http.StatusBadRequest)
	f.call(t, http.MethodPost, "/condition-terms", f.me, http.StatusBadRequest,
		map[string]any{keyCategory: anyCondition, keyName: "Some name", keyLanguage: "de"}, nil)
	for _, payload := range []map[string]any{
		{"q": "a"}, {"q": "  a "}, {}, {"q": strings.Repeat("a", nameTooLong)}, {"q": "ab", keyCategory: "disease"},
	} {
		f.call(t, http.MethodPost, "/condition-terms/search", f.me, http.StatusBadRequest, payload, nil)
	}

	f.call(t, http.MethodPost, "/condition-terms/search", nobody, http.StatusNotFound,
		map[string]any{"q": "ab"}, nil)
	f.call(t, http.MethodPost, "/condition-terms", nobody, http.StatusNotFound,
		map[string]any{keyCategory: anyCondition, keyName: "Nobody's", keyLanguage: english}, nil)
}

// send returns the status and the id of the term in the answer. It does not fail the test, so that it can run beside
// others.
func (f *family) sendName(t *testing.T, path string, payload map[string]any) (status int, termId string) {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return 0, ""
	}
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, f.uri+path, bytes.NewReader(encoded))
	if err != nil {
		return 0, ""
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-User-ID", strconv.Itoa(f.me))

	resp, err := f.client.Do(req)
	if err != nil {
		return 0, ""
	}
	defer resp.Body.Close()

	var answer struct {
		Term *api.ConditionTerm `json:"term"`
		Id   string             `json:"id"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&answer); err != nil {
		return 0, ""
	}
	if answer.Term != nil {
		answer.Id = answer.Term.Id
	}

	return resp.StatusCode, answer.Id
}

// testConcurrentTerms checks that a name added by many at once is stored once, and that the others learn where.
func testConcurrentTerms(t *testing.T, f *family) {
	for range concurrentRounds {
		token := "c" + strings.ReplaceAll(uuid.NewString(), "-", "")[:12]
		var statuses [6]int
		var ids [6]string
		together6 := func(path string, payload map[string]any) {
			calls := make([]func(), len(statuses))
			for i := range calls {
				calls[i] = func() { statuses[i], ids[i] = f.sendName(t, path, payload) }
			}
			together(calls...)
		}
		once := []int{
			http.StatusOK, http.StatusConflict, http.StatusConflict,
			http.StatusConflict, http.StatusConflict, http.StatusConflict,
		}

		together6("/condition-terms", map[string]any{keyCategory: "allergy", keyName: token, keyLanguage: english})
		require.ElementsMatch(t, once, statuses[:])
		found := f.searchTerms(t, f.me, token, "")
		require.Len(t, found, 1)
		for _, id := range ids {
			require.Equal(t, found[0].Id, id)
		}

		together6("/condition-terms/"+found[0].Id+"/names",
			map[string]any{keyName: "other " + token, keyLanguage: hungarian})
		require.ElementsMatch(t, once, statuses[:])
		require.Len(t, f.searchTerms(t, f.me, token, "")[0].Names, 2)
	}
}
