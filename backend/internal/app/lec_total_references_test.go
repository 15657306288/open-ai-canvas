package app

import (
	"strings"
	"testing"
)

func TestLecJWCombinedReferenceLimit(t *testing.T) {
	profile := &VideoCapabilityConfig{References: VideoReferenceConfig{MaxImages: 30, MaxVideos: 10, MaxAudios: 10}, Duration: VideoDurationConfig{Selection: "enum", Values: []int{5}}, Operations: []string{"reference_to_video"}, DefaultOperation: "reference_to_video"}
	for _, tc := range []struct {
		model                  string
		images, videos, audios int
		blocked                bool
	}{
		{"lec-jw-seedance-2-0-fast", 9, 0, 1, true},
		{"lec-jw-seedance-2-0-fast", 8, 1, 1, true},
		{"lec-jw-seedance-2-0-fast", 8, 0, 1, false},
		{"lec-jw-seedance-2-0-fast", 9, 0, 0, false},
		{"lec-mm-seedance-2-5-full", 9, 0, 1, false},
	} {
		input := canvasGenerationInput{Mode: "video", Prompt: "商品展示", Metadata: map[string]any{"videoOperation": "reference_to_video"}, Config: providerConfig{InterfaceType: "lec-video", Model: tc.model, VideoSeconds: "5"}, ReferenceImages: make([]providerMedia, tc.images), ReferenceVideos: make([]providerMedia, tc.videos), ReferenceAudios: make([]providerMedia, tc.audios)}
		err := validateVideoTask(profile, input)
		if tc.blocked && (err == nil || !strings.Contains(err.Error(), "合计最多 9 个")) {
			t.Fatalf("accepted excessive references: %+v %v", tc, err)
		}
		if !tc.blocked && err != nil {
			t.Fatalf("valid or unrelated model blocked: %+v %v", tc, err)
		}
	}
}
