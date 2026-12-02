package credentials

import (
	"aviation/internal/credentialidentity"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"path/filepath"
	"strconv"
	"sync"
	"time"
)

type Client struct {
	handshake sync.Mutex
	instance  string
	service   string
	key       []byte
	url       string
	http      *http.Client
}

// NewClient uses only the operator-compiled identity. Endpoint is non-secret.
func NewClient(endpoint, socket string) (*Client, error) {
	key, err := hex.DecodeString(credentialidentity.KeyHex)
	if err != nil || len(key) != 32 || !identifier.MatchString(credentialidentity.Service) || credentialidentity.Service == "credential-store" {
		return nil, errors.New("credential identity is not provisioned")
	}
	return NewAuthenticatedClient(credentialidentity.Service, key, endpoint, socket)
}

// NewAuthenticatedClient supports native SDK integrations and isolated protocol tests.
// Production interpreted callers use NewClient through the compiled helper.
func NewAuthenticatedClient(service string, key []byte, endpoint, socket string) (*Client, error) {
	if !identifier.MatchString(service) || len(key) != 32 {
		return nil, ErrAuthentication
	}
	if endpoint == "" {
		endpoint = "http://" + DefaultAddress
	}
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme != "http" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path != "" || LoopbackAddress(u.Host) != nil {
		return nil, errors.New("credential endpoint must be literal loopback")
	}
	transport := &http.Transport{Proxy: nil, DisableCompression: true, MaxResponseHeaderBytes: 8192, ResponseHeaderTimeout: 3 * time.Second}
	if socket != "" {
		if !filepath.IsAbs(socket) {
			return nil, errors.New("credential socket must be absolute")
		}
		transport.DialContext = func(ctx context.Context, network, address string) (net.Conn, error) {
			return (&net.Dialer{Timeout: 3 * time.Second}).DialContext(ctx, "unix", socket)
		}
	}
	return &Client{service: service, key: append([]byte(nil), key...), url: endpoint + "/v1/kv", http: &http.Client{Transport: transport, Timeout: 3 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}
func (c *Client) Do(ctx context.Context, request Request) (Reply, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	c.handshake.Lock()
	if request.Operation == "check-in" || c.instance == "" {
		hello, err := c.exchange(ctx, Request{Operation: "check-in"})
		raw, e := hex.DecodeString(hello.Instance)
		if err != nil {
			c.handshake.Unlock()
			return Reply{}, err
		}
		if hello.Service != c.service || e != nil || len(raw) != 16 || hex.EncodeToString(raw) != hello.Instance {
			c.handshake.Unlock()
			return Reply{}, ErrAuthentication
		}
		c.instance = hello.Instance
		if request.Operation == "check-in" {
			c.handshake.Unlock()
			return hello, nil
		}
	}
	request.Instance = c.instance
	c.handshake.Unlock()
	return c.exchange(ctx, request)
}
func (c *Client) exchange(ctx context.Context, request Request) (Reply, error) {
	body, err := json.Marshal(request)
	if err != nil || len(body) > MaxRequest {
		return Reply{}, errors.New("invalid credential request")
	}
	var random [16]byte
	if _, err = rand.Read(random[:]); err != nil {
		return Reply{}, ErrUnavailable
	}
	nonce := hex.EncodeToString(random[:])
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	body, err = sealWire(c.key, body, "request", c.service, timestamp, nonce)
	if err != nil || len(body) > MaxRequest {
		return Reply{}, ErrUnavailable
	}
	req, err := http.NewRequestWithContext(ctx, "POST", c.url, bytes.NewReader(body))
	if err != nil {
		return Reply{}, ErrUnavailable
	}
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("X-Aviation-Service", c.service)
	req.Header.Set("X-Aviation-Time", timestamp)
	req.Header.Set("X-Aviation-Nonce", nonce)
	req.Header.Set("X-Aviation-Signature", requestMAC(c.key, c.service, timestamp, nonce, body))
	response, err := c.http.Do(req)
	if err != nil {
		return Reply{}, ErrUnavailable
	}
	defer response.Body.Close()
	data, err := io.ReadAll(io.LimitReader(response.Body, MaxResponse+1))
	if err != nil || len(data) > MaxResponse {
		return Reply{}, ErrUnavailable
	}
	if !equalMAC(response.Header.Get("X-Aviation-Signature"), responseMAC(c.key, nonce, response.StatusCode, data)) {
		return Reply{}, ErrAuthentication
	}
	if response.Header.Get("Content-Type") != "application/octet-stream" {
		return Reply{}, ErrUnavailable
	}
	plain, decryptErr := openWire(c.key, data, "response", nonce, strconv.Itoa(response.StatusCode))
	if decryptErr != nil {
		return Reply{}, ErrAuthentication
	}
	defer clear(plain)
	var reply Reply
	decoder := json.NewDecoder(bytes.NewReader(plain))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&reply) != nil || decoder.Decode(new(any)) != io.EOF {
		return Reply{}, ErrUnavailable
	}
	if response.StatusCode == 409 {
		return Reply{}, ErrConflict
	}
	if response.StatusCode == 401 || response.StatusCode == 403 {
		return Reply{}, ErrAuthentication
	}
	if response.StatusCode != 200 || reply.Error != "" {
		return Reply{}, ErrUnavailable
	}
	return reply, nil
}
func (c *Client) Get(ctx context.Context, key string) (Record, error) {
	r, e := c.Do(ctx, Request{Operation: "get", Key: key})
	return r.Record, e
}
func (c *Client) Resolve(ctx context.Context, keys []string) (Record, error) {
	if len(keys) < 1 || len(keys) > MaxAliasKeys {
		return Record{}, ErrInvalidRequest
	}
	for _, key := range keys {
		if !identifier.MatchString(key) {
			return Record{}, ErrInvalidRequest
		}
	}
	r, e := c.Do(ctx, Request{Operation: "resolve", Keys: keys})
	return r.Record, e
}
func (c *Client) Entries(ctx context.Context) ([]Metadata, error) {
	r, err := c.Do(ctx, Request{Operation: "entries"})
	if err != nil {
		return nil, err
	}
	if r.Entries == nil {
		return nil, ErrUnavailable
	}
	return *r.Entries, nil
}
func (c *Client) Put(ctx context.Context, key string, value any, revision uint64) (Record, error) {
	data, e := json.Marshal(value)
	if e != nil {
		return Record{}, e
	}
	r, e := c.Do(ctx, Request{Operation: "put", Key: key, Value: data, ExpectedRevision: &revision})
	return r.Record, e
}
func (c *Client) Delete(ctx context.Context, key string, revision uint64) (Record, error) {
	r, e := c.Do(ctx, Request{Operation: "delete", Key: key, ExpectedRevision: &revision})
	return r.Record, e
}
func (c *Client) CheckIn(ctx context.Context) (string, error) {
	r, e := c.Do(ctx, Request{Operation: "check-in"})
	if e == nil && r.Service != c.service {
		return "", ErrAuthentication
	}
	return r.Service, e
}
