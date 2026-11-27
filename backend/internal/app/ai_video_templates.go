package app

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"yingce/backend/internal/model"

	"gorm.io/gorm"
)

const (
	aiVideoTemplateDefaultLimit = 24
	aiVideoTemplateMaxLimit     = 60
	aiVideoTemplateMaxExtra     = 200
	aiVideoTemplateMaxScene     = 300
	aiVideoTemplateMaxImages    = 10
)

type AIVideoTemplateListFilter struct {
	Category string
	Sort     string // hot | new | plays
	Period   string // all | today | week | month
	Query    string
	Cursor   string // numeric offset string
	Limit    int    // default 24, max 60
	Locale   string // default zh-CN
}

type AIVideoTemplateCard struct {
	Slug        string   `json:"slug"`
	Title       string   `json:"title"`
	Headline    string   `json:"headline,omitempty"`
	Categories  []string `json:"categories"`
	HeatStage   string   `json:"heatStage"`
	Plays       int64    `json:"plays"`
	Likes       int64    `json:"likes"`
	NewToday    bool     `json:"newToday"`
	PublishedAt string   `json:"publishedAt,omitempty"`
	CoverURL    string   `json:"coverUrl"`
	PreviewURL  string   `json:"previewUrl"`
	AspectRatio string   `json:"aspectRatio"`
	Attribution string   `json:"attribution,omitempty"`
}

type AIVideoTemplateClip struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	Plays      int64  `json:"plays"`
	Likes      int64  `json:"likes"`
	DurationMs int64  `json:"durationMs"`
	Width      int    `json:"width"`
	Height     int    `json:"height"`
	CoverURL   string `json:"coverUrl"`
	PreviewURL string `json:"previewUrl"`
	FullURL    string `json:"fullUrl"`
	UploadDate string `json:"uploadDate,omitempty"`
}

type AIVideoTemplateSlot struct {
	Name               string   `json:"name"`
	Kind               string   `json:"kind"`
	Required           bool     `json:"required"`
	LabelKey           string   `json:"labelKey,omitempty"`
	Index              int      `json:"index,omitempty"`
	ReplacementDefault string   `json:"replacementDefault,omitempty"`
	ReplacementChoices []string `json:"replacementChoices,omitempty"`
}

type AIVideoTemplateOption struct {
	ID       string `json:"id"`
	LabelKey string `json:"labelKey"`
	Group    string `json:"group,omitempty"`
}

type AIVideoTemplatePromptReference struct {
	Token  string `json:"token"`
	Kind   string `json:"kind"`
	ClipID string `json:"clipId,omitempty"`
	Slot   string `json:"slot,omitempty"`
}

type AIVideoTemplatePrompt struct {
	Text        string                           `json:"text"`
	DisplayText string                           `json:"displayText,omitempty"`
	References  []AIVideoTemplatePromptReference `json:"references"`
}

type AIVideoTemplateQA struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}

type AIVideoTemplateContentSection struct {
	ID       string   `json:"id"`
	Question string   `json:"question"`
	Answer   string   `json:"answer"`
	Points   []string `json:"points,omitempty"`
	Steps    []string `json:"steps,omitempty"`
}

type AIVideoTemplateContentFacts struct {
	OriginalCreator string `json:"originalCreator,omitempty"`
	FirstPosted     string `json:"firstPosted,omitempty"`
	Sound           string `json:"sound,omitempty"`
	Platform        string `json:"platform,omitempty"`
}

type AIVideoTemplateContentSource struct {
	Title string `json:"title"`
	URL   string `json:"url"`
}

type AIVideoTemplateContent struct {
	Title          string                          `json:"title"`
	Headline       string                          `json:"headline,omitempty"`
	SEOTitle       string                          `json:"seoTitle"`
	SEODescription string                          `json:"seoDescription"`
	Summary        string                          `json:"summary,omitempty"`
	Facts          *AIVideoTemplateContentFacts    `json:"facts,omitempty"`
	Sections       []AIVideoTemplateContentSection `json:"sections,omitempty"`
	FAQ            []AIVideoTemplateQA             `json:"faq,omitempty"`
	Sources        []AIVideoTemplateContentSource  `json:"sources,omitempty"`
}

type AIVideoTemplateDirectoryContent struct {
	Title          string              `json:"title"`
	SEOTitle       string              `json:"seoTitle,omitempty"`
	SEODescription string              `json:"seoDescription,omitempty"`
	Intro          string              `json:"intro"`
	FAQ            []AIVideoTemplateQA `json:"faq"`
}

type AIVideoTemplatePageResponse struct {
	Total      int                              `json:"total"`
	Items      []AIVideoTemplateCard            `json:"items"`
	NextCursor string                           `json:"nextCursor,omitempty"`
	Directory  *AIVideoTemplateDirectoryContent `json:"directory,omitempty"`
}

type AIVideoTemplateModelOption struct {
	ID          string   `json:"id"`
	Label       string   `json:"label"`
	LabelKey    string   `json:"labelKey,omitempty"`
	Resolutions []string `json:"resolutions"`
	Durations   []int    `json:"durations,omitempty"`
}

type AIVideoTemplateDetail struct {
	AIVideoTemplateCard
	ID                 string                            `json:"id,omitempty"`
	ReplacementDefault string                            `json:"replacementDefault,omitempty"`
	ReplacementChoices []string                          `json:"replacementChoices,omitempty"`
	Models             []AIVideoTemplateModelOption      `json:"models"`
	Clips              []AIVideoTemplateClip             `json:"clips"`
	Slots              []AIVideoTemplateSlot             `json:"slots"`
	Options            []AIVideoTemplateOption           `json:"options"`
	Content            map[string]AIVideoTemplateContent `json:"content"`
	ContentLocale      string                            `json:"contentLocale,omitempty"`
	Prompt             *AIVideoTemplatePrompt            `json:"prompt,omitempty"`
	AttributionURL     string                            `json:"attributionUrl,omitempty"`
	DefaultModel       string                            `json:"defaultModel,omitempty"`
	Enabled            bool                              `json:"enabled"`
	SortOrder          int                               `json:"sortOrder"`
	IsBuiltin          bool                              `json:"isBuiltin"`
}

type AIVideoTemplateQuoteRequest struct {
	ClipID     string `json:"clipId"`
	Resolution string `json:"resolution"`
	Model      string `json:"model"`
	ImageCount int    `json:"imageCount"`
}

type AIVideoTemplateQuote struct {
	ClipID                     string  `json:"clipId"`
	Model                      string  `json:"model"`
	ModelLabel                 string  `json:"modelLabel,omitempty"`
	Resolution                 string  `json:"resolution"`
	Seconds                    int     `json:"seconds"`
	DurationSeconds            int     `json:"durationSeconds"`
	DurationMs                 int64   `json:"durationMs"`
	AmountMicrocredits         int64   `json:"amountMicrocredits"`
	AmountCredits              float64 `json:"amountCredits"`
	TotalCredits               float64 `json:"totalCredits"`
	PricePerSecondMicrocredits int64   `json:"pricePerSecondMicrocredits"`
	PricePerSecondCredits      float64 `json:"pricePerSecondCredits"`
	CreditsPerSecond           float64 `json:"creditsPerSecond"`
	BillingMode                string  `json:"billingMode,omitempty"`
	Estimated                  bool    `json:"estimated,omitempty"`
	Available                  bool    `json:"available"`
	Reason                     string  `json:"reason,omitempty"`
}

type AIVideoTemplatePriceConfirmation struct {
	RequestKey         string `json:"requestKey"`
	AmountMicrocredits int64  `json:"amountMicrocredits"`
	Model              string `json:"model"`
	Resolution         string `json:"resolution,omitempty"`
	Seconds            int    `json:"seconds,omitempty"`
}

type AIVideoTemplateGenerationRequest struct {
	Replacement       string                            `json:"replacement,omitempty"`
	Model             string                            `json:"model,omitempty"`
	ClipID            string                            `json:"clipId"`
	Images            []string                          `json:"images"`
	Mode              string                            `json:"mode"` // A | B | face_replace | scene_match
	OptionIDs         []string                          `json:"optionIds,omitempty"`
	Scene             string                            `json:"scene,omitempty"`
	Extra             string                            `json:"extra,omitempty"`
	Resolution        string                            `json:"resolution,omitempty"`
	Locale            string                            `json:"locale,omitempty"`
	PriceConfirmation *AIVideoTemplatePriceConfirmation `json:"priceConfirmation,omitempty"`
}

type AIVideoTemplateAdminInput struct {
	Slug               string                            `json:"slug"`
	Title              string                            `json:"title"`
	Headline           string                            `json:"headline,omitempty"`
	Categories         []string                          `json:"categories"`
	HeatStage          string                            `json:"heatStage,omitempty"`
	Plays              int64                             `json:"plays,omitempty"`
	Likes              int64                             `json:"likes,omitempty"`
	NewToday           bool                              `json:"newToday,omitempty"`
	AspectRatio        string                            `json:"aspectRatio,omitempty"`
	CoverURL           string                            `json:"coverUrl"`
	PreviewURL         string                            `json:"previewUrl"`
	ReplacementDefault string                            `json:"replacementDefault,omitempty"`
	ReplacementChoices []string                          `json:"replacementChoices,omitempty"`
	Clips              []AIVideoTemplateClip             `json:"clips,omitempty"`
	Slots              []AIVideoTemplateSlot             `json:"slots,omitempty"`
	Options            []AIVideoTemplateOption           `json:"options,omitempty"`
	Prompt             *AIVideoTemplatePrompt            `json:"prompt,omitempty"`
	Content            map[string]AIVideoTemplateContent `json:"content,omitempty"`
	Attribution        string                            `json:"attribution,omitempty"`
	AttributionURL     string                            `json:"attributionUrl,omitempty"`
	DefaultModel       string                            `json:"defaultModel,omitempty"`
	Enabled            *bool                             `json:"enabled,omitempty"`
	SortOrder          *int                              `json:"sortOrder,omitempty"`
	PublishedAt        string                            `json:"publishedAt,omitempty"`
}

