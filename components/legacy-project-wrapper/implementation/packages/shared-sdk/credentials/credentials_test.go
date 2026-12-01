package credentials

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func fixture(t *testing.T) (*Store, []byte) {
	t.Helper()
	dir := t.TempDir()
	os.Chmod(dir, 0700)
	s, e := OpenStore(dir)
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { s.Close() })
	seed := make([]byte, 32)
	rand.Read(seed)
	return s, seed
}
func endpoint(t *testing.T, s *Server) (string, *http.Server) {
	t.Helper()
	ln, e := s.ListenTCP("127.0.0.1:0")
	if e != nil {
		t.Fatal(e)
	}
	httpServer := s.HTTPServer()
	go httpServer.Serve(ln)
	t.Cleanup(func() { httpServer.Close() })
	return "http://" + ln.Addr().String(), httpServer
}
func signed(t *testing.T, base string, key []byte, service string, input Request, epoch int64) *http.Request {
	t.Helper()
	if input.Operation != "check-in" && input.Instance == "" {
		c, _ := NewAuthenticatedClient(service, key, base, "")
		if _, e := c.CheckIn(context.Background()); e != nil {
			t.Fatal(e)
		}
		input.Instance = c.instance
	}
	plain, _ := json.Marshal(input)
	n := make([]byte, 16)
	rand.Read(n)
	nonce := hex.EncodeToString(n)
	timestamp := strconv.FormatInt(epoch, 10)
	body, e := sealWire(key, plain, "request", service, timestamp, nonce)
	if e != nil {
		t.Fatal(e)
	}
	req, _ := http.NewRequest("POST", base+"/v1/kv", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("X-Aviation-Service", service)
	req.Header.Set("X-Aviation-Time", timestamp)
	req.Header.Set("X-Aviation-Nonce", nonce)
	req.Header.Set("X-Aviation-Signature", requestMAC(key, service, timestamp, nonce, body))
	return req
}
func sendStatus(t *testing.T, r *http.Request) int {
	t.Helper()
	res, e := http.DefaultClient.Do(r)
	if e != nil {
		t.Fatal(e)
	}
	io.Copy(io.Discard, res.Body)
	res.Body.Close()
	return res.StatusCode
}
func TestEncryptedPersistenceCASAndTamper(t *testing.T) {
	dir := t.TempDir()
	os.Chmod(dir, 0700)
	s, e := OpenStore(dir)
	if e != nil {
		t.Fatal(e)
	}
	value := json.RawMessage(`"synthetic-provider-credential"`)
	record, e := s.Change("flight-tracker", "API_KEY", value, 0, false)
	if e != nil || !record.Found || record.Revision != 1 {
		t.Fatal(record, e)
	}
	if _, e = s.Change("flight-tracker", "API_KEY", value, 0, false); e != ErrConflict {
		t.Fatal(e)
	}
	if _, e = OpenStore(dir); e == nil {
		t.Fatal("second writer accepted")
	}
	sealed, _ := os.ReadFile(filepath.Join(dir, "store.enc"))
	if bytes.Contains(sealed, []byte("synthetic-provider-credential")) {
		t.Fatal("plaintext persisted")
	}
	s.Close()
	s, e = OpenStore(dir)
	if e != nil {
		t.Fatal(e)
	}
	if string(s.Get("flight-tracker", "API_KEY").Value) != string(value) {
		t.Fatal("restart lost data")
	}
	deleted, e := s.Change("flight-tracker", "API_KEY", nil, record.Revision, true)
	if e != nil || deleted.Found || deleted.Revision <= record.Revision || s.Get("flight-tracker", "API_KEY").Revision == 0 {
		t.Fatal(deleted, e)
	}
	if len(s.Keys("flight-tracker")) != 0 {
		t.Fatal("tombstone listed")
	}
	s.Close()
	original, _ := os.ReadFile(filepath.Join(dir, "store.enc"))
	bad := append([]byte(nil), original...)
	bad[len(bad)-1] ^= 1
	os.WriteFile(filepath.Join(dir, "store.enc"), bad, 0600)
	if _, e = OpenStore(dir); e == nil {
		t.Fatal("tampered state accepted")
	}
	after, _ := os.ReadFile(filepath.Join(dir, "store.enc"))
	if !bytes.Equal(after, bad) {
		t.Fatal("corrupt state was rewritten")
	}
	os.WriteFile(filepath.Join(dir, "store.enc"), original, 0600)
	os.Remove(filepath.Join(dir, "master.key"))
	if _, e = OpenStore(dir); e == nil {
		t.Fatal("missing key replaced")
	}
}
func TestFileAndCapacityBoundaries(t *testing.T) {
	for _, kind := range []string{"directory-mode", "key-mode", "state-symlink", "key-hardlink", "missing-state"} {
		t.Run(kind, func(t *testing.T) {
			dir := t.TempDir()
			os.Chmod(dir, 0700)
			s, e := OpenStore(dir)
			if e != nil {
				t.Fatal(e)
			}
			s.Close()
			switch kind {
			case "directory-mode":
				os.Chmod(dir, 0755)
			case "key-mode":
				os.Chmod(filepath.Join(dir, "master.key"), 0644)
			case "state-symlink":
				os.Remove(filepath.Join(dir, "store.enc"))
				os.Symlink("master.key", filepath.Join(dir, "store.enc"))
			case "key-hardlink":
				os.Link(filepath.Join(dir, "master.key"), filepath.Join(dir, "copy"))
			case "missing-state":
				os.Remove(filepath.Join(dir, "store.enc"))
			}
			if _, e = OpenStore(dir); e == nil {
				t.Fatal("unsafe state accepted")
			}
		})
	}
	s, _ := fixture(t)
	if _, e := s.Change("svc", "key", json.RawMessage(`1`), 0, false); e != nil {
		t.Fatal(e)
	}
	if _, e := s.Change("svc", "big", json.RawMessage(`"`+strings.Repeat("x", MaxValue)+`"`), 0, false); e == nil {
		t.Fatal("oversize accepted")
	}
}
func TestAuthenticatedNamespaceAndRevocation(t *testing.T) {
	store, seed := fixture(t)
	server, _ := NewServer(store, seed, []string{"flight-tracker", "weather-briefing"})
	base, _ := endpoint(t, server)
	client, _ := NewAuthenticatedClient("flight-tracker", DeriveKey(seed, "flight-tracker"), base, "")
	if who, e := client.CheckIn(context.Background()); e != nil || who != "flight-tracker" {
		t.Fatal(who, e)
	}
	record, e := client.Put(context.Background(), "TOKEN", "synthetic", 0)
	if e != nil {
		t.Fatal(e)
	}
	got, e := client.Get(context.Background(), "TOKEN")
	if e != nil || string(got.Value) != `"synthetic"` {
		t.Fatal(got, e)
	}
	if _, e = client.Do(context.Background(), Request{Operation: "get", Namespace: "weather-briefing", Key: "TOKEN"}); e != ErrAuthentication {
		t.Fatal("cross namespace", e)
	}
	if _, e = client.Delete(context.Background(), "TOKEN", record.Revision); e != nil {
		t.Fatal(e)
	}
	got, e = client.Get(context.Background(), "TOKEN")
	if e != nil || got.Found || got.Revision == 0 {
		t.Fatal("revocation", got, e)
	}
	admin, _ := NewAuthenticatedClient("credential-admin", DeriveKey(seed, "credential-admin"), base, "")
	zero := uint64(0)
	if _, e = admin.Do(context.Background(), Request{Operation: "put", Namespace: "weather-briefing", Key: "TOKEN", Value: json.RawMessage(`"other"`), ExpectedRevision: &zero}); e != nil {
		t.Fatal(e)
	}
	wrong, _ := NewAuthenticatedClient("flight-tracker", DeriveKey(seed, "wrong"), base, "")
	if _, e = wrong.Get(context.Background(), "TOKEN"); e != ErrAuthentication {
		t.Fatal("bad identity", e)
	}
	if _, e = NewClient(base, ""); e == nil {
		t.Fatal("unprovisioned identity accepted")
	}
}
func TestReplayClockOriginAndWireSecrecy(t *testing.T) {
	store, seed := fixture(t)
	server, _ := NewServer(store, seed, []string{"svc"})
	base, _ := endpoint(t, server)
	key := DeriveKey(seed, "svc")
	zero := uint64(0)
	req := signed(t, base, key, "svc", Request{Operation: "put", Key: "TOKEN", Value: json.RawMessage(`"private-fixture-value"`), ExpectedRevision: &zero}, time.Now().Unix())
	body, _ := io.ReadAll(req.Body)
	if bytes.Contains(body, []byte("private-fixture-value")) {
		t.Fatal("wire plaintext")
	}
	req.Body = io.NopCloser(bytes.NewReader(body))
	clone := req.Clone(context.Background())
	clone.Body = io.NopCloser(bytes.NewReader(body))
	if got := sendStatus(t, req); got != 200 {
		t.Fatal(got)
	}
	if got := sendStatus(t, clone); got != 401 {
		t.Fatal("replay", got)
	}
	for _, offset := range []int64{-31, 31} {
		r := signed(t, base, key, "svc", Request{Operation: "check-in"}, time.Now().Unix()+offset)
		if got := sendStatus(t, r); got != 401 {
			t.Fatal("clock", got)
		}
	}
	for name, value := range map[string]string{"Origin": "https://untrusted.invalid", "Forwarded": "for=127.0.0.1", "X-Forwarded-For": "127.0.0.1"} {
		r := signed(t, base, key, "svc", Request{Operation: "check-in"}, time.Now().Unix())
		r.Header.Set(name, value)
		if got := sendStatus(t, r); got != 403 {
			t.Fatal(name, got)
		}
	}
	r := signed(t, base, key, "svc", Request{Operation: "check-in"}, time.Now().Unix())
	r.Host = "untrusted.invalid"
	if got := sendStatus(t, r); got != 403 {
		t.Fatal("host", got)
	}
	r = signed(t, base, key, "svc", Request{Operation: "check-in"}, time.Now().Unix())
	r.RemoteAddr = "203.0.113.1:5000"
	rec := httptest.NewRecorder()
	server.ServeHTTP(rec, r)
	if rec.Code != 403 {
		t.Fatal("remote peer", rec.Code)
	}
	r = signed(t, base, key, "svc", Request{Operation: "check-in"}, time.Now().Unix())
	r.Header.Set("X-Aviation-Signature", strings.Repeat("0", 64))
	if got := sendStatus(t, r); got != 401 {
		t.Fatal("signature", got)
	}
}
func TestResponseAuthenticationAndNoRedirectOrProxy(t *testing.T) {
	var destinationCalls atomic.Int32
	destination := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { destinationCalls.Add(1) }))
	defer destination.Close()
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, destination.URL, 302) }))
	defer fake.Close()
	t.Setenv("HTTP_PROXY", destination.URL)
	t.Setenv("http_proxy", destination.URL)
	key := make([]byte, 32)
	rand.Read(key)
	client, _ := NewAuthenticatedClient("svc", key, fake.URL, "")
	if record, e := client.Get(context.Background(), "TOKEN"); e != ErrAuthentication || record.Found {
		t.Fatal("unauthenticated response", record, e)
	}
	if destinationCalls.Load() != 0 {
		t.Fatal("redirect or proxy followed")
	}
	for _, address := range []string{"0.0.0.0:18778", ":18778", "localhost:18778", "192.0.2.1:18778", "[::]:18778"} {
		if LoopbackAddress(address) == nil {
			t.Fatal("unsafe bind", address)
		}
	}
	for _, address := range []string{"http://example.invalid:18778", "http://127.0.0.1:18778/path", "http://user@127.0.0.1:18778", "http://127.0.0.1:18778?query=x"} {
		if _, e := NewAuthenticatedClient("svc", key, address, ""); e == nil {
			t.Fatal("unsafe destination", address)
		}
	}
}
func TestConcurrentCASAndUnixSocket(t *testing.T) {
	store, seed := fixture(t)
	server, _ := NewServer(store, seed, []string{"svc"})
	base, _ := endpoint(t, server)
	client, _ := NewAuthenticatedClient("svc", DeriveKey(seed, "svc"), base, "")
	var wg sync.WaitGroup
	var wins atomic.Int32
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, e := client.Put(context.Background(), "race", "one", 0); e == nil {
				wins.Add(1)
			} else if e != ErrConflict {
				t.Error(e)
			}
		}()
	}
	wg.Wait()
	if wins.Load() != 1 {
		t.Fatal("CAS winners", wins.Load())
	}
	dir := t.TempDir()
	os.Chmod(dir, 0750)
	path := filepath.Join(dir, "store.sock")
	ln, e := server.ListenUnix(path)
	if e != nil {
		t.Fatal(e)
	}
	srv := server.HTTPServer()
	go srv.Serve(ln)
	defer srv.Close()
	socketClient, _ := NewAuthenticatedClient("svc", DeriveKey(seed, "svc"), "", path)
	if _, e = socketClient.CheckIn(context.Background()); e != nil {
		t.Fatal("socket", e)
	}
	if _, e = server.ListenUnix(path); e == nil {
		t.Fatal("live socket replaced")
	}
	stale := filepath.Join(dir, "stale.sock")
	old, e := net.ListenUnix("unix", &net.UnixAddr{Name: stale, Net: "unix"})
	if e != nil {
		t.Fatal(e)
	}
	old.SetUnlinkOnClose(false)
	old.Close()
	newListener, e := server.ListenUnix(stale)
	if e != nil {
		t.Fatal(e)
	}
	newListener.Close()
	os.WriteFile(filepath.Join(dir, "regular"), []byte("preserve"), 0600)
	if _, e = server.ListenUnix(filepath.Join(dir, "regular")); e == nil {
		t.Fatal("regular file replaced")
	}
}

