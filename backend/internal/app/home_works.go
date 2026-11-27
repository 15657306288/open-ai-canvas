package app

import (
	"encoding/json"
	"errors"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"yingce/backend/internal/assets"
	"yingce/backend/internal/model"

	"gorm.io/gorm"
)

var HomeFeaturedWorkCategories = []string{
	"精选画布",
	"专业影视",
	"短剧与漫剧",
	"商业广告",
	"电商视觉",
	"动漫游戏",
	"生活美学",
}

type PublicHomeWork struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	Description  string    `json:"description"`
	Category     string    `json:"category"`
	CoverURL     string    `json:"coverUrl"`
	VideoURL     string    `json:"videoUrl"`
	AuthorName   string    `json:"authorName"`
	AuthorAvatar string    `json:"authorAvatar"`
	CloneCount   int64     `json:"cloneCount"`
	HasCanvas    bool      `json:"hasCanvas"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

type AdminHomeWork struct {
	ID              string    `json:"id"`
	CanvasProjectID string    `json:"canvasProjectId"`
	SourceUserID    string    `json:"sourceUserId"`
	Title           string    `json:"title"`
	Description     string    `json:"description"`
	Category        string    `json:"category"`
	CoverURL        string    `json:"coverUrl"`
	VideoURL        string    `json:"videoUrl"`
	AuthorName      string    `json:"authorName"`
	AuthorAvatar    string    `json:"authorAvatar"`
	SortOrder       int       `json:"sortOrder"`
	Enabled         bool      `json:"enabled"`
	CloneCount      int64     `json:"cloneCount"`
	HasCanvas       bool      `json:"hasCanvas"`
	CreatedBy       string    `json:"createdBy"`
	CreatedAt       time.Time `json:"createdAt"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

type AdminHomeWorkInput struct {
	CanvasProjectID string `json:"canvasProjectId"`
	Title           string `json:"title"`
	Description     string `json:"description"`
	Category        string `json:"category"`
	CoverURL        string `json:"coverUrl"`
	VideoURL        string `json:"videoUrl"`
	AuthorName      string `json:"authorName"`
	AuthorAvatar    string `json:"authorAvatar"`
	SortOrder       *int   `json:"sortOrder"`
	Enabled         *bool  `json:"enabled"`
}

type AdminHomeWorkCandidate struct {
	CanvasProjectID      string    `json:"canvasProjectId"`
	Title                string    `json:"title"`
	UserID               string    `json:"userId"`
	OwnerUsername        string    `json:"ownerUsername"`
	OwnerDisplayName     string    `json:"ownerDisplayName"`
	NodeCount            int       `json:"nodeCount"`
	CoverPreviewURL      string    `json:"coverPreviewUrl"`
	VideoPreviewURL      string    `json:"videoPreviewUrl"`
	FirstImageResourceID string    `json:"firstImageResourceId"`
	FirstVideoResourceID string    `json:"firstVideoResourceId"`
	UpdatedAt            time.Time `json:"updatedAt"`
}

type CloneHomeWorkResult struct {
	ProjectID string `json:"projectId"`
	Title     string `json:"title"`
}

var homeWorkForbiddenKeys = map[string]bool{
	"apiKey":                         true,
	"storageKey":                     true,
	"taskId":                         true,
	"taskStatus":                     true,
	"taskProgress":                   true,
	"taskStage":                      true,
	"taskCreatedAt":                  true,
	"taskUpdatedAt":                  true,
	"errorDetails":                   true,
	"references":                     true,
	"assetId":                        true,
	"assetVersionId":                 true,
	"officialAssetId":                true,
	"characterAssetId":               true,
	"drawingPreviewStorageKey":       true,
	"characterVoiceSampleResourceId": true,
	"resourceId":                     true,
	"resourceIds":                    true,
	"sourceResourceId":               true,
	"sampleResourceId":               true,
	"referenceResourceId":            true,
	"referenceResourceIds":           true,
	"uploadKey":                      true,
	"secret":                         true,
	"token":                          true,
	"authorization":                  true,
	"password":                       true,
}

var homeWorkMediaURLFields = map[string]bool{
	"content":           true,
	"previewContent":    true,
	"drawingPreviewUrl": true,
	"url":               true,
	"src":               true,
	"dataUrl":           true,
	"coverUrl":          true,
	"imageUrl":          true,
	"videoUrl":          true,
	"audioUrl":          true,
	"thumbUrl":          true,
	"previewUrl":        true,
	"referenceUrl":      true,
	"referenceUrls":     true,
	"characterCoverUrl": true,
	"artifactRef":       true,
}

func (s *Service) ListPublicHomeWorks(category string, query string) ([]PublicHomeWork, error) {
	rows, err := s.repo.ListHomeFeaturedWorks(false)
	if err != nil {
		return nil, err
	}
	cat := strings.TrimSpace(category)
	if cat == "全部" || strings.EqualFold(cat, "all") {
		cat = ""
	}
	needle := strings.ToLower(strings.TrimSpace(query))
	result := make([]PublicHomeWork, 0, len(rows))
	for _, row := range rows {
		if cat != "" && row.Category != cat {
			continue
		}
		if needle != "" {
			haystack := strings.ToLower(strings.Join([]string{
				row.Title,
				row.Description,
				row.Category,
				row.AuthorName,
			}, " "))
			if !strings.Contains(haystack, needle) {
				continue
			}
		}
		result = append(result, toPublicHomeWork(row))
	}
	return result, nil
}

