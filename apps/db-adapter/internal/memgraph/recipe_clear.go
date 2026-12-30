package memgraph

import (
	"encoding/json"
	"fmt"
	"reflect"
	"slices"
	"strings"

	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// recipePropertyNames returns the JSON property names of api.RecipeProperties.
// It is the fixed allowlist of properties that may be removed from a recipe.
func recipePropertyNames() []string {
	return jsonNames(reflect.TypeFor[api.RecipeProperties]())
}

// jsonNames returns the names the fields of a struct have in JSON.
func jsonNames(typ reflect.Type) []string {
	names := make([]string, 0, typ.NumField())

	for i := range typ.NumField() {
		name, _, _ := strings.Cut(typ.Field(i).Tag.Get("json"), ",")
		if name != "" && name != "-" {
			names = append(names, name)
		}
	}

	return names
}

// RecipeNullProperties returns, sorted, the RecipeProperties properties that the JSON object body explicitly sets to null.
// Properties that are absent, set to a value or not part of RecipeProperties are not returned.
func RecipeNullProperties(body []byte) ([]string, error) {
	return nullProperties(body, recipePropertyNames())
}

// nullProperties returns, sorted, those of names that the JSON object body explicitly sets to null.
func nullProperties(body []byte, names []string) ([]string, error) {
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, err
	}

	var nulls []string
	for _, name := range names {
		if value, ok := raw[name]; ok && strings.TrimSpace(string(value)) == "null" {
			nulls = append(nulls, name)
		}
	}
	slices.Sort(nulls)

	return nulls, nil
}

// UpdateRecipeQuery returns the update recipe query that also removes the properties named in remove.
// Property names are written into the query, so only names in the RecipeProperties allowlist are used; others are ignored.
func UpdateRecipeQuery(remove []string) string {
	allowed := recipePropertyNames()
	removals := make([]string, 0, len(remove))

	for _, name := range allowed {
		if slices.Contains(remove, name) {
			removals = append(removals, "r.`"+name+"`")
		}
	}

	if len(removals) == 0 {
		return fmt.Sprintf(UpdateRecipeCypherQueryTemplate, "")
	}

	return fmt.Sprintf(UpdateRecipeCypherQueryTemplate, "REMOVE "+strings.Join(removals, ", "))
}
