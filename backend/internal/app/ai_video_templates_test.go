package app

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"yingce/backend/internal/database"
	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"

	"gorm.io/gorm"
)

func newAIVideoTemplateTestService(t *testing.T) (*Service, *gorm.DB) {
	t.Helper()
	db := newSQLiteTestDB(t)
	if err := database.MigrateSchema(db); err != nil {
		t.Fatalf("MigrateSchema() error = %v", err)
	}
	svc := New(repository.New(db), t.TempDir())
	if err := svc.EnsureDefaultUserGroup(); err != nil {
		t.Fatalf("EnsureDefaultUserGroup() error = %v", err)
	}
	return svc, db
}

func seedTestVideoChannelModel(t *testing.T, db *gorm.DB) (model.ModelChannel, model.ChannelModel) {
	t.Helper()
	profile := &ModelCapabilityConfig{
		Version: 1,
		Video: &VideoCapabilityConfig{
			References: VideoReferenceConfig{
				PromptMaxChars: 8000,
				MinImages:      0,
				MaxImages:      4,
				MaxImageBytes:  20 * 1024 * 1024,
			},
			Duration:          VideoDurationConfig{Selection: "enum", Values: []int{5, 10}, Default: 5},
			Ratios:            []string{"9:16", "16:9", "1:1"},
			DefaultRatio:      "9:16",
			Resolutions:       []string{"480p", "720p"},
			DefaultResolution: "720p",
			GenerateAudio:     VideoBooleanConfig{Supported: true, Default: false},
			Watermark:         VideoBooleanConfig{Supported: false, Default: false},
			Operations:        []string{"text_to_video", "image_to_video", "reference_to_video"},
			DefaultOperation:  "image_to_video",
		},
	}
	capJSON, err := json.Marshal(profile)
	if err != nil {
		t.Fatal(err)
	}
	channel := model.ModelChannel{
		ID:        "aivt-test-channel",
		Scope:     model.ChannelScopeSystem,
		Enabled:   true,
		Name:      "Template Video Channel",
		APIFormat: "legacy",
	}
	cm := model.ChannelModel{
		ID:                   "aivt-test-cm",
		ChannelID:            channel.ID,
		ModelKey:             "seedance-test-video",
		DisplayName:          "Seedance Test Video",
		ProviderModelKey:     "seedance-test-video",
		Capability:           "video",
		Protocol:             model.ChannelInterfaceNewAPIVideo,
		Enabled:              true,
		CapabilityConfigJSON: string(capJSON),
	}
	tier := model.ChannelModelPriceTier{
		ID:                    "aivt-test-tier",
		ChannelModelID:        cm.ID,
		SelectorKey:           "{}",
		SelectorJSON:          "{}",
		Resolution:            "*",
		BillingMode:           "per_second",
		UnitPriceMicrocredits: 2 * CreditScale,
		PriceConfigured:       true,
		Enabled:               true,
	}
	if err := db.Create(&channel).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&cm).Error; err != nil {
		t.Fatal(err)
	}
	if err := db.Create(&tier).Error; err != nil {
		t.Fatal(err)
	}
	return channel, cm
}

func seedTestTemplateUserAndImage(t *testing.T, db *gorm.DB, userID string, resourceID string) (*model.User, *model.Resource) {
	t.Helper()
	user := &model.User{
		ID:       userID,
		Username: userID,
		Role:     model.UserRoleUser,
		Status:   model.UserStatusActive,
	}
	if err := db.Create(user).Error; err != nil {
		t.Fatal(err)
	}
	account := &model.CreditAccount{
		UserID:                userID,
		AvailableMicrocredits: 100 * CreditScale,
	}
	if err := db.Create(account).Error; err != nil {
		t.Fatal(err)
	}
	resource := &model.Resource{
		ID:        resourceID,
		UserID:    userID,
		Kind:      "image",
		Status:    model.ResourceStatusReady,
		Provider:  "local",
		ObjectKey: "users/" + userID + "/image/" + resourceID + ".png",
		MimeType:  "image/png",
		Size:      2048,
		Width:     1024,
		Height:    1024,
		CreatedAt: time.Now().UTC(),
		UpdatedAt: time.Now().UTC(),
	}
	if err := db.Create(resource).Error; err != nil {
		t.Fatal(err)
	}
	return user, resource
}

