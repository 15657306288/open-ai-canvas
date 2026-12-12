package app

import (
	"testing"

	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

// 本站个人订单为下单直扣，只从通用余额扣款与退款；专享积分池尚未接入直扣路径，
// 因此创建图片/视频专享兑换码在服务层被拒绝，只允许无限制批次。
func TestAdminCreateRedeemBatchAllowedCapability(t *testing.T) {
	db := newSQLiteTestDB(t)
	if err := db.AutoMigrate(&model.SystemSetting{}, &model.User{}, &model.CreditAccount{}, &model.CreditLedgerEntry{}, &model.BillingOrder{}, &model.PaymentOrder{}, &model.RedeemBatch{}, &model.RedeemCode{}, &model.AdminAuditEvent{}); err != nil {
		t.Fatal(err)
	}
	svc := &Service{repo: repository.New(db), dataDir: t.TempDir()}
	admin := &model.User{ID: "admin-1", Username: "admin", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	user := &model.User{ID: "user-1", Username: "user", Role: model.UserRoleUser, Status: model.UserStatusActive}
	if err := db.Create(user).Error; err != nil {
		t.Fatal(err)
	}
	for _, capability := range []string{"audio", model.RedeemCapabilityImage, model.RedeemCapabilityVideo} {
		if _, err := svc.AdminCreateRedeemBatch(admin, CreateRedeemBatchRequest{
			AmountMicrocredits: 10_000_000, Count: 1, AllowedCapability: capability,
		}); err == nil {
			t.Fatalf("expected error for allowedCapability %q", capability)
		}
	}
	created, err := svc.AdminCreateRedeemBatch(admin, CreateRedeemBatchRequest{
		AmountMicrocredits: 300_000_000,
		Count:              2,
		Note:               "通用体验券",
		OnePerUser:         true,
	})
	if err != nil {
		t.Fatalf("AdminCreateRedeemBatch() error = %v", err)
	}
	if created.Batch.AllowedCapability != model.RedeemCapabilityAll {
		t.Fatalf("created AllowedCapability = %q, want all", created.Batch.AllowedCapability)
	}
	account, err := svc.RedeemCredits(user, created.Codes[0], "127.0.0.1")
	if err != nil {
		t.Fatalf("RedeemCredits() error = %v", err)
	}
	if account.AvailableMicrocredits != 300_000_000 || account.ImageAvailableMicrocredits != 0 || account.VideoAvailableMicrocredits != 0 {
		t.Fatalf("redeemed account = %+v, want general=300000000 and no restricted pools", account)
	}
}