func (s *Service) PrepareHomeWorkResourceDelivery(workID string, resourceID string, opts ResourceAccessOptions, rangeHeader string) (*ResourceDelivery, error) {
	workID = strings.TrimSpace(workID)
	resourceID = assets.ValidID(resourceID)
	if workID == "" || resourceID == "" {
		return nil, NotFound("作品资源不存在")
	}
	work, err := s.repo.HomeFeaturedWorkByID(workID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("精选作品不存在")
	}
	if err != nil {
		return nil, err
	}
	if !work.Enabled {
		return nil, NotFound("精选作品不存在")
	}

	boundToWork := homeWorkResourceIDFromURL(work.ID, work.CoverURL) == resourceID ||
		homeWorkResourceIDFromURL(work.ID, work.VideoURL) == resourceID ||
		homeWorkResourceIDFromURL(work.ID, work.AuthorAvatar) == resourceID

	var project *model.CanvasProject
	inCanvas := false
	if strings.TrimSpace(work.CanvasProjectID) != "" {
		project, err = s.repo.CanvasProjectByID(work.CanvasProjectID)
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, err
		}
		if project != nil {
			allowed := extractHomeWorkAllowedResources(project)
			inCanvas = allowed[resourceID]
		}
	}
	if !boundToWork && !inCanvas {
		return nil, NotFound("作品资源不存在")
	}

	resource, err := s.resolveHomeWorkResource(work, project, resourceID, boundToWork)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("作品资源不存在")
	}
	if err != nil {
		return nil, err
	}
	normalizedOpts, err := assets.NormalizeAccessOptions(opts, false)
	if err != nil {
		return nil, err
	}
	return s.prepareResourceDelivery(resource.UserID, resource, normalizedOpts, rangeHeader)
}

func (s *Service) PrepareAdminHomeWorkCandidateResourceDelivery(actor *model.User, canvasProjectID string, resourceID string, opts ResourceAccessOptions, rangeHeader string) (*ResourceDelivery, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	canvasProjectID = strings.TrimSpace(canvasProjectID)
	resourceID = assets.ValidID(resourceID)
	if canvasProjectID == "" || resourceID == "" {
		return nil, NotFound("候选画布资源不存在")
	}
	project, err := s.repo.CanvasProjectByID(canvasProjectID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("画布项目不存在")
	}
	if err != nil {
		return nil, err
	}
	allowed := extractHomeWorkAllowedResources(project)
	if !allowed[resourceID] {
		return nil, NotFound("候选画布资源不存在")
	}
	resource, err := s.resolveHomeWorkResource(&model.HomeFeaturedWork{SourceUserID: project.UserID}, project, resourceID, false)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("候选画布资源不存在")
	}
	if err != nil {
		return nil, err
	}
	normalizedOpts, err := assets.NormalizeAccessOptions(opts, false)
	if err != nil {
		return nil, err
	}
	return s.prepareResourceDelivery(resource.UserID, resource, normalizedOpts, rangeHeader)
}

func (s *Service) CloneHomeWorkToCanvas(userID string, workID string) (*CloneHomeWorkResult, error) {
	userID = strings.TrimSpace(userID)
	workID = strings.TrimSpace(workID)
	if userID == "" {
		return nil, Unauthorized("请先登录")
	}
	user, err := s.repo.User(userID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, Unauthorized("账号不存在或已删除")
	}
	if err != nil {
		return nil, err
	}
	if user.Status != model.UserStatusActive {
		return nil, Forbidden("当前账号不可执行复制操作")
	}
	work, err := s.repo.HomeFeaturedWorkByID(workID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("精选作品不存在")
	}
	if err != nil {
		return nil, err
	}
	if !work.Enabled {
		return nil, NotFound("精选作品不存在")
	}
	if strings.TrimSpace(work.CanvasProjectID) == "" {
		return nil, BadAuthRequest("该精选作品未绑定可编辑画布")
	}
	sourceProject, err := s.repo.CanvasProjectByID(work.CanvasProjectID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("源画布项目已不存在")
	}
	if err != nil {
		return nil, err
	}

	clonedDoc, _, err := sanitizeHomeWorkCanvasPayload(sourceProject, work.ID)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	clonedID := newID()
	clonedTitle := clampHomeWorkTitle(strings.TrimSpace(work.Title), "（副本）")
	clonedDoc["id"] = clonedID
	clonedDoc["title"] = clonedTitle
	clonedDoc["revision"] = int64(0)
	clonedDoc["createdAt"] = now.Format(time.RFC3339Nano)
	clonedDoc["updatedAt"] = now.Format(time.RFC3339Nano)
	delete(clonedDoc, "projectId")
	delete(clonedDoc, "remoteContentHash")

	raw, err := json.Marshal(clonedDoc)
	if err != nil {
		return nil, err
	}
	summary, err := s.UpsertUserCanvasProject(userID, raw)
	if err != nil {
		return nil, err
	}
	_ = s.repo.IncrementHomeFeaturedWorkClones(work.ID)
	return &CloneHomeWorkResult{
		ProjectID: summary.ID,
		Title:     summary.Title,
	}, nil
}

