//go:build !cgo

package repository

func isSQLiteBusyOrLockedError(error) bool {
	return false
}