func TestEnsureBuiltinAIVideoTemplatesIdempotentAndNoPriceCopy(t *testing.T) {
	svc, db := newAIVideoTemplateTestService(t)

	if err := svc.EnsureBuiltinAIVideoTemplates(); err != nil {
		t.Fatalf("first EnsureBuiltinAIVideoTemplates() error = %v", err)
	}
	rows, err := svc.repo.ListAIVideoTemplates(true)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 77 {
		t.Fatalf("seeded template count = %d, want 77", len(rows))
	}

	validCategories := map[string]bool{
		"ecommerce": true,
		"beauty":    true,
		"fashion":   true,
		"food":      true,
		"tech":      true,
		"creative":  true,
		"lifestyle": true,
		"holiday":   true,
		"portrait":  true,
		"pet":       true,
	}
	requiredCategories := map[string]bool{
		"ecommerce": false,
		"beauty":    false,
		"fashion":   false,
		"food":      false,
		"tech":      false,
		"creative":  false,
		"lifestyle": false,
		"holiday":   false,
		"portrait":  false,
		"pet":       false,
	}
	forbiddenTokens := []string{
		"$", "¥", "￥",
		"免费", "省积分", "更省", "便宜", "低价", "划算", "订阅", "byok",
		"价格", "定价", "售价", "收费", "积分", "余额", "套餐", "会员", "优惠", "折扣",
	}
	forbiddenPatterns := []*regexp.Regexp{
		regexp.MustCompile(`\bfree to try\b`),
		regexp.MustCompile(`\bfree trial\b`),
		regexp.MustCompile(`\bpricing\b`),
		regexp.MustCompile(`\bprice\b`),
		regexp.MustCompile(`\bcost(?:s|ing)?\b`),
		regexp.MustCompile(`\busd\b`),
		regexp.MustCompile(`\bcny\b`),
		regexp.MustCompile(`\brmb\b`),
		regexp.MustCompile(`\d+\s*(?:元|块)`),
	}

	webPublicDir := filepath.Join("..", "..", "..", "web", "public")
	assertPublicAsset := func(slug, label, urlPath string) {
		t.Helper()
		if !strings.HasPrefix(urlPath, "/ai-video-templates/") {
			t.Fatalf("template %s %s has unexpected media path: %q", slug, label, urlPath)
		}
		rel := strings.TrimPrefix(urlPath, "/")
		fullPath := filepath.Join(webPublicDir, filepath.FromSlash(rel))
		info, statErr := os.Stat(fullPath)
		if statErr != nil {
			t.Fatalf("template %s %s file missing on disk (%s): %v", slug, label, fullPath, statErr)
		}
		if info.IsDir() || info.Size() == 0 {
			t.Fatalf("template %s %s file invalid or empty: %s", slug, label, fullPath)
		}
	}

	seenSlugs := make(map[string]bool, len(rows))
	for _, row := range rows {
		if seenSlugs[row.Slug] {
			t.Fatalf("duplicate seeded template slug %q", row.Slug)
		}
		seenSlugs[row.Slug] = true

		decoded := decodeAIVideoTemplateRow(row)
		if len(decoded.Categories) == 0 {
			t.Fatalf("template %s has empty categories", row.Slug)
		}
		for _, cat := range decoded.Categories {
			if !validCategories[cat] {
				t.Fatalf("template %s has invalid category %q", row.Slug, cat)
			}
			if _, ok := requiredCategories[cat]; ok {
				requiredCategories[cat] = true
			}
		}

		if _, repErr := normalizeAIVideoTemplateReplacement(row.ReplacementDefault, ""); repErr != nil {
			t.Fatalf("template %s has invalid replacementDefault %q: %v", row.Slug, row.ReplacementDefault, repErr)
		}
		for _, choice := range decoded.ReplacementChoices {
			if _, repErr := normalizeAIVideoTemplateReplacement(choice, ""); repErr != nil {
				t.Fatalf("template %s has invalid replacementChoice %q: %v", row.Slug, choice, repErr)
			}
		}

		assertPublicAsset(row.Slug, "coverUrl", row.CoverURL)
		assertPublicAsset(row.Slug, "previewUrl", row.PreviewURL)
		if len(decoded.Clips) == 0 || len(decoded.Slots) == 0 || len(decoded.Options) == 0 || decoded.Prompt == nil {
			t.Fatalf("template %s missing clips/slots/options/prompt", row.Slug)
		}
		for _, clip := range decoded.Clips {
			assertPublicAsset(row.Slug, "clip("+clip.ID+").coverUrl", clip.CoverURL)
			assertPublicAsset(row.Slug, "clip("+clip.ID+").previewUrl", clip.PreviewURL)
			assertPublicAsset(row.Slug, "clip("+clip.ID+").fullUrl", clip.FullURL)
		}

		if row.Attribution != builtinRefVidAttribution || row.AttributionURL != "https://refvid.com/"+row.Slug {
			t.Fatalf("template %s unexpected attribution: %q / %q", row.Slug, row.Attribution, row.AttributionURL)
		}
		if _, ok := decoded.Content["zh-CN"]; !ok {
			t.Fatalf("template %s missing zh-CN content", row.Slug)
		}
		if _, ok := decoded.Content["en-US"]; !ok {
			t.Fatalf("template %s missing en-US content", row.Slug)
		}
		blob := strings.ToLower(row.Title + " " + row.Headline + " " + decoded.Prompt.Text + " " + decoded.Prompt.DisplayText + " " + row.ContentJSON)
		for _, bad := range forbiddenTokens {
			if strings.Contains(blob, bad) {
				t.Fatalf("template %s contains forbidden price/cost token %q", row.Slug, bad)
			}
		}
		for _, pat := range forbiddenPatterns {
			if match := pat.FindString(blob); match != "" {
				t.Fatalf("template %s matches forbidden price/cost pattern %q (matched %q)", row.Slug, pat.String(), match)
			}
		}
	}
	for cat, covered := range requiredCategories {
		if !covered {
			t.Fatalf("category %q has no seeded templates", cat)
		}
	}
	for _, storySlug := range []string{
		"story-coffee-morning",
		"story-fashion-city",
		"story-perfume-gift",
		"story-perfume-light",
		"story-skincare-texture",
		"story-skincare-ugc",
	} {
		if !seenSlugs[storySlug] {
			t.Fatalf("expected promoted standalone story template %q to be seeded", storySlug)
		}
	}
	for _, locale := range []string{"zh-CN", "en-US"} {
		dir := aiVideoTemplateDirectoryCopy("", locale)
		encoded, _ := json.Marshal(dir)
		text := strings.ToLower(string(encoded))
		for _, bad := range forbiddenTokens {
			if strings.Contains(text, bad) {
				t.Fatalf("directory copy (%s) contains forbidden token %q", locale, bad)
			}
		}
		for _, pat := range forbiddenPatterns {
			if match := pat.FindString(text); match != "" {
				t.Fatalf("directory copy (%s) matches forbidden pattern %q (matched %q)", locale, pat.String(), match)
			}
		}
	}

	// Modify one seeded row and confirm re-seeding NEVER overwrites admin edits.
	if err := db.Model(&model.AIVideoTemplate{}).Where("slug = ?", "perfume-reveal").Updates(map[string]any{
		"title": "管理员自定义标题",
		"plays": int64(999999),
	}).Error; err != nil {
		t.Fatal(err)
	}
	if err := svc.EnsureBuiltinAIVideoTemplates(); err != nil {
		t.Fatalf("second EnsureBuiltinAIVideoTemplates() error = %v", err)
	}
	after, err := svc.repo.AIVideoTemplateBySlug("perfume-reveal")
	if err != nil {
		t.Fatal(err)
	}
	if after.Title != "管理员自定义标题" || after.Plays != 999999 {
		t.Fatalf("seed overwrote existing template: %+v", after)
	}
}