func (s *Service) AdminListHomeWorks(actor *model.User) ([]AdminHomeWork, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	rows, err := s.repo.ListHomeFeaturedWorks(true)
	if err != nil {
		return nil, err
	}
	items := make([]AdminHomeWork, 0, len(rows))
	for _, row := range rows {
		items = append(items, toAdminHomeWork(row))
	}
	return items, nil
}

func (s *Service) AdminSearchHomeWorkCandidates(actor *model.User, query string, limit int) ([]AdminHomeWorkCandidate, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	rows, err := s.repo.SearchCanvasProjectsForAdmin(query, limit)
	if err != nil {
		return nil, err
	}
	candidates := make([]AdminHomeWorkCandidate, 0, len(rows))
	for _, row := range rows {
		summary := inspectCanvasPayloadMedia(row.PayloadJSON)
		coverPreviewURL := summary.FallbackCoverURL
		if summary.FirstImageResourceID != "" {
			coverPreviewURL = adminHomeWorkCandidateResourceURL(row.ID, summary.FirstImageResourceID)
		}
		videoPreviewURL := summary.FallbackVideoURL
		if summary.FirstVideoResourceID != "" {
			videoPreviewURL = adminHomeWorkCandidateResourceURL(row.ID, summary.FirstVideoResourceID)
		}
		candidates = append(candidates, AdminHomeWorkCandidate{
			CanvasProjectID:      row.ID,
			Title:                strings.TrimSpace(row.Title),
			UserID:               row.UserID,
			OwnerUsername:        strings.TrimSpace(row.OwnerUsername),
			OwnerDisplayName:     strings.TrimSpace(row.OwnerDisplayName),
			NodeCount:            summary.NodeCount,
			CoverPreviewURL:      coverPreviewURL,
			VideoPreviewURL:      videoPreviewURL,
			FirstImageResourceID: summary.FirstImageResourceID,
			FirstVideoResourceID: summary.FirstVideoResourceID,
			UpdatedAt:            row.UpdatedAt,
		})
	}
	return candidates, nil
}

func (s *Service) AdminCreateHomeWork(actor *model.User, input AdminHomeWorkInput) (*AdminHomeWork, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	id := newID()
	row, err := s.buildHomeFeaturedWorkRecord(actor, nil, id, input, now)
	if err != nil {
		return nil, err
	}
	if err := s.repo.SaveHomeFeaturedWork(row); err != nil {
		return nil, err
	}
	if err := s.appendAdminAudit(actor, "home_work.create", "home_featured_work", row.ID, "新增首页精选作品："+row.Title, map[string]any{
		"canvasProjectId": row.CanvasProjectID,
		"category":        row.Category,
		"enabled":         row.Enabled,
		"sortOrder":       row.SortOrder,
	}); err != nil {
		return nil, err
	}
	dto := toAdminHomeWork(*row)
	return &dto, nil
}

func (s *Service) AdminUpdateHomeWork(actor *model.User, id string, input AdminHomeWorkInput) (*AdminHomeWork, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	existing, err := s.repo.HomeFeaturedWorkByID(id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("精选作品不存在")
	}
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	row, err := s.buildHomeFeaturedWorkRecord(actor, existing, existing.ID, input, now)
	if err != nil {
		return nil, err
	}
	if err := s.repo.SaveHomeFeaturedWork(row); err != nil {
		return nil, err
	}
	if err := s.appendAdminAudit(actor, "home_work.update", "home_featured_work", row.ID, "编辑首页精选作品："+row.Title, map[string]any{
		"canvasProjectId": row.CanvasProjectID,
		"category":        row.Category,
		"enabled":         row.Enabled,
		"sortOrder":       row.SortOrder,
	}); err != nil {
		return nil, err
	}
	dto := toAdminHomeWork(*row)
	return &dto, nil
}

func (s *Service) AdminSetHomeWorkEnabled(actor *model.User, id string, enabled bool) (*AdminHomeWork, error) {
	if err := s.RequireAdmin(actor); err != nil {
		return nil, err
	}
	existing, err := s.repo.HomeFeaturedWorkByID(id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, NotFound("精选作品不存在")
	}
	if err != nil {
		return nil, err
	}
	existing.Enabled = enabled
	existing.UpdatedAt = time.Now().UTC()
	if err := s.repo.SaveHomeFeaturedWork(existing); err != nil {
		return nil, err
	}
	action := "home_work.disable"
	summary := "停用首页精选作品：" + existing.Title
	if enabled {
		action = "home_work.enable"
		summary = "启用首页精选作品：" + existing.Title
	}
	if err := s.appendAdminAudit(actor, action, "home_featured_work", existing.ID, summary, map[string]any{
		"enabled": enabled,
	}); err != nil {
		return nil, err
	}
	dto := toAdminHomeWork(*existing)
	return &dto, nil
}