type aiVideoTemplateModelCandidate struct {
	ID                string
	Label             string
	LogicalModelID    string
	ChannelID         string
	ModelKey          string
	Resolutions       []string
	RawResolutions    []string
	DefaultResolution string
	Durations         []int
	DefaultDuration   int
	Ratios            []string
	DefaultRatio      string
	Operations        []string
	MaxImages         int
	Spec              CapabilitySpec
}

func (c aiVideoTemplateModelCandidate) supportsOperation(op string) bool {
	if len(c.Operations) == 0 {
		return true
	}
	target := normalizeCapabilityValue(op)
	for _, item := range c.Operations {
		if normalizeCapabilityValue(item) == target {
			return true
		}
	}
	return false
}

type aiVideoTemplateDecoded struct {
	Row                model.AIVideoTemplate
	Categories         []string
	ReplacementChoices []string
	Clips              []AIVideoTemplateClip
	Slots              []AIVideoTemplateSlot
	Options            []AIVideoTemplateOption
	Prompt             *AIVideoTemplatePrompt
	Content            map[string]AIVideoTemplateContent
}

type aiVideoTemplatePreparedGeneration struct {
	Template           aiVideoTemplateDecoded
	Clip               AIVideoTemplateClip
	Candidate          aiVideoTemplateModelCandidate
	Operation          string
	Resolution         string
	ProviderResolution string
	Ratio              string
	Seconds            int
	Mode               string
	Replacement        string
	Resources          []*model.Resource
	ResourceIDs        []string
	OptionIDs          []string
	Scene              string
	Extra              string
	Prompt             string
	Quote              *LogicalModelQuote
	RequestKey         string
}

func (s *Service) ListAIVideoTemplates(filter AIVideoTemplateListFilter) (*AIVideoTemplatePageResponse, error) {
	locale := normalizeAIVideoTemplateLocale(filter.Locale)
	limit := filter.Limit
	if limit <= 0 {
		limit = aiVideoTemplateDefaultLimit
	}
	if limit > aiVideoTemplateMaxLimit {
		limit = aiVideoTemplateMaxLimit
	}
	offset := 0
	if rawCursor := strings.TrimSpace(filter.Cursor); rawCursor != "" {
		parsed, err := strconv.Atoi(rawCursor)
		if err != nil || parsed < 0 {
			return nil, BadAuthRequest("分页游标无效")
		}
		offset = parsed
	}
	category := normalizeAIVideoTemplateCategoryFilter(filter.Category)
	sortKey := normalizeAIVideoTemplateSort(filter.Sort)
	period := normalizeAIVideoTemplatePeriod(filter.Period)
	query := strings.ToLower(strings.TrimSpace(filter.Query))

	rows, err := s.repo.ListAIVideoTemplates(false)
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	filtered := make([]aiVideoTemplateDecoded, 0, len(rows))
	for _, row := range rows {
		decoded := decodeAIVideoTemplateRow(row)
		if category != "" && !aiVideoTemplateHasCategory(decoded.Categories, category) {
			continue
		}
		if !aiVideoTemplateMatchesPeriod(row, period, now) {
			continue
		}
		if query != "" && !aiVideoTemplateMatchesQuery(decoded, query) {
			continue
		}
		filtered = append(filtered, decoded)
	}

	sortAIVideoTemplates(filtered, sortKey)

	total := len(filtered)
	if offset > total {
		offset = total
	}
	end := offset + limit
	if end > total {
		end = total
	}
	items := make([]AIVideoTemplateCard, 0, end-offset)
	for _, item := range filtered[offset:end] {
		items = append(items, item.toCard(locale))
	}
	nextCursor := ""
	if end < total {
		nextCursor = strconv.Itoa(end)
	}

	return &AIVideoTemplatePageResponse{
		Total:      total,
		Items:      items,
		NextCursor: nextCursor,
		Directory:  aiVideoTemplateDirectoryCopy(category, locale),
	}, nil
}

func (s *Service) GetAIVideoTemplateDetail(user *model.User, slug string, locale string) (*AIVideoTemplateDetail, error) {
	row, err := s.repo.AIVideoTemplateBySlug(slug)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("AI 视频模板不存在")
	}
	if err != nil {
		return nil, err
	}
	if !row.Enabled && (user == nil || user.Role != model.UserRoleAdmin) {
		return nil, NotFound("AI 视频模板不存在")
	}
	decoded := decodeAIVideoTemplateRow(*row)
	candidates, _ := s.resolveAIVideoTemplateModelCandidates(user)
	models := make([]AIVideoTemplateModelOption, 0, len(candidates))
	for _, candidate := range candidates {
		models = append(models, AIVideoTemplateModelOption{
			ID:          candidate.ID,
			Label:       candidate.Label,
			LabelKey:    candidate.Label,
			Resolutions: candidate.Resolutions,
			Durations:   candidate.Durations,
		})
	}
	detail := decoded.toDetail(normalizeAIVideoTemplateLocale(locale), models)
	return &detail, nil
}

func (s *Service) QuoteAIVideoTemplate(user *model.User, slug string, req AIVideoTemplateQuoteRequest) (*AIVideoTemplateQuote, error) {
	row, err := s.repo.AIVideoTemplateBySlug(slug)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("AI 视频模板不存在")
	}
	if err != nil {
		return nil, err
	}
	if !row.Enabled && (user == nil || user.Role != model.UserRoleAdmin) {
		return nil, NotFound("AI 视频模板不存在")
	}
	decoded := decodeAIVideoTemplateRow(*row)
	clip, err := selectAIVideoTemplateClip(decoded, req.ClipID)
	if err != nil {
		return nil, err
	}
	baseSeconds := aiVideoTemplateTargetSeconds(clip.DurationMs)
	durationMs := clip.DurationMs
	if durationMs <= 0 {
		durationMs = int64(baseSeconds) * 1000
	}
	requestedRes := normalizeVideoResolutionLabel(req.Resolution)
	if requestedRes == "" {
		requestedRes = "720p"
	}

	candidates, _ := s.resolveAIVideoTemplateModelCandidates(user)
	if len(candidates) == 0 {
		return &AIVideoTemplateQuote{
			ClipID:          clip.ID,
			Resolution:      requestedRes,
			Seconds:         baseSeconds,
			DurationSeconds: baseSeconds,
			DurationMs:      durationMs,
			Available:       false,
			Reason:          "当前未配置可用的图生视频模型，请联系管理员",
		}, nil
	}
	candidate := pickAIVideoTemplateModel(candidates, req.Model, row.DefaultModel)
	seconds := snapAIVideoTemplateDuration(baseSeconds, candidate)
	providerRes, publicRes := snapAIVideoTemplateResolution(requestedRes, candidate)
	if publicRes == "" {
		publicRes = requestedRes
	}
	ratio := snapAIVideoTemplateRatio(row.AspectRatio, candidate)

	if user == nil {
		return &AIVideoTemplateQuote{
			ClipID:          clip.ID,
			Model:           candidate.ID,
			ModelLabel:      candidate.Label,
			Resolution:      publicRes,
			Seconds:         seconds,
			DurationSeconds: seconds,
			DurationMs:      int64(seconds) * 1000,
			Available:       false,
			Reason:          "登录后查看实时积分报价",
		}, nil
	}

	imageCount := req.ImageCount
	if imageCount < 1 {
		imageCount = max(1, countRequiredAIVideoTemplateSlots(decoded.Slots))
	}
	if candidate.MaxImages > 0 && imageCount > candidate.MaxImages {
		imageCount = candidate.MaxImages
	}
	quote, quoteErr := s.quoteAIVideoTemplateCandidate(user.ID, candidate, imageCount, seconds, providerRes, ratio)
	if quoteErr != nil || quote == nil {
		reason := "当前所选视频模型暂不支持该规格报价"
		if quoteErr != nil && strings.TrimSpace(quoteErr.Error()) != "" {
			reason = quoteErr.Error()
		}
		return &AIVideoTemplateQuote{
			ClipID:          clip.ID,
			Model:           candidate.ID,
			ModelLabel:      candidate.Label,
			Resolution:      publicRes,
			Seconds:         seconds,
			DurationSeconds: seconds,
			DurationMs:      int64(seconds) * 1000,
			Available:       false,
			Reason:          reason,
		}, nil
	}

	return buildAIVideoTemplateQuoteView(clip.ID, candidate, publicRes, seconds, quote), nil
}

func (s *Service) QuoteAIVideoTemplateGeneration(userID string, slug string, req AIVideoTemplateGenerationRequest) (*AIVideoTemplatePriceConfirmation, error) {
	prepared, err := s.prepareAIVideoTemplateGeneration(userID, slug, req)
	if err != nil {
		return nil, err
	}
	return &AIVideoTemplatePriceConfirmation{
		RequestKey:         prepared.RequestKey,
		AmountMicrocredits: prepared.Quote.AmountMicrocredits,
		Model:              prepared.Candidate.ID,
		Resolution:         prepared.Resolution,
		Seconds:            prepared.Seconds,
	}, nil
}

