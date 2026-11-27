package app

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"yingce/backend/internal/model"
	"yingce/backend/internal/repository"
)

const (
	communityAIVideoTemplatesDirName   = "ai-video-templates-media"
	communityAIVideoTemplatesCatalog   = "catalog.json"
	communityAIVideoTemplatesBatchSize = 30
	communityAIVideoDefaultAttribution = "Community · CC BY 4.0"
)

type communityAIVideoTemplateEntry struct {
	Slug               string   `json:"slug"`
	Title              string   `json:"title"`
	Headline           string   `json:"headline"`
	Summary            string   `json:"summary"`
	Categories         []string `json:"categories"`
	HeatStage          string   `json:"heatStage"`
	Plays              int64    `json:"plays"`
	Likes              int64    `json:"likes"`
	AspectRatio        string   `json:"aspectRatio"`
	DurationMs         int      `json:"durationMs"`
	Width              int      `json:"width"`
	Height             int      `json:"height"`
	CoverURL           string   `json:"coverUrl"`
	PreviewURL         string   `json:"previewUrl"`
	ReplacementDefault string   `json:"replacementDefault"`
	ReplacementChoices []string `json:"replacementChoices"`
	PromptText         string   `json:"promptText"`
	Attribution        string   `json:"attribution"`
	AttributionURL     string   `json:"attributionUrl"`
	SortOrder          int      `json:"sortOrder"`
}

var communityAllowedAIVideoTemplateCategories = map[string]bool{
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
	"cinema":    true,
	"anime":     true,
}

var communityForbiddenPriceTokens = []string{
	"$", "¥", "￥",
	"usd", "cny", "rmb",
	"元/", "块钱", "定价", "售价", "收费", "免费", "套餐", "会员", "优惠", "折扣",
	"价格", "便宜", "低价", "划算", "订阅", "积分", "余额", "省积分", "更省", "byok",
}

var communityForbiddenPricePatterns = []*regexp.Regexp{
	regexp.MustCompile(`\d+\s*(?:元|块)`),
	regexp.MustCompile(`\bprice\b`),
	regexp.MustCompile(`\bpricing\b`),
	regexp.MustCompile(`\bfree to try\b`),
	regexp.MustCompile(`\bfree trial\b`),
}

// EnsureCommunityAIVideoTemplates 从持久化数据目录加载社区来源的 AI 视频模板目录（catalog.json），
// 仅幂等补齐缺失 slug，绝不覆盖管理员已修改的记录。
func (s *Service) EnsureCommunityAIVideoTemplates() error {
	if strings.TrimSpace(s.dataDir) == "" {
		return nil
	}
	catalogPath := filepath.Join(s.dataDir, communityAIVideoTemplatesDirName, communityAIVideoTemplatesCatalog)
	raw, err := os.ReadFile(catalogPath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) || os.IsNotExist(err) {
			return nil
		}
		return fmt.Errorf("read community ai video templates catalog: %w", err)
	}

	entries, err := parseCommunityAIVideoTemplateCatalog(raw)
	if err != nil {
		return fmt.Errorf("parse community ai video templates catalog: %w", err)
	}
	if len(entries) == 0 {
		slog.Info("community ai video templates synced", "catalogTotal", 0, "inserted", 0, "skipped", 0)
		return nil
	}

	existingRows, err := s.repo.ListAIVideoTemplates(true)
	if err != nil {
		return fmt.Errorf("load existing ai video templates: %w", err)
	}
	seenSlugs := make(map[string]struct{}, len(existingRows)+len(entries))
	for _, row := range existingRows {
		seenSlugs[row.Slug] = struct{}{}
	}

	now := time.Now().UTC()
	missing := make([]model.AIVideoTemplate, 0, len(entries))
	existingCount := 0
	rejectedCount := 0

	for idx, entry := range entries {
		slug := strings.ToLower(strings.TrimSpace(entry.Slug))
		if !validAIVideoTemplateSlug(slug) {
			rejectedCount++
			continue
		}
		if _, exists := seenSlugs[slug]; exists {
			existingCount++
			continue
		}
		row, ok := buildCommunityAIVideoTemplateModel(entry, slug, idx, now)
		if !ok {
			rejectedCount++
			continue
		}
		seenSlugs[slug] = struct{}{}
		missing = append(missing, row)
	}

	inserted := 0
	if len(missing) > 0 {
		inserted, err = s.insertMissingCommunityAIVideoTemplates(missing)
		if err != nil {
			return fmt.Errorf("insert community ai video templates: %w", err)
		}
	}

	skipped := len(entries) - inserted
	slog.Info(
		"community ai video templates synced",
		"catalogTotal", len(entries),
		"inserted", inserted,
		"skipped", skipped,
		"existing", existingCount,
		"rejected", rejectedCount,
	)
	return nil
}

