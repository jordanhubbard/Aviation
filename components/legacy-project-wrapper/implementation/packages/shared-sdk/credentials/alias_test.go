package credentials

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestAuthenticatedAliasResolutionFencesTombstones(t *testing.T) {
	store, seed := fixture(t)
	server, err := NewServer(store, seed, []string{"svc"})
	if err != nil {
		t.Fatal(err)
	}
	base, _ := endpoint(t, server)
	client, err := NewAuthenticatedClient("svc", DeriveKey(seed, "svc"), base, "")
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	alias, err := client.Put(ctx, "ALIAS", "legacy-name-central-value", 0)
	if err != nil {
		t.Fatal(err)
	}
	record, err := client.Resolve(ctx, []string{"CANONICAL", "ALIAS", "LATER"})
	if err != nil || !record.Found || record.Key != "ALIAS" || record.Revision != alias.Revision || !bytes.Equal(record.Value, []byte(`"legacy-name-central-value"`)) {
		t.Fatalf("alias not selected: %v", err)
	}
	revoked, err := client.Delete(ctx, "CANONICAL", 0)
	if err != nil {
		t.Fatal(err)
	}
	record, err = client.Resolve(ctx, []string{"CANONICAL", "ALIAS", "LATER"})
	if err != nil || record.Found || record.Key != "CANONICAL" || record.Revision != revoked.Revision || len(record.Value) != 0 {
		t.Fatalf("canonical revocation did not fence alias: %v", err)
	}
	rotated, err := client.Put(ctx, "CANONICAL", "", revoked.Revision)
	if err != nil {
		t.Fatal(err)
	}
	record, err = client.Resolve(ctx, []string{"CANONICAL", "ALIAS"})
	if err != nil || !record.Found || record.Revision != rotated.Revision || !bytes.Equal(record.Value, []byte(`""`)) {
		t.Fatalf("managed empty value lost: %v", err)
	}
	record, err = client.Resolve(ctx, []string{"NEVER_MANAGED", "ALSO_UNKNOWN"})
	if err != nil || record.Found || record.Key != "" || record.Revision != 0 {
		t.Fatalf("unknown group became managed: %v", err)
	}
	// Input order is authority order, not lexical order or the newest revision.
	record, err = client.Resolve(ctx, []string{"ALIAS", "CANONICAL"})
	if err != nil || !record.Found || record.Key != "ALIAS" || record.Revision != alias.Revision {
		t.Fatalf("alias precedence changed: %v", err)
	}
}

func TestAliasRequestBoundsAndNamespaceAuthority(t *testing.T) {
	store, seed := fixture(t)
	server, err := NewServer(store, seed, []string{"svc"})
	if err != nil {
		t.Fatal(err)
	}
	base, _ := endpoint(t, server)
	key := DeriveKey(seed, "svc")
	revision := uint64(0)
	tooMany := make([]string, MaxAliasKeys+1)
	for i := range tooMany {
		tooMany[i] = "VALID"
	}
	cases := []Request{
		{Operation: "resolve"},
		{Operation: "resolve", Keys: tooMany},
		{Operation: "resolve", Keys: []string{"../other"}},
		{Operation: "resolve", Keys: []string{strings.Repeat("a", 129)}},
		{Operation: "resolve", Keys: []string{"VALID"}, Key: "UNEXPECTED"},
		{Operation: "resolve", Keys: []string{"VALID"}, Value: json.RawMessage(`"unexpected"`)},
		{Operation: "resolve", Keys: []string{"VALID"}, ExpectedRevision: &revision},
		{Operation: "get", Key: "VALID", Keys: []string{"UNEXPECTED"}},
	}
	for i, request := range cases {
		if status := sendStatus(t, signed(t, base, key, "svc", request, time.Now().Unix())); status != http.StatusBadRequest {
			t.Fatalf("case %d returned %d", i, status)
		}
	}
	request := Request{Operation: "resolve", Namespace: "another-service", Keys: []string{"VALID"}}
	if status := sendStatus(t, signed(t, base, key, "svc", request, time.Now().Unix())); status != http.StatusForbidden {
		t.Fatalf("foreign namespace status %d", status)
	}
	record, err := store.Change("svc", "ALIAS", json.RawMessage(`"original"`), 0, false)
	if err != nil {
		t.Fatal(err)
	}
	selected := store.Resolve("svc", []string{"ALIAS"})
	selected.Value[0] = 'x'
	current := store.Get("svc", "ALIAS")
	if current.Revision != record.Revision || !bytes.Equal(current.Value, []byte(`"original"`)) {
		t.Fatal("caller mutated stored alias value")
	}
}

func TestMetadataIsRedactedAndIncludesRevocation(t *testing.T) {
	store, seed := fixture(t)
	server, err := NewServer(store, seed, []string{"svc"})
	if err != nil {
		t.Fatal(err)
	}
	base, _ := endpoint(t, server)
	client, err := NewAuthenticatedClient("svc", DeriveKey(seed, "svc"), base, "")
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	empty, err := client.Entries(ctx)
	if err != nil || empty == nil || len(empty) != 0 {
		t.Fatalf("empty metadata: %v", err)
	}
	active, err := client.Put(ctx, "ACTIVE", "metadata-must-not-disclose-this-value", 0)
	if err != nil {
		t.Fatal(err)
	}
	deleted, err := client.Delete(ctx, "REVOKED", 0)
	if err != nil {
		t.Fatal(err)
	}
	entries, err := client.Entries(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 2 || entries[0].Key != "ACTIVE" || !entries[0].Found || entries[0].Revision != active.Revision || entries[1].Key != "REVOKED" || entries[1].Found || entries[1].Revision != deleted.Revision {
		t.Fatal("metadata lost active/revoked ownership")
	}
	encoded, err := json.Marshal(entries)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(encoded, []byte("metadata-must-not-disclose")) || bytes.Contains(encoded, []byte(`"value"`)) {
		t.Fatal("metadata exposed values")
	}
	request := Request{Operation: "entries", Namespace: "another-service"}
	if status := sendStatus(t, signed(t, base, DeriveKey(seed, "svc"), "svc", request, time.Now().Unix())); status != http.StatusForbidden {
		t.Fatalf("foreign metadata status %d", status)
	}
}

func TestMaximumMetadataFitsEncryptedResponseBudget(t *testing.T) {
	_, seed := fixture(t)
	entries := make([]Metadata, 512)
	for i := range entries {
		entries[i] = Metadata{Key: fmt.Sprintf("%03d", i) + strings.Repeat("a", 125), Found: false, Revision: ^uint64(0)}
	}
	plain, err := json.Marshal(Reply{Entries: &entries})
	if err != nil {
		t.Fatal(err)
	}
	wire, err := sealWire(DeriveKey(seed, "svc"), plain, "response", "svc", "1234567890", strings.Repeat("0", 32))
	if err != nil {
		t.Fatal(err)
	}
	if len(wire) > MaxResponse {
		t.Fatalf("maximum metadata exceeds protocol budget: %d > %d", len(wire), MaxResponse)
	}
}
