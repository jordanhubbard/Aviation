//go:build !linux && !darwin && !freebsd

package credentials

import (
	"errors"
	"os"
)

func privateFile(string, int) (*os.File, error) {
	return nil, errors.New("credential server requires a supported Unix host")
}
func lockFile(*os.File) error { return errors.New("credential server requires a supported Unix host") }

func privateDirectory(string) bool { return false }
func ownedSocket(os.FileInfo) bool { return false }

func safeAncestor(os.FileInfo) bool    { return false }
func socketDirectory(os.FileInfo) bool { return false }