func (s *Service) insertMissingCommunityAIVideoTemplates(missing []model.AIVideoTemplate) (int, error) {
	txErr := s.repo.Transaction(func(tx *repository.Repository) error {
		for start := 0; start < len(missing); start += communityAIVideoTemplatesBatchSize {
			end := start + communityAIVideoTemplatesBatchSize
			if end > len(missing) {
				end = len(missing)
			}
			batch := missing[start:end]
			if err := tx.Create(&batch); err != nil {
				return err
			}
		}
		return nil
	})
	if txErr == nil {
		return len(missing), nil
	}

	// 并发启动时若批次写入命中唯一索引冲突，回退到逐条 ON CONFLICT DO NOTHING 幂等写入。
	inserted := 0
	for i := range missing {
		created, err := s.repo.SeedAIVideoTemplateIfMissing(&missing[i])
		if err != nil {
			return inserted, fmt.Errorf("seed community ai video template %s: %w", missing[i].Slug, err)
		}
		if created {
			inserted++
		}
	}
	return inserted, nil
}

func parseCommunityAIVideoTemplateCatalog(raw []byte) ([]communityAIVideoTemplateEntry, error) {
	trimmed := bytes.TrimSpace(bytes.TrimPrefix(raw, []byte{0xEF, 0xBB, 0xBF}))
	if len(trimmed) == 0 {
		return nil, nil
	}
	switch trimmed[0] {
	case '[':
		var entries []communityAIVideoTemplateEntry
		if err := json.Unmarshal(trimmed, &entries); err != nil {
			return nil, err
		}
		return entries, nil
	case '{':
		var wrapper struct {
			Items []communityAIVideoTemplateEntry `json:"items"`
		}
		if err := json.Unmarshal(trimmed, &wrapper); err != nil {
			return nil, err
		}
		return wrapper.Items, nil
	default:
		return nil, errors.New("catalog.json must be a JSON array or an object with items")
	}
}

