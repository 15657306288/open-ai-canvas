package database

import (
	"database/sql"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// Idle connections belong to each process, so retained rollout processes must
// not multiply a large permanent pool across the shared PostgreSQL server.
func configurePostgresPool(db *sql.DB) error {
	maxOpen, err := poolInt("CANVAS_DB_MAX_OPEN_CONNS", 16, 1)
	if err != nil {
		return err
	}
	maxIdle, err := poolInt("CANVAS_DB_MAX_IDLE_CONNS", 1, 0)
	if err != nil {
		return err
	}
	if maxIdle > maxOpen {
		return fmt.Errorf("CANVAS_DB_MAX_IDLE_CONNS must not exceed CANVAS_DB_MAX_OPEN_CONNS")
	}
	idleTime, err := poolDuration("CANVAS_DB_CONN_MAX_IDLE_TIME", time.Minute)
	if err != nil {
		return err
	}
	lifetime, err := poolDuration("CANVAS_DB_CONN_MAX_LIFETIME", 30*time.Minute)
	if err != nil {
		return err
	}
	// Validate the whole budget before changing a live pool. Active queries are
	// never terminated by these limits; expiry applies when connections return.
	db.SetMaxOpenConns(maxOpen)
	db.SetMaxIdleConns(maxIdle)
	db.SetConnMaxIdleTime(idleTime)
	db.SetConnMaxLifetime(lifetime)
	return nil
}

func poolInt(name string, fallback, minimum int) (int, error) {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < minimum {
		return 0, fmt.Errorf("%s must be an integer >= %d", name, minimum)
	}
	return value, nil
}

func poolDuration(name string, fallback time.Duration) (time.Duration, error) {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		return fallback, nil
	}
	value, err := time.ParseDuration(raw)
	if err != nil || value <= 0 {
		return 0, fmt.Errorf("%s must be a positive duration", name)
	}
	return value, nil
}
