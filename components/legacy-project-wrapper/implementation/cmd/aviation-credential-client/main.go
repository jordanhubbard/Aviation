// aviation-credential-client contains one build-provisioned service identity.
package main

import (
	"aviation/internal/credentialidentity"
	"aviation/packages/shared-sdk/credentials"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
)

func main() {
	if err := run(); err != nil {
		if errors.Is(err, credentials.ErrConflict) {
			fmt.Fprintln(os.Stderr, "Credential revision conflict.")
			os.Exit(3)
		}
		fmt.Fprintln(os.Stderr, "Credential request failed.")
		os.Exit(1)
	}
}
func run() error {
	request := credentials.Request{}
	if len(os.Args) == 2 && os.Args[1] == "check-in" {
		request.Operation = "check-in"
	} else if len(os.Args) != 1 {
		return errors.New("invalid invocation")
	} else {
		body, e := io.ReadAll(io.LimitReader(os.Stdin, credentials.MaxRequest+1))
		if e != nil || len(body) > credentials.MaxRequest {
			return errors.New("invalid request")
		}
		decoder := json.NewDecoder(bytes.NewReader(body))
		decoder.DisallowUnknownFields()
		if decoder.Decode(&request) != nil || decoder.Decode(new(any)) != io.EOF {
			return errors.New("invalid request")
		}
	}
	client, err := credentials.NewClient(os.Getenv("AVIATION_CREDENTIAL_ENDPOINT"), os.Getenv("AVIATION_CREDENTIAL_SOCKET"))
	if err != nil {
		return err
	}
	reply, err := client.Do(context.Background(), request)
	if err != nil {
		return err
	}
	reply.Service = credentialidentity.Service
	return json.NewEncoder(os.Stdout).Encode(struct {
		Schema string            `json:"schema"`
		Data   credentials.Reply `json:"data"`
	}{"aviation/credential-response@1", reply})
}