func buildCommunityAIVideoTemplateModel(entry communityAIVideoTemplateEntry, slug string, index int, now time.Time) (model.AIVideoTemplate, bool) {
	title := strings.TrimSpace(entry.Title)
	if title == "" || utf8.RuneCountInString(title) > 200 {
		return model.AIVideoTemplate{}, false
	}
	headline := truncateRunes(strings.TrimSpace(entry.Headline), 300)
	summary := strings.TrimSpace(entry.Summary)
	if summary == "" {
		summary = firstNonEmpty(headline, title)
	}
	if headline == "" {
		headline = truncateRunes(summary, 300)
	}

	if hasCommunityForbiddenPriceCopy(title, headline, summary) {
		return model.AIVideoTemplate{}, false
	}

	coverURL := strings.TrimSpace(entry.CoverURL)
	previewURL := strings.TrimSpace(entry.PreviewURL)
	if !isSafeCommunityMediaURL(coverURL) || !isSafeCommunityMediaURL(previewURL) {
		return model.AIVideoTemplate{}, false
	}

	categories := normalizeCommunityAIVideoTemplateCategories(entry.Categories)
	replacementDefault := normalizeCommunityReplacementDefault(entry.ReplacementDefault, categories)
	replacementChoices := normalizeCommunityReplacementChoices(entry.ReplacementChoices, replacementDefault)

	heatStage := strings.ToLower(strings.TrimSpace(entry.HeatStage))
	if !validAIVideoTemplateHeatStage(heatStage) {
		heatStage = "rising"
	}

	aspectRatio := normalizeCommunityAspectRatio(entry.AspectRatio, entry.Width, entry.Height)
	width, height := entry.Width, entry.Height
	if width <= 0 || height <= 0 {
		width, height = defaultDimensionsForAspectRatio(aspectRatio)
	}
	durationMs := int64(entry.DurationMs)
	if durationMs <= 0 {
		durationMs = 5000
	}

	plays := max(entry.Plays, 0)
	likes := max(entry.Likes, 0)
	sortOrder := entry.SortOrder
	if sortOrder <= 0 {
		sortOrder = 1000 + index
	}

	attribution := truncateRunes(strings.TrimSpace(entry.Attribution), 300)
	if attribution == "" {
		attribution = communityAIVideoDefaultAttribution
	}
	attributionURL := strings.TrimSpace(entry.AttributionURL)
	if attributionURL != "" && (!safeAIVideoTemplateURL(attributionURL) || len(attributionURL) > 500) {
		attributionURL = ""
	}

	promptText := strings.TrimSpace(entry.PromptText)
	if promptText == "" {
		promptText = fmt.Sprintf(
			"Follow @Video camera motion, lighting, and pacing while showcasing the subject from @Image1 cleanly in %s framing.",
			aspectRatio,
		)
	}

	clip := AIVideoTemplateClip{
		ID:         slug,
		Title:      title,
		Plays:      plays,
		Likes:      likes,
		DurationMs: durationMs,
		Width:      width,
		Height:     height,
		CoverURL:   coverURL,
		PreviewURL: previewURL,
		FullURL:    previewURL,
		UploadDate: now.Format("2006-01-02"),
	}

	slots := buildCommunityAIVideoTemplateSlots(replacementDefault, replacementChoices, promptText)
	options := defaultAIVideoTemplateOptions()
	if replacementDefault == "person" || replacementDefault == "person_background" {
		options = personTemplateOptions()
	}

	refs := make([]AIVideoTemplatePromptReference, 0, len(slots)+1)
	refs = append(refs, AIVideoTemplatePromptReference{
		Token:  "@Video",
		Kind:   "video",
		ClipID: clip.ID,
	})
	for i, slot := range slots {
		refs = append(refs, AIVideoTemplatePromptReference{
			Token: fmt.Sprintf("@Image%d", i+1),
			Kind:  "image",
			Slot:  slot.Name,
		})
	}

	prompt := AIVideoTemplatePrompt{
		Text:        promptText,
		DisplayText: summary,
		References:  refs,
	}

	useCases, steps, tips := buildCommunityGuideCopy(categories, replacementDefault)
	sources := []AIVideoTemplateContentSource{}
	if attribution != "" {
		sources = append(sources, AIVideoTemplateContentSource{
			Title: attribution,
			URL:   attributionURL,
		})
	}

	content := map[string]AIVideoTemplateContent{
		"zh-CN": {
			Title:          title,
			Headline:       headline,
			SEOTitle:       title + " · AI 视频模板",
			SEODescription: summary,
			Summary:        summary,
			Facts: &AIVideoTemplateContentFacts{
				OriginalCreator: attribution,
				FirstPosted:     now.Format("2006-01-02"),
				Sound:           "支持自然氛围音效",
				Platform:        "社区精选视频模板",
			},
			Sections: []AIVideoTemplateContentSection{
				{
					ID:       "how",
					Question: "如何使用「" + title + "」模板？",
					Answer:   summary,
					Steps:    steps,
				},
				{
					ID:       "what",
					Question: "适用场景与镜头亮点",
					Answer:   summary,
					Points:   useCases,
				},
				{
					ID:       "tips",
					Question: "选图与出片小贴士",
					Points:   tips,
				},
			},
			FAQ: []AIVideoTemplateQA{
				{
					Question: "如何让生成视频更贴合参考镜头的节奏？",
					Answer:   "推荐上传光线均匀、主体完整清晰的正面或四分之三角度照片，并优先保持模式 A 延续原片运镜与光影氛围。",
				},
			},
			Sources: sources,
		},
	}

	publishedAt := now
	return model.AIVideoTemplate{
		ID:                     communityAIVideoTemplateID(slug),
		Slug:                   slug,
		Title:                  title,
		Headline:               headline,
		CategoriesJSON:         mustMarshalJSON(categories, "[]"),
		HeatStage:              heatStage,
		Plays:                  plays,
		Likes:                  likes,
		NewToday:               false,
		AspectRatio:            aspectRatio,
		CoverURL:               coverURL,
		PreviewURL:             previewURL,
		ReplacementDefault:     replacementDefault,
		ReplacementChoicesJSON: mustMarshalJSON(replacementChoices, "[]"),
		ClipsJSON:              mustMarshalJSON([]AIVideoTemplateClip{clip}, "[]"),
		SlotsJSON:              mustMarshalJSON(slots, "[]"),
		OptionsJSON:            mustMarshalJSON(options, "[]"),
		PromptJSON:             mustMarshalJSON(prompt, "{}"),
		ContentJSON:            mustMarshalJSON(content, "{}"),
		Attribution:            attribution,
		AttributionURL:         attributionURL,
		DefaultModel:           "",
		Enabled:                true,
		SortOrder:              sortOrder,
		IsBuiltin:              true,
		PublishedAt:            publishedAt,
		CreatedAt:              publishedAt,
		UpdatedAt:              now,
	}, true
}

