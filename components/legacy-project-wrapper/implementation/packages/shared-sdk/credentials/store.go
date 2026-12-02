package credentials

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"sync"
)

const maxState = 8 * 1024 * 1024

var ErrState = errors.New("credential state is invalid or inaccessible")

type storedRecord struct {
	Value    json.RawMessage `json:"value,omitempty"`
	Revision uint64          `json:"revision"`
	Deleted  bool            `json:"deleted,omitempty"`
}
type snapshot struct {
	Schema     string                             `json:"schema"`
	Revision   uint64                             `json:"revision"`
	Namespaces map[string]map[string]storedRecord `json:"namespaces"`
}
type Store struct {
	mu    sync.RWMutex
	dir   string
	aead  cipher.AEAD
	state snapshot
	lock  *os.File
}

func OpenStore(dir string) (*Store, error) {
	if !filepath.IsAbs(dir) {
		return nil, ErrState
	}
	clean := filepath.Clean(dir)
	// Reject symlink ancestors before opening private state.
	for p := clean; ; p = filepath.Dir(p) {
		info, err := os.Lstat(p)
		if err != nil || info.Mode()&os.ModeSymlink != 0 || !safeAncestor(info) {
			return nil, ErrState
		}
		if p == filepath.Dir(p) {
			break
		}
	}
	if !privateDirectory(clean) {
		return nil, ErrState
	}
	lock, err := privateFile(filepath.Join(clean, "store.lock"), os.O_CREATE|os.O_RDWR)
	if err != nil {
		return nil, ErrState
	}
	if lockFile(lock) != nil {
		lock.Close()
		return nil, errors.New("credential state is already locked")
	}
	ok := false
	defer func() {
		if !ok {
			lock.Close()
		}
	}()
	// A missing master key with existing ciphertext is a recovery error.
	statePath := filepath.Join(clean, "store.enc")
	_, stateErr := os.Lstat(statePath)
	keyPath := filepath.Join(clean, "master.key")
	newKey := false
	key, err := privateFile(keyPath, os.O_RDONLY)
	if os.IsNotExist(err) && os.IsNotExist(stateErr) {
		key, err = privateFile(keyPath, os.O_CREATE|os.O_EXCL|os.O_RDWR)
		if err == nil {
			newKey = true
			material := make([]byte, 32)
			_, err = rand.Read(material)
			if err == nil {
				_, err = key.Write(material)
			}
			clear(material)
			if err == nil {
				err = key.Sync()
			}
			if err != nil {
				key.Close()
				return nil, ErrState
			}
			_, err = key.Seek(0, 0)
		}
	}
	if err != nil {
		return nil, ErrState
	}
	material, err := io.ReadAll(io.LimitReader(key, 33))
	key.Close()
	if err != nil || len(material) != 32 {
		clear(material)
		return nil, ErrState
	}
	block, err := aes.NewCipher(material)
	clear(material)
	if err != nil {
		return nil, ErrState
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, ErrState
	}
	s := &Store{dir: clean, aead: aead, lock: lock, state: snapshot{Schema: "aviation/credential-state@1", Namespaces: map[string]map[string]storedRecord{}}}
	file, err := privateFile(statePath, os.O_RDONLY)
	if err == nil {
		sealed, e := io.ReadAll(io.LimitReader(file, maxState+1024))
		file.Close()
		if e != nil || len(sealed) > maxState+512 || len(sealed) < aead.NonceSize()+aead.Overhead() {
			return nil, ErrState
		}
		plain, e := aead.Open(nil, sealed[:aead.NonceSize()], sealed[aead.NonceSize():], []byte("aviation/credential-state@1"))
		if e != nil {
			return nil, ErrState
		}
		e = json.Unmarshal(plain, &s.state)
		clear(plain)
		if e != nil || s.state.Schema != "aviation/credential-state@1" || s.state.Namespaces == nil {
			return nil, ErrState
		}
		for namespace, records := range s.state.Namespaces {
			if !identifier.MatchString(namespace) || records == nil {
				return nil, ErrState
			}
			for key, record := range records {
				if !identifier.MatchString(key) || record.Revision == 0 || record.Revision > s.state.Revision || (!record.Deleted && (!validValue(record.Value))) || (record.Deleted && len(record.Value) > 0) {
					return nil, ErrState
				}
			}
		}
	} else if !os.IsNotExist(err) || !newKey {
		return nil, ErrState
	} else if s.persist(s.state) != nil {
		return nil, ErrState
	}
	ok = true
	return s, nil
}
func (s *Store) Close() error { return s.lock.Close() }
func (s *Store) Get(namespace, key string) Record {
	s.mu.RLock()
	defer s.mu.RUnlock()
	r := s.state.Namespaces[namespace][key]
	return Record{Found: r.Revision > 0 && !r.Deleted, Value: append(json.RawMessage(nil), r.Value...), Revision: r.Revision}
}