func TestListAIVideoTemplatesFilteringSortingPagination(t *testing.T) {
	svc, db := newAIVideoTemplateTestService(t)
	if err := svc.EnsureBuiltinAIVideoTemplates(); err != nil {
		t.Fatal(err)
	}

	// Category filter
	beautyPage, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Category: "beauty", Locale: "zh-CN"})
	if err != nil {
		t.Fatal(err)
	}
	if beautyPage.Total < 3 || len(beautyPage.Items) != beautyPage.Total {
		t.Fatalf("beauty filter = total %d items %d, want >= 3", beautyPage.Total, len(beautyPage.Items))
	}
	for _, item := range beautyPage.Items {
		if !aiVideoTemplateHasCategory(item.Categories, "beauty") {
			t.Fatalf("item %s does not belong to beauty", item.Slug)
		}
	}
	if beautyPage.Directory == nil || !strings.Contains(beautyPage.Directory.Title, "美妆护肤") {
		t.Fatalf("unexpected beauty directory copy: %+v", beautyPage.Directory)
	}

	// English localization
	enPage, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Query: "Billboard", Locale: "en-US"})
	if err != nil {
		t.Fatal(err)
	}
	if enPage.Total != 1 || enPage.Items[0].Slug != "product-3d-billboard" || enPage.Items[0].Title != "City Corner 3D Billboard" {
		t.Fatalf("english query page = %+v", enPage)
	}
	if enPage.Directory == nil || enPage.Directory.Title != "AI Video Templates" {
		t.Fatalf("unexpected en-US directory copy: %+v", enPage.Directory)
	}

	// Portrait & pet category filters
	portraitPage, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Category: "portrait", Locale: "zh-CN", Limit: 60})
	if err != nil {
		t.Fatal(err)
	}
	if portraitPage.Total < 15 || len(portraitPage.Items) != portraitPage.Total {
		t.Fatalf("portrait filter = total %d items %d, want >= 15", portraitPage.Total, len(portraitPage.Items))
	}
	petPage, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Category: "pet", Locale: "zh-CN", Limit: 60})
	if err != nil {
		t.Fatal(err)
	}
	if petPage.Total != 14 || len(petPage.Items) != 14 {
		t.Fatalf("pet filter = total %d items %d, want 14", petPage.Total, len(petPage.Items))
	}

	// Sort by plays descending
	playsPage, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Sort: "plays", Limit: 60})
	if err != nil {
		t.Fatal(err)
	}
	for i := 1; i < len(playsPage.Items); i++ {
		if playsPage.Items[i].Plays > playsPage.Items[i-1].Plays {
			t.Fatalf("plays sort out of order at %d: %d > %d", i, playsPage.Items[i].Plays, playsPage.Items[i-1].Plays)
		}
	}

	// Period filter (today should return newToday entries)
	todayPage, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Period: "today"})
	if err != nil {
		t.Fatal(err)
	}
	if todayPage.Total == 0 {
		t.Fatal("expected non-empty today period results")
	}

	// Pagination across all 77 items
	seen := map[string]bool{}
	cursor := ""
	pages := 0
	for {
		page, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Sort: "hot", Limit: 5, Cursor: cursor})
		if err != nil {
			t.Fatalf("page %d error = %v", pages, err)
		}
		pages++
		for _, item := range page.Items {
			if seen[item.Slug] {
				t.Fatalf("duplicate slug %s across pages", item.Slug)
			}
			seen[item.Slug] = true
		}
		if page.NextCursor == "" {
			break
		}
		cursor = page.NextCursor
	}
	if len(seen) != 77 || pages != 16 {
		t.Fatalf("paginated total = %d in %d pages, want 77 in 16 pages", len(seen), pages)
	}

	// Disabled template hidden from public listing
	if err := db.Model(&model.AIVideoTemplate{}).Where("slug = ?", "perfume-reveal").Update("enabled", false).Error; err != nil {
		t.Fatal(err)
	}
	afterDisable, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Query: "perfume-reveal"})
	if err != nil {
		t.Fatal(err)
	}
	if afterDisable.Total != 0 {
		t.Fatalf("disabled template leaked into public list: %+v", afterDisable)
	}
}

