// aviation-credentials is a local-only service; no public ingress is supported.
package main

import (
	"aviation/internal/credentialidentity"
	"aviation/packages/shared-sdk/credentials"
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "Credential service failed to start or stopped unexpectedly.")
		os.Exit(1)
	}
}
func run() error {
	state := flag.String("state-dir", "/var/lib/aviation/credentials/state", "private persistent state")
	address := flag.String("listen", credentials.DefaultAddress, "literal loopback listener")
	socket := flag.String("socket", "", "optional protected Unix socket")
	servicesFile := flag.String("services-file", "", "JSON array of allowed service identities")
	flag.Parse()
	if flag.NArg() != 0 {
		return errors.New("invalid invocation")
	}
	seed, e := hex.DecodeString(credentialidentity.KeyHex)
	if e != nil || len(seed) != 32 || credentialidentity.Service != "credential-store" {
		return errors.New("credential identity is not provisioned")
	}
	defer clear(seed)
	if e = credentials.LoopbackAddress(*address); e != nil {
		return e
	}
	services := []string{}
	if *servicesFile == "" {
		return errors.New("service allowlist is required")
	}
	f, e := os.Open(*servicesFile)
	if e != nil {
		return e
	}
	data, e := io.ReadAll(io.LimitReader(f, 8193))
	f.Close()
	if e != nil || len(data) > 8192 || json.Unmarshal(data, &services) != nil || len(services) == 0 {
		return errors.New("invalid service allowlist")
	}
	if e = os.MkdirAll(*state, 0700); e != nil {
		return e
	}
	store, e := credentials.OpenStore(*state)
	if e != nil {
		return e
	}
	defer store.Close()
	service, e := credentials.NewServer(store, seed, services)
	if e != nil {
		return e
	}
	listener, e := service.ListenTCP(*address)
	if e != nil {
		return e
	}
	listeners := []net.Listener{listener}
	if *socket != "" {
		unix, e := service.ListenUnix(*socket)
		if e != nil {
			listener.Close()
			return e
		}
		listeners = append(listeners, unix)
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	failures := make(chan error, len(listeners))
	servers := []*http.Server{}
	for _, ln := range listeners {
		srv := service.HTTPServer()
		servers = append(servers, srv)
		go func() { failures <- srv.Serve(ln) }()
	}
	if address := os.Getenv("NOTIFY_SOCKET"); address != "" {
		if strings.HasPrefix(address, "@") {
			address = "\x00" + address[1:]
		}
		connection, err := net.DialUnix("unixgram", nil, &net.UnixAddr{Name: address, Net: "unixgram"})
		if err != nil {
			return err
		}
		_, err = connection.Write([]byte("READY=1\nSTATUS=Local credential service ready"))
		connection.Close()
		if err != nil {
			return err
		}
	}
	fmt.Println("Aviation credential service ready on local transports.")
	var result error
	select {
	case <-ctx.Done():
	case result = <-failures:
	}
	shutdown, done := context.WithTimeout(context.Background(), 5*time.Second)
	defer done()
	for _, srv := range servers {
		if e := srv.Shutdown(shutdown); e != nil {
			srv.Close()
			result = e
		}
	}
	if errors.Is(result, http.ErrServerClosed) {
		return nil
	}
	return result
}