func TestResponseSubstitutionAndEncryptedBodyTamper(t *testing.T) {
	store, seed := fixture(t)
	server, _ := NewServer(store, seed, []string{"svc"})
	base, _ := endpoint(t, server)
	key := DeriveKey(seed, "svc")
	request := signed(t, base, key, "svc", Request{Operation: "check-in"}, time.Now().Unix())
	originalBody, _ := io.ReadAll(request.Body)
	request.Body = io.NopCloser(bytes.NewReader(originalBody))
	response, e := http.DefaultClient.Do(request)
	if e != nil {
		t.Fatal(e)
	}
	data, _ := io.ReadAll(response.Body)
	response.Body.Close()
	signature := response.Header.Get("X-Aviation-Signature")
	// Captured authentic data cannot be replayed as the response to a new nonce.
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("X-Aviation-Signature", signature)
		w.Write(data)
	}))
	defer fake.Close()
	client, _ := NewAuthenticatedClient("svc", key, fake.URL, "")
	if _, e = client.CheckIn(context.Background()); e != ErrAuthentication {
		t.Fatal("rebound response accepted", e)
	}
	// A signed but incorrectly sealed envelope is rejected before JSON decoding.
	bad := signed(t, base, key, "svc", Request{Operation: "check-in"}, time.Now().Unix())
	body, _ := io.ReadAll(bad.Body)
	body[len(body)-1] ^= 1
	bad.Body = io.NopCloser(bytes.NewReader(body))
	bad.Header.Set("X-Aviation-Signature", requestMAC(key, "svc", bad.Header.Get("X-Aviation-Time"), bad.Header.Get("X-Aviation-Nonce"), body))
	if got := sendStatus(t, bad); got != 400 {
		t.Fatal("tampered AEAD accepted", got)
	}
}
func TestReplayCacheBoundAndRequestLimits(t *testing.T) {
	store, seed := fixture(t)
	server, _ := NewServer(store, seed, []string{"svc"})
	base, _ := endpoint(t, server)
	key := DeriveKey(seed, "svc")
	server.mu.Lock()
	for i := 0; i < 8192; i++ {
		server.nonces[strconv.Itoa(i)] = time.Now().Add(time.Minute)
	}
	server.mu.Unlock()
	request := signed(t, base, key, "svc", Request{Operation: "check-in"}, time.Now().Unix())
	if got := sendStatus(t, request); got != 503 {
		t.Fatal("nonce bound", got)
	}
	server.mu.Lock()
	clear(server.nonces)
	server.mu.Unlock()
	request = signed(t, base, key, "svc", Request{Operation: "check-in"}, time.Now().Unix())
	request.Body = io.NopCloser(strings.NewReader(strings.Repeat("x", MaxRequest+1)))
	request.ContentLength = MaxRequest + 1
	if got := sendStatus(t, request); got != 413 {
		t.Fatal("body limit", got)
	}
	request = signed(t, base, key, "svc", Request{Operation: "get", Key: "../escape"}, time.Now().Unix())
	if got := sendStatus(t, request); got != 400 {
		t.Fatal("key admission", got)
	}
}

func TestInstanceCheckInFencesReplayAcrossRestart(t *testing.T) {
	store, seed := fixture(t)
	first, _ := NewServer(store, seed, []string{"svc"})
	base, srv := endpoint(t, first)
	key := DeriveKey(seed, "svc")
	zero := uint64(0)
	captured := signed(t, base, key, "svc", Request{Operation: "put", Key: "not-committed", Value: json.RawMessage(`"value"`), ExpectedRevision: &zero}, time.Now().Unix())
	srv.Close()
	second, _ := NewServer(store, seed, []string{"svc"})
	secondBase, _ := endpoint(t, second)
	destination, _ := http.NewRequest("POST", secondBase+"/v1/kv", captured.Body)
	destination.Header = captured.Header
	if status := sendStatus(t, destination); status != 503 {
		t.Fatal("old-instance request accepted", status)
	}
	if store.Get("svc", "not-committed").Found {
		t.Fatal("stale write committed")
	}
	client, _ := NewAuthenticatedClient("svc", key, secondBase, "")
	if _, e := client.Put(context.Background(), "fresh", "new", 0); e != nil {
		t.Fatal(e)
	}
}
