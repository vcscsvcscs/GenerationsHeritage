package memgraph

import (
	"context"
	"errors"
	"strings"
	"unicode"

	"github.com/google/uuid"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
	"golang.org/x/text/unicode/norm"
)

const (
	maxTermNames = 20
	paramID      = "id"
	paramIDs     = "ids"
)

// TermExistsError is returned when a term of the category has the name already.
type TermExistsError struct {
	Term *api.ConditionTerm
}

func (*TermExistsError) Error() string {
	return "a term with this name exists already"
}

// Replaced before decomposing, which would take some of the apostrophes apart.
var apostrophes = strings.NewReplacer(
	"\u2018", "'", "\u2019", "'", "\u201b", "'", "\u02bc", "'", "\u02b9", "'",
	"\u2032", "'", "\u00b4", "'", "`", "'",
)

// NormalizeName is what names are compared by: single spaces, lower case, no accents and one kind of apostrophe
// and dash.
func NormalizeName(name string) string {
	decomposed := strings.ToLower(norm.NFKD.String(apostrophes.Replace(name)))

	folded := strings.Builder{}
	for _, r := range decomposed {
		switch {
		case unicode.Is(unicode.Mn, r):
		case unicode.Is(unicode.Pd, r) || r == '\u2212':
			folded.WriteRune('-')
		case r == '\u00df':
			folded.WriteString("ss")
		case r == '\u0131':
			folded.WriteRune('i')
		case r == '\u0142':
			folded.WriteRune('l')
		case r == '\u0111':
			folded.WriteRune('d')
		default:
			folded.WriteRune(r)
		}
	}

	return strings.Join(strings.Fields(folded.String()), " ")
}

// IsUniqueViolation reports whether another transaction stored the same unique value first.
func IsUniqueViolation(err error) bool {
	return err != nil && strings.Contains(strings.ToLower(err.Error()), "unique constraint")
}

func nameKey(category api.ConditionCategory, name string) string {
	return string(category) + ":" + NormalizeName(name)
}

// requirePerson returns ErrNotFound if the user does not exist or was deleted.
func requirePerson(ctx context.Context, tx neo4j.ManagedTransaction, userId int) error {
	_, err := GetPersonById(ctx, userId)(tx)

	return err
}

// getTerms returns the terms by id.
func getTerms(ctx context.Context, tx neo4j.ManagedTransaction, ids []any) (map[string]api.ConditionTerm, error) {
	result, err := tx.Run(ctx, GetConditionTermsCypherQuery, map[string]any{paramIDs: ids})
	if err != nil {
		return nil, err
	}

	records, err := result.Collect(ctx)
	if err != nil {
		return nil, err
	}

	terms := map[string]api.ConditionTerm{}
	for _, record := range records {
		term := api.ConditionTerm{}
		if err := fromMap(record.AsMap(), &term); err != nil {
			return nil, err
		}
		terms[term.Id] = term
	}

	return terms, nil
}

func getTerm(ctx context.Context, tx neo4j.ManagedTransaction, id string) (*api.ConditionTerm, error) {
	terms, err := getTerms(ctx, tx, []any{id})
	if err != nil {
		return nil, err
	}

	term, ok := terms[id]
	if !ok {
		return nil, ErrNotFound
	}

	return &term, nil
}

// checkNameIsFree returns a *TermExistsError if a term has the name already.
func checkNameIsFree(ctx context.Context, tx neo4j.ManagedTransaction, key string) error {
	record, err := runSingle(ctx, tx, FindConditionTermCypherQuery, map[string]any{paramKey: key})
	if errors.Is(err, ErrNotFound) {
		return nil
	} else if err != nil {
		return err
	}

	raw, _ := record.Get(paramID)
	id, _ := raw.(string)
	term, err := getTerm(ctx, tx, id)
	if err != nil {
		return err
	}

	return &TermExistsError{Term: term}
}

// CreateConditionTerm returns the new *api.ConditionTerm. Who added it is not stored.
func CreateConditionTerm(ctx context.Context, userId int, input *api.ConditionTermInput) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := requirePerson(ctx, tx, userId); err != nil {
			return nil, err
		}

		key := nameKey(input.Category, input.Name)
		if err := checkNameIsFree(ctx, tx, key); err != nil {
			return nil, err
		}

		id := uuid.NewString()
		if _, err := runSingle(ctx, tx, CreateConditionTermCypherQuery, map[string]any{
			paramID:      id,
			propCategory: string(input.Category),
			paramKey:     key,
			"name":       input.Name,
			"language":   string(input.Language),
		}); err != nil {
			return nil, err
		}

		return getTerm(ctx, tx, id)
	}
}

// AddConditionName gives a term another name and returns the *api.ConditionTerm.
func AddConditionName(ctx context.Context, userId int, id string, name *api.ConditionName) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := requirePerson(ctx, tx, userId); err != nil {
			return nil, err
		}

		// Locks the term, so that names added at once cannot go over the limit.
		record, err := runSingle(ctx, tx, LockConditionTermCypherQuery, map[string]any{paramID: id})
		if err != nil {
			return nil, err
		}
		category, _ := record.AsMap()[propCategory].(string)
		names, _ := record.AsMap()["names"].(int64)

		key := nameKey(api.ConditionCategory(category), name.Name)
		if err := checkNameIsFree(ctx, tx, key); err != nil {
			return nil, err
		}

		if names >= maxTermNames {
			return nil, &InvalidError{Err: errors.New("a term can have at most 20 names")}
		}

		if _, err := runSingle(ctx, tx, AddConditionNameCypherQuery, map[string]any{
			paramID:    id,
			paramKey:   key,
			"name":     name.Name,
			"language": string(name.Language),
		}); err != nil {
			return nil, err
		}

		return getTerm(ctx, tx, id)
	}
}

// SearchConditionTerms returns the *api.ConditionTerms with a name containing query, best matches first.
// An empty category searches all of them.
func SearchConditionTerms(
	ctx context.Context, userId int, query string, category api.ConditionCategory,
) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := requirePerson(ctx, tx, userId); err != nil {
			return nil, err
		}

		record, err := runSingle(ctx, tx, SearchConditionTermsCypherQuery, map[string]any{
			"q": NormalizeName(query), propCategory: string(category),
		})
		if err != nil {
			return nil, err
		}

		ids := recordList(record, paramIDs)
		terms, err := getTerms(ctx, tx, ids)
		if err != nil {
			return nil, err
		}

		found := &api.ConditionTerms{Terms: []api.ConditionTerm{}}
		for _, raw := range ids {
			id, _ := raw.(string)
			found.Terms = append(found.Terms, terms[id])
		}

		return found, nil
	}
}
