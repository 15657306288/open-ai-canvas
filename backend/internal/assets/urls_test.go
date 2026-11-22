package assets

import "testing"

func TestIDFromFileURL(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"/api/resources/abc_123/file", "abc_123"},
		{"https://host.example/api/resources/abc_123/file?variant=original", "abc_123"},
		{"/api/projects/abc_123", ""},
		{"", ""},
	}
	for _, item := range cases {
		if got := IDFromFileURL(item.in); got != item.want {
			t.Fatalf("IDFromFileURL(%q) = %q, want %q", item.in, got, item.want)
		}
	}
}

func TestResourceID(t *testing.T) {
	if got := ResourceID("resource:abc_123"); got != "abc_123" {
		t.Fatalf("ResourceID(resource:) = %q", got)
	}
	if got := ResourceID("/api/resources/abc_123/file"); got != "abc_123" {
		t.Fatalf("ResourceID(file url) = %q", got)
	}
	if got := ResourceID("resource:../secret"); got != "" {
		t.Fatalf("ResourceID accepted traversal: %q", got)
	}
}

func TestThumbnailObjectKey(t *testing.T) {
	cases := []struct {
		key  string
		mime string
		want string
	}{
		{"open-ai-canvas/users/u1/image/2026/11/22/abc.png", "image/jpeg", "open-ai-canvas/users/u1/image/2026/11/22/thumbs/abc.jpg"},
		{"users/u1/image/cutout.png", "image/png", "users/u1/image/thumbs/cutout.png"},
		{"plain.webp", "image/jpeg", "thumbs/plain.jpg"},
		{"users/u1/image/a.png", "image/gif", ""},
		{"", "image/jpeg", ""},
	}
	for _, tc := range cases {
		if got := ThumbnailObjectKey(tc.key, tc.mime); got != tc.want {
			t.Fatalf("ThumbnailObjectKey(%q, %q) = %q, want %q", tc.key, tc.mime, got, tc.want)
		}
	}
}