func communityAIVideoTemplateID(slug string) string {
	const prefix = "comm-aivt-"
	if len(prefix)+len(slug) <= 64 {
		return prefix + slug
	}
	sum := sha256.Sum256([]byte(slug))
	return prefix + hex.EncodeToString(sum[:16])
}

func isSafeCommunityMediaURL(raw string) bool {
	if !strings.HasPrefix(raw, "/ai-video-templates/") {
		return false
	}
	if !safeAIVideoTemplateURL(raw) {
		return false
	}
	if strings.Contains(raw, "..") || strings.Contains(raw, "\\") || strings.ContainsAny(raw, "\r\n\t ") {
		return false
	}
	return len(raw) > len("/ai-video-templates/")
}

func hasCommunityForbiddenPriceCopy(parts ...string) bool {
	blob := strings.ToLower(strings.Join(parts, " "))
	for _, token := range communityForbiddenPriceTokens {
		if strings.Contains(blob, token) {
			return true
		}
	}
	for _, pattern := range communityForbiddenPricePatterns {
		if pattern.MatchString(blob) {
			return true
		}
	}
	return false
}

func normalizeCommunityAIVideoTemplateCategories(raw []string) []string {
	seen := make(map[string]bool, len(raw))
	out := make([]string, 0, len(raw))
	for _, item := range raw {
		cat := strings.ToLower(strings.TrimSpace(item))
		if !communityAllowedAIVideoTemplateCategories[cat] || seen[cat] {
			continue
		}
		seen[cat] = true
		out = append(out, cat)
	}
	if len(out) == 0 {
		return []string{"creative"}
	}
	return out
}

func normalizeCommunityReplacementDefault(raw string, categories []string) string {
	if normalized, err := normalizeAIVideoTemplateReplacement(raw, ""); err == nil && strings.TrimSpace(raw) != "" {
		return normalized
	}
	for _, cat := range categories {
		switch cat {
		case "portrait", "anime":
			return "person"
		case "pet":
			return "pet"
		}
	}
	return "product"
}

