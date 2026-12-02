// Package credentials implements the same-machine Aviation credential protocol.
package credentials

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"strings"
)

const MaxRequest = 65536
const MaxValue = 16384
const MaxAliasKeys = 17
const MaxResponse = 131072
const DefaultAddress = "127.0.0.1:18778"

var identifier = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$`)
var ErrUnavailable = errors.New("credential service unavailable")
var ErrAuthentication = errors.New("credential authentication failed")
var ErrConflict = errors.New("credential revision conflict")
var ErrInvalidRequest = errors.New("invalid credential request")

type Request struct {
	Instance         string          `json:"instance,omitempty"`
	Operation        string          `json:"operation"`
	Namespace        string          `json:"namespace,omitempty"`
	Key              string          `json:"key,omitempty"`
	Keys             []string        `json:"keys,omitempty"`
	Value            json.RawMessage `json:"value,omitempty"`
	ExpectedRevision *uint64         `json:"expectedRevision,omitempty"`
}
type Record struct {
	Key      string          `json:"key,omitempty"`
	Found    bool            `json:"found"`
	Value    json.RawMessage `json:"value,omitempty"`
	Revision uint64          `json:"revision"`
}
type Metadata struct {
	Key      string `json:"key"`
	Found    bool   `json:"found"`
	Revision uint64 `json:"revision"`
}
type Reply struct {
	Instance string `json:"instance,omitempty"`
	Service  string `json:"service,omitempty"`
	Record
	Keys    []string    `json:"keys,omitempty"`
	Entries *[]Metadata `json:"entries,omitempty"`
	Error   string      `json:"error,omitempty"`
}

func DeriveKey(seed []byte, service string) []byte {
	return mac(seed, "aviation-credentials/identity/v1\n"+service)
}
func mac(key []byte, text string) []byte {
	h := hmac.New(sha256.New, key)
	h.Write([]byte(text))
	return h.Sum(nil)
}
func digest(body []byte) string { h := sha256.Sum256(body); return hex.EncodeToString(h[:]) }
func requestMAC(key []byte, service, timestamp, nonce string, body []byte) string {
	return hex.EncodeToString(mac(key, strings.Join([]string{"aviation-credentials/request/v1", "POST", "/v1/kv", service, timestamp, nonce, digest(body)}, "\n")))
}
func responseMAC(key []byte, nonce string, status int, body []byte) string {
	return hex.EncodeToString(mac(key, strings.Join([]string{"aviation-credentials/response/v1", nonce, strconv.Itoa(status), digest(body)}, "\n")))
}
func equalMAC(actual, expected string) bool {
	a, e := hex.DecodeString(actual)
	b, f := hex.DecodeString(expected)
	return e == nil && f == nil && len(a) == sha256.Size && hmac.Equal(a, b)
}

func wireAEAD(key []byte) (cipher.AEAD, error) {
	k := mac(key, "aviation-credentials/transport/v1")
	defer clear(k)
	block, e := aes.NewCipher(k)
	if e != nil {
		return nil, e
	}
	return cipher.NewGCM(block)
}
func sealWire(key, plain []byte, context ...string) ([]byte, error) {
	a, e := wireAEAD(key)
	if e != nil {
		return nil, e
	}
	nonce := make([]byte, a.NonceSize())
	if _, e = rand.Read(nonce); e != nil {
		return nil, e
	}
	return a.Seal(nonce, nonce, plain, []byte(strings.Join(context, "\n"))), nil
}
func openWire(key, sealed []byte, context ...string) ([]byte, error) {
	a, e := wireAEAD(key)
	if e != nil || len(sealed) < a.NonceSize()+a.Overhead() {
		return nil, ErrAuthentication
	}
	return a.Open(nil, sealed[:a.NonceSize()], sealed[a.NonceSize():], []byte(strings.Join(context, "\n")))
}
