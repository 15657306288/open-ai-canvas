package repository

import (
	"strings"

	"yingce/backend/internal/model"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func (r *Repository) ListAIVideoTemplates(includeDisabled bool) ([]model.AIVideoTemplate, error) {
	var items []model.AIVideoTemplate
	query := r.db.Model(&model.AIVideoTemplate{})
	if !includeDisabled {
		query = query.Where("enabled = ?", true)
	}
	err := query.Order("sort_order asc, plays desc, published_at desc, slug asc").Find(&items).Error
	if err != nil {
		return nil, err
	}
	return items, nil
}

func (r *Repository) AIVideoTemplateBySlug(slug string) (*model.AIVideoTemplate, error) {
	slug = strings.TrimSpace(slug)
	if slug == "" {
		return nil, gorm.ErrRecordNotFound
	}
	var item model.AIVideoTemplate
	if err := r.db.First(&item, "slug = ?", slug).Error; err != nil {
		return nil, err
	}
	return &item, nil
}

func (r *Repository) SaveAIVideoTemplate(item *model.AIVideoTemplate) error {
	return r.db.Save(item).Error
}

func (r *Repository) DeleteAIVideoTemplateBySlug(slug string) error {
	slug = strings.TrimSpace(slug)
	if slug == "" {
		return gorm.ErrRecordNotFound
	}
	result := r.db.Where("slug = ?", slug).Delete(&model.AIVideoTemplate{})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

func (r *Repository) IncrementAIVideoTemplatePlays(slug string) error {
	slug = strings.TrimSpace(slug)
	if slug == "" {
		return nil
	}
	return r.db.Model(&model.AIVideoTemplate{}).
		Where("slug = ?", slug).
		UpdateColumn("plays", gorm.Expr("plays + 1")).Error
}

// SeedAIVideoTemplateIfMissing 按 slug 幂等写入内置模板，绝不覆盖管理员已修改的记录。
func (r *Repository) SeedAIVideoTemplateIfMissing(item *model.AIVideoTemplate) (bool, error) {
	result := r.db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "slug"}},
		DoNothing: true,
	}).Create(item)
	if result.Error != nil {
		return false, result.Error
	}
	return result.RowsAffected > 0, nil
}