func (s *Service) AdminDeleteHomeWork(actor *model.User, id string) error {
	if err := s.RequireAdmin(actor); err != nil {
		return err
	}
	existing, err := s.repo.HomeFeaturedWorkByID(id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return NotFound("精选作品不存在")
	}
	if err != nil {
		return err
	}
	if err := s.repo.DeleteHomeFeaturedWork(existing.ID); err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return NotFound("精选作品不存在")
		}
		return err
	}
	return s.appendAdminAudit(actor, "home_work.delete", "home_featured_work", existing.ID, "删除首页精选作品："+existing.Title, map[string]any{
		"canvasProjectId": existing.CanvasProjectID,
		"category":        existing.Category,
	})
}

func (s *Service) buildHomeFeaturedWorkRecord(actor *model.User, existing *model.HomeFeaturedWork, workID string, input AdminHomeWorkInput, now time.Time) (*model.HomeFeaturedWork, error) {
	canvasProjectID := strings.TrimSpace(input.CanvasProjectID)
	var sourceProject *model.CanvasProject
	var sourceUserID string
	var mediaSummary canvasMediaSummary
	var autoAuthorName string

	if canvasProjectID != "" {
		project, err := s.repo.CanvasProjectByID(canvasProjectID)
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, BadAuthRequest("关联的画布项目不存在")
		}
		if err != nil {
			return nil, err
		}
		sourceProject = project
		sourceUserID = project.UserID
		mediaSummary = inspectCanvasPayloadMedia(project.PayloadJSON)
		if owner, ownerErr := s.repo.User(project.UserID); ownerErr == nil && owner != nil {
			autoAuthorName = strings.TrimSpace(owner.DisplayName)
			if autoAuthorName == "" {
				autoAuthorName = strings.TrimSpace(owner.Username)
			}
		}
	}

	title := strings.TrimSpace(input.Title)
	if title == "" && sourceProject != nil {
		title = strings.TrimSpace(sourceProject.Title)
	}
	if title == "" {
		return nil, BadAuthRequest("作品标题不能为空")
	}
	if utf8.RuneCountInString(title) > 200 {
		return nil, BadAuthRequest("作品标题不能超过 200 个字符")
	}

	description := strings.TrimSpace(input.Description)
	if utf8.RuneCountInString(description) > 400 {
		return nil, BadAuthRequest("作品简介不能超过 400 个字符")
	}

	category, err := normalizeHomeWorkCategory(input.Category)
	if err != nil {
		return nil, err
	}

	authorName := strings.TrimSpace(input.AuthorName)
	if authorName == "" {
		authorName = autoAuthorName
	}
	if authorName == "" {
		authorName = "精选创作者"
	}
	if utf8.RuneCountInString(authorName) > 120 {
		return nil, BadAuthRequest("作者名称不能超过 120 个字符")
	}

	rawCover := strings.TrimSpace(input.CoverURL)
	if rawCover == "" && sourceProject != nil {
		if mediaSummary.FirstImageResourceID != "" {
			rawCover = homeWorkResourceURL(workID, mediaSummary.FirstImageResourceID)
		} else if mediaSummary.FallbackCoverURL != "" {
			rawCover = mediaSummary.FallbackCoverURL
		}
	}
	coverURL, err := s.normalizeAdminHomeWorkMediaURL(actor, workID, sourceProject, rawCover, "封面地址", true)
	if err != nil {
		return nil, err
	}

	rawVideo := strings.TrimSpace(input.VideoURL)
	if rawVideo == "" && existing == nil && sourceProject != nil {
		if mediaSummary.FirstVideoResourceID != "" {
			rawVideo = homeWorkResourceURL(workID, mediaSummary.FirstVideoResourceID)
		} else if mediaSummary.FallbackVideoURL != "" {
			rawVideo = mediaSummary.FallbackVideoURL
		}
	}
	videoURL, err := s.normalizeAdminHomeWorkMediaURL(actor, workID, sourceProject, rawVideo, "预览视频地址", false)
	if err != nil {
		return nil, err
	}

	authorAvatar, err := s.normalizeAdminHomeWorkMediaURL(actor, workID, sourceProject, strings.TrimSpace(input.AuthorAvatar), "作者头像地址", false)
	if err != nil {
		return nil, err
	}

	sortOrder := 100
	enabled := true
	cloneCount := int64(0)
	createdBy := actor.ID
	createdAt := now
	if existing != nil {
		sortOrder = existing.SortOrder
		enabled = existing.Enabled
		cloneCount = existing.CloneCount
		createdBy = existing.CreatedBy
		createdAt = existing.CreatedAt
	}
	if input.SortOrder != nil {
		sortOrder = *input.SortOrder
	}
	if sortOrder < 0 || sortOrder > 999999 {
		return nil, BadAuthRequest("排序权重须在 0 到 999999 之间")
	}
	if input.Enabled != nil {
		enabled = *input.Enabled
	}

	return &model.HomeFeaturedWork{
		ID:              workID,
		CanvasProjectID: canvasProjectID,
		SourceUserID:    sourceUserID,
		Title:           title,
		Description:     description,
		Category:        category,
		CoverURL:        coverURL,
		VideoURL:        videoURL,
		AuthorName:      authorName,
		AuthorAvatar:    authorAvatar,
		SortOrder:       sortOrder,
		Enabled:         enabled,
		CloneCount:      cloneCount,
		CreatedBy:       createdBy,
		CreatedAt:       createdAt,
		UpdatedAt:       now,
	}, nil
}