func normalizeCommunityReplacementChoices(raw []string, replacementDefault string) []string {
	seen := make(map[string]bool, len(raw)+2)
	out := make([]string, 0, len(raw)+2)
	for _, item := range raw {
		if strings.TrimSpace(item) == "" {
			continue
		}
		normalized, err := normalizeAIVideoTemplateReplacement(item, "")
		if err != nil || seen[normalized] {
			continue
		}
		seen[normalized] = true
		out = append(out, normalized)
	}
	if len(out) == 0 {
		switch replacementDefault {
		case "person":
			return []string{"person", "person_background"}
		case "person_background":
			return []string{"person_background", "person"}
		case "pet":
			return []string{"pet", "background"}
		case "background":
			return []string{"background", "product"}
		default:
			return []string{"product", "background"}
		}
	}
	if !seen[replacementDefault] {
		out = append([]string{replacementDefault}, out...)
	}
	return out
}

func normalizeCommunityAspectRatio(raw string, width, height int) string {
	ratio := strings.TrimSpace(raw)
	if ratio != "" && len(ratio) <= 16 {
		return ratio
	}
	if width > 0 && height > 0 {
		switch {
		case width > height:
			return "16:9"
		case width == height:
			return "1:1"
		default:
			return "9:16"
		}
	}
	return "9:16"
}

func buildCommunityAIVideoTemplateSlots(replacementDefault string, replacementChoices []string, promptText string) []AIVideoTemplateSlot {
	labelSuffix := "product"
	switch replacementDefault {
	case "person", "person_background":
		labelSuffix = "person"
	case "pet":
		labelSuffix = "pet"
	}
	slots := []AIVideoTemplateSlot{
		{
			Name:               "image1",
			Kind:               "image",
			Required:           true,
			LabelKey:           "aiVideoTemplates.replacePhoto." + labelSuffix,
			Index:              1,
			ReplacementDefault: replacementDefault,
			ReplacementChoices: replacementChoices,
		},
	}
	if strings.Contains(promptText, "@Image2") || replacementDefault == "product" {
		slots = append(slots, AIVideoTemplateSlot{
			Name:     "image2",
			Kind:     "image",
			Required: false,
			LabelKey: "aiVideoTemplates.slots.photoN",
			Index:    2,
		})
	}
	return slots
}

func buildCommunityGuideCopy(categories []string, replacementDefault string) (useCases []string, steps []string, tips []string) {
	subjectLabel := "主体"
	switch replacementDefault {
	case "person", "person_background":
		subjectLabel = "人物"
	case "pet":
		subjectLabel = "爱宠"
	case "product":
		subjectLabel = "商品"
	}

	hasCategory := func(target string) bool {
		for _, c := range categories {
			if c == target {
				return true
			}
		}
		return false
	}

	switch {
	case hasCategory("cinema"):
		useCases = []string{
			"电影感短片开场：快速生成富有叙事氛围与镜头张力的影视级参考成片",
			"品牌概念与创意短片：适配横竖屏视觉大片与情绪氛围镜头延展",
		}
	case hasCategory("anime"):
		useCases = []string{
			"二次元角色演绎：让插画人物、原创设定与动漫形象自然动起来",
			"国漫与风格化短视频：保留角色特征的同时延续动态光影与流畅镜头",
		}
	default:
		useCases = []string{
			"同款运镜复刻：上传你的" + subjectLabel + "清晰参考图，一键延展参考镜头的节奏与构图",
			"多平台内容创作：适配短视频发布、创意灵感验证与商业视觉演示",
		}
	}

	steps = []string{
		"上传光线均匀、轮廓清晰的" + subjectLabel + "正面或微侧高清参考图",
		"按需选择置身视频中（模式 A）或适配场景（模式 B）并勾选画面增强选项",
		"点击生成，等待视频渲染完成并对比预览成片效果",
	}
	tips = []string{
		"主体清晰完整：尽量选择无遮挡、细节清楚的高分辨率照片以保持高度还原",
		"光线自然统一：避免强逆光或杂乱背景干扰，能与参考镜头光影衔接得更顺滑",
	}
	return useCases, steps, tips
}