func (s *Service) CreateAIVideoTemplateGeneration(userID string, slug string, req AIVideoTemplateGenerationRequest, traceID string, requestID string) (*model.Task, error) {
	prepared, err := s.prepareAIVideoTemplateGeneration(userID, slug, req)
	if err != nil {
		return nil, err
	}
	if req.PriceConfirmation != nil && strings.TrimSpace(req.PriceConfirmation.RequestKey) != "" {
		if strings.TrimSpace(req.PriceConfirmation.RequestKey) != prepared.RequestKey || req.PriceConfirmation.AmountMicrocredits != prepared.Quote.AmountMicrocredits {
			return nil, BadAuthRequest("模板报价参数已变化，请重新确认后再生成")
		}
	}

	referenceImages := make([]map[string]any, 0, len(prepared.Resources))
	for index, resource := range prepared.Resources {
		role := "reference"
		if prepared.Operation == "image_to_video" && index == 0 {
			role = "first_frame"
		}
		referenceImages = append(referenceImages, map[string]any{
			"id":         resource.ID,
			"resourceId": resource.ID,
			"name":       fmt.Sprintf("Image%d", index+1),
			"type":       resource.MimeType,
			"mimeType":   resource.MimeType,
			"storageKey": "resource:" + resource.ID,
			"bytes":      resource.Size,
			"width":      resource.Width,
			"height":     resource.Height,
			"role":       role,
		})
	}

	config := map[string]any{
		"mode":  "video",
		"model": prepared.Candidate.ModelKey,
	}
	if prepared.Candidate.LogicalModelID == "" {
		config["channelId"] = prepared.Candidate.ChannelID
	}
	capabilityOptions := map[string]any{}
	if prepared.Seconds > 0 {
		secondsText := strconv.Itoa(prepared.Seconds)
		config["videoSeconds"] = secondsText
		capabilityOptions["videoSeconds"] = secondsText
	}
	if prepared.ProviderResolution != "" {
		config["vquality"] = prepared.ProviderResolution
		capabilityOptions["vquality"] = prepared.ProviderResolution
	}
	if prepared.Ratio != "" {
		config["size"] = prepared.Ratio
		capabilityOptions["size"] = prepared.Ratio
	}

	metadata := map[string]any{
		"source":              "ai-video-template",
		"templateSlug":        prepared.Template.Row.Slug,
		"templateTitle":       prepared.Template.Row.Title,
		"templateClipId":      prepared.Clip.ID,
		"templateMode":        prepared.Mode,
		"templateReplacement": prepared.Replacement,
		"videoEditOperation":  prepared.Operation,
	}
	if prepared.Operation == "image_to_video" && len(prepared.Resources) > 0 {
		metadata["videoStartFrameNodeId"] = prepared.Resources[0].ID
	}

	input := map[string]any{
		"mode":              "video",
		"prompt":            prepared.Prompt,
		"config":            config,
		"capabilityOptions": capabilityOptions,
		"referenceImages":   referenceImages,
		"metadata":          metadata,
	}

	task, err := s.CreateTask(userID, CreateTaskRequest{
		Type:           "canvas_video",
		Operation:      prepared.Operation,
		Prompt:         prepared.Prompt,
		Model:          prepared.Candidate.ModelKey,
		LogicalModelID: prepared.Candidate.LogicalModelID,
		Input:          input,
		TraceID:        traceID,
		RequestID:      requestID,
	})
	if err != nil {
		return nil, err
	}
	_ = s.repo.IncrementAIVideoTemplatePlays(prepared.Template.Row.Slug)
	return task, nil
}

func (s *Service) AdminListAIVideoTemplates(actor *model.User) ([]AIVideoTemplateDetail, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	rows, err := s.repo.ListAIVideoTemplates(true)
	if err != nil {
		return nil, err
	}
	items := make([]AIVideoTemplateDetail, 0, len(rows))
	for _, row := range rows {
		decoded := decodeAIVideoTemplateRow(row)
		items = append(items, decoded.toDetail("zh-CN", []AIVideoTemplateModelOption{}))
	}
	return items, nil
}

func (s *Service) AdminCreateAIVideoTemplate(actor *model.User, input AIVideoTemplateAdminInput) (*AIVideoTemplateDetail, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	row, err := buildAIVideoTemplateRecord(nil, input, now)
	if err != nil {
		return nil, err
	}
	if _, lookupErr := s.repo.AIVideoTemplateBySlug(row.Slug); lookupErr == nil {
		return nil, BadAuthRequest("模板标识已存在，请更换 slug")
	} else if !errors.Is(lookupErr, gorm.ErrRecordNotFound) {
		return nil, lookupErr
	}
	if err := s.repo.SaveAIVideoTemplate(row); err != nil {
		return nil, err
	}
	if err := s.appendAdminAudit(actor, "ai_video_template.create", "ai_video_template", row.Slug, "创建 AI 视频模板："+row.Title, map[string]any{
		"slug":      row.Slug,
		"enabled":   row.Enabled,
		"sortOrder": row.SortOrder,
	}); err != nil {
		return nil, err
	}
	decoded := decodeAIVideoTemplateRow(*row)
	detail := decoded.toDetail("zh-CN", []AIVideoTemplateModelOption{})
	return &detail, nil
}

func (s *Service) AdminUpdateAIVideoTemplate(actor *model.User, slug string, input AIVideoTemplateAdminInput) (*AIVideoTemplateDetail, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	existing, err := s.repo.AIVideoTemplateBySlug(slug)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("AI 视频模板不存在")
	}
	if err != nil {
		return nil, err
	}
	input.Slug = existing.Slug
	row, err := buildAIVideoTemplateRecord(existing, input, time.Now().UTC())
	if err != nil {
		return nil, err
	}
	if err := s.repo.SaveAIVideoTemplate(row); err != nil {
		return nil, err
	}
	if err := s.appendAdminAudit(actor, "ai_video_template.update", "ai_video_template", row.Slug, "更新 AI 视频模板："+row.Title, map[string]any{
		"slug":      row.Slug,
		"enabled":   row.Enabled,
		"sortOrder": row.SortOrder,
	}); err != nil {
		return nil, err
	}
	decoded := decodeAIVideoTemplateRow(*row)
	detail := decoded.toDetail("zh-CN", []AIVideoTemplateModelOption{})
	return &detail, nil
}

func (s *Service) AdminSetAIVideoTemplateEnabled(actor *model.User, slug string, enabled bool) (*AIVideoTemplateDetail, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	existing, err := s.repo.AIVideoTemplateBySlug(slug)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("AI 视频模板不存在")
	}
	if err != nil {
		return nil, err
	}
	existing.Enabled = enabled
	existing.UpdatedAt = time.Now().UTC()
	if err := s.repo.SaveAIVideoTemplate(existing); err != nil {
		return nil, err
	}
	action := "ai_video_template.disable"
	summary := "停用 AI 视频模板：" + existing.Title
	if enabled {
		action = "ai_video_template.enable"
		summary = "启用 AI 视频模板：" + existing.Title
	}
	if err := s.appendAdminAudit(actor, action, "ai_video_template", existing.Slug, summary, map[string]any{
		"slug":    existing.Slug,
		"enabled": enabled,
	}); err != nil {
		return nil, err
	}
	decoded := decodeAIVideoTemplateRow(*existing)
	detail := decoded.toDetail("zh-CN", []AIVideoTemplateModelOption{})
	return &detail, nil
}

func (s *Service) AdminDeleteAIVideoTemplate(actor *model.User, slug string) error {
	if err := s.RequireAdmin(actor); err != nil {
		return err
	}
	existing, err := s.repo.AIVideoTemplateBySlug(slug)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return NotFound("AI 视频模板不存在")
	}
	if err != nil {
		return err
	}
	if err := s.repo.DeleteAIVideoTemplateBySlug(existing.Slug); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return NotFound("AI 视频模板不存在")
		}
		return err
	}
	return s.appendAdminAudit(actor, "ai_video_template.delete", "ai_video_template", existing.Slug, "删除 AI 视频模板："+existing.Title, map[string]any{
		"slug":      existing.Slug,
		"isBuiltin": existing.IsBuiltin,
	})
}

func (s *Service) prepareAIVideoTemplateGeneration(userID string, slug string, req AIVideoTemplateGenerationRequest) (*aiVideoTemplatePreparedGeneration, error) {
	if strings.TrimSpace(userID) == "" {
		return nil, Unauthorized("请先登录")
	}
	user, err := s.repo.User(userID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, Unauthorized("账号不存在或已删除")
	}
	if err != nil {
		return nil, err
	}
	row, err := s.repo.AIVideoTemplateBySlug(slug)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("AI 视频模板不存在")
	}
	if err != nil {
		return nil, err
	}
	if !row.Enabled && user.Role != model.UserRoleAdmin {
		return nil, NotFound("AI 视频模板不存在")
	}
	decoded := decodeAIVideoTemplateRow(*row)
	clip, err := selectAIVideoTemplateClip(decoded, req.ClipID)
	if err != nil {
		return nil, err
	}
	mode, err := normalizeAIVideoTemplateMode(req.Mode)
	if err != nil {
		return nil, err
	}
	extra := strings.TrimSpace(req.Extra)
	if utf8.RuneCountInString(extra) > aiVideoTemplateMaxExtra {
		return nil, BadAuthRequest("补充指令不能超过 200 字")
	}
	scene := strings.TrimSpace(req.Scene)
	if utf8.RuneCountInString(scene) > aiVideoTemplateMaxScene {
		return nil, BadAuthRequest("背景场景描述不能超过 300 字")
	}
	replacement, err := normalizeAIVideoTemplateReplacement(req.Replacement, row.ReplacementDefault)
	if err != nil {
		return nil, err
	}
	resources, resourceIDs, err := s.validateAIVideoTemplateResources(userID, req.Images, decoded.Slots)
	if err != nil {
		return nil, err
	}
	optionIDs := normalizeAIVideoTemplateSelectedOptions(req.OptionIDs, decoded.Options, mode)

	candidates, err := s.resolveAIVideoTemplateModelCandidates(user)
	if err != nil {
		return nil, err
	}
	if len(candidates) == 0 {
		return nil, BadAuthRequest("当前未配置可用的图生视频模型，请联系管理员")
	}
	candidate := pickAIVideoTemplateModel(candidates, req.Model, row.DefaultModel)
	if candidate.MaxImages > 0 && len(resources) > candidate.MaxImages {
		return nil, BadAuthRequest(fmt.Sprintf("当前视频模型最多支持 %d 张参考图片", candidate.MaxImages))
	}

	baseSeconds := aiVideoTemplateTargetSeconds(clip.DurationMs)
	seconds := snapAIVideoTemplateDuration(baseSeconds, candidate)
	requestedRes := normalizeVideoResolutionLabel(req.Resolution)
	if requestedRes == "" {
		requestedRes = "720p"
	}
	providerRes, publicRes := snapAIVideoTemplateResolution(requestedRes, candidate)
	if publicRes == "" {
		publicRes = requestedRes
	}
	ratio := snapAIVideoTemplateRatio(row.AspectRatio, candidate)
	operation := resolveAIVideoTemplateOperation(candidate, len(resources))

	quote, err := s.quoteAIVideoTemplateCandidate(userID, candidate, len(resources), seconds, providerRes, ratio)
	if err != nil {
		return nil, err
	}
	if quote == nil {
		return nil, BadAuthRequest("无法计算当前模板报价，请稍后重试")
	}

	prompt := buildAIVideoTemplatePrompt(decoded, replacement, mode, optionIDs, scene, extra, len(resources))
	requestKey := aiVideoTemplateRequestKey(userID, row.Slug, clip.ID, candidate.ID, publicRes, seconds, mode, replacement, resourceIDs, optionIDs, scene, extra)

	return &aiVideoTemplatePreparedGeneration{
		Template:           decoded,
		Clip:               clip,
		Candidate:          candidate,
		Operation:          operation,
		Resolution:         publicRes,
		ProviderResolution: providerRes,
		Ratio:              ratio,
		Seconds:            seconds,
		Mode:               mode,
		Replacement:        replacement,
		Resources:          resources,
		ResourceIDs:        resourceIDs,
		OptionIDs:          optionIDs,
		Scene:              scene,
		Extra:              extra,
		Prompt:             prompt,
		Quote:              quote,
		RequestKey:         requestKey,
	}, nil
}

