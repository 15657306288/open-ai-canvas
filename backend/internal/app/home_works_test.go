package app

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"yingce/backend/internal/assets"
	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"

	"gorm.io/gorm"
)

func newHomeWorkTestService(t *testing.T) (*Service, *gorm.DB, string) {
	t.Helper()
	db := newSQLiteTestDB(t)
	if err := database.MigrateSchema(db); err != nil {
		t.Fatalf("MigrateSchema() error = %v", err)
	}
	dataDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dataDir, ".settings-key"), make([]byte, 32), 0o600); err != nil {
		t.Fatalf("write .settings-key: %v", err)
	}
	svc := New(repository.New(db), dataDir)
	if err := svc.EnsureDefaultUserGroup(); err != nil {
		t.Fatalf("EnsureDefaultUserGroup() error = %v", err)
	}
	return svc, db, dataDir
}

func seedHomeWorkUser(t *testing.T, db *gorm.DB, id string, username string, displayName string, role model.UserRole) *model.User {
	t.Helper()
	now := time.Now().UTC()
	user := &model.User{
		ID:          id,
		Username:    username,
		DisplayName: displayName,
		Role:        role,
		Status:      model.UserStatusActive,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	if err := db.Create(user).Error; err != nil {
		t.Fatalf("create user %s: %v", id, err)
	}
	return user
}

func seedHomeWorkLocalResource(t *testing.T, db *gorm.DB, dataDir string, id string, userID string, kind string, mimeType string, content []byte) model.Resource {
	t.Helper()
	ext := ".png"
	if kind == "video" {
		ext = ".mp4"
	}
	objectKey := "users/" + userID + "/" + kind + "/" + id + ext
	fullPath := filepath.Join(dataDir, "resources", filepath.FromSlash(objectKey))
	if err := os.MkdirAll(filepath.Dir(fullPath), 0o755); err != nil {
		t.Fatalf("mkdir resource dir: %v", err)
	}
	if err := os.WriteFile(fullPath, content, 0o644); err != nil {
		t.Fatalf("write resource file: %v", err)
	}
	now := time.Now().UTC()
	res := model.Resource{
		ID:        id,
		UserID:    userID,
		Kind:      kind,
		Status:    model.ResourceStatusReady,
		Provider:  "local",
		ObjectKey: objectKey,
		MimeType:  mimeType,
		Size:      int64(len(content)),
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := db.Create(&res).Error; err != nil {
		t.Fatalf("create resource %s: %v", id, err)
	}
	return res
}

func TestHomeWorksAdminCRUDAndAudit(t *testing.T) {
	svc, db, dataDir := newHomeWorkTestService(t)
	admin := seedHomeWorkUser(t, db, "admin-hw", "admin_hw", "管理员", model.UserRoleAdmin)
	author := seedHomeWorkUser(t, db, "author-hw", "author_hw", "原画导演", model.UserRoleUser)

	imgRes := seedHomeWorkLocalResource(t, db, dataDir, "res-cover-1", author.ID, "image", "image/png", []byte("fake-png-bytes"))
	vidRes := seedHomeWorkLocalResource(t, db, dataDir, "res-video-1", author.ID, "video", "video/mp4", []byte("fake-mp4-bytes"))

	canvasPayload := `{
		"id":"canvas-src-1",
		"title":"赛博霓虹广告分镜",
		"nodes":[
			{"id":"n1","type":"image","title":"主视觉","metadata":{"storageKey":"resource:` + imgRes.ID + `","content":"/api/resources/` + imgRes.ID + `/file","apiKey":"sk-secret","taskId":"task-99"}},
			{"id":"n2","type":"video","title":"成片预览","metadata":{"storageKey":"resource:` + vidRes.ID + `","content":"/api/resources/` + vidRes.ID + `/file"}}
		],
		"connections":[]
	}`
	if err := db.Create(&model.CanvasProject{
		ID:          "canvas-src-1",
		UserID:      author.ID,
		Title:       "赛博霓虹广告分镜",
		PayloadJSON: canvasPayload,
		Revision:    1,
		CreatedAt:   time.Now().UTC(),
		UpdatedAt:   time.Now().UTC(),
	}).Error; err != nil {
		t.Fatalf("seed canvas: %v", err)
	}

	// Non-admin must be rejected.
	if _, err := svc.AdminListHomeWorks(author); err == nil {
		t.Fatal("expected non-admin AdminListHomeWorks to fail")
	}
	if _, err := svc.AdminCreateHomeWork(author, AdminHomeWorkInput{Title: "非法创建", CoverURL: "/ok.jpg"}); err == nil {
		t.Fatal("expected non-admin AdminCreateHomeWork to fail")
	}

	// Unsafe URL must be rejected.
	if _, err := svc.AdminCreateHomeWork(admin, AdminHomeWorkInput{Title: "XSS", CoverURL: "javascript:alert(1)"}); err == nil {
		t.Fatal("expected javascript: URL to be rejected")
	}
	if _, err := svc.AdminCreateHomeWork(admin, AdminHomeWorkInput{Title: "DataURL", CoverURL: "data:image/png;base64,AAA"}); err == nil {
		t.Fatal("expected data: URL to be rejected")
	}

	// Candidates search should find the canvas and extract cover/video preview.
	candidates, err := svc.AdminSearchHomeWorkCandidates(admin, "霓虹", 20)
	if err != nil {
		t.Fatalf("AdminSearchHomeWorkCandidates() error = %v", err)
	}
	if len(candidates) != 1 || candidates[0].CanvasProjectID != "canvas-src-1" {
		t.Fatalf("unexpected candidates: %+v", candidates)
	}
	if candidates[0].FirstImageResourceID != imgRes.ID || candidates[0].FirstVideoResourceID != vidRes.ID {
		t.Fatalf("expected extracted image/video resource IDs, got %+v", candidates[0])
	}

	// Create featuring canvas with auto-filled author, cover, video.
	sortOrder := 10
	created, err := svc.AdminCreateHomeWork(admin, AdminHomeWorkInput{
		CanvasProjectID: "canvas-src-1",
		Description:     "赛博风格商业广告多镜头完整画布",
		Category:        "商业广告",
		SortOrder:       &sortOrder,
	})
	if err != nil {
		t.Fatalf("AdminCreateHomeWork() error = %v", err)
	}
	if created.Title != "赛博霓虹广告分镜" || created.AuthorName != "原画导演" || created.SourceUserID != author.ID {
		t.Fatalf("unexpected auto-filled created work: %+v", created)
	}
	wantCover := "/api/public/home-works/" + created.ID + "/resources/" + imgRes.ID + "/file"
	wantVideo := "/api/public/home-works/" + created.ID + "/resources/" + vidRes.ID + "/file"
	if created.CoverURL != wantCover || created.VideoURL != wantVideo {
		t.Fatalf("expected cover=%q video=%q, got cover=%q video=%q", wantCover, wantVideo, created.CoverURL, created.VideoURL)
	}

	// Public listing shows enabled work and supports category/search filters.
	publicItems, err := svc.ListPublicHomeWorks("", "")
	if err != nil || len(publicItems) != 1 || publicItems[0].ID != created.ID {
		t.Fatalf("ListPublicHomeWorks() = %+v, err = %v", publicItems, err)
	}
	filtered, err := svc.ListPublicHomeWorks("电商视觉", "")
	if err != nil || len(filtered) != 0 {
		t.Fatalf("expected 0 items for mismatched category, got %+v, err=%v", filtered, err)
	}

	// Update title & category.
	updated, err := svc.AdminUpdateHomeWork(admin, created.ID, AdminHomeWorkInput{
		CanvasProjectID: "canvas-src-1",
		Title:           "赛博霓虹广告（精选版）",
		Description:     "更新后简介",
		Category:        "专业影视",
		CoverURL:        created.CoverURL,
		VideoURL:        created.VideoURL,
		AuthorName:      "原画导演",
	})
	if err != nil || updated.Title != "赛博霓虹广告（精选版）" || updated.Category != "专业影视" {
		t.Fatalf("AdminUpdateHomeWork() = %+v, err=%v", updated, err)
	}

	// Disable hides it from public list.
	if _, err := svc.AdminSetHomeWorkEnabled(admin, created.ID, false); err != nil {
		t.Fatalf("AdminSetHomeWorkEnabled(false) error = %v", err)
	}
	publicItems, err = svc.ListPublicHomeWorks("", "")
	if err != nil || len(publicItems) != 0 {
		t.Fatalf("expected disabled work hidden from public list, got %+v, err=%v", publicItems, err)
	}

	// Delete removes the featured work.
	if err := svc.AdminDeleteHomeWork(admin, created.ID); err != nil {
		t.Fatalf("AdminDeleteHomeWork() error = %v", err)
	}

	// Verify audit logs were written (create, update, disable, delete = 4).
	var auditCount int64
	if err := db.Model(&model.AdminAuditEvent{}).Where("target_type = ?", "home_featured_work").Count(&auditCount).Error; err != nil {
		t.Fatalf("count audit logs: %v", err)
	}
	if auditCount != 4 {
		t.Fatalf("expected 4 admin audit logs, got %d", auditCount)
	}
}

func TestHomeWorkCloneSanitizationAndResourceDelivery(t *testing.T) {
	svc, db, dataDir := newHomeWorkTestService(t)
	admin := seedHomeWorkUser(t, db, "admin-hw2", "admin_hw2", "管理员", model.UserRoleAdmin)
	author := seedHomeWorkUser(t, db, "user-a", "user_a", "作者A", model.UserRoleUser)
	viewer := seedHomeWorkUser(t, db, "user-b", "user_b", "用户B", model.UserRoleUser)

	allowedRes := seedHomeWorkLocalResource(t, db, dataDir, "res-in-canvas", author.ID, "image", "image/png", []byte("png-canvas-image"))
	unrelatedRes := seedHomeWorkLocalResource(t, db, dataDir, "res-private-secret", author.ID, "image", "image/png", []byte("top-secret-bytes"))

	srcPayload := `{
		"id":"canvas-a",
		"title":"源创作画布",
		"nodes":[
			{
				"id":"node-img-1",
				"type":"image",
				"title":"分镜图",
				"position":{"x":100,"y":120},
				"width":320,
				"height":180,
				"metadata":{
					"storageKey":"resource:` + allowedRes.ID + `",
					"content":"/api/resources/` + allowedRes.ID + `/file",
					"assetId":"asset-private-a",
					"apiKey":"sk-never-leak",
					"taskId":"task-private",
					"taskStatus":"succeeded",
					"taskProgress":100,
					"taskStage":"done",
					"errorDetails":"internal stack trace",
					"prompt":"电影级逆光特写"
				}
			}
		],
		"connections":[]
	}`
	if err := db.Create(&model.CanvasProject{
		ID:          "canvas-a",
		UserID:      author.ID,
		Title:       "源创作画布",
		PayloadJSON: srcPayload,
		Revision:    3,
		CreatedAt:   time.Now().UTC(),
		UpdatedAt:   time.Now().UTC(),
	}).Error; err != nil {
		t.Fatalf("seed source canvas: %v", err)
	}

	work, err := svc.AdminCreateHomeWork(admin, AdminHomeWorkInput{
		CanvasProjectID: "canvas-a",
		Title:           "电影级逆光广告",
		Description:     "完整分镜画布",
		Category:        "精选画布",
	})
	if err != nil {
		t.Fatalf("AdminCreateHomeWork() error = %v", err)
	}

	// Resource delivery allows canvas-referenced resource and rejects unrelated resource.
	delivery, err := svc.PrepareHomeWorkResourceDelivery(work.ID, allowedRes.ID, ResourceAccessOptions{}, "")
	if err != nil {
		t.Fatalf("PrepareHomeWorkResourceDelivery(allowed) error = %v", err)
	}
	if delivery.Stream != nil && delivery.Stream.Body != nil {
		_ = delivery.Stream.Body.Close()
	}
	if _, err := svc.PrepareHomeWorkResourceDelivery(work.ID, unrelatedRes.ID, ResourceAccessOptions{}, ""); err == nil {
		t.Fatal("expected unrelated resource ID to be rejected")
	}

	// Clone to User B.
	cloned, err := svc.CloneHomeWorkToCanvas(viewer.ID, work.ID)
	if err != nil {
		t.Fatalf("CloneHomeWorkToCanvas() error = %v", err)
	}
	if cloned.ProjectID == "" || cloned.ProjectID == "canvas-a" {
		t.Fatalf("expected fresh cloned project ID, got %+v", cloned)
	}
	if cloned.Title != "电影级逆光广告（副本）" {
		t.Fatalf("expected copy suffix in title, got %q", cloned.Title)
	}

	// Inspect persisted cloned canvas for User B.
	stored, err := svc.repo.CanvasProjectForUser(viewer.ID, cloned.ProjectID)
	if err != nil {
		t.Fatalf("load cloned canvas for user B: %v", err)
	}
	if stored.Revision != 1 {
		t.Fatalf("expected Revision=1 on newly cloned canvas, got %d", stored.Revision)
	}
	for _, forbidden := range []string{"sk-never-leak", "asset-private-a", "task-private", "internal stack trace", "storageKey", "taskStatus", "taskProgress", "taskStage"} {
		if strings.Contains(stored.PayloadJSON, forbidden) {
			t.Fatalf("cloned payload leaked forbidden key/value %q: %s", forbidden, stored.PayloadJSON)
		}
	}
	wantMediaURL := "/api/public/home-works/" + work.ID + "/resources/" + allowedRes.ID + "/file"
	if !strings.Contains(stored.PayloadJSON, wantMediaURL) {
		t.Fatalf("expected rewritten public media URL %q in cloned payload: %s", wantMediaURL, stored.PayloadJSON)
	}
	if !strings.Contains(stored.PayloadJSON, "电影级逆光特写") {
		t.Fatalf("expected safe metadata prompt to be preserved: %s", stored.PayloadJSON)
	}

	// Cloned payload must contain 0 owned resource references so User B can freely edit/save & delete without affecting User A.
	refs, err := assets.CollectDocumentResourceReferences(stored.PayloadJSON)
	if err != nil {
		t.Fatalf("CollectDocumentResourceReferences error = %v", err)
	}
	if len(refs) != 0 {
		t.Fatalf("expected 0 raw resource refs in cloned canvas, got %+v", refs)
	}

	// Verify User B can subsequently edit & save the cloned canvas (ValidateCanvasMediaAssets passes).
	var doc map[string]any
	if err := json.Unmarshal([]byte(stored.PayloadJSON), &doc); err != nil {
		t.Fatalf("unmarshal cloned payload: %v", err)
	}
	doc["revision"] = stored.Revision
	doc["title"] = "用户B二次编辑标题"
	editedRaw, _ := json.Marshal(doc)
	if _, err := svc.UpsertUserCanvasProject(viewer.ID, editedRaw); err != nil {
		t.Fatalf("expected User B edit/save on cloned canvas to succeed, got %v", err)
	}

	// Deleting User B's cloned canvas leaves User A's original resource & file intact.
	if err := svc.DeleteUserCanvasProject(viewer.ID, cloned.ProjectID); err != nil {
		t.Fatalf("DeleteUserCanvasProject() error = %v", err)
	}
	if _, err := svc.repo.ResourceForUser(author.ID, allowedRes.ID); err != nil {
		t.Fatalf("User A original resource should still exist: %v", err)
	}

	// Verify CloneCount incremented to 1.
	updatedWork, err := svc.repo.HomeFeaturedWorkByID(work.ID)
	if err != nil {
		t.Fatalf("reload home work: %v", err)
	}
	if updatedWork.CloneCount != 1 {
		t.Fatalf("expected CloneCount=1, got %d", updatedWork.CloneCount)
	}

	// Disabling the work blocks both resource delivery and cloning.
	if _, err := svc.AdminSetHomeWorkEnabled(admin, work.ID, false); err != nil {
		t.Fatalf("disable work: %v", err)
	}
	if _, err := svc.PrepareHomeWorkResourceDelivery(work.ID, allowedRes.ID, ResourceAccessOptions{}, ""); err == nil {
		t.Fatal("expected resource delivery to fail after work disabled")
	}
	if _, err := svc.CloneHomeWorkToCanvas(viewer.ID, work.ID); err == nil {
		t.Fatal("expected clone to fail after work disabled")
	}
}
