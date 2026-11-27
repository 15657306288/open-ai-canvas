package model

import "time"

// AIVideoTemplate 存储 AI 视频模板的元数据、参考片段、上传槽位、提示词与多语言文案。
type AIVideoTemplate struct {
	ID                     string    `json:"id" gorm:"primaryKey;size:64"`
	Slug                   string    `json:"slug" gorm:"size:120;not null;uniqueIndex"`
	Title                  string    `json:"title" gorm:"size:200;not null"`
	Headline               string    `json:"headline" gorm:"size:300;not null;default:''"`
	CategoriesJSON         string    `json:"-" gorm:"type:text;not null;default:'[]'"`
	HeatStage              string    `json:"heatStage" gorm:"size:24;not null;default:'rising'"` // rising | peak | new | cooling | past
	Plays                  int64     `json:"plays" gorm:"not null;default:0"`
	Likes                  int64     `json:"likes" gorm:"not null;default:0"`
	NewToday               bool      `json:"newToday" gorm:"not null;default:false"`
	AspectRatio            string    `json:"aspectRatio" gorm:"size:16;not null;default:'9:16'"`
	CoverURL               string    `json:"coverUrl" gorm:"size:600;not null;default:''"`
	PreviewURL             string    `json:"previewUrl" gorm:"size:600;not null;default:''"`
	ReplacementDefault     string    `json:"replacementDefault" gorm:"size:40;not null;default:'product'"`
	ReplacementChoicesJSON string    `json:"-" gorm:"type:text;not null;default:'[]'"`
	ClipsJSON              string    `json:"-" gorm:"type:text;not null;default:'[]'"`
	SlotsJSON              string    `json:"-" gorm:"type:text;not null;default:'[]'"`
	OptionsJSON            string    `json:"-" gorm:"type:text;not null;default:'[]'"`
	PromptJSON             string    `json:"-" gorm:"type:text;not null;default:'{}'"`
	ContentJSON            string    `json:"-" gorm:"type:text;not null;default:'{}'"`
	Attribution            string    `json:"attribution" gorm:"size:300;not null;default:''"`
	AttributionURL         string    `json:"attributionUrl" gorm:"size:500;not null;default:''"`
	DefaultModel           string    `json:"defaultModel" gorm:"size:120;not null;default:''"`
	Enabled                bool      `json:"enabled" gorm:"not null;default:true;index"`
	SortOrder              int       `json:"sortOrder" gorm:"not null;default:100;index"`
	IsBuiltin              bool      `json:"isBuiltin" gorm:"not null;default:false"`
	PublishedAt            time.Time `json:"publishedAt" gorm:"index"`
	CreatedAt              time.Time `json:"createdAt"`
	UpdatedAt              time.Time `json:"updatedAt"`
}

func (AIVideoTemplate) TableName() string { return "ai_video_templates" }