func (s *Service) validateAIVideoTemplateResources(userID string, rawIDs []string, slots []AIVideoTemplateSlot) ([]*model.Resource, []string, error) {
	required := max(1, countRequiredAIVideoTemplateSlots(slots))
	if len(rawIDs) < required {
		if required == 1 {
			return nil, nil, BadAuthRequest("请至少上传 1 张参考照片")
		}
		return nil, nil, BadAuthRequest(fmt.Sprintf("该模板至少需要上传 %d 张参考照片", required))
	}
	if len(rawIDs) > aiVideoTemplateMaxImages {
		return nil, nil, BadAuthRequest(fmt.Sprintf("参考照片最多支持 %d 张", aiVideoTemplateMaxImages))
	}
	resources := make([]*model.Resource, 0, len(rawIDs))
	ids := make([]string, 0, len(rawIDs))
	for _, raw := range rawIDs {
		id := strings.TrimSpace(raw)
		lower := strings.ToLower(id)
		if id == "" || strings.HasPrefix(lower, "data:") || strings.HasPrefix(lower, "blob:") || strings.Contains(id, "://") {
			return nil, nil, BadAuthRequest("请先将照片上传到资源存储后再提交")
		}
		resource, err := s.repo.ResourceForUser(userID, id)
		if err != nil {
			return nil, nil, BadAuthRequest("参考照片不存在或不属于当前账号")
		}
		if resource.Status != model.ResourceStatusReady || resource.Kind != "image" {
			return nil, nil, BadAuthRequest("参考照片未就绪或类型不是图片")
		}
		resources = append(resources, resource)
		ids = append(ids, resource.ID)
	}
	return resources, ids, nil
}

func (s *Service) resolveAIVideoTemplateModelCandidates(user *model.User) ([]aiVideoTemplateModelCandidate, error) {
	frontendEnabled, _ := s.FeatureEnabled(FeatureFrontendModels)
	candidates := make([]aiVideoTemplateModelCandidate, 0)
	seen := make(map[string]bool)

	if frontendEnabled {
		var logicalModels []PublicLogicalModel
		var err error
		if user != nil {
			logicalModels, err = s.PublicLogicalModelsForUser(user, nil)
		} else {
			if group, groupErr := s.resolvedUserGroup(model.DefaultUserGroupCode); groupErr == nil {
				logicalModels, err = s.PublicLogicalModels(&userGroupAccess{group: group}, nil)
			}
		}
		if err == nil {
			for _, item := range logicalModels {
				candidate, ok := candidateFromPublicLogicalModel(item)
				if !ok || seen[candidate.ID] {
					continue
				}
				seen[candidate.ID] = true
				candidates = append(candidates, candidate)
			}
		}
	}

	var catalog *ModelCatalogResponse
	var err error
	if user != nil {
		catalog, err = s.ModelCatalogForUser(user, nil)
	} else {
		catalog, err = s.ModelCatalogForGuest()
	}
	if err != nil {
		if len(candidates) > 0 {
			return candidates, nil
		}
		return nil, err
	}
	if catalog != nil {
		for _, channel := range catalog.Channels {
			for _, item := range channel.Models {
				candidate, ok := candidateFromPublicChannelModel(channel.ID, item)
				if !ok || seen[candidate.ID] {
					continue
				}
				seen[candidate.ID] = true
				candidates = append(candidates, candidate)
			}
		}
	}
	return candidates, nil
}

func candidateFromPublicLogicalModel(item PublicLogicalModel) (aiVideoTemplateModelCandidate, bool) {
	if !item.Available || normalizeCapability(item.Capability) != "video" {
		return aiVideoTemplateModelCandidate{}, false
	}
	if _, hasFPS := item.CapabilitySpec.Options["fpsBand"]; hasFPS {
		return aiVideoTemplateModelCandidate{}, false
	}
	imgConstraint, hasImage := item.CapabilitySpec.Inputs["image"]
	if !hasImage || imgConstraint.Max < 1 {
		return aiVideoTemplateModelCandidate{}, false
	}
	if len(item.CapabilitySpec.Operations) > 0 && !containsCapabilityOp(item.CapabilitySpec.Operations, "image_to_video") && !containsCapabilityOp(item.CapabilitySpec.Operations, "reference_to_video") {
		return aiVideoTemplateModelCandidate{}, false
	}
	rawRes, normRes := extractResolutionsFromConstraint(item.CapabilitySpec.Options["vquality"])
	durations := extractDurationsFromConstraint(item.CapabilitySpec.Options["videoSeconds"])
	ratios := extractStringsFromConstraint(item.CapabilitySpec.Options["size"])
	defaultRes := ""
	defaultRatio := ""
	defaultDuration := 0
	if item.DefaultOptions != nil {
		defaultRes = strings.TrimSpace(stringValue(item.DefaultOptions["vquality"]))
		defaultRatio = strings.TrimSpace(stringValue(item.DefaultOptions["size"]))
		if d, ok := numericScalar(item.DefaultOptions["videoSeconds"]); ok && d > 0 {
			defaultDuration = int(math.Round(d))
		}
	}
	return aiVideoTemplateModelCandidate{
		ID:                "logical:" + item.ID,
		Label:             cleanAIVideoTemplateModelLabel(item.Name, item.Code),
		LogicalModelID:    item.ID,
		ModelKey:          item.Code,
		Resolutions:       normRes,
		RawResolutions:    rawRes,
		DefaultResolution: defaultRes,
		Durations:         durations,
		DefaultDuration:   defaultDuration,
		Ratios:            ratios,
		DefaultRatio:      defaultRatio,
		Operations:        append([]string(nil), item.CapabilitySpec.Operations...),
		MaxImages:         imgConstraint.Max,
		Spec:              item.CapabilitySpec,
	}, true
}

func candidateFromPublicChannelModel(channelID string, item PublicChannelModel) (aiVideoTemplateModelCandidate, bool) {
	if !item.Available || normalizeCapability(item.Capability) != "video" {
		return aiVideoTemplateModelCandidate{}, false
	}
	if len(item.CapabilityConfig) == 0 {
		return aiVideoTemplateModelCandidate{}, false
	}
	encoded, err := json.Marshal(item.CapabilityConfig)
	if err != nil {
		return aiVideoTemplateModelCandidate{}, false
	}
	var cfg ModelCapabilityConfig
	if err := json.Unmarshal(encoded, &cfg); err != nil || cfg.Video == nil || cfg.Video.Processing != nil {
		return aiVideoTemplateModelCandidate{}, false
	}
	video := cfg.Video
	if video.References.MaxImages < 1 {
		return aiVideoTemplateModelCandidate{}, false
	}
	if len(video.Operations) > 0 && !containsCapabilityOp(video.Operations, "image_to_video") && !containsCapabilityOp(video.Operations, "reference_to_video") {
		return aiVideoTemplateModelCandidate{}, false
	}
	spec, err := CapabilitySpecFromModelCapabilityConfig(&cfg, "video")
	if err != nil {
		return aiVideoTemplateModelCandidate{}, false
	}
	rawRes, normRes := normalizeResolutionList(video.Resolutions)
	durations := extractDurationsFromConfig(video.Duration)
	return aiVideoTemplateModelCandidate{
		ID:                "channel:" + channelID + ":" + item.ModelKey,
		Label:             cleanAIVideoTemplateModelLabel(item.DisplayName, item.ModelKey),
		ChannelID:         channelID,
		ModelKey:          item.ModelKey,
		Resolutions:       normRes,
		RawResolutions:    rawRes,
		DefaultResolution: strings.TrimSpace(video.DefaultResolution),
		Durations:         durations,
		DefaultDuration:   video.Duration.Default,
		Ratios:            append([]string(nil), video.Ratios...),
		DefaultRatio:      strings.TrimSpace(video.DefaultRatio),
		Operations:        append([]string(nil), video.Operations...),
		MaxImages:         video.References.MaxImages,
		Spec:              spec,
	}, true
}

func (s *Service) quoteAIVideoTemplateCandidate(userID string, candidate aiVideoTemplateModelCandidate, imageCount int, seconds int, providerRes string, ratio string) (*LogicalModelQuote, error) {
	operation := resolveAIVideoTemplateOperation(candidate, imageCount)
	options := map[string]any{}
	if seconds > 0 {
		options["videoSeconds"] = strconv.Itoa(seconds)
	}
	if providerRes != "" {
		options["vquality"] = providerRes
	}
	if ratio != "" {
		options["size"] = ratio
	}
	intent := ModelRequestIntent{
		Capability: "video",
		Operation:  operation,
		Inputs:     map[string]int{"image": max(1, imageCount)},
		Options:    options,
	}
	if candidate.LogicalModelID != "" {
		return s.QuoteLogicalModel(userID, candidate.LogicalModelID, intent)
	}
	return s.QuoteChannelModel(userID, ChannelModelQuoteRequest{
		ChannelID: candidate.ChannelID,
		ModelKey:  candidate.ModelKey,
		Intent:    intent,
	})
}