func (s *Service) normalizeAdminHomeWorkMediaURL(actor *model.User, workID string, sourceProject *model.CanvasProject, raw string, label string, required bool) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		if required {
			return "", BadAuthRequest(label + "不能为空，请上传封面或选择包含图片节点的画布")
		}
		return "", nil
	}
	if rid := adminCandidateResourceIDFromURL(raw); rid != "" {
		if sourceProject == nil || !extractHomeWorkAllowedResources(sourceProject)[rid] {
			return "", BadAuthRequest(label + "指向的资源不在所选画布中")
		}
		return homeWorkResourceURL(workID, rid), nil
	}
	if rid := assets.ResourceID(raw); rid != "" {
		if !s.canBindAdminResourceToHomeWork(actor, sourceProject, rid) {
			return "", BadAuthRequest(label + "指向的平台资源不存在或无权引用")
		}
		return homeWorkResourceURL(workID, rid), nil
	}
	return validateHomeWorkSafeURL(raw, label, required)
}

func (s *Service) canBindAdminResourceToHomeWork(actor *model.User, sourceProject *model.CanvasProject, resourceID string) bool {
	if actor != nil {
		if _, err := s.repo.ResourceForUser(actor.ID, resourceID); err == nil {
			return true
		}
	}
	if sourceProject != nil && extractHomeWorkAllowedResources(sourceProject)[resourceID] {
		if _, err := s.repo.ResourceForUser(sourceProject.UserID, resourceID); err == nil {
			return true
		}
	}
	if published, err := s.repo.PublishedOfficialResource(resourceID); err == nil && published {
		return true
	}
	return false
}

func (s *Service) resolveHomeWorkResource(work *model.HomeFeaturedWork, project *model.CanvasProject, resourceID string, allowCreator bool) (*model.Resource, error) {
	candidateOwners := make([]string, 0, 2)
	if project != nil && strings.TrimSpace(project.UserID) != "" {
		candidateOwners = append(candidateOwners, project.UserID)
	}
	if work != nil && strings.TrimSpace(work.SourceUserID) != "" && (len(candidateOwners) == 0 || candidateOwners[0] != work.SourceUserID) {
		candidateOwners = append(candidateOwners, work.SourceUserID)
	}
	if allowCreator && work != nil && strings.TrimSpace(work.CreatedBy) != "" {
		candidateOwners = append(candidateOwners, work.CreatedBy)
	}
	for _, ownerID := range candidateOwners {
		resource, err := s.repo.ResourceForUser(ownerID, resourceID)
		if err == nil {
			return resource, nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, err
		}
	}
	published, err := s.repo.PublishedOfficialResource(resourceID)
	if err != nil {
		return nil, err
	}
	if !published && project != nil {
		published, err = s.repo.RetainedCanvasOfficialResource(project.UserID, project.ID, resourceID)
		if err != nil {
			return nil, err
		}
	}
	if !published {
		return nil, gorm.ErrRecordNotFound
	}
	return s.repo.Resource(resourceID)
}

func normalizeHomeWorkCategory(raw string) (string, error) {
	cat := strings.TrimSpace(raw)
	if cat == "" {
		return HomeFeaturedWorkCategories[0], nil
	}
	for _, allowed := range HomeFeaturedWorkCategories {
		if cat == allowed {
			return allowed, nil
		}
	}
	return "", BadAuthRequest("作品分类无效")
}

func validateHomeWorkSafeURL(raw string, label string, required bool) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		if required {
			return "", BadAuthRequest(label + "不能为空")
		}
		return "", nil
	}
	if len(raw) > 1000 {
		return "", BadAuthRequest(label + "长度不能超过 1000 个字符")
	}
	for _, ch := range raw {
		if ch <= 0x1f || ch == 0x7f || ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n' {
			return "", BadAuthRequest(label + "包含非法空白或控制字符")
		}
	}
	lower := strings.ToLower(raw)
	for _, blocked := range []string{"javascript:", "data:", "vbscript:", "file:", "blob:"} {
		if strings.HasPrefix(lower, blocked) {
			return "", BadAuthRequest(label + "仅支持站内路径或 http/https 链接")
		}
	}
	if strings.HasPrefix(raw, "/") {
		if strings.HasPrefix(raw, "//") {
			return "", BadAuthRequest(label + "不能使用协议相对地址")
		}
		return raw, nil
	}
	parsed, err := url.Parse(raw)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || strings.TrimSpace(parsed.Host) == "" {
		return "", BadAuthRequest(label + "仅支持站内路径或 http/https 链接")
	}
	return raw, nil
}

