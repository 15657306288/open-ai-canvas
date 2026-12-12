package app

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"yingce/backend/internal/model"
	"yingce/backend/internal/storage"
)

func TestOSS25RealGeneratedMediaPersistence(t *testing.T) {
	if os.Getenv("OSS25_REAL_TEST") != "1" {
		t.Skip("real OSS acceptance requires explicit opt-in")
	}
	var credential struct {
		ID string `json:"id"`
		Secret string `json:"secret"`
	}
	if err := json.NewDecoder(os.Stdin).Decode(&credential); err != nil || credential.ID == "" || credential.Secret == "" {
		t.Fatal("credential input unavailable")
	}
	defer func() { credential.ID, credential.Secret = "", "" }()
	runHash := sha256.Sum256([]byte(time.Now().UTC().Format(time.RFC3339Nano)))
	prefix := "meiyeai-private/v1/oss2-smoke/oss25-generated-" + hex.EncodeToString(runHash[:])[:16]
	setting := storage.Settings{Enabled: true, Provider: "aliyun", Region: "cn-hangzhou", Endpoint: "https://oss-cn-hangzhou.aliyuncs.com", Bucket: "example-private-media-1283667052182861", PathPrefix: prefix, AccessKeyID: credential.ID, AccessKeySecret: credential.Secret, Delivery: storage.DeliverySettings{PrivateMediaProxy: true}}
	svc := newResourceTestService(t)
	t.Cleanup(func() {
		resources, err := svc.repo.Resources("oss25-generated-user", 100)
		if err != nil {
			t.Error("generated test cleanup inventory failed")
			return
		}
		allCleaned := true
		for _, resource := range resources {
			if resource.Provider != "aliyun" || resource.Status != model.ResourceStatusReady || !strings.HasPrefix(resource.ObjectKey, prefix+"/") {
				continue
			}
			if err := storage.DeleteAliyunOSSObject(setting, resource.ObjectKey); err != nil {
				t.Error("generated test object cleanup failed")
				allCleaned = false
				continue
			}
			stream, err := storage.GetAliyunOSSObjectRange(setting, resource.ObjectKey, "")
			if err == nil {
				_ = stream.Body.Close()
				t.Error("deleted generated test object remained readable")
				allCleaned = false
			} else if !strings.Contains(err.Error(), "404") && !strings.Contains(err.Error(), "NoSuchKey") {
				t.Error("deleted generated test object could not be verified absent")
				allCleaned = false
			}
		}
		if allCleaned { t.Log("TEST_OBJECTS_CLEANED=YES") }
	})
	encoded, _ := json.Marshal(setting)
	if err := svc.repo.SaveSystemSetting(&model.SystemSetting{Key: ossSettingKey, ValueJSON: string(encoded)}); err != nil {
		t.Fatal("isolated OSS configuration seed failed")
	}
	png, _ := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/kZkAAAAASUVORK5CYII=")
	video, err := os.ReadFile(filepath.Join("..", "web", "public", "welcome", "charge", "sequence.mp4"))
	if err != nil || len(video) < 1024 {
		t.Fatal("video fixture unavailable")
	}
	for _, item := range []struct {
		label string
		mime string
		data []byte
	}{{"AI_IMAGE_STORAGE", "image/png", png}, {"AI_VIDEO_STORAGE", "video/mp4", video}} {
		result, err := svc.persistGeneratedMediaResult("oss25-generated-user", map[string]any{"dataUrl": "data:" + item.mime + ";base64," + base64.StdEncoding.EncodeToString(item.data)})
		if err != nil {
			t.Fatalf("%s persistence failed", item.label)
		}
		id, _ := result["resourceId"].(string)
		resource, err := svc.repo.Resource(id)
		if err != nil || resource.Status != model.ResourceStatusReady || resource.Provider != "aliyun" || !strings.HasPrefix(resource.ObjectKey, prefix+"/") || result["url"] != resourceFileURL(id) {
			t.Fatalf("%s resource binding invalid", item.label)
		}
		stream, err := storage.GetAliyunOSSObjectRange(setting, resource.ObjectKey, "")
		if err != nil {
			t.Fatalf("%s real OSS read failed", item.label)
		}
		stored, err := io.ReadAll(stream.Body)
		_ = stream.Body.Close()
		if err != nil || sha256.Sum256(stored) != sha256.Sum256(item.data) {
			t.Fatalf("%s SHA-256 mismatch", item.label)
		}
		t.Log(item.label + "=PASS_REAL_OSS_PERSISTENCE")
	}

	for _, item := range []struct {
		label string
		err error
	}{{"denied", errors.New("AccessDenied")}, {"network", io.ErrUnexpectedEOF}, {"timeout", context.DeadlineExceeded}} {
		resource, created, err := svc.storeResourceWithWriter("oss25-generated-user", "image", item.label+".png", "image/png", int64(len(png)), 1, 1, 0, bytes.NewReader(png), nil, false,
			func(*model.Resource, string, io.Reader) (string, error) { return "", item.err })
		if err == nil || !created || resource != nil {
			t.Fatalf("%s simulated upload failure produced success", item.label)
		}
	}
	resources, err := svc.repo.Resources("oss25-generated-user", 100)
	if err != nil {
		t.Fatal("failed resource status inventory unavailable")
	}
	readyCount, failedCount := 0, 0
	for _, resource := range resources {
		if resource.Status == model.ResourceStatusReady { readyCount++ }
		if resource.Status == model.ResourceStatusFailed { failedCount++ }
	}
	if readyCount != 2 || failedCount != 3 {
		t.Fatal("simulated failed uploads created a ready resource")
	}
	t.Log("UPLOAD_FAILURE_HANDLING=PASS_SIMULATED_DENIAL_NETWORK_TIMEOUT")
}