func buildAIVideoTemplateQuoteView(clipID string, candidate aiVideoTemplateModelCandidate, resolution string, seconds int, quote *LogicalModelQuote) *AIVideoTemplateQuote {
	amountMicro := quote.AmountMicrocredits
	amountCredits := roundCredits6(float64(amountMicro) / float64(CreditScale))
	var perSecMicro int64
	var perSecCredits float64
	if seconds > 0 {
		perSecMicro = amountMicro / int64(seconds)
		perSecCredits = roundCredits6(float64(amountMicro) / float64(CreditScale) / float64(seconds))
	}
	return &AIVideoTemplateQuote{
		ClipID:                     clipID,
		Model:                      candidate.ID,
		ModelLabel:                 candidate.Label,
		Resolution:                 resolution,
		Seconds:                    seconds,
		DurationSeconds:            seconds,
		DurationMs:                 int64(seconds) * 1000,
		AmountMicrocredits:         amountMicro,
		AmountCredits:              amountCredits,
		TotalCredits:               amountCredits,
		PricePerSecondMicrocredits: perSecMicro,
		PricePerSecondCredits:      perSecCredits,
		CreditsPerSecond:           perSecCredits,
		BillingMode:                quote.BillingMode,
		Estimated:                  quote.Estimated,
		Available:                  true,
	}
}

func pickAIVideoTemplateModel(candidates []aiVideoTemplateModelCandidate, requested string, defaultModel string) aiVideoTemplateModelCandidate {
	for _, target := range []string{strings.TrimSpace(requested), strings.TrimSpace(defaultModel)} {
		if target == "" {
			continue
		}
		for _, candidate := range candidates {
			if strings.EqualFold(candidate.ID, target) ||
				strings.EqualFold(candidate.ModelKey, target) ||
				(candidate.LogicalModelID != "" && strings.EqualFold(candidate.LogicalModelID, target)) {
				return candidate
			}
		}
	}
	return candidates[0]
}

func resolveAIVideoTemplateOperation(candidate aiVideoTemplateModelCandidate, imageCount int) string {
	if imageCount > 1 && candidate.supportsOperation("reference_to_video") {
		return "reference_to_video"
	}
	if candidate.supportsOperation("image_to_video") {
		return "image_to_video"
	}
	if candidate.supportsOperation("reference_to_video") {
		return "reference_to_video"
	}
	return "image_to_video"
}

func aiVideoTemplateTargetSeconds(durationMs int64) int {
	if durationMs <= 0 {
		return 5
	}
	seconds := int(math.Round(float64(durationMs) / 1000.0))
	if seconds < 4 {
		return 4
	}
	if seconds > 15 {
		return 15
	}
	return seconds
}

func snapAIVideoTemplateDuration(desired int, candidate aiVideoTemplateModelCandidate) int {
	if len(candidate.Durations) > 0 {
		best := candidate.Durations[0]
		bestDiff := absInt(best - desired)
		for _, value := range candidate.Durations[1:] {
			diff := absInt(value - desired)
			if diff < bestDiff || (diff == bestDiff && value >= desired && best < desired) {
				best = value
				bestDiff = diff
			}
		}
		return best
	}
	if constraint, ok := candidate.Spec.Options["videoSeconds"]; ok {
		if constraint.Min != nil && constraint.Max != nil {
			minSec := int(math.Ceil(*constraint.Min))
			maxSec := int(math.Floor(*constraint.Max))
			if minSec > 0 && maxSec >= minSec {
				snapped := desired
				if snapped < minSec {
					snapped = minSec
				}
				if snapped > maxSec {
					snapped = maxSec
				}
				if constraint.Step != nil && *constraint.Step >= 1 {
					step := int(math.Round(*constraint.Step))
					if step > 1 {
						snapped = minSec + ((snapped-minSec)/step)*step
					}
				}
				return snapped
			}
		}
	}
	if candidate.DefaultDuration > 0 {
		return candidate.DefaultDuration
	}
	return desired
}

func snapAIVideoTemplateResolution(requested string, candidate aiVideoTemplateModelCandidate) (string, string) {
	if len(candidate.RawResolutions) == 0 {
		return "", normalizeVideoResolutionLabel(requested)
	}
	if requested != "" {
		for index, raw := range candidate.RawResolutions {
			if capabilityOptionValuesEqual("vquality", raw, requested) {
				return raw, candidate.Resolutions[index]
			}
		}
	}
	if candidate.DefaultResolution != "" {
		for index, raw := range candidate.RawResolutions {
			if capabilityOptionValuesEqual("vquality", raw, candidate.DefaultResolution) {
				return raw, candidate.Resolutions[index]
			}
		}
	}
	for index, norm := range candidate.Resolutions {
		if norm == "720p" {
			return candidate.RawResolutions[index], norm
		}
	}
	return candidate.RawResolutions[0], candidate.Resolutions[0]
}

func snapAIVideoTemplateRatio(templateRatio string, candidate aiVideoTemplateModelCandidate) string {
	if len(candidate.Ratios) == 0 {
		return ""
	}
	target := strings.TrimSpace(templateRatio)
	if target != "" {
		for _, value := range candidate.Ratios {
			if strings.EqualFold(strings.TrimSpace(value), target) {
				return value
			}
		}
	}
	if candidate.DefaultRatio != "" {
		for _, value := range candidate.Ratios {
			if strings.EqualFold(strings.TrimSpace(value), candidate.DefaultRatio) {
				return value
			}
		}
	}
	return candidate.Ratios[0]
}

func buildAIVideoTemplatePrompt(decoded aiVideoTemplateDecoded, replacement string, mode string, optionIDs []string, scene string, extra string, imageCount int) string {
	base := ""
	if decoded.Prompt != nil {
		base = strings.TrimSpace(decoded.Prompt.Text)
	}
	if base == "" {
		base = firstNonEmpty(strings.TrimSpace(decoded.Row.Headline), strings.TrimSpace(decoded.Row.Title))
	}
	base = strings.ReplaceAll(base, "@Video", "the curated commercial template")
	base = strings.ReplaceAll(base, "@Image1", "the uploaded primary reference subject")
	base = strings.ReplaceAll(base, "@Image2", "the uploaded secondary reference")
	subjectHint := replacementPromptHint(replacement, imageCount)

	parts := []string{base}
	if subjectHint != "" {
		parts = append(parts, subjectHint)
	}
	if mode == "B" {
		if scene != "" {
			parts = append(parts, "Scene adaptation: place the subject into the requested setting ("+scene+") while preserving the template camera choreography and pacing.")
		} else {
			parts = append(parts, "Scene adaptation: keep the natural background environment from the uploaded reference image while applying the template camera motion and timing.")
		}
	} else {
		parts = append(parts, "Template continuity: preserve the template camera movement, lighting atmosphere, and commercial composition while faithfully featuring the uploaded subject.")
	}

	optionDirectives := make([]string, 0, len(optionIDs))
	for _, id := range optionIDs {
		if directive := optionPromptDirective(id); directive != "" {
			optionDirectives = append(optionDirectives, directive)
		}
	}
	if len(optionDirectives) > 0 {
		parts = append(parts, "Visual refinements: "+strings.Join(optionDirectives, " "))
	}
	if extra != "" {
		parts = append(parts, "Additional direction: "+extra)
	}
	return strings.TrimSpace(strings.Join(parts, "\n"))
}

func replacementPromptHint(replacement string, imageCount int) string {
	switch replacement {
	case "person":
		if imageCount > 1 {
			return "Subject fidelity: faithfully preserve the presenter's facial identity, hair, and styling from the uploaded reference photos across all frames."
		}
		return "Subject fidelity: faithfully preserve the person's facial identity, expression, and proportions from the uploaded reference photo across all frames."
	case "pet":
		return "Subject fidelity: faithfully preserve the pet's breed, fur markings, colors, and proportions from the uploaded reference photo."
	case "background":
		return "Environment fidelity: seamlessly integrate the uploaded location scene from the reference photo with consistent depth and natural perspective."
	case "person_background":
		return "Subject and scene fidelity: faithfully preserve the person from the primary reference photo and harmonize with the uploaded location scene."
	default:
		if imageCount > 1 {
			return "Product fidelity: faithfully preserve the exact silhouette, material texture, color palette, and label typography from the uploaded reference photos without distortion."
		}
		return "Product fidelity: faithfully preserve the exact product shape, material finish, color palette, and label details from the uploaded reference photo without distortion."
	}
}

func optionPromptDirective(optionID string) string {
	switch optionID {
	case "keep-background-light":
		return "Match ambient color temperature, specular reflections, and shadows smoothly with the surrounding scene."
	case "cinematic-motion":
		return "Use fluid cinema-grade camera dolly and subtle orbital motion with shallow depth of field."
	case "macro-detail":
		return "Highlight crisp macro surface textures, fine craftsmanship, and realistic light refraction."
	case "studio-lighting":
		return "Apply clean commercial studio rim light and soft diffused key lighting to sculpt contours."
	case "outfit-mine":
		return "Preserve the subject's original outfit and accessories from the uploaded photo."
	case "outfit-video":
		return "Style wardrobe details harmoniously to complement the template setting."
	case "keep-hair":
		return "Maintain natural hairstyle consistency throughout camera movement."
	default:
		return ""
	}
}

func aiVideoTemplateRequestKey(userID, slug, clipID, modelID, resolution string, seconds int, mode, replacement string, resourceIDs, optionIDs []string, scene, extra string) string {
	payload := strings.Join([]string{
		userID,
		slug,
		clipID,
		modelID,
		resolution,
		strconv.Itoa(seconds),
		mode,
		replacement,
		strings.Join(resourceIDs, ","),
		strings.Join(optionIDs, ","),
		scene,
		extra,
	}, "|")
	sum := sha256.Sum256([]byte(payload))
	return hex.EncodeToString(sum[:])
}

