package handler

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"yingce/backend/internal/service"

	"github.com/gin-gonic/gin"
)

func RegisterHomeWorkRoutes(r *gin.RouterGroup, svc *service.Service) {
	r.GET("/public/home-works", func(c *gin.Context) {
		if !enforceRateLimit(c, "public-home-works:"+c.ClientIP(), 180, time.Minute) {
			return
		}
		items, err := svc.ListPublicHomeWorks(c.Query("category"), c.Query("q"))
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{
			"items":      items,
			"categories": service.HomeFeaturedWorkCategories,
		})
	})

	r.GET("/public/home-works/:id/resources/:resourceId/file", func(c *gin.Context) {
		if !enforceRateLimit(c, "public-home-work-resource:"+c.ClientIP(), 360, time.Minute) {
			return
		}
		opts := resourceAccessOptions(c)
		delivery, err := svc.PrepareHomeWorkResourceDelivery(
			strings.TrimSpace(c.Param("id")),
			strings.TrimSpace(c.Param("resourceId")),
			opts,
			c.GetHeader("Range"),
		)
		if err != nil {
			fail(c, http.StatusNotFound, errors.New("作品资源不存在"))
			return
		}
		c.Header("Content-Security-Policy", "sandbox")
		c.Header("X-Robots-Tag", "noindex, nofollow")
		serveResourceDelivery(c, delivery, "no-store", "")
	})

	r.POST("/home-works/:id/clone", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		if !enforceRateLimit(c, "home-work-clone:"+user.ID, 30, time.Minute) {
			return
		}
		result, err := svc.CloneHomeWorkToCanvas(user.ID, strings.TrimSpace(c.Param("id")))
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, result)
	})

	admin := r.Group("/admin/home-works")
	admin.GET("", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		items, err := svc.AdminListHomeWorks(user)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{
			"items":      items,
			"categories": service.HomeFeaturedWorkCategories,
		})
	})

	admin.GET("/candidates", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		limit, err := parsePositiveQueryInt(c.Query("limit"), 30)
		if err != nil {
			fail(c, http.StatusBadRequest, err)
			return
		}
		items, err := svc.AdminSearchHomeWorkCandidates(user, c.Query("q"), limit)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"items": items})
	})

	admin.GET("/candidates/:canvasId/resources/:resourceId/file", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		opts := resourceAccessOptions(c)
		delivery, err := svc.PrepareAdminHomeWorkCandidateResourceDelivery(
			user,
			strings.TrimSpace(c.Param("canvasId")),
			strings.TrimSpace(c.Param("resourceId")),
			opts,
			c.GetHeader("Range"),
		)
		if err != nil {
			failService(c, err)
			return
		}
		c.Header("Content-Security-Policy", "sandbox")
		c.Header("X-Robots-Tag", "noindex, nofollow")
		serveResourceDelivery(c, delivery, "no-store", "")
	})

	admin.POST("", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512<<10)
		var req service.AdminHomeWorkInput
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("精选作品配置格式错误"))
			return
		}
		item, err := svc.AdminCreateHomeWork(user, req)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, item)
	})

	admin.PUT("/:id", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 512<<10)
		var req service.AdminHomeWorkInput
		if err := c.ShouldBindJSON(&req); err != nil {
			fail(c, http.StatusBadRequest, errors.New("精选作品配置格式错误"))
			return
		}
		item, err := svc.AdminUpdateHomeWork(user, strings.TrimSpace(c.Param("id")), req)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, item)
	})

	admin.PATCH("/:id/enabled", func(c *gin.Context) {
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
		item, err := svc.AdminSetHomeWorkEnabled(user, strings.TrimSpace(c.Param("id")), req.Enabled)
		if err != nil {
			failService(c, err)
			return
		}
		ok(c, item)
	})

	admin.DELETE("/:id", func(c *gin.Context) {
		user, err := currentUser(c, svc)
		if err != nil {
			failService(c, err)
			return
		}
		id := strings.TrimSpace(c.Param("id"))
		if err := svc.AdminDeleteHomeWork(user, id); err != nil {
			failService(c, err)
			return
		}
		ok(c, gin.H{"id": id, "deleted": true})
	})
}