func toPublicHomeWork(row model.HomeFeaturedWork) PublicHomeWork {
	return PublicHomeWork{
		ID:           row.ID,
		Title:        row.Title,
		Description:  row.Description,
		Category:     row.Category,
		CoverURL:     row.CoverURL,
		VideoURL:     row.VideoURL,
		AuthorName:   row.AuthorName,
		AuthorAvatar: row.AuthorAvatar,
		CloneCount:   row.CloneCount,
		HasCanvas:    strings.TrimSpace(row.CanvasProjectID) != "",
		UpdatedAt:    row.UpdatedAt,
	}
}

func toAdminHomeWork(row model.HomeFeaturedWork) AdminHomeWork {
	return AdminHomeWork{
		ID:              row.ID,
		CanvasProjectID: row.CanvasProjectID,
		SourceUserID:    row.SourceUserID,
		Title:           row.Title,
		Description:     row.Description,
		Category:        row.Category,
		CoverURL:        row.CoverURL,
		VideoURL:        row.VideoURL,
		AuthorName:      row.AuthorName,
		AuthorAvatar:    row.AuthorAvatar,
		SortOrder:       row.SortOrder,
		Enabled:         row.Enabled,
		CloneCount:      row.CloneCount,
		HasCanvas:       strings.TrimSpace(row.CanvasProjectID) != "",
		CreatedBy:       row.CreatedBy,
		CreatedAt:       row.CreatedAt,
		UpdatedAt:       row.UpdatedAt,
	}
}

func homeWorkResourceURL(workID string, resourceID string) string {
	return "/api/public/home-works/" + url.PathEscape(workID) + "/resources/" + url.PathEscape(resourceID) + "/file"
}

func adminHomeWorkCandidateResourceURL(canvasID string, resourceID string) string {
	return "/api/admin/home-works/candidates/" + url.PathEscape(canvasID) + "/resources/" + url.PathEscape(resourceID) + "/file"
}

func homeWorkResourceIDFromURL(workID string, value string) string {
	prefix := "/api/public/home-works/" + url.PathEscape(workID) + "/resources/"
	value = strings.TrimSpace(value)
	if !strings.HasPrefix(value, prefix) {
		return ""
	}
	rest := strings.TrimPrefix(value, prefix)
	if !strings.HasSuffix(rest, "/file") {
		return ""
	}
	candidate := strings.TrimSuffix(rest, "/file")
	if decoded, err := url.PathUnescape(candidate); err == nil {
		candidate = decoded
	}
	return assets.ValidID(candidate)
}

func adminCandidateResourceIDFromURL(value string) string {
	const prefix = "/api/admin/home-works/candidates/"
	const marker = "/resources/"
	value = strings.TrimSpace(value)
	if !strings.HasPrefix(value, prefix) || !strings.HasSuffix(value, "/file") {
		return ""
	}
	idx := strings.Index(value, marker)
	if idx < 0 {
		return ""
	}
	candidate := strings.TrimSuffix(value[idx+len(marker):], "/file")
	if decoded, err := url.PathUnescape(candidate); err == nil {
		candidate = decoded
	}
	return assets.ValidID(candidate)
}

func clampHomeWorkTitle(base string, suffix string) string {
	if base == "" {
		base = "精选画布"
	}
	maxBaseRunes := 200 - utf8.RuneCountInString(suffix)
	runes := []rune(base)
	if len(runes) > maxBaseRunes {
		base = string(runes[:maxBaseRunes])
	}
	return base + suffix
}

func extractHomeWorkAllowedResources(project *model.CanvasProject) map[string]bool {
	allowed := map[string]bool{}
	if project == nil || strings.TrimSpace(project.PayloadJSON) == "" {
		return allowed
	}
	if _, collected, err := sanitizeHomeWorkCanvasPayload(project, "preview"); err == nil {
		for id := range collected {
			allowed[id] = true
		}
	}
	if refs, err := assets.CollectDocumentResourceReferences(project.PayloadJSON); err == nil {
		for _, ref := range refs {
			if id := assets.ValidID(ref.ResourceID); id != "" {
				allowed[id] = true
			}
		}
	}
	return allowed
}

type canvasMediaSummary struct {
	NodeCount            int
	FirstImageResourceID string
	FirstVideoResourceID string
	FallbackCoverURL     string
	FallbackVideoURL     string
}

