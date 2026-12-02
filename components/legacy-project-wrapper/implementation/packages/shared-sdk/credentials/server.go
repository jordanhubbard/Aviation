package credentials

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

type Server struct {
	instance string
	store    *Store
	seed     []byte
	allowed  map[string]bool
	mu       sync.Mutex
	nonces   map[string]time.Time
	now      func() time.Time
	slots    chan struct{}
}

func NewServer(store *Store, seed []byte, services []string) (*Server, error) {
	if len(seed) != 32 || store == nil {
		return nil, errors.New("credential identity is not provisioned")
	}
	s := &Server{store: store, seed: append([]byte(nil), seed...), allowed: map[string]bool{"credential-admin": true}, nonces: map[string]time.Time{}, now: time.Now, slots: make(chan struct{}, 16)}
	random := make([]byte, 16)
	if _, err := rand.Read(random); err != nil {
		return nil, ErrUnavailable
	}
	s.instance = hex.EncodeToString(random)
	for _, service := range services {
		if !identifier.MatchString(service) || service == "credential-store" {
			return nil, errors.New("invalid credential service identity")
		}
		s.allowed[service] = true
	}
	return s, nil
}
func LoopbackAddress(address string) error {
	host, port, err := net.SplitHostPort(address)
	ip := net.ParseIP(host)
	p, e := strconv.Atoi(port)
	if err != nil || e != nil || ip == nil || !ip.IsLoopback() || p < 0 || p > 65535 {
		return errors.New("credential listener must use a literal loopback address")
	}
	return nil
}

type unixConnection struct{}