// Resolve selects the first managed alias, including a tombstone, in one snapshot.
func (s *Store) Resolve(namespace string, keys []string) Record {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, key := range keys {
		r := s.state.Namespaces[namespace][key]
		if r.Revision > 0 {
			return Record{Key: key, Found: !r.Deleted, Value: append(json.RawMessage(nil), r.Value...), Revision: r.Revision}
		}
	}
	return Record{}
}

// Entries exposes managed-key revisions, including tombstones, without values.
func (s *Store) Entries(namespace string) []Metadata {
	s.mu.RLock()
	defer s.mu.RUnlock()
	entries := []Metadata{}
	for key, record := range s.state.Namespaces[namespace] {
		entries = append(entries, Metadata{Key: key, Found: !record.Deleted, Revision: record.Revision})
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Key < entries[j].Key })
	return entries
}
func (s *Store) Keys(namespace string) []string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	keys := []string{}
	for k, r := range s.state.Namespaces[namespace] {
		if !r.Deleted {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	return keys
}
func (s *Store) Change(namespace, key string, value json.RawMessage, expected uint64, remove bool) (Record, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !identifier.MatchString(namespace) || !identifier.MatchString(key) || (!remove && (!validValue(value))) {
		return Record{}, errors.New("invalid credential value")
	}
	if s.state.Namespaces[namespace][key].Revision != expected {
		return Record{}, ErrConflict
	}
	if s.state.Revision >= 9007199254740991 {
		return Record{}, ErrState
	}
	next := snapshot{Schema: s.state.Schema, Revision: s.state.Revision + 1, Namespaces: make(map[string]map[string]storedRecord, len(s.state.Namespaces)+1)}
	count := 0
	for ns, records := range s.state.Namespaces {
		next.Namespaces[ns] = make(map[string]storedRecord, len(records))
		for k, r := range records {
			next.Namespaces[ns][k] = r
			count++
		}
	}
	if next.Namespaces[namespace] == nil {
		next.Namespaces[namespace] = map[string]storedRecord{}
	}
	if expected == 0 && (count >= 4096 || len(next.Namespaces[namespace]) >= 512) {
		return Record{}, errors.New("credential capacity exceeded")
	}
	record := storedRecord{Revision: next.Revision, Deleted: remove}
	if !remove {
		record.Value = append(json.RawMessage(nil), value...)
	}
	next.Namespaces[namespace][key] = record
	if err := s.persist(next); err != nil {
		return Record{}, err
	}
	return Record{Found: !remove, Value: append(json.RawMessage(nil), record.Value...), Revision: record.Revision}, nil
}

func (s *Store) persist(next snapshot) error {
	plain, err := json.Marshal(next)
	if err != nil || len(plain) > maxState {
		return errors.New("credential capacity exceeded")
	}
	defer clear(plain)
	nonce := make([]byte, s.aead.NonceSize())
	if _, err = rand.Read(nonce); err != nil {
		return ErrState
	}
	sealed := s.aead.Seal(nonce, nonce, plain, []byte("aviation/credential-state@1"))
	temp, err := os.CreateTemp(s.dir, ".store-")
	if err != nil {
		return ErrState
	}
	name := temp.Name()
	defer os.Remove(name)
	if err = temp.Chmod(0600); err == nil {
		_, err = temp.Write(sealed)
	}
	if err == nil {
		err = temp.Sync()
	}
	closeErr := temp.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		return ErrState
	}
	target := filepath.Join(s.dir, "store.enc")
	if info, e := os.Lstat(target); e == nil {
		if !info.Mode().IsRegular() || info.Mode().Perm() != 0600 {
			return ErrState
		}
		f, e := privateFile(target, os.O_RDONLY)
		if e != nil {
			return ErrState
		}
		f.Close()
	} else if !os.IsNotExist(e) {
		return ErrState
	}
	if err = os.Rename(name, target); err != nil {
		return ErrState
	}
	// Rename committed the new state, including when directory sync reports an I/O error.
	s.state = next
	directory, e := os.Open(s.dir)
	if e != nil {
		return ErrState
	}
	e = directory.Sync()
	directory.Close()
	if e != nil {
		return fmt.Errorf("%w: sync", ErrState)
	}
	return nil
}

func validValue(value json.RawMessage) bool {
	var decoded any
	return len(value) <= MaxValue && json.Unmarshal(value, &decoded) == nil
}
