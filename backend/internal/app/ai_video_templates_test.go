package app

import (
	"encoding/json"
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
	if len(rows) != 71 {
		t.Fatalf("seeded template count = %d, want 71", len(rows))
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

	// Pagination across all 71 items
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
	if len(seen) != 71 || pages != 15 {
		t.Fatalf("paginated total = %d in %d pages, want 71 in 15 pages", len(seen), pages)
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