func TestBuildAIVideoTemplatePrompt(t *testing.T) {
	decoded := aiVideoTemplateDecoded{
		Row: model.AIVideoTemplate{Slug: "perfume-reveal", Title: "香水暖光雾气大片"},
		Prompt: &AIVideoTemplatePrompt{
			Text: "Luxury bottle reveal following @Video with @Image1 centered.",
		},
		Options: defaultAIVideoTemplateOptions(),
	}

	modeA := buildAIVideoTemplatePrompt(decoded, "product", "A", []string{"keep-background-light", "studio-lighting"}, "", "warm amber glow", 1)
	if !strings.Contains(modeA, "Template continuity:") || !strings.Contains(modeA, "warm amber glow") || !strings.Contains(modeA, "Match ambient color temperature") || strings.Contains(modeA, "@Video") || strings.Contains(modeA, "@Image1") {
		t.Fatalf("unexpected mode A prompt: %q", modeA)
	}

	optsB := normalizeAIVideoTemplateSelectedOptions([]string{"keep-background-light", "cinematic-motion"}, decoded.Options, "B")
	for _, id := range optsB {
		if id == "keep-background-light" {
			t.Fatal("keep-background-light must be stripped in mode B")
		}
	}
	modeB := buildAIVideoTemplatePrompt(decoded, "product", "B", optsB, "rainy neon Tokyo alley", "", 1)
	if !strings.Contains(modeB, "rainy neon Tokyo alley") || !strings.Contains(modeB, "Scene adaptation:") {
		t.Fatalf("unexpected mode B prompt: %q", modeB)
	}
}

func TestAIVideoTemplateGenerationValidationAndExecution(t *testing.T) {
	svc, db := newAIVideoTemplateTestService(t)
	if err := svc.EnsureBuiltinAIVideoTemplates(); err != nil {
		t.Fatal(err)
	}
	user, resource := seedTestTemplateUserAndImage(t, db, "tpl-user-1", "tpl-img-1")
	_, otherResource := seedTestTemplateUserAndImage(t, db, "tpl-user-2", "tpl-img-other")

	// Non-image resource
	videoRes := &model.Resource{
		ID: "tpl-vid-1", UserID: user.ID, Kind: "video", Status: model.ResourceStatusReady,
		Provider: "local", ObjectKey: "users/tpl-user-1/video/v.mp4", MimeType: "video/mp4", Size: 1024,
	}
	if err := db.Create(videoRes).Error; err != nil {
		t.Fatal(err)
	}

	// Without configured video model, quote returns Available=false cleanly
	noModelQuote, err := svc.QuoteAIVideoTemplate(user, "perfume-reveal", AIVideoTemplateQuoteRequest{ClipID: "perfume-reveal", Resolution: "720p"})
	if err != nil {
		t.Fatalf("QuoteAIVideoTemplate() without model error = %v", err)
	}
	if noModelQuote.Available || noModelQuote.Seconds != 5 {
		t.Fatalf("unexpected no-model quote: %+v", noModelQuote)
	}

	// Configure a real video channel model + price tier
	seedTestVideoChannelModel(t, db)

	// Guest quote returns Available=false with resolved model & duration
	guestQuote, err := svc.QuoteAIVideoTemplate(nil, "perfume-reveal", AIVideoTemplateQuoteRequest{ClipID: "perfume-reveal", Resolution: "720p"})
	if err != nil {
		t.Fatalf("guest QuoteAIVideoTemplate() error = %v", err)
	}
	if guestQuote.Available || guestQuote.Model == "" || guestQuote.Seconds != 5 {
		t.Fatalf("unexpected guest quote: %+v", guestQuote)
	}

	// Detail includes active video model without price words
	detail, err := svc.GetAIVideoTemplateDetail(user, "perfume-reveal", "zh-CN")
	if err != nil {
		t.Fatalf("GetAIVideoTemplateDetail() error = %v", err)
	}
	if len(detail.Models) != 1 || detail.Models[0].Label != "Seedance Test Video" {
		t.Fatalf("detail models = %+v", detail.Models)
	}

	// Authenticated quote returns real microcredits (5s * 2 credits/s = 10 credits)
	authQuote, err := svc.QuoteAIVideoTemplate(user, "perfume-reveal", AIVideoTemplateQuoteRequest{ClipID: "perfume-reveal", Resolution: "720p"})
	if err != nil {
		t.Fatalf("auth QuoteAIVideoTemplate() error = %v", err)
	}
	if !authQuote.Available || authQuote.AmountMicrocredits != 10*CreditScale || authQuote.AmountCredits != 10 || authQuote.Seconds != 5 {
		t.Fatalf("auth quote = %+v, want 10 credits (10_000_000 microcredits) for 5s", authQuote)
	}

	// Validation rejections
	longExtra := strings.Repeat("好", 201)
	invalidCases := []struct {
		name string
		req  AIVideoTemplateGenerationRequest
	}{
		{"empty images", AIVideoTemplateGenerationRequest{ClipID: "perfume-reveal", Mode: "A"}},
		{"data url", AIVideoTemplateGenerationRequest{ClipID: "perfume-reveal", Images: []string{"data:image/png;base64,abc"}, Mode: "A"}},
		{"other user resource", AIVideoTemplateGenerationRequest{ClipID: "perfume-reveal", Images: []string{otherResource.ID}, Mode: "A"}},
		{"non-image resource", AIVideoTemplateGenerationRequest{ClipID: "perfume-reveal", Images: []string{videoRes.ID}, Mode: "A"}},
		{"invalid mode", AIVideoTemplateGenerationRequest{ClipID: "perfume-reveal", Images: []string{resource.ID}, Mode: "Z"}},
		{"extra too long", AIVideoTemplateGenerationRequest{ClipID: "perfume-reveal", Images: []string{resource.ID}, Mode: "A", Extra: longExtra}},
		{"invalid clipId", AIVideoTemplateGenerationRequest{ClipID: "non-existent-clip", Images: []string{resource.ID}, Mode: "A"}},
	}
	for _, tc := range invalidCases {
		if _, err := svc.QuoteAIVideoTemplateGeneration(user.ID, "perfume-reveal", tc.req); err == nil {
			t.Fatalf("case %q: expected validation error, got nil", tc.name)
		}
	}

	// Valid generation quote + real CreateTask execution
	genReq := AIVideoTemplateGenerationRequest{
		ClipID:      "perfume-reveal",
		Images:      []string{resource.ID},
		Mode:        "A",
		Replacement: "product",
		OptionIDs:   []string{"keep-background-light", "studio-lighting"},
		Resolution:  "720p",
		Extra:       "柔和琥珀逆光",
	}
	confirm, err := svc.QuoteAIVideoTemplateGeneration(user.ID, "perfume-reveal", genReq)
	if err != nil {
		t.Fatalf("QuoteAIVideoTemplateGeneration() error = %v", err)
	}
	if confirm.RequestKey == "" || confirm.AmountMicrocredits != 10*CreditScale {
		t.Fatalf("confirmation = %+v", confirm)
	}

	beforeRow, err := svc.repo.AIVideoTemplateBySlug("perfume-reveal")
	if err != nil {
		t.Fatal(err)
	}
	genReq.PriceConfirmation = confirm
	task, err := svc.CreateAIVideoTemplateGeneration(user.ID, "perfume-reveal", genReq, "trace-1", "req-1")
	if err != nil {
		t.Fatalf("CreateAIVideoTemplateGeneration() error = %v", err)
	}
	if task.ID == "" || task.Type != "canvas_video" || task.Operation != "image_to_video" || task.Status != model.TaskStatusQueued || task.BillingOrderID == "" {
		t.Fatalf("unexpected created task: %+v", task)
	}

	afterRow, err := svc.repo.AIVideoTemplateBySlug("perfume-reveal")
	if err != nil {
		t.Fatal(err)
	}
	if afterRow.Plays != beforeRow.Plays+1 {
		t.Fatalf("plays = %d, want %d", afterRow.Plays, beforeRow.Plays+1)
	}
}

