package repository

import (
	"strings"
	"time"

	"yingce/backend/internal/model"

	"gorm.io/gorm"
)

type AdminCanvasCandidateRow struct {
	ID               string
	UserID           string
	Title            string
	PayloadJSON      string
	UpdatedAt        time.Time
	OwnerUsername    string
	OwnerDisplayName string
}

func (r *Repository) ListHomeFeaturedWorks(includeDisabled bool) ([]model.HomeFeaturedWork, error) {
	var items []model.HomeFeaturedWork
	query := r.db.Model(&model.HomeFeaturedWork{})
	if !includeDisabled {
		query = query.Where("enabled = ?", true)
	}
	if err := query.Order("sort_order asc, created_at desc").Find(&items).Error; err != nil {
		return nil, err
	}
	return items, nil
}

func (r *Repository) HomeFeaturedWorkByID(id string) (*model.HomeFeaturedWork, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, gorm.ErrRecordNotFound
	}
	var item model.HomeFeaturedWork
	if err := r.db.First(&item, "id = ?", id).Error; err != nil {
		return nil, err
	}
	return &item, nil
}

func (r *Repository) SaveHomeFeaturedWork(item *model.HomeFeaturedWork) error {
	return r.db.Save(item).Error
}

func (r *Repository) DeleteHomeFeaturedWork(id string) error {
	id = strings.TrimSpace(id)
	if id == "" {
		return gorm.ErrRecordNotFound
	}
	result := r.db.Where("id = ?", id).Delete(&model.HomeFeaturedWork{})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

func (r *Repository) IncrementHomeFeaturedWorkClones(id string) error {
	id = strings.TrimSpace(id)
	if id == "" {
		return nil
	}
	return r.db.Model(&model.HomeFeaturedWork{}).
		Where("id = ?", id).
		UpdateColumn("clone_count", gorm.Expr("clone_count + 1")).Error
}

func (r *Repository) CanvasProjectByID(id string) (*model.CanvasProject, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, gorm.ErrRecordNotFound
	}
	var project model.CanvasProject
	if err := r.db.First(&project, "id = ?", id).Error; err != nil {
		return nil, err
	}
	return &project, nil
}

func (r *Repository) SearchCanvasProjectsForAdmin(query string, limit int) ([]AdminCanvasCandidateRow, error) {
	if limit <= 0 {
		limit = 30
	}
	if limit > 100 {
		limit = 100
	}
	dbQuery := r.db.Table("canvas_projects").
		Select("canvas_projects.id, canvas_projects.user_id, canvas_projects.title, canvas_projects.payload_json, canvas_projects.updated_at, COALESCE(users.username, '') AS owner_username, COALESCE(users.display_name, '') AS owner_display_name").
		Joins("LEFT JOIN users ON users.id = canvas_projects.user_id").
		Where("canvas_projects.user_id NOT LIKE ?", "team:%")
	needle := strings.ToLower(strings.TrimSpace(query))
	if needle != "" {
		pattern := "%" + needle + "%"
		dbQuery = dbQuery.Where(
			"LOWER(canvas_projects.title) LIKE ? OR LOWER(canvas_projects.id) LIKE ? OR LOWER(COALESCE(users.username, '')) LIKE ? OR LOWER(COALESCE(users.display_name, '')) LIKE ?",
			pattern, pattern, pattern, pattern,
		)
	}
	var rows []AdminCanvasCandidateRow
	if err := dbQuery.Order("canvas_projects.updated_at desc").Limit(limit).Scan(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}
