package handler

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"yingce/backend/internal/model"
	"yingce/backend/internal/service"

	"github.com/gin-gonic/gin"
)

func RegisterAIVideoTemplateRoutes(r *gin.RouterGroup, svc *service.Service) {
	r.GET("/ai-video-templates", func(c *gin.Context) {
		limit, err := parsePositiveQueryInt(c.Query("limit"), 24)
		if err != nil {
			fail(c, http.StatusBadRequest, err)
			return
		}
		page, err := svc.ListAIVideoTemplates(service.AIVideoTemplateListFilter{
			Category: c.Query("category"),
			Sort:     c.Query("sort"),
			Period:   c.Query("period"),
			Query:    c.Query("q"),
			Cursor:   c.Query("cursor"),
			Limit:    limit,
			Locale:   c.Query("locale"),
		})
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, page)
	})

	r.GET("/ai-video-templates/:slug", func(c *gin.Context) {
		user := optionalTemplateUser(c, svc)
		detail, err := svc.GetAIVideoTemplateDetail(user, strings.TrimSpace(c.Param("slug")), c.Query("locale"))
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, detail)
	})

	r.GET("/ai-video-templates/:slug/quote", func(c *gin.Context) {
		user := optionalTemplateUser(c, svc)
		imageCount, err := parsePositiveQueryInt(c.Query("imageCount"), 1)
		if err != nil {
			fail(c, http.StatusBadRequest, err)
			return
		}
		quote, err := svc.QuoteAIVideoTemplate(user, strings.TrimSpace(c.Param("slug")), service.AIVideoTemplateQuoteRequest{
			ClipID:     c.Query("clipId"),
			Resolution: c.Query("resolution"),
			Model:      c.Query("model"),
			ImageCount: imageCount,
		})
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, quote)
	})

	r.POST("/ai-video-templates/:slug/generations/quote", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		var req service.AIVideoTemplateGenerationRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("模板报价请求格式错误"))
			return
		}
		confirmation, err := svc.QuoteAIVideoTemplateGeneration(user.ID, strings.TrimSpace(c.Param("slug")), req)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, confirmation)
	})

	r.POST("/ai-video-templates/:slug/generations", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		policy, available := loadRuntimePolicy(c, svc)
		if !available || !enforceRateLimit(c, "tasks:"+user.ID, policy.Request.TaskCreatePerMinute, time.Minute) {
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		var req service.AIVideoTemplateGenerationRequest
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("模板生成请求格式错误"))
			return
		}
		task, err := svc.CreateAIVideoTemplateGeneration(user.ID, strings.TrimSpace(c.Param("slug")), req, TraceID(c), RequestID(c))
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, task)
	})

	admin := r.Group("/admin/ai-video-templates")
	admin.GET("", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		items, err := svc.AdminListAIVideoTemplates(user)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"items": items})
	})

	admin.POST("", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
		var req service.AIVideoTemplateAdminInput
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("模板配置格式错误"))
			return
		}
		item, err := svc.AdminCreateAIVideoTemplate(user, req)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, item)
	})

	admin.PUT("/:slug", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
		var req service.AIVideoTemplateAdminInput
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("模板配置格式错误"))
			return
		}
		item, err := svc.AdminUpdateAIVideoTemplate(user, strings.TrimSpace(c.Param("slug")), req)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, item)
	})

	admin.PATCH("/:slug/enabled", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10)
		var req struct {
			Enabled bool `json:"enabled"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("启用状态请求格式错误"))
			return
		}
		item, err := svc.AdminSetAIVideoTemplateEnabled(user, strings.TrimSpace(c.Param("slug")), req.Enabled)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, item)
	})

	admin.DELETE("/:slug", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		slug := strings.TrimSpace(c.Param("slug"))
		if err := svc.AdminDeleteAIVideoTemplate(user, slug); err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"slug": slug, "deleted": true})
	})
}

func optionalTemplateUser(c *gin.Context, svc *service.Service) *model.User {
	if sessionCookie(c) == "" {
		return nil
	}
	user, err := currentUser(c, svc)
	if err != nil {
		return nil
	}
	return user
}