func TestAIVideoTemplateAdminCRUDAndAudit(t *testing.T) {
	svc, db := newAIVideoTemplateTestService(t)
	admin := &model.User{ID: "admin-1", Username: "admin-1", Role: model.UserRoleAdmin, Status: model.UserStatusActive}
	member := &model.User{ID: "member-1", Username: "member-1", Role: model.UserRoleUser, Status: model.UserStatusActive}

	if _, err := svc.AdminListAIVideoTemplates(member); err == nil {
		t.Fatal("non-admin must be rejected from AdminListAIVideoTemplates")
	}

	created, err := svc.AdminCreateAIVideoTemplate(admin, AIVideoTemplateAdminInput{
		Slug:        "custom-coffee-shot",
		Title:       "手工拉花特写",
		Headline:    "咖啡馆柔和晨光拉花镜头",
		Categories:  []string{"food", "lifestyle"},
		HeatStage:   "new",
		AspectRatio: "9:16",
		CoverURL:    "/ai-video-templates/refvid/food-pour-steam.jpg",
		PreviewURL:  "/ai-video-templates/refvid/food-pour-steam.mp4",
	})
	if err != nil {
		t.Fatalf("AdminCreateAIVideoTemplate() error = %v", err)
	}
	if created.Slug != "custom-coffee-shot" || !created.Enabled || len(created.Clips) != 1 || len(created.Slots) != 1 {
		t.Fatalf("created = %+v", created)
	}

	updated, err := svc.AdminUpdateAIVideoTemplate(admin, "custom-coffee-shot", AIVideoTemplateAdminInput{
		Title:      "手工拉花特写升级版",
		Categories: []string{"food"},
		CoverURL:   "/ai-video-templates/refvid/food-pour-steam.jpg",
		PreviewURL: "/ai-video-templates/refvid/food-pour-steam.mp4",
	})
	if err != nil {
		t.Fatalf("AdminUpdateAIVideoTemplate() error = %v", err)
	}
	if updated.Title != "手工拉花特写升级版" {
		t.Fatalf("updated title = %q", updated.Title)
	}

	disabled, err := svc.AdminSetAIVideoTemplateEnabled(admin, "custom-coffee-shot", false)
	if err != nil {
		t.Fatalf("AdminSetAIVideoTemplateEnabled() error = %v", err)
	}
	if disabled.Enabled {
		t.Fatal("expected template to be disabled")
	}
	if _, err := svc.GetAIVideoTemplateDetail(member, "custom-coffee-shot", "zh-CN"); err == nil {
		t.Fatal("disabled template must return not found for non-admin")
	}

	if err := svc.AdminDeleteAIVideoTemplate(admin, "custom-coffee-shot"); err != nil {
		t.Fatalf("AdminDeleteAIVideoTemplate() error = %v", err)
	}
	if err := svc.AdminDeleteAIVideoTemplate(admin, "custom-coffee-shot"); err == nil {
		t.Fatal("deleting missing template should return error")
	}

	var auditCount int64
	if err := db.Model(&model.AdminAuditEvent{}).Where("target_type = ? AND target_id = ?", "ai_video_template", "custom-coffee-shot").Count(&auditCount).Error; err != nil {
		t.Fatal(err)
	}
	if auditCount != 4 {
		t.Fatalf("audit count = %d, want 4 (create/update/disable/delete)", auditCount)
	}
}

