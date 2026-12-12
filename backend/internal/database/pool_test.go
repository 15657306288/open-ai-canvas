package database

import (
	"context"
	"database/sql"
	"errors"
	"testing"
	"time"

	_ "github.com/mattn/go-sqlite3"
)

func poolTestDB(t *testing.T) *sql.DB {
	t.Helper()
	for _, key := range []string{"CANVAS_DB_MAX_OPEN_CONNS", "CANVAS_DB_MAX_IDLE_CONNS", "CANVAS_DB_CONN_MAX_IDLE_TIME", "CANVAS_DB_CONN_MAX_LIFETIME"} {
		t.Setenv(key, "")
	}
	db, err := sql.Open("sqlite3", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func TestPostgresPoolReleasesBurstConnections(t *testing.T) {
	db := poolTestDB(t)
	if err := configurePostgresPool(db); err != nil {
		t.Fatal(err)
	}
	var connections []*sql.Conn
	for range 5 {
		conn, err := db.Conn(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		connections = append(connections, conn)
	}
	if db.Stats().InUse != 5 {
		t.Fatal("pool should allow a burst above its idle budget")
	}
	for _, conn := range connections {
		_ = conn.Close()
	}
	if stats := db.Stats(); stats.Idle != 1 || stats.OpenConnections != 1 || stats.MaxIdleClosed != 4 {
		t.Fatalf("burst connections retained: %+v", stats)
	}
}

func TestPostgresPoolExpiresIdleWithoutInterruptingCheckedOutConnection(t *testing.T) {
	db := poolTestDB(t)
	t.Setenv("CANVAS_DB_CONN_MAX_IDLE_TIME", "50ms")
	if err := configurePostgresPool(db); err != nil {
		t.Fatal(err)
	}
	active, err := db.Conn(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer active.Close()
	idle, err := db.Conn(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	_ = idle.Close()
	deadline := time.Now().Add(3 * time.Second)
	for db.Stats().MaxIdleTimeClosed == 0 && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	if stats := db.Stats(); stats.Idle != 0 || stats.InUse != 1 || stats.MaxIdleTimeClosed != 1 {
		t.Fatalf("idle expiry interrupted active work or failed to reclaim idle connection: %+v", stats)
	}
	if err := active.PingContext(context.Background()); err != nil {
		t.Fatalf("active connection was interrupted: %v", err)
	}
}

func TestPostgresPoolHonorsConnectionBudgetAndCancellation(t *testing.T) {
	db := poolTestDB(t)
	t.Setenv("CANVAS_DB_MAX_OPEN_CONNS", "1")
	if err := configurePostgresPool(db); err != nil {
		t.Fatal(err)
	}
	conn, err := db.Conn(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	defer cancel()
	if _, err := db.Conn(ctx); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("expected bounded wait, got %v", err)
	}
}

func TestPostgresPoolRejectsInvalidBudgetWithoutPartialMutation(t *testing.T) {
	for _, tc := range []struct{ key, value string }{
		{"CANVAS_DB_MAX_OPEN_CONNS", "0"}, {"CANVAS_DB_MAX_IDLE_CONNS", "-1"},
		{"CANVAS_DB_MAX_IDLE_CONNS", "17"}, {"CANVAS_DB_CONN_MAX_IDLE_TIME", "0s"},
		{"CANVAS_DB_CONN_MAX_LIFETIME", "invalid"},
	} {
		t.Run(tc.key+tc.value, func(t *testing.T) {
			db := poolTestDB(t)
			db.SetMaxOpenConns(7)
			t.Setenv(tc.key, tc.value)
			if err := configurePostgresPool(db); err == nil {
				t.Fatal("invalid budget accepted")
			}
			if db.Stats().MaxOpenConnections != 7 {
				t.Fatal("invalid configuration partially changed the pool")
			}
		})
	}
}