func decodeAIVideoTemplateRow(row model.AIVideoTemplate) aiVideoTemplateDecoded {
	categories := []string{}
	_ = json.Unmarshal([]byte(row.CategoriesJSON), &categories)
	replacementChoices := []string{}
	_ = json.Unmarshal([]byte(row.ReplacementChoicesJSON), &replacementChoices)
	clips := []AIVideoTemplateClip{}
	_ = json.Unmarshal([]byte(row.ClipsJSON), &clips)
	slots := []AIVideoTemplateSlot{}
	_ = json.Unmarshal([]byte(row.SlotsJSON), &slots)
	options := []AIVideoTemplateOption{}
	_ = json.Unmarshal([]byte(row.OptionsJSON), &options)

	var prompt AIVideoTemplatePrompt
	if strings.TrimSpace(row.PromptJSON) != "" && strings.TrimSpace(row.PromptJSON) != "{}" {
		_ = json.Unmarshal([]byte(row.PromptJSON), &prompt)
	}
	var promptPtr *AIVideoTemplatePrompt
	if strings.TrimSpace(prompt.Text) != "" || strings.TrimSpace(prompt.DisplayText) != "" {
		if prompt.References == nil {
			prompt.References = []AIVideoTemplatePromptReference{}
		}
		promptPtr = &prompt
	}

	content := map[string]AIVideoTemplateContent{}
	if strings.TrimSpace(row.ContentJSON) != "" {
		_ = json.Unmarshal([]byte(row.ContentJSON), &content)
	}
	if categories == nil {
		categories = []string{}
	}
	if replacementChoices == nil {
		replacementChoices = []string{}
	}
	if clips == nil {
		clips = []AIVideoTemplateClip{}
	}
	if slots == nil {
		slots = []AIVideoTemplateSlot{}
	}
	if options == nil {
		options = []AIVideoTemplateOption{}
	}
	if content == nil {
		content = map[string]AIVideoTemplateContent{}
	}

	return aiVideoTemplateDecoded{
		Row:                row,
		Categories:         categories,
		ReplacementChoices: replacementChoices,
		Clips:              clips,
		Slots:              slots,
		Options:            options,
		Prompt:             promptPtr,
		Content:            content,
	}
}

func (d aiVideoTemplateDecoded) localizedCopy(locale string) (string, string, string) {
	resolvedLocale := locale
	entry, ok := d.Content[locale]
	if !ok {
		if zh, hasZh := d.Content["zh-CN"]; hasZh {
			entry = zh
			resolvedLocale = "zh-CN"
			ok = true
		} else if en, hasEn := d.Content["en-US"]; hasEn {
			entry = en
			resolvedLocale = "en-US"
			ok = true
		}
	}
	title := strings.TrimSpace(d.Row.Title)
	headline := strings.TrimSpace(d.Row.Headline)
	if ok {
		if strings.TrimSpace(entry.Title) != "" {
			title = strings.TrimSpace(entry.Title)
		}
		if strings.TrimSpace(entry.Headline) != "" {
			headline = strings.TrimSpace(entry.Headline)
		}
	}
	return title, headline, resolvedLocale
}

func (d aiVideoTemplateDecoded) toCard(locale string) AIVideoTemplateCard {
	title, headline, _ := d.localizedCopy(locale)
	publishedAt := ""
	if !d.Row.PublishedAt.IsZero() {
		publishedAt = d.Row.PublishedAt.UTC().Format(time.RFC3339)
	}
	return AIVideoTemplateCard{
		Slug:        d.Row.Slug,
		Title:       title,
		Headline:    headline,
		Categories:  append([]string{}, d.Categories...),
		HeatStage:   firstNonEmpty(d.Row.HeatStage, "rising"),
		Plays:       d.Row.Plays,
		Likes:       d.Row.Likes,
		NewToday:    d.Row.NewToday,
		PublishedAt: publishedAt,
		CoverURL:    d.Row.CoverURL,
		PreviewURL:  d.Row.PreviewURL,
		AspectRatio: firstNonEmpty(d.Row.AspectRatio, "9:16"),
		Attribution: d.Row.Attribution,
	}
}

func (d aiVideoTemplateDecoded) toDetail(locale string, models []AIVideoTemplateModelOption) AIVideoTemplateDetail {
	card := d.toCard(locale)
	_, _, contentLocale := d.localizedCopy(locale)
	if models == nil {
		models = []AIVideoTemplateModelOption{}
	}
	return AIVideoTemplateDetail{
		AIVideoTemplateCard: card,
		ID:                  d.Row.ID,
		ReplacementDefault:  firstNonEmpty(d.Row.ReplacementDefault, "product"),
		ReplacementChoices:  append([]string{}, d.ReplacementChoices...),
		Models:              models,
		Clips:               append([]AIVideoTemplateClip{}, d.Clips...),
		Slots:               append([]AIVideoTemplateSlot{}, d.Slots...),
		Options:             append([]AIVideoTemplateOption{}, d.Options...),
		Content:             d.Content,
		ContentLocale:       contentLocale,
		Prompt:              d.Prompt,
		AttributionURL:      d.Row.AttributionURL,
		DefaultModel:        d.Row.DefaultModel,
		Enabled:             d.Row.Enabled,
		SortOrder:           d.Row.SortOrder,
		IsBuiltin:           d.Row.IsBuiltin,
	}
}

func buildAIVideoTemplateRecord(existing *model.AIVideoTemplate, input AIVideoTemplateAdminInput, now time.Time) (*model.AIVideoTemplate, error) {
	slug := strings.ToLower(strings.TrimSpace(input.Slug))
	if !validAIVideoTemplateSlug(slug) {
		return nil, BadAuthRequest("模板 slug 需为 2-100 位小写字母、数字或短横线，且不能以短横线开头或结尾")
	}
	title := strings.TrimSpace(input.Title)
	if title == "" || utf8.RuneCountInString(title) > 200 {
		return nil, BadAuthRequest("模板标题不能为空且不能超过 200 字")
	}
	headline := strings.TrimSpace(input.Headline)
	if utf8.RuneCountInString(headline) > 300 {
		return nil, BadAuthRequest("模板主标题不能超过 300 字")
	}
	heatStage := strings.ToLower(strings.TrimSpace(input.HeatStage))
	if heatStage == "" {
		heatStage = "rising"
	}
	if !validAIVideoTemplateHeatStage(heatStage) {
		return nil, BadAuthRequest("热度阶段无效，仅支持 rising/peak/new/cooling/past")
	}
	aspectRatio := strings.TrimSpace(input.AspectRatio)
	if aspectRatio == "" {
		aspectRatio = "9:16"
	}
	if len(aspectRatio) > 16 {
		return nil, BadAuthRequest("画幅比例格式无效")
	}
	coverURL := strings.TrimSpace(input.CoverURL)
	previewURL := strings.TrimSpace(input.PreviewURL)
	attributionURL := strings.TrimSpace(input.AttributionURL)
	for _, item := range []struct {
		name string
		url  string
	}{
		{"封面地址", coverURL},
		{"预览视频地址", previewURL},
		{"来源链接", attributionURL},
	} {
		if item.url != "" && !safeAIVideoTemplateURL(item.url) {
			return nil, BadAuthRequest(item.name + "格式无效，仅允许站内路径或 http/https 链接")
		}
	}
	if coverURL == "" || previewURL == "" {
		return nil, BadAuthRequest("请提供模板封面地址与预览视频地址")
	}

	categories := normalizeStringSliceLower(input.Categories)
	if len(categories) == 0 {
		categories = []string{"ecommerce"}
	}
	replacementDefault, err := normalizeAIVideoTemplateReplacement(input.ReplacementDefault, "product")
	if err != nil {
		return nil, err
	}
	replacementChoices := normalizeStringSliceLower(input.ReplacementChoices)
	if len(replacementChoices) == 0 {
		replacementChoices = []string{replacementDefault}
	}

	clips := make([]AIVideoTemplateClip, 0, len(input.Clips))
	for index, clip := range input.Clips {
		clipID := strings.TrimSpace(clip.ID)
		if clipID == "" {
			clipID = fmt.Sprintf("%s-clip-%d", slug, index+1)
		}
		clipCover := firstNonEmpty(strings.TrimSpace(clip.CoverURL), coverURL)
		clipPreview := firstNonEmpty(strings.TrimSpace(clip.PreviewURL), previewURL)
		clipFull := firstNonEmpty(strings.TrimSpace(clip.FullURL), clipPreview)
		if !safeAIVideoTemplateURL(clipCover) || !safeAIVideoTemplateURL(clipPreview) || !safeAIVideoTemplateURL(clipFull) {
			return nil, BadAuthRequest("参考片段媒体地址无效")
		}
		durationMs := clip.DurationMs
		if durationMs <= 0 {
			durationMs = 5000
		}
		width := clip.Width
		height := clip.Height
		if width <= 0 || height <= 0 {
			width, height = defaultDimensionsForAspectRatio(aspectRatio)
		}
		clips = append(clips, AIVideoTemplateClip{
			ID:         clipID,
			Title:      firstNonEmpty(strings.TrimSpace(clip.Title), title),
			Plays:      max(clip.Plays, 0),
			Likes:      max(clip.Likes, 0),
			DurationMs: durationMs,
			Width:      width,
			Height:     height,
			CoverURL:   clipCover,
			PreviewURL: clipPreview,
			FullURL:    clipFull,
			UploadDate: strings.TrimSpace(clip.UploadDate),
		})
	}
	if len(clips) == 0 {
		width, height := defaultDimensionsForAspectRatio(aspectRatio)
		clips = []AIVideoTemplateClip{{
			ID:         slug,
			Title:      title,
			Plays:      max(input.Plays, 0),
			Likes:      max(input.Likes, 0),
			DurationMs: 5000,
			Width:      width,
			Height:     height,
			CoverURL:   coverURL,
			PreviewURL: previewURL,
			FullURL:    previewURL,
			UploadDate: now.Format("2006-01-02"),
		}}
	}

	slots := make([]AIVideoTemplateSlot, 0, len(input.Slots))
	for index, slot := range input.Slots {
		name := firstNonEmpty(strings.TrimSpace(slot.Name), fmt.Sprintf("image%d", index+1))
		kind := firstNonEmpty(strings.TrimSpace(slot.Kind), "image")
		slotIndex := slot.Index
		if slotIndex <= 0 {
			slotIndex = index + 1
		}
		slots = append(slots, AIVideoTemplateSlot{
			Name:               name,
			Kind:               kind,
			Required:           slot.Required,
			LabelKey:           firstNonEmpty(strings.TrimSpace(slot.LabelKey), "aiVideoTemplates.replacePhoto."+replacementDefault),
			Index:              slotIndex,
			ReplacementDefault: strings.TrimSpace(slot.ReplacementDefault),
			ReplacementChoices: slot.ReplacementChoices,
		})
	}
	if len(slots) == 0 {
		slots = []AIVideoTemplateSlot{{
			Name:     "image1",
			Kind:     "image",
			Required: true,
			LabelKey: "aiVideoTemplates.replacePhoto." + replacementDefault,
			Index:    1,
		}}
	}

	options := input.Options
	if options == nil {
		options = defaultAIVideoTemplateOptions()
	}

	promptObj := AIVideoTemplatePrompt{}
	if input.Prompt != nil {
		promptObj = *input.Prompt
		if promptObj.References == nil {
			promptObj.References = []AIVideoTemplatePromptReference{}
		}
	}
	contentMap := input.Content
	if contentMap == nil {
		contentMap = map[string]AIVideoTemplateContent{}
	}
	if _, ok := contentMap["zh-CN"]; !ok {
		contentMap["zh-CN"] = AIVideoTemplateContent{
			Title:          title,
			Headline:       firstNonEmpty(headline, title),
			SEOTitle:       title,
			SEODescription: firstNonEmpty(headline, title),
		}
	}

	publishedAt := now
	if rawPublished := strings.TrimSpace(input.PublishedAt); rawPublished != "" {
		parsed, parseErr := time.Parse(time.RFC3339, rawPublished)
		if parseErr != nil {
			return nil, BadAuthRequest("发布时间必须使用 RFC3339 格式")
		}
		publishedAt = parsed.UTC()
	} else if existing != nil && !existing.PublishedAt.IsZero() {
		publishedAt = existing.PublishedAt
	}

	enabled := true
	if existing != nil {
		enabled = existing.Enabled
	}
	if input.Enabled != nil {
		enabled = *input.Enabled
	}

	sortOrder := 100
	if existing != nil {
		sortOrder = existing.SortOrder
	}
	if input.SortOrder != nil {
		sortOrder = *input.SortOrder
	}

	row := &model.AIVideoTemplate{
		ID:                     "aivt-" + newID(),
		Slug:                   slug,
		Title:                  title,
		Headline:               headline,
		CategoriesJSON:         mustMarshalJSON(categories, "[]"),
		HeatStage:              heatStage,
		Plays:                  max(input.Plays, 0),
		Likes:                  max(input.Likes, 0),
		NewToday:               input.NewToday,
		AspectRatio:            aspectRatio,
		CoverURL:               coverURL,
		PreviewURL:             previewURL,
		ReplacementDefault:     replacementDefault,
		ReplacementChoicesJSON: mustMarshalJSON(replacementChoices, "[]"),
		ClipsJSON:              mustMarshalJSON(clips, "[]"),
		SlotsJSON:              mustMarshalJSON(slots, "[]"),
		OptionsJSON:            mustMarshalJSON(options, "[]"),
		PromptJSON:             mustMarshalJSON(promptObj, "{}"),
		ContentJSON:            mustMarshalJSON(contentMap, "{}"),
		Attribution:            strings.TrimSpace(input.Attribution),
		AttributionURL:         attributionURL,
		DefaultModel:           strings.TrimSpace(input.DefaultModel),
		Enabled:                enabled,
		SortOrder:              sortOrder,
		IsBuiltin:              false,
		PublishedAt:            publishedAt,
		CreatedAt:              now,
		UpdatedAt:              now,
	}
	if existing != nil {
		row.ID = existing.ID
		row.IsBuiltin = existing.IsBuiltin
		row.CreatedAt = existing.CreatedAt
		if input.Plays == 0 && existing.Plays > 0 {
			row.Plays = existing.Plays
		}
		if input.Likes == 0 && existing.Likes > 0 {
			row.Likes = existing.Likes
		}
	}
	return row, nil
}

