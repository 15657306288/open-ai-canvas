package database

import (
	"testing"

	"yingce/backend/internal/model"
)

func TestUpgradeV192KeepsExistingMigrationLedger(t *testing.T) {
	db, err := Open(Config{Driver: "sqlite", DataDir: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	conn, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	if err := MigrateSchema(db); err != nil {
		t.Fatal(err)
	}

	// Restore the pre-upgrade schema and keep the populated v1.9.0 ledger.
	for _, query := range []string{
		"DELETE FROM schema_migrations WHERE version > 129",
		"DELETE FROM yingce_schema_migrations WHERE version > 4",
		"DROP TABLE discover_canvas_clones",
		"DROP TABLE discover_canvas_likes",
		"DROP TABLE discover_canvases",
		"ALTER TABLE drama_segments DROP COLUMN reference_order_json",
	} {
		if err := db.Exec(query).Error; err != nil {
			t.Fatal(err)
		}
	}
	var existing []schemaMigration
	if err := db.Order("version").Find(&existing).Error; err != nil {
		t.Fatal(err)
	}
	oldNames := make(map[int64]string, len(existing))
	for _, row := range existing {
		oldNames[row.Version] = row.Name
	}
	if oldNames[120] != "cloud_agent_history_archives" || oldNames[121] != "redeem_batch_limits_and_capability_pools" || oldNames[129] != "creative_mcp_market_templates" {
		t.Fatal("pre-upgrade migration records are missing")
	}

	for i := 0; i < 2; i++ {
		if err := MigrateSchema(db); err != nil {
			t.Fatal(err)
		}
	}
	var retained []schemaMigration
	if err := db.Where("version <= 129").Order("version").Find(&retained).Error; err != nil {
		t.Fatal(err)
	}
	if len(retained) != len(existing) {
		t.Fatalf("old ledger count changed: %d", len(retained))
	}
	for i, old := range existing {
		if got := retained[i]; got.Version != old.Version || got.Name != old.Name || got.Checksum != old.Checksum || !got.AppliedAt.Equal(old.AppliedAt) {
			t.Fatalf("old migration %d changed: %+v", old.Version, got)
		}
	}
	if !db.Migrator().HasColumn(&model.DramaSegment{}, "ReferenceOrderJSON") || !db.Migrator().HasTable(&model.DiscoverCanvas{}) {
		t.Fatal("upgrade did not create the expected drama and discover schema")
	}
	if err := RequireSchemaVersion(db); err != nil {
		t.Fatal(err)
	}
}
