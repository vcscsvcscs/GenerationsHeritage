package memgraph

import (
	"testing"

	"github.com/stretchr/testify/require"
)

// The lists of the family links are passed to reachable, and have to stay as they are.
func TestReachableLeavesLinksAlone(t *testing.T) {
	links := map[int64][]int64{1: {2, 2}, 2: {3}}

	require.Equal(t, map[int64]bool{2: true, 3: true}, reachable(links, links[1]))
	require.Equal(t, map[int64][]int64{1: {2, 2}, 2: {3}}, links)
}