func inspectCanvasPayloadMedia(payloadJSON string) canvasMediaSummary {
	var summary canvasMediaSummary
	var doc map[string]any
	if strings.TrimSpace(payloadJSON) == "" || json.Unmarshal([]byte(payloadJSON), &doc) != nil {
		return summary
	}
	rawNodes, _ := doc["nodes"].([]any)
	summary.NodeCount = len(rawNodes)
	for _, rawNode := range rawNodes {
		node, _ := rawNode.(map[string]any)
		if node == nil {
			continue
		}
		nodeType := strings.ToLower(strings.TrimSpace(homeWorkStringVal(node["type"])))
		metadata, _ := node["metadata"].(map[string]any)
		if metadata == nil {
			continue
		}
		switch nodeType {
		case "image", "drawing":
			if summary.FirstImageResourceID == "" {
				for _, key := range []string{"storageKey", "drawingPreviewStorageKey", "content", "previewContent", "drawingPreviewUrl"} {
					if rid := assets.ResourceID(homeWorkStringVal(metadata[key])); rid != "" {
						summary.FirstImageResourceID = rid
						break
					}
				}
			}
			if summary.FallbackCoverURL == "" {
				for _, key := range []string{"content", "previewContent", "drawingPreviewUrl"} {
					if safe, err := validateHomeWorkSafeURL(homeWorkStringVal(metadata[key]), "", false); err == nil && safe != "" && assets.ResourceID(safe) == "" {
						summary.FallbackCoverURL = safe
						break
					}
				}
			}
		case "video":
			if summary.FirstVideoResourceID == "" {
				for _, key := range []string{"storageKey", "content"} {
					if rid := assets.ResourceID(homeWorkStringVal(metadata[key])); rid != "" {
						summary.FirstVideoResourceID = rid
						break
					}
				}
			}
			if summary.FallbackVideoURL == "" {
				if safe, err := validateHomeWorkSafeURL(homeWorkStringVal(metadata["content"]), "", false); err == nil && safe != "" && assets.ResourceID(safe) == "" {
					summary.FallbackVideoURL = safe
				}
			}
			if summary.FirstImageResourceID == "" {
				for _, key := range []string{"previewContent", "coverUrl", "characterCoverUrl"} {
					if rid := assets.ResourceID(homeWorkStringVal(metadata[key])); rid != "" {
						summary.FirstImageResourceID = rid
						break
					}
				}
			}
		}
	}
	return summary
}

// sanitizeHomeWorkCanvasPayload strips sensitive/internal keys and rewrites every
// referenced source resource into a read-only /api/public/home-works/<workID>/resources/<rid>/file
// URL while removing storageKey/assetId/resourceId bindings.
// This guarantees two invariants:
// 1. Cloned canvases render all media cleanly for any logged-in user and pass ValidateCanvasMediaAssets on future edits.
// 2. Deleting a cloned canvas or its user's assets can never delete the source author's Resource row or storage object.
func sanitizeHomeWorkCanvasPayload(project *model.CanvasProject, workID string) (map[string]any, map[string]bool, error) {
	var source map[string]any
	if project == nil || json.Unmarshal([]byte(project.PayloadJSON), &source) != nil {
		return nil, nil, BadAuthRequest("源画布数据格式无效")
	}
	allowedResources := map[string]bool{}
	result := map[string]any{
		"backgroundMode": source["backgroundMode"],
		"showImageInfo":  source["showImageInfo"],
		"viewport":       scrubHomeWorkValue(source["viewport"], "", workID, allowedResources),
		"connections":    sanitizeHomeWorkConnections(source["connections"]),
		"chatSessions":   []any{},
		"activeChatId":   nil,
		"previsScenes":   []any{},
	}

	rawNodes, _ := source["nodes"].([]any)
	nodes := make([]any, 0, len(rawNodes))
	for _, rawNode := range rawNodes {
		if sanitized, ok := sanitizeHomeWorkNode(rawNode, workID, allowedResources); ok {
			nodes = append(nodes, sanitized)
		}
	}
	result["nodes"] = nodes

	if timeline, ok := source["timeline"].(map[string]any); ok && timeline != nil {
		result["timeline"] = sanitizeHomeWorkTimeline(timeline, workID, allowedResources)
	}
	return result, allowedResources, nil
}

func sanitizeHomeWorkConnections(value any) []any {
	rawConnections, _ := value.([]any)
	result := make([]any, 0, len(rawConnections))
	for _, raw := range rawConnections {
		conn, _ := raw.(map[string]any)
		if conn == nil {
			continue
		}
		result = append(result, map[string]any{
			"id":           conn["id"],
			"fromNodeId":   conn["fromNodeId"],
			"toNodeId":     conn["toNodeId"],
			"fromHandleId": conn["fromHandleId"],
			"toHandleId":   conn["toHandleId"],
		})
	}
	return result
}

