package repository

import (
	"fmt"
	"os"
	"testing"
	"time"

	"gorm.io/driver/postgres"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"yingce/backend/internal/model"
)

func TestTaskRecoveryPaginationAndExactMessage(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	testTaskRecovery(t, db)
}

func TestTaskRecoveryPostgres(t *testing.T) {
	dsn := os.Getenv("CANVAS_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL test database")
	}
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		t.Fatal(err)
	}
	testTaskRecovery(t, db)
}

func testTaskRecovery(t *testing.T, db *gorm.DB) {
	t.Helper()
	var err error
	if err = db.AutoMigrate(&model.Task{}); err != nil {
		t.Fatal(err)
	}
	at := time.Now()
	for i := 0; i < 110; i++ {
		task := model.Task{ID: fmt.Sprintf("task-%03d", i), UserID: "owner", Type: "canvas_image", Status: model.TaskStatusRunning, CreatedAt: at, InputJSON: `{"metadata":{"source":"create-page","conversationId":"conversation","messageId":"new-message"}}`}
		if i == 0 {
			task.InputJSON = `{"metadata":{"source":"create-page","conversationId":"conversation","messageId":"lost-message"}}`
		}
		if err = db.Create(&task).Error; err != nil {
			t.Fatal(err)
		}
	}
	foreign := model.Task{ID: "foreign", UserID: "other", Type: "canvas_video", CreatedAt: at, InputJSON: `{"metadata":{"conversationId":"conversation","messageId":"lost-message"}}`}
	if err = db.Create(&foreign).Error; err != nil {
		t.Fatal(err)
	}
	repo := New(db)
	first, err := repo.TasksWithWorkbenchKind("owner", 100, "", false, "")
	if err != nil || len(first) != 100 {
		t.Fatal("first page", len(first), err)
	}
	next, err := repo.TasksWithWorkbenchKind("owner", 100, "", false, "", TaskRecoveryFilter{Cursor: first[99].ID})
	if err != nil || len(next) != 10 || next[9].ID != "task-000" {
		t.Fatal("older task lost", len(next), err)
	}
	matched, err := repo.TasksWithWorkbenchKind("owner", 100, "", false, "", TaskRecoveryFilter{ConversationID: "conversation", MessageID: "lost-message"})
	if err != nil || len(matched) != 1 || matched[0].ID != "task-000" {
		t.Fatal("exact recovery lost task or crossed account", matched, err)
	}
	if _, err = repo.TasksWithWorkbenchKind("owner", 100, "", false, "", TaskRecoveryFilter{Cursor: "foreign"}); err == nil {
		t.Fatal("foreign cursor accepted")
	}
}
