package model

import "time"

// HomeFeaturedWork 存储首页 TV Show 精选画布作品的展示信息与源画布关联。
type HomeFeaturedWork struct {
	ID              string    `json:"id" gorm:"primaryKey;size:64"`
	CanvasProjectID string    `json:"canvasProjectId" gorm:"size:80;index"`
	SourceUserID    string    `json:"sourceUserId" gorm:"size:36;index"`
	Title           string    `json:"title" gorm:"size:200;not null"`
	Description     string    `json:"description" gorm:"size:400;not null;default:''"`
	Category        string    `json:"category" gorm:"size:64;not null;default:'精选画布';index"`
	CoverURL        string    `json:"coverUrl" gorm:"size:1000;not null;default:''"`
	VideoURL        string    `json:"videoUrl" gorm:"size:1000;not null;default:''"`
	AuthorName      string    `json:"authorName" gorm:"size:120;not null;default:''"`
	AuthorAvatar    string    `json:"authorAvatar" gorm:"size:500;not null;default:''"`
	SortOrder       int       `json:"sortOrder" gorm:"not null;default:100;index"`
	Enabled         bool      `json:"enabled" gorm:"not null;default:true;index"`
	CloneCount      int64     `json:"cloneCount" gorm:"not null;default:0"`
	CreatedBy       string    `json:"createdBy" gorm:"size:36;not null;default:''"`
	CreatedAt       time.Time `json:"createdAt"`
	UpdatedAt       time.Time `json:"updatedAt"`
}

func (HomeFeaturedWork) TableName() string { return "home_featured_works" }