func sanitizeHomeWorkNode(value any, workID string, allowedResources map[string]bool) (map[string]any, bool) {
	node, _ := value.(map[string]any)
	if node == nil || homeWorkStringVal(node["id"]) == "" || homeWorkStringVal(node["type"]) == "" {
		return nil, false
	}
	result := map[string]any{
		"id":       node["id"],
		"type":     node["type"],
		"title":    node["title"],
		"position": scrubHomeWorkValue(node["position"], "position", workID, allowedResources),
		"width":    node["width"],
		"height":   node["height"],
		"parentId": node["parentId"],
	}
	for _, extraKey := range []string{"zIndex", "locked", "collapsed", "color", "groupId", "style"} {
		if val, exists := node[extraKey]; exists {
			result[extraKey] = scrubHomeWorkValue(val, extraKey, workID, allowedResources)
		}
	}

	metadata, _ := node["metadata"].(map[string]any)
	sanitizedMeta := map[string]any{}
	if metadata != nil {
		for key, val := range metadata {
			if homeWorkForbiddenKeys[key] {
				continue
			}
			sanitizedMeta[key] = scrubHomeWorkValue(val, key, workID, allowedResources)
		}
		if rid := assets.ResourceID(homeWorkStringVal(metadata["storageKey"])); rid != "" {
			allowedResources[rid] = true
			sanitizedMeta["content"] = homeWorkResourceURL(workID, rid)
		} else if rid := assets.ResourceID(homeWorkStringVal(metadata["content"])); rid != "" {
			allowedResources[rid] = true
			sanitizedMeta["content"] = homeWorkResourceURL(workID, rid)
		}
		if rid := assets.ResourceID(homeWorkStringVal(metadata["previewContent"])); rid != "" {
			allowedResources[rid] = true
			sanitizedMeta["previewContent"] = homeWorkResourceURL(workID, rid)
		}
		if rid := assets.ResourceID(homeWorkStringVal(metadata["drawingPreviewStorageKey"])); rid != "" {
			allowedResources[rid] = true
			sanitizedMeta["drawingPreviewUrl"] = homeWorkResourceURL(workID, rid)
		} else if rid := assets.ResourceID(homeWorkStringVal(metadata["drawingPreviewUrl"])); rid != "" {
			allowedResources[rid] = true
			sanitizedMeta["drawingPreviewUrl"] = homeWorkResourceURL(workID, rid)
		}
		if rid := assets.ResourceID(homeWorkStringVal(metadata["characterCoverUrl"])); rid != "" {
			allowedResources[rid] = true
			sanitizedMeta["characterCoverUrl"] = homeWorkResourceURL(workID, rid)
		}
		if rid := assets.ValidID(homeWorkStringVal(metadata["characterVoiceSampleResourceId"])); rid != "" {
			allowedResources[rid] = true
			sanitizedMeta["characterVoiceSampleUrl"] = homeWorkResourceURL(workID, rid)
		}
		// 清理可能残留的 inline data URL，防止后续保存被校验拦截。
		for _, urlField := range []string{"content", "previewContent", "drawingPreviewUrl", "characterCoverUrl"} {
			if text, ok := sanitizedMeta[urlField].(string); ok && strings.HasPrefix(strings.ToLower(strings.TrimSpace(text)), "data:") {
				delete(sanitizedMeta, urlField)
			}
		}
	}
	result["metadata"] = sanitizedMeta
	return result, true
}

func sanitizeHomeWorkTimeline(timeline map[string]any, workID string, allowedResources map[string]bool) map[string]any {
	sanitized, _ := scrubHomeWorkValue(timeline, "timeline", workID, allowedResources).(map[string]any)
	if sanitized == nil {
		return map[string]any{}
	}
	rawClips, ok := timeline["clips"].([]any)
	if !ok {
		return sanitized
	}
	clips := make([]any, 0, len(rawClips))
	for _, rawClip := range rawClips {
		clipMap, _ := rawClip.(map[string]any)
		if clipMap == nil {
			continue
		}
		nextClip, _ := scrubHomeWorkValue(clipMap, "clips", workID, allowedResources).(map[string]any)
		if nextClip == nil {
			continue
		}
		if dm, ok := clipMap["directMedia"].(map[string]any); ok && dm != nil {
			nextDM, _ := nextClip["directMedia"].(map[string]any)
			if nextDM == nil {
				nextDM = map[string]any{}
			}
			for _, field := range []string{"storageKey", "url", "dataUrl", "content"} {
				if rid := assets.ResourceID(homeWorkStringVal(dm[field])); rid != "" {
					allowedResources[rid] = true
					publicURL := homeWorkResourceURL(workID, rid)
					nextDM["url"] = publicURL
					nextDM["content"] = publicURL
					delete(nextDM, "dataUrl")
					break
				}
			}
			nextClip["directMedia"] = nextDM
		}
		clips = append(clips, nextClip)
	}
	sanitized["clips"] = clips
	return sanitized
}

func scrubHomeWorkValue(value any, fieldKey string, workID string, allowedResources map[string]bool) any {
	switch item := value.(type) {
	case map[string]any:
		result := make(map[string]any, len(item))
		for key, child := range item {
			if homeWorkForbiddenKeys[key] {
				if key == "storageKey" || key == "drawingPreviewStorageKey" {
					if rid := assets.ResourceID(homeWorkStringVal(child)); rid != "" {
						allowedResources[rid] = true
					}
				}
				continue
			}
			result[key] = scrubHomeWorkValue(child, key, workID, allowedResources)
		}
		return result
	case []any:
		result := make([]any, len(item))
		for index, child := range item {
			result[index] = scrubHomeWorkValue(child, fieldKey, workID, allowedResources)
		}
		return result
	case string:
		if rid := assets.ResourceID(item); rid != "" {
			allowedResources[rid] = true
			if homeWorkMediaURLFields[fieldKey] || strings.HasPrefix(strings.TrimSpace(item), "/api/resources/") || strings.HasPrefix(strings.TrimSpace(item), "resource:") {
				return homeWorkResourceURL(workID, rid)
			}
		}
		if homeWorkMediaURLFields[fieldKey] && strings.HasPrefix(strings.ToLower(strings.TrimSpace(item)), "data:") {
			return ""
		}
		return item
	default:
		return value
	}
}

func homeWorkStringVal(value any) string {
	text, _ := value.(string)
	return strings.TrimSpace(text)
}