func (s *Server) HTTPServer() *http.Server {
	return &http.Server{Handler: s, ReadHeaderTimeout: 2 * time.Second, ReadTimeout: 3 * time.Second, WriteTimeout: 3 * time.Second, IdleTimeout: 10 * time.Second, MaxHeaderBytes: 8192, ConnContext: func(ctx context.Context, c net.Conn) context.Context {
		if c.LocalAddr().Network() == "unix" {
			return context.WithValue(ctx, unixConnection{}, true)
		}
		return ctx
	}}
}
func (s *Server) ListenTCP(address string) (net.Listener, error) {
	if err := LoopbackAddress(address); err != nil {
		return nil, err
	}
	return net.Listen("tcp", address)
}
func (s *Server) ListenUnix(path string) (net.Listener, error) {
	if !filepath.IsAbs(path) {
		return nil, errors.New("invalid credential socket")
	}
	for ancestor := filepath.Dir(path); ; ancestor = filepath.Dir(ancestor) {
		info, e := os.Lstat(ancestor)
		if e != nil || info.Mode()&os.ModeSymlink != 0 || !safeAncestor(info) {
			return nil, errors.New("unsafe credential socket ancestor")
		}
		if ancestor == filepath.Dir(ancestor) {
			break
		}
	}
	parent, err := os.Lstat(filepath.Dir(path))
	if err != nil || !socketDirectory(parent) {
		return nil, errors.New("unsafe credential socket directory")
	}
	// Only the owner may remove a stale socket, after an explicit refused connection.
	if info, e := os.Lstat(path); e == nil {
		if !ownedSocket(info) {
			return nil, errors.New("unsafe credential socket")
		}
		connection, e := net.DialTimeout("unix", path, 200*time.Millisecond)
		if e == nil {
			connection.Close()
			return nil, errors.New("credential socket is active")
		}
		if !errors.Is(e, syscall.ECONNREFUSED) {
			return nil, errors.New("credential socket is inaccessible")
		}
		if e = os.Remove(path); e != nil {
			return nil, e
		}
	} else if !os.IsNotExist(e) {
		return nil, e
	}
	listener, err := net.Listen("unix", path)
	if err != nil {
		return nil, err
	}
	if err = os.Chmod(path, 0660); err != nil {
		listener.Close()
		return nil, err
	}
	return listener, nil
}
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, unix := r.Context().Value(unixConnection{}).(bool)
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	ip := net.ParseIP(host)
	httpHost := r.Host
	if h, _, e := net.SplitHostPort(httpHost); e == nil {
		httpHost = h
	}
	validHost := httpHost == "localhost" || (net.ParseIP(strings.Trim(httpHost, "[]")) != nil && net.ParseIP(strings.Trim(httpHost, "[]")).IsLoopback())
	if (!unix && (err != nil || ip == nil || !ip.IsLoopback())) || !validHost || r.Header.Get("Origin") != "" || r.Header.Get("Forwarded") != "" || r.Header.Get("X-Forwarded-For") != "" {
		s.send(w, 403, Reply{Error: "forbidden"}, nil, "")
		return
	}
	if r.URL.Path == "/health" && r.URL.RawQuery == "" && r.Method == "GET" {
		s.send(w, 200, Reply{Service: "credential-store"}, nil, "")
		return
	}
	if r.URL.Path != "/v1/kv" || r.URL.RawPath != "" || r.URL.RawQuery != "" || r.Method != "POST" {
		s.send(w, 404, Reply{Error: "not_found"}, nil, "")
		return
	}
	if r.Header.Get("Content-Type") != "application/octet-stream" || r.Header.Get("Content-Encoding") != "" {
		s.send(w, 400, Reply{Error: "invalid_request"}, nil, "")
		return
	}
	select {
	case s.slots <- struct{}{}:
		defer func() { <-s.slots }()
	default:
		s.send(w, 503, Reply{Error: "busy"}, nil, "")
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxRequest))
	if err != nil {
		s.send(w, 413, Reply{Error: "request_too_large"}, nil, "")
		return
	}
	service := r.Header.Get("X-Aviation-Service")
	timestamp := r.Header.Get("X-Aviation-Time")
	nonce := r.Header.Get("X-Aviation-Nonce")
	epoch, e := strconv.ParseInt(timestamp, 10, 64)
	nonceBytes, nerr := hex.DecodeString(nonce)
	now := s.now()
	if !s.allowed[service] || e != nil || strconv.FormatInt(epoch, 10) != timestamp || epoch < now.Unix()-30 || epoch > now.Unix()+30 || nerr != nil || len(nonceBytes) != 16 || hex.EncodeToString(nonceBytes) != nonce {
		s.send(w, 401, Reply{Error: "unauthorized"}, nil, "")
		return
	}
	key := DeriveKey(s.seed, service)
	if !equalMAC(r.Header.Get("X-Aviation-Signature"), requestMAC(key, service, timestamp, nonce, body)) {
		s.send(w, 401, Reply{Error: "unauthorized"}, nil, "")
		return
	}
	s.mu.Lock()
	for k, expiry := range s.nonces {
		if !expiry.After(now) {
			delete(s.nonces, k)
		}
	}
	replayKey := service + ":" + nonce
	if _, exists := s.nonces[replayKey]; exists {
		s.mu.Unlock()
		s.send(w, 401, Reply{Error: "replay"}, key, nonce)
		return
	}
	serviceNonces := 0
	for seen := range s.nonces {
		if strings.HasPrefix(seen, service+":") {
			serviceNonces++
		}
	}
	if serviceNonces >= 512 || len(s.nonces) >= 8192 {
		s.mu.Unlock()
		s.send(w, 503, Reply{Error: "busy"}, key, nonce)
		return
	}
	s.nonces[replayKey] = now.Add(61 * time.Second)
	s.mu.Unlock()
	plain, decryptErr := openWire(key, body, "request", service, timestamp, nonce)
	if decryptErr != nil {
		s.send(w, 400, Reply{Error: "invalid_request"}, key, nonce)
		return
	}
	defer clear(plain)
	var request Request
	decoder := json.NewDecoder(bytes.NewReader(plain))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&request) != nil || decoder.Decode(new(any)) != io.EOF {
		s.send(w, 400, Reply{Error: "invalid_request"}, key, nonce)
		return
	}
	namespace := service
	if request.Namespace != "" {
		namespace = request.Namespace
	}
	if !identifier.MatchString(namespace) || (namespace != service && service != "credential-admin") {
		s.send(w, 403, Reply{Error: "forbidden"}, key, nonce)
		return
	}
	if len(request.Keys) > 0 && request.Operation != "resolve" {
		s.send(w, 400, Reply{Error: "invalid_request"}, key, nonce)
		return
	}
	if request.Operation == "check-in" && request.Key == "" && len(request.Value) == 0 && request.ExpectedRevision == nil {
		s.send(w, 200, Reply{Service: service, Instance: s.instance}, key, nonce)
		return
	}
	if request.Instance != s.instance {
		s.send(w, 503, Reply{Error: "stale_instance"}, key, nonce)
		return
	}
	if request.Operation == "resolve" {
		if request.Key != "" || len(request.Value) != 0 || request.ExpectedRevision != nil || len(request.Keys) < 1 || len(request.Keys) > MaxAliasKeys {
			s.send(w, 400, Reply{Error: "invalid_request"}, key, nonce)
			return
		}
		for _, alias := range request.Keys {
			if !identifier.MatchString(alias) {
				s.send(w, 400, Reply{Error: "invalid_request"}, key, nonce)
				return
			}
		}
		s.send(w, 200, Reply{Record: s.store.Resolve(namespace, request.Keys)}, key, nonce)
		return
	}
	if request.Operation == "entries" && request.Key == "" && len(request.Value) == 0 && request.ExpectedRevision == nil {
		entries := s.store.Entries(namespace)
		s.send(w, 200, Reply{Entries: &entries}, key, nonce)
		return
	}
	if request.Operation == "keys" && request.Key == "" && len(request.Value) == 0 && request.ExpectedRevision == nil {
		s.send(w, 200, Reply{Keys: s.store.Keys(namespace)}, key, nonce)
		return
	}
	if !identifier.MatchString(request.Key) {
		s.send(w, 400, Reply{Error: "invalid_request"}, key, nonce)
		return
	}
	if request.Operation == "get" && len(request.Value) == 0 && request.ExpectedRevision == nil {
		s.send(w, 200, Reply{Record: s.store.Get(namespace, request.Key)}, key, nonce)
		return
	}
	if (request.Operation != "put" && request.Operation != "delete") || request.ExpectedRevision == nil || (request.Operation == "delete" && len(request.Value) != 0) || (request.Operation == "put" && len(request.Value) == 0) {
		s.send(w, 400, Reply{Error: "invalid_request"}, key, nonce)
		return
	}
	if request.Operation == "put" && !validValue(request.Value) {
		s.send(w, 400, Reply{Error: "invalid_request"}, key, nonce)
		return
	}
	record, changeErr := s.store.Change(namespace, request.Key, request.Value, *request.ExpectedRevision, request.Operation == "delete")
	switch {
	case errors.Is(changeErr, ErrConflict):
		s.send(w, 409, Reply{Error: "revision_conflict"}, key, nonce)
	case changeErr != nil:
		s.send(w, 503, Reply{Error: "state_unavailable"}, key, nonce)
	default:
		s.send(w, 200, Reply{Record: record}, key, nonce)
	}
}
func (s *Server) send(w http.ResponseWriter, status int, reply Reply, key []byte, nonce string) {
	body, err := json.Marshal(reply)
	if err != nil || len(body) > MaxResponse {
		status = 503
		body = []byte(`{"error":"response_unavailable"}`)
	}
	if len(key) > 0 {
		sealed, e := sealWire(key, body, "response", nonce, strconv.Itoa(status))
		if e != nil {
			w.WriteHeader(503)
			return
		}
		clear(body)
		body = sealed
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("X-Aviation-Signature", responseMAC(key, nonce, status, body))
	}
	w.WriteHeader(status)
	w.Write(body)
}
