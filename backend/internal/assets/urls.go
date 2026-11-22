package assets

import (
	"path"
	"strings"
)

func FileURL(id string) string {
	return "/api/resources/" + id + "/file"
}

func IsFileURL(value string) bool {
	return IDFromFileURL(value) != ""
}

func IDFromFileURL(value string) string {
	const prefix = "/api/resources/"
	value = strings.TrimSpace(value)
	index := strings.Index(value, prefix)
	if index < 0 {
		return ""
	}
	remainder := value[index+len(prefix):]
	if remainder == "" {
		return ""
	}
	if end := strings.IndexAny(remainder, "/?#"); end >= 0 {
		remainder = remainder[:end]
	}
	return remainder
}

func ResourceID(value string) string {
	value = strings.TrimSpace(value)
	if strings.HasPrefix(value, "resource:") {
		return ValidID(strings.TrimPrefix(value, "resource:"))
	}
	return ValidID(IDFromFileURL(value))
}

func ValidID(value string) string {
	value = strings.TrimSpace(value)
	if value == "" || len(value) > 80 {
		return ""
	}
	for _, char := range value {
		if (char < 'a' || char > 'z') && (char < 'A' || char > 'Z') && (char < '0' || char > '9') && char != '-' && char != '_' {
			return ""
		}
	}
	return value
}

func ThumbnailFileExtension(mimeType string) string {
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "image/png":
		return ".png"
	case "image/jpeg", "image/jpg":
		return ".jpg"
	default:
		return ""
	}
}

// ThumbnailObjectKey 由原图对象键和缩略图 MIME 派生固定的云端缩略图对象键，
// 例如 open-ai-canvas/users/u1/image/2026/11/22/abc.png -> open-ai-canvas/users/u1/image/2026/11/22/thumbs/abc.jpg。
func ThumbnailObjectKey(objectKey string, thumbnailMimeType string) string {
	ext := ThumbnailFileExtension(thumbnailMimeType)
	cleaned := strings.TrimLeft(strings.TrimSpace(objectKey), "/")
	if cleaned == "" || ext == "" {
		return ""
	}
	dir := path.Dir(cleaned)
	base := path.Base(cleaned)
	if base == "" || base == "." || base == "/" {
		return ""
	}
	stem := strings.TrimSuffix(base, path.Ext(base))
	if stem == "" {
		stem = base
	}
	if dir == "." || dir == "/" || dir == "" {
		return path.Join("thumbs", stem+ext)
	}
	return path.Join(dir, "thumbs", stem+ext)
}