func selectAIVideoTemplateClip(decoded aiVideoTemplateDecoded, clipID string) (AIVideoTemplateClip, error) {
	target := strings.TrimSpace(clipID)
	if len(decoded.Clips) == 0 {
		width, height := defaultDimensionsForAspectRatio(decoded.Row.AspectRatio)
		return AIVideoTemplateClip{
			ID:         decoded.Row.Slug,
			Title:      decoded.Row.Title,
			DurationMs: 5000,
			Width:      width,
			Height:     height,
			CoverURL:   decoded.Row.CoverURL,
			PreviewURL: decoded.Row.PreviewURL,
			FullURL:    decoded.Row.PreviewURL,
		}, nil
	}
	if target == "" {
		return decoded.Clips[0], nil
	}
	for _, clip := range decoded.Clips {
		if clip.ID == target {
			return clip, nil
		}
	}
	return AIVideoTemplateClip{}, BadAuthRequest("指定的参考片段不存在")
}

func normalizeAIVideoTemplateLocale(locale string) string {
	lower := strings.ToLower(strings.TrimSpace(locale))
	switch {
	case strings.HasPrefix(lower, "en"):
		return "en-US"
	default:
		return "zh-CN"
	}
}

func normalizeAIVideoTemplateCategoryFilter(category string) string {
	value := strings.ToLower(strings.TrimSpace(category))
	value = strings.TrimSuffix(value, "-trends")
	if value == "" || value == "all" {
		return ""
	}
	return value
}

func normalizeAIVideoTemplateSort(value string) string {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "new":
		return "new"
	case "plays":
		return "plays"
	default:
		return "hot"
	}
}

func normalizeAIVideoTemplatePeriod(value string) string {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "today":
		return "today"
	case "week":
		return "week"
	case "month":
		return "month"
	default:
		return "all"
	}
}

func normalizeAIVideoTemplateMode(raw string) (string, error) {
	switch strings.TrimSpace(raw) {
	case "", "A", "a", "face_replace":
		return "A", nil
	case "B", "b", "scene_match":
		return "B", nil
	default:
		return "", BadAuthRequest("生成模式无效，仅支持 A 或 B")
	}
}

func normalizeAIVideoTemplateReplacement(raw string, fallback string) (string, error) {
	value := strings.ToLower(strings.TrimSpace(raw))
	if value == "" {
		value = strings.ToLower(strings.TrimSpace(fallback))
	}
	if value == "" {
		return "product", nil
	}
	switch value {
	case "product", "person", "pet", "background", "person_background":
		return value, nil
	default:
		return "", BadAuthRequest("主体替换类型无效")
	}
}

func normalizeAIVideoTemplateSelectedOptions(rawIDs []string, available []AIVideoTemplateOption, mode string) []string {
	allowed := make(map[string]bool, len(available))
	for _, opt := range available {
		allowed[opt.ID] = true
	}
	seen := make(map[string]bool, len(rawIDs))
	result := make([]string, 0, len(rawIDs))
	for _, raw := range rawIDs {
		id := strings.TrimSpace(raw)
		if id == "" || seen[id] {
			continue
		}
		if mode == "B" && id == "keep-background-light" {
			continue
		}
		if len(allowed) > 0 && !allowed[id] {
			continue
		}
		seen[id] = true
		result = append(result, id)
	}
	sort.Strings(result)
	return result
}

func aiVideoTemplateHasCategory(categories []string, target string) bool {
	for _, item := range categories {
		if strings.EqualFold(strings.TrimSpace(item), target) {
			return true
		}
	}
	return false
}

func aiVideoTemplateMatchesPeriod(row model.AIVideoTemplate, period string, now time.Time) bool {
	switch period {
	case "today":
		if row.NewToday {
			return true
		}
		return !row.PublishedAt.IsZero() && now.Sub(row.PublishedAt) <= 24*time.Hour
	case "week":
		return !row.PublishedAt.IsZero() && now.Sub(row.PublishedAt) <= 7*24*time.Hour
	case "month":
		return !row.PublishedAt.IsZero() && now.Sub(row.PublishedAt) <= 30*24*time.Hour
	default:
		return true
	}
}

func aiVideoTemplateMatchesQuery(decoded aiVideoTemplateDecoded, query string) bool {
	fields := []string{
		decoded.Row.Slug,
		decoded.Row.Title,
		decoded.Row.Headline,
		strings.Join(decoded.Categories, " "),
	}
	for _, item := range decoded.Content {
		fields = append(fields, item.Title, item.Headline, item.Summary)
	}
	for _, field := range fields {
		if strings.Contains(strings.ToLower(field), query) {
			return true
		}
	}
	return false
}

func sortAIVideoTemplates(items []aiVideoTemplateDecoded, sortKey string) {
	sort.SliceStable(items, func(i, j int) bool {
		a, b := items[i].Row, items[j].Row
		switch sortKey {
		case "new":
			if !a.PublishedAt.Equal(b.PublishedAt) {
				return a.PublishedAt.After(b.PublishedAt)
			}
			if a.NewToday != b.NewToday {
				return a.NewToday
			}
			if a.SortOrder != b.SortOrder {
				return a.SortOrder < b.SortOrder
			}
			return a.Slug < b.Slug
		case "plays":
			if a.Plays != b.Plays {
				return a.Plays > b.Plays
			}
			if a.Likes != b.Likes {
				return a.Likes > b.Likes
			}
			return a.Slug < b.Slug
		default:
			if a.SortOrder != b.SortOrder {
				return a.SortOrder < b.SortOrder
			}
			rankA, rankB := heatStageRank(a.HeatStage), heatStageRank(b.HeatStage)
			if rankA != rankB {
				return rankA > rankB
			}
			if a.Plays != b.Plays {
				return a.Plays > b.Plays
			}
			if a.Likes != b.Likes {
				return a.Likes > b.Likes
			}
			return a.Slug < b.Slug
		}
	})
}

