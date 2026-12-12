package database

import (
	"testing"
	"time"

	"yingce/backend/internal/model"
)

func TestMigrateUpgradesLegacyStudioV1871Database(t *testing.T) {
	db, err := Open(Config{Driver: "sqlite", DSN: "file:migration-studio-v1871-upgrade?mode=memory&cache=shared"})
	if err != nil {
		t.Fatal(err)
	}
	if err := db.AutoMigrate(&schemaMigration{}, &yingceSchemaMigration{}); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC()
	// Apply baseline v1..v54 exactly as deployed before the v55 divergence.
	for _, item := range schemaMigrations {
		if item.version > 54 {
			break
		}
		if err := item.apply(db); err != nil {
			t.Fatalf("apply baseline v%d (%s): %v", item.version, item.name, err)
		}
		if err := db.Create(&schemaMigration{
			Version:   item.version,
			Name:      item.name,
			Checksum:  item.checksum,
			AppliedAt: now,
		}).Error; err != nil {
			t.Fatalf("record baseline v%d: %v", item.version, err)
		}
	}
	// Seed studio-v1871 v55..v121 ledger rows.
	for _, legacy := range studioV1871LegacyTail {
		if err := db.Create(&schemaMigration{
			Version:   legacy.version,
			Name:      legacy.name,
			Checksum:  legacy.checksum,
			AppliedAt: now,
		}).Error; err != nil {
			t.Fatalf("record legacy v%d: %v", legacy.version, err)
		}
	}
	// Seed studio-v1871 yingce v1..v6 ledger rows.
	for _, item := range yingceSchemaMigrations {
		if item.version > 4 {
			break
		}
		if err := item.apply(db); err != nil {
			t.Fatalf("apply yingce v%d: %v", item.version, err)
		}
		if err := db.Create(&yingceSchemaMigration{
			Version:   item.version,
			Name:      item.name,
			Checksum:  item.checksum,
			AppliedAt: now,
		}).Error; err != nil {
			t.Fatalf("record yingce v%d: %v", item.version, err)
		}
	}
	for _, extra := range []yingceSchemaMigration{
		{Version: 5, Name: studioV1871YingceAnchorName, Checksum: studioV1871YingceAnchorChecksum, AppliedAt: now},
		{Version: 6, Name: "home_featured_works", Checksum: "sha256:home-featured-works-v6-20261127", AppliedAt: now},
	} {
		if err := db.Create(&extra).Error; err != nil {
			t.Fatalf("record yingce legacy v%d: %v", extra.Version, err)
		}
	}

	if err := MigrateSchema(db); err != nil {
		t.Fatalf("MigrateSchema() on studio-v1871 DB failed: %v", err)
	}
	// Running MigrateSchema a second time must remain idempotent.
	if err := MigrateSchema(db); err != nil {
		t.Fatalf("second MigrateSchema() on studio-v1871 DB failed: %v", err)
	}

	status, err := ReadSchemaStatus(db)
	if err != nil {
		t.Fatalf("ReadSchemaStatus() error = %v", err)
	}
	if !status.Ready || status.Current != studioV1871SyncVersion || status.Expected != studioV1871SyncVersion {
		t.Fatalf("unexpected main schema status: %+v", status)
	}
	if status.YingceCurrent != 7 || status.YingceExpected != 7 {
		t.Fatalf("unexpected yingce schema status: %+v", status)
	}
	for _, entity := range []any{
		&model.DiscoverCanvas{},
		&model.ShopClipProject{},
		&model.CanvasTemplate{},
		&model.ProfileModerationRecord{},
		&model.SmartRoutePolicy{},
		&model.VideoReplicationProject{},
	} {
		if !db.Migrator().HasTable(entity) {
			t.Fatalf("expected MYE table for %T to exist after upgrade", entity)
		}
	}
}