func TestEnsureCommunityAIVideoTemplatesCatalogLoadingAndIdempotency(t *testing.T) {
	svc, db := newAIVideoTemplateTestService(t)

	// Missing catalog.json should succeed cleanly with zero inserted rows.
	if err := svc.EnsureCommunityAIVideoTemplates(); err != nil {
		t.Fatalf("EnsureCommunityAIVideoTemplates() without catalog error = %v", err)
	}
	initialRows, err := svc.repo.ListAIVideoTemplates(true)
	if err != nil {
		t.Fatal(err)
	}
	if len(initialRows) != 0 {
		t.Fatalf("rows without catalog = %d, want 0", len(initialRows))
	}

	mediaDir := filepath.Join(svc.dataDir, "ai-video-templates-media")
	if err := os.MkdirAll(mediaDir, 0o755); err != nil {
		t.Fatal(err)
	}
	catalogPath := filepath.Join(mediaDir, "catalog.json")

	wrapperPayload := map[string]any{
		"items": []communityAIVideoTemplateEntry{
			{
				Slug:               "comm-cinema-neon-rain",
				Title:              "霓虹雨夜电影感长镜",
				Headline:           "赛博雨夜街头霓虹倒影缓缓推进",
				Summary:            "35mm 电影胶片色调配合雨夜霓虹反光，打造富有叙事张力的电影感开场。",
				Categories:         []string{"cinema", "creative", "unknown-cat"},
				HeatStage:          "peak",
				Plays:              95200,
				Likes:              8410,
				AspectRatio:        "16:9",
				DurationMs:         6000,
				Width:              1280,
				Height:             720,
				CoverURL:           "/ai-video-templates/community/cinema-neon-rain.jpg",
				PreviewURL:         "/ai-video-templates/community/cinema-neon-rain.mp4",
				ReplacementDefault: "person",
				ReplacementChoices: []string{"person", "person_background"},
				PromptText:         "Following @Video rain-slicked neon tracking shot featuring @Image1 walking beneath glowing signs.",
				Attribution:        "OpenCinema · CC BY 4.0",
				AttributionURL:     "https://example.org/cinema-neon-rain",
				SortOrder:          1010,
			},
			{
				Slug:               "comm-anime-sakura-wind",
				Title:              "樱花纷飞二次元风动",
				Headline:           "春日晴空樱瓣掠过动漫主角衣袂",
				Summary:            "通透赛璐璐光影结合柔和樱花花瓣漂浮轨迹，让二次元角色自然灵动起来。",
				Categories:         []string{"anime"},
				HeatStage:          "rising",
				Plays:              88400,
				Likes:              7920,
				AspectRatio:        "9:16",
				DurationMs:         5000,
				CoverURL:           "/ai-video-templates/community/anime-sakura-wind.jpg",
				PreviewURL:         "/ai-video-templates/community/anime-sakura-wind.mp4",
				ReplacementDefault: "",
				PromptText:         "Following @Video anime sakura breeze glide starring @Image1 under bright spring sky.",
				Attribution:        "OpenAnime · MIT",
				SortOrder:          1020,
			},
			{
				Slug:               "comm-fallback-defaults",
				Title:              "极简流光粒子转场",
				Summary:            "轻盈光带环绕主体缓缓旋转。",
				Categories:         []string{"not-a-valid-category"},
				HeatStage:          "invalid-stage",
				CoverURL:           "/ai-video-templates/community/fallback-defaults.jpg",
				PreviewURL:         "/ai-video-templates/community/fallback-defaults.mp4",
				ReplacementDefault: "invalid-replacement",
			},
			{
				// Duplicate slug inside catalog must be skipped cleanly.
				Slug:       "comm-cinema-neon-rain",
				Title:      "重复条目应跳过",
				CoverURL:   "/ai-video-templates/community/dup.jpg",
				PreviewURL: "/ai-video-templates/community/dup.mp4",
			},
			{
				// Invalid external URL must be rejected.
				Slug:       "comm-bad-external-url",
				Title:      "非法外链媒体",
				Categories: []string{"cinema"},
				CoverURL:   "https://evil.example.com/cover.jpg",
				PreviewURL: "/ai-video-templates/community/bad.mp4",
			},
			{
				// Path traversal URL must be rejected.
				Slug:       "comm-bad-traversal-url",
				Title:      "路径穿越媒体",
				Categories: []string{"anime"},
				CoverURL:   "/ai-video-templates/../secret.jpg",
				PreviewURL: "/ai-video-templates/community/bad2.mp4",
			},
			{
				// Forbidden price/cost token in title/summary must be rejected.
				Slug:       "comm-price-copy-zh",
				Title:      "限时免费爆款模板",
				Headline:   "仅需 ¥9.9 会员套餐优惠",
				Categories: []string{"cinema"},
				CoverURL:   "/ai-video-templates/community/price.jpg",
				PreviewURL: "/ai-video-templates/community/price.mp4",
			},
			{
				// Forbidden currency token in summary must be rejected.
				Slug:       "comm-price-copy-usd",
				Title:      "霓虹电影开场",
				Summary:    "Originally listed at 19 USD for promo.",
				Categories: []string{"cinema"},
				CoverURL:   "/ai-video-templates/community/price-usd.jpg",
				PreviewURL: "/ai-video-templates/community/price-usd.mp4",
			},
			{
				// Invalid slug must be rejected.
				Slug:       "Invalid_Slug!",
				Title:      "非法标识",
				CoverURL:   "/ai-video-templates/community/bad-slug.jpg",
				PreviewURL: "/ai-video-templates/community/bad-slug.mp4",
			},
		},
	}
	encodedWrapper, err := json.Marshal(wrapperPayload)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(catalogPath, encodedWrapper, 0o644); err != nil {
		t.Fatal(err)
	}

	if err := svc.EnsureCommunityAIVideoTemplates(); err != nil {
		t.Fatalf("first EnsureCommunityAIVideoTemplates() error = %v", err)
	}

	rows, err := svc.repo.ListAIVideoTemplates(true)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 3 {
		t.Fatalf("inserted community template count = %d, want 3", len(rows))
	}

	// Verify cinema detail & metadata
	cinemaDetail, err := svc.GetAIVideoTemplateDetail(nil, "comm-cinema-neon-rain", "zh-CN")
	if err != nil {
		t.Fatalf("GetAIVideoTemplateDetail(cinema) error = %v", err)
	}
	if !cinemaDetail.IsBuiltin || !cinemaDetail.Enabled || len(cinemaDetail.Clips) != 1 || len(cinemaDetail.Slots) == 0 || len(cinemaDetail.Options) == 0 || cinemaDetail.Prompt == nil {
		t.Fatalf("unexpected cinema detail structure: %+v", cinemaDetail)
	}
	if !strings.Contains(cinemaDetail.Prompt.Text, "rain-slicked neon") {
		t.Fatalf("unexpected cinema prompt: %+v", cinemaDetail.Prompt)
	}
	if zh, ok := cinemaDetail.Content["zh-CN"]; !ok || zh.Title != "霓虹雨夜电影感长镜" || len(zh.Sections) < 3 {
		t.Fatalf("unexpected zh-CN content: %+v", cinemaDetail.Content)
	}

	// Verify anime fallback replacement defaulted to person
	animeRow, err := svc.repo.AIVideoTemplateBySlug("comm-anime-sakura-wind")
	if err != nil {
		t.Fatal(err)
	}
	if animeRow.ReplacementDefault != "person" {
		t.Fatalf("anime ReplacementDefault = %q, want person", animeRow.ReplacementDefault)
	}

	// Verify unknown category/replacement fallback to creative/product
	fallbackRow, err := svc.repo.AIVideoTemplateBySlug("comm-fallback-defaults")
	if err != nil {
		t.Fatal(err)
	}
	fallbackDecoded := decodeAIVideoTemplateRow(*fallbackRow)
	if len(fallbackDecoded.Categories) != 1 || fallbackDecoded.Categories[0] != "creative" {
		t.Fatalf("fallback categories = %+v, want [creative]", fallbackDecoded.Categories)
	}
	if fallbackRow.ReplacementDefault != "product" || fallbackRow.HeatStage != "rising" {
		t.Fatalf("fallback defaults = replacement:%q heat:%q", fallbackRow.ReplacementDefault, fallbackRow.HeatStage)
	}

	// Verify rejected entries were not inserted
	for _, rejected := range []string{"comm-bad-external-url", "comm-bad-traversal-url", "comm-price-copy-zh", "comm-price-copy-usd"} {
		if _, err := svc.repo.AIVideoTemplateBySlug(rejected); err == nil {
			t.Fatalf("rejected community template %q was unexpectedly inserted", rejected)
		}
	}

	// Verify ListAIVideoTemplates filters cinema and anime accurately
	cinemaPage, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Category: "cinema", Locale: "zh-CN"})
	if err != nil {
		t.Fatal(err)
	}
	if cinemaPage.Total != 1 || len(cinemaPage.Items) != 1 || cinemaPage.Items[0].Slug != "comm-cinema-neon-rain" {
		t.Fatalf("cinema filter page = %+v", cinemaPage)
	}

	animePage, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Category: "anime", Locale: "zh-CN"})
	if err != nil {
		t.Fatal(err)
	}
	if animePage.Total != 1 || len(animePage.Items) != 1 || animePage.Items[0].Slug != "comm-anime-sakura-wind" {
		t.Fatalf("anime filter page = %+v", animePage)
	}

	// Modify an inserted template and re-run with a top-level JSON array containing existing + 1 new entry.
	if err := db.Model(&model.AIVideoTemplate{}).Where("slug = ?", "comm-cinema-neon-rain").Updates(map[string]any{
		"title": "管理员精修电影模板",
		"plays": int64(777777),
	}).Error; err != nil {
		t.Fatal(err)
	}

	arrayPayload := []communityAIVideoTemplateEntry{
		{
			Slug:       "comm-cinema-neon-rain",
			Title:      "原始标题不应覆盖",
			Categories: []string{"cinema"},
			CoverURL:   "/ai-video-templates/community/cinema-neon-rain.jpg",
			PreviewURL: "/ai-video-templates/community/cinema-neon-rain.mp4",
		},
		{
			Slug:       "comm-anime-mecha-launch",
			Title:      "机甲出击燃向镜头",
			Headline:   "机库红光警报与蒸汽推进",
			Summary:    "热血二次元机甲起飞镜头，光影层次分明。",
			Categories: []string{"anime", "cinema"},
			CoverURL:   "/ai-video-templates/community/anime-mecha-launch.jpg",
			PreviewURL: "/ai-video-templates/community/anime-mecha-launch.mp4",
		},
	}
	encodedArray, err := json.Marshal(arrayPayload)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(catalogPath, encodedArray, 0o644); err != nil {
		t.Fatal(err)
	}

	if err := svc.EnsureCommunityAIVideoTemplates(); err != nil {
		t.Fatalf("second EnsureCommunityAIVideoTemplates() error = %v", err)
	}

	afterEdit, err := svc.repo.AIVideoTemplateBySlug("comm-cinema-neon-rain")
	if err != nil {
		t.Fatal(err)
	}
	if afterEdit.Title != "管理员精修电影模板" || afterEdit.Plays != 777777 {
		t.Fatalf("community sync overwrote existing template: %+v", afterEdit)
	}

	cinemaPage2, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Category: "cinema", Locale: "zh-CN"})
	if err != nil {
		t.Fatal(err)
	}
	animePage2, err := svc.ListAIVideoTemplates(AIVideoTemplateListFilter{Category: "anime", Locale: "zh-CN"})
	if err != nil {
		t.Fatal(err)
	}
	if cinemaPage2.Total != 2 || animePage2.Total != 2 {
		t.Fatalf("expected cinema=2 anime=2 after incremental sync, got cinema=%d anime=%d", cinemaPage2.Total, animePage2.Total)
	}

	// Verify 1,000+ entries batch insert and idempotent re-run stay fast and handle long slugs safely.
	t.Run("batch_1000_entries_idempotent", func(t *testing.T) {
		svcBatch, _ := newAIVideoTemplateTestService(t)
		batchDir := filepath.Join(svcBatch.dataDir, "ai-video-templates-media")
		if err := os.MkdirAll(batchDir, 0o755); err != nil {
			t.Fatal(err)
		}
		entries := make([]communityAIVideoTemplateEntry, 0, 1005)
		for i := 0; i < 1005; i++ {
			cat := "cinema"
			if i%2 == 1 {
				cat = "anime"
			}
			slug := fmt.Sprintf("comm-bulk-template-%04d", i)
			if i == 0 {
				// > 64 char slug verifies deterministic hashed ID stays within varchar(64).
				slug = "comm-bulk-very-long-community-template-slug-for-id-length-safety-check-0000"
			}
			entries = append(entries, communityAIVideoTemplateEntry{
				Slug:       slug,
				Title:      fmt.Sprintf("社区精选运镜模板 %04d", i),
				Headline:   "电影感运镜参考短片",
				Summary:    "流畅稳定的参考运镜模板，适合快速复刻画面质感。",
				Categories: []string{cat},
				CoverURL:   fmt.Sprintf("/ai-video-templates/community/bulk-%04d.jpg", i),
				PreviewURL: fmt.Sprintf("/ai-video-templates/community/bulk-%04d.mp4", i),
				Plays:      int64(1000 + i),
				Likes:      int64(100 + i),
			})
		}
		raw, err := json.Marshal(entries)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(batchDir, "catalog.json"), raw, 0o644); err != nil {
			t.Fatal(err)
		}

		if err := svcBatch.EnsureCommunityAIVideoTemplates(); err != nil {
			t.Fatalf("bulk first sync error = %v", err)
		}
		allRows, err := svcBatch.repo.ListAIVideoTemplates(true)
		if err != nil {
			t.Fatal(err)
		}
		if len(allRows) != 1005 {
			t.Fatalf("bulk count = %d, want 1005", len(allRows))
		}
		for _, r := range allRows {
			if len(r.ID) > 64 {
				t.Fatalf("template %s ID length %d exceeds 64", r.Slug, len(r.ID))
			}
		}

		if err := svcBatch.EnsureCommunityAIVideoTemplates(); err != nil {
			t.Fatalf("bulk second idempotent sync error = %v", err)
		}
		page, err := svcBatch.ListAIVideoTemplates(AIVideoTemplateListFilter{Category: "cinema", Limit: 60})
		if err != nil {
			t.Fatal(err)
		}
		if page.Total != 503 || len(page.Items) != 60 || page.NextCursor != "60" {
			t.Fatalf("bulk cinema page = total:%d items:%d cursor:%q", page.Total, len(page.Items), page.NextCursor)
		}
	})
}