func heatStageRank(stage string) int {
	switch strings.ToLower(strings.TrimSpace(stage)) {
	case "peak":
		return 5
	case "rising":
		return 4
	case "new":
		return 3
	case "cooling":
		return 2
	case "past":
		return 1
	default:
		return 0
	}
}

func validAIVideoTemplateHeatStage(stage string) bool {
	switch stage {
	case "rising", "peak", "new", "cooling", "past":
		return true
	default:
		return false
	}
}

func validAIVideoTemplateSlug(slug string) bool {
	if len(slug) < 2 || len(slug) > 100 {
		return false
	}
	if slug[0] == '-' || slug[len(slug)-1] == '-' {
		return false
	}
	for _, r := range slug {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' {
			continue
		}
		return false
	}
	return true
}

func safeAIVideoTemplateURL(raw string) bool {
	value := strings.TrimSpace(raw)
	if value == "" || len(value) > 600 {
		return false
	}
	lower := strings.ToLower(value)
	if strings.HasPrefix(lower, "javascript:") || strings.HasPrefix(lower, "data:") || strings.HasPrefix(lower, "vbscript:") {
		return false
	}
	return strings.HasPrefix(value, "/") || strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://")
}

func defaultDimensionsForAspectRatio(ratio string) (int, int) {
	switch strings.TrimSpace(ratio) {
	case "16:9":
		return 1280, 720
	case "1:1":
		return 1080, 1080
	case "4:3":
		return 1024, 768
	case "3:4":
		return 768, 1024
	default:
		return 720, 1280
	}
}

func countRequiredAIVideoTemplateSlots(slots []AIVideoTemplateSlot) int {
	count := 0
	for _, slot := range slots {
		if slot.Required {
			count++
		}
	}
	return count
}

func defaultAIVideoTemplateOptions() []AIVideoTemplateOption {
	return []AIVideoTemplateOption{
		{ID: "keep-background-light", LabelKey: "aiVideoTemplates.options.keepBackgroundLight"},
		{ID: "cinematic-motion", LabelKey: "aiVideoTemplates.options.cinematicMotion"},
		{ID: "macro-detail", LabelKey: "aiVideoTemplates.options.macroDetail"},
		{ID: "studio-lighting", LabelKey: "aiVideoTemplates.options.studioLighting"},
	}
}

func aiVideoTemplateDirectoryCopy(category string, locale string) *AIVideoTemplateDirectoryContent {
	if locale == "en-US" {
		categoryNames := map[string]string{
			"ecommerce": "E-Commerce",
			"beauty":    "Beauty & Skincare",
			"fashion":   "Fashion & Style",
			"food":      "Food & Drinks",
			"tech":      "Tech & Gadgets",
			"creative":  "Creative VFX",
			"lifestyle": "Lifestyle",
			"holiday":   "Holiday Campaigns",
		}
		title := "AI Video Templates"
		intro := "Pick a curated commercial or creative video template, upload your product or subject photos, and generate studio-grade short videos with consistent motion and framing."
		if label, ok := categoryNames[category]; ok {
			title = label + " · AI Video Templates"
			intro = "Curated " + strings.ToLower(label) + " video workflows ready for your own product or subject photos."
		}
		return &AIVideoTemplateDirectoryContent{
			Title:          title,
			SEOTitle:       title,
			SEODescription: intro,
			Intro:          intro,
			FAQ: []AIVideoTemplateQA{
				{
					Question: "What kind of photos produce the cleanest video result?",
					Answer:   "Clear, well-lit photos with minimal clutter around the product or subject preserve fine textures, contours, and brand typography best.",
				},
				{
					Question: "What is the difference between Template Continuity (Mode A) and Scene Match (Mode B)?",
					Answer:   "Mode A places your uploaded subject into the template's curated camera motion and lighting setup, while Mode B adapts the background environment to your custom scene description or uploaded photo.",
				},
				{
					Question: "Can I save generated videos to my asset library?",
					Answer:   "Yes. Once generation finishes, you can compare the original template with your video side-by-side, download the MP4, or save it directly into your personal library.",
				},
			},
		}
	}

	categoryNames := map[string]string{
		"ecommerce": "电商带货",
		"beauty":    "美妆护肤",
		"fashion":   "时尚穿搭",
		"food":      "美食饮品",
		"tech":      "数码科技",
		"creative":  "创意特效",
		"lifestyle": "生活方式",
		"holiday":   "节日营销",
	}
	title := "AI 视频模板"
	intro := "精选电商带货、美妆护肤、创意特效与生活方式短视频模板，上传商品或人物照片即可一键生成同款运镜与光影大片。"
	if label, ok := categoryNames[category]; ok {
		title = label + " · AI 视频模板"
		intro = "精选" + label + "爆款参考镜头，上传你的照片即可复刻同款运镜节奏与商业质感。"
	}
	return &AIVideoTemplateDirectoryContent{
		Title:          title,
		SEOTitle:       title,
		SEODescription: intro,
		Intro:          intro,
		FAQ: []AIVideoTemplateQA{
			{
				Question: "上传什么样的照片生成效果更稳定？",
				Answer:   "建议使用光线均匀、主体完整清晰的正面或四分之三角度高清照片，避免严重遮挡与模糊反光，可更好保留材质细节与包装标识。",
			},
			{
				Question: "置身视频中（模式 A）与适配场景（模式 B）有什么区别？",
				Answer:   "模式 A 会完整保留模板原有的运镜轨迹、布光氛围与商业构图，只替换核心主体；模式 B 则允许按你的照片背景或自定义场景描述重构环境。",
			},
			{
				Question: "生成完成的视频可以导出或二次编辑吗？",
				Answer:   "可以。任务完成后支持原片与成片同屏对比预览、直接下载 MP4 文件，也可一键保存到个人素材库用于后续创作。",
			},
		},
	}
}

func cleanAIVideoTemplateModelLabel(displayName string, modelKey string) string {
	return firstNonEmpty(strings.TrimSpace(displayName), strings.TrimSpace(modelKey))
}

func containsCapabilityOp(ops []string, target string) bool {
	want := normalizeCapabilityValue(target)
	for _, op := range ops {
		if normalizeCapabilityValue(op) == want {
			return true
		}
	}
	return false
}

func normalizeVideoResolutionLabel(raw string) string {
	value := strings.TrimSpace(raw)
	if value == "" {
		return ""
	}
	if normalized, ok := normalizeModelRequestOption("vquality", value).(string); ok {
		return strings.ToLower(strings.TrimSpace(normalized))
	}
	return strings.ToLower(value)
}

func normalizeResolutionList(values []string) ([]string, []string) {
	rawOut := make([]string, 0, len(values))
	normOut := make([]string, 0, len(values))
	seen := make(map[string]bool, len(values))
	for _, item := range values {
		raw := strings.TrimSpace(item)
		norm := normalizeVideoResolutionLabel(raw)
		if raw == "" || norm == "" || seen[norm] {
			continue
		}
		seen[norm] = true
		rawOut = append(rawOut, raw)
		normOut = append(normOut, norm)
	}
	if len(rawOut) == 0 {
		return []string{"720p", "480p"}, []string{"720p", "480p"}
	}
	return rawOut, normOut
}

func extractResolutionsFromConstraint(constraint OptionConstraint) ([]string, []string) {
	values := make([]string, 0, len(constraint.Values))
	for _, value := range constraint.Values {
		if text := strings.TrimSpace(fmt.Sprint(value)); text != "" && text != "*" {
			values = append(values, text)
		}
	}
	return normalizeResolutionList(values)
}

func extractStringsFromConstraint(constraint OptionConstraint) []string {
	result := make([]string, 0, len(constraint.Values))
	for _, value := range constraint.Values {
		if text := strings.TrimSpace(fmt.Sprint(value)); text != "" && text != "*" {
			result = append(result, text)
		}
	}
	return result
}

func extractDurationsFromConstraint(constraint OptionConstraint) []int {
	if len(constraint.Values) > 0 {
		result := make([]int, 0, len(constraint.Values))
		for _, value := range constraint.Values {
			if n, ok := numericScalar(value); ok && n >= 1 {
				result = append(result, int(math.Round(n)))
			}
		}
		sort.Ints(result)
		return result
	}
	if constraint.Min != nil && constraint.Max != nil {
		minSec := int(math.Ceil(*constraint.Min))
		maxSec := int(math.Floor(*constraint.Max))
		step := 1
		if constraint.Step != nil && *constraint.Step >= 1 {
			step = int(math.Round(*constraint.Step))
		}
		if minSec > 0 && maxSec >= minSec && (maxSec-minSec)/step <= 30 {
			result := make([]int, 0, (maxSec-minSec)/step+1)
			for s := minSec; s <= maxSec; s += step {
				result = append(result, s)
			}
			return result
		}
	}
	return nil
}

func extractDurationsFromConfig(cfg VideoDurationConfig) []int {
	if cfg.Selection == "enum" && len(cfg.Values) > 0 {
		result := append([]int(nil), cfg.Values...)
		sort.Ints(result)
		return result
	}
	if cfg.Selection == "range" && cfg.Min > 0 && cfg.Max >= cfg.Min {
		step := cfg.Step
		if step < 1 {
			step = 1
		}
		if (cfg.Max-cfg.Min)/step <= 30 {
			result := make([]int, 0, (cfg.Max-cfg.Min)/step+1)
			for s := cfg.Min; s <= cfg.Max; s += step {
				result = append(result, s)
			}
			return result
		}
	}
	if cfg.Default > 0 {
		return []int{cfg.Default}
	}
	return nil
}

func normalizeStringSliceLower(values []string) []string {
	seen := make(map[string]bool, len(values))
	result := make([]string, 0, len(values))
	for _, value := range values {
		normalized := strings.ToLower(strings.TrimSpace(value))
		if normalized == "" || seen[normalized] {
			continue
		}
		seen[normalized] = true
		result = append(result, normalized)
	}
	return result
}

func mustMarshalJSON(value any, fallback string) string {
	encoded, err := json.Marshal(value)
	if err != nil {
		return fallback
	}
	return string(encoded)
}

func roundCredits6(value float64) float64 {
	return math.Round(value*1_000_000) / 1_000_000
}
