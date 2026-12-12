package production

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
	"unicode"
)

// The catalog is exported from the actual frontend presets used in this release.
func TestSelectedStyleCatalogReachesEveryProductionStage(t *testing.T) {
	path := os.Getenv("DRAMA_STYLE_TEST_CATALOG")
	if path == "" {
		t.Skip("set DRAMA_STYLE_TEST_CATALOG to the frontend catalog export")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var styles []struct{ ID, Name, Prompt string }
	if err := json.Unmarshal(data, &styles); err != nil {
		t.Fatal(err)
	}
	if len(styles) != 208 {
		t.Fatalf("need 208 real presets, got %d", len(styles))
	}
	const source = "小林穿着蓝色棉布工作服，在村中修理铺为邻居修好一台收音机。"
	semanticText := func(text string) string {
		return strings.Map(func(r rune) rune {
			if unicode.IsPunct(r) || unicode.IsSpace(r) {
				return -1
			}
			return r
		}, text)
	}
	chapters := []Chapter{{Text: source}}
	seen := make(map[string]bool, len(styles))
	for _, style := range styles {
		if style.ID == "" || style.Name == "" || style.Prompt == "" || seen[style.ID] {
			t.Fatalf("invalid or duplicate preset: %q", style.ID)
		}
		seen[style.ID] = true
		t.Run(style.ID, func(t *testing.T) {
			settings := (Settings{StyleName: style.Name, StylePrompt: style.Prompt}).Normalized()
			if settings.StylePrompt != style.Prompt {
				t.Fatal("style truncated during normalization")
			}
			for stage, prompt := range map[string]string{
				"plan":        PlanPrompt("修理铺", settings, "小林是修理师", chapters, 1, "", nil),
				"bible":       BiblePrompt("修理铺", settings, chapters, 2000, nil),
				"late-assets": LateAssetPrompt("修理铺", settings, []LateAsset{{Kind: "scene", Name: "修理铺"}}, chapters, "", nil),
				"script":      ScriptPrompt(ScriptContext{Settings: settings, SourceChapters: chapters}),
				"image":       CastImagePrompt(AssetSettings{}, "scene", "修理铺", source, style.Prompt, ""),
				"video":       SegmentVideoPrompt(SegmentPromptInput{Style: style.Prompt, Shots: []SegmentShot{{Action: source, DurationMs: 3000}}}),
			} {
				// Image prompts normalize punctuation, so compare the complete semantic text.
				if !strings.Contains(semanticText(prompt), semanticText(style.Prompt)) {
					t.Errorf("%s lost selected style", stage)
				}
				if !strings.Contains(prompt, source) {
					t.Errorf("%s lost original story facts", stage)
				}
			}
		})
	}
}

func TestPlanPromptStyleFallback(t *testing.T) {
	prompt := PlanPrompt("修理铺", Settings{}, "", nil, 1, "", nil)
	if !strings.Contains(prompt, "视觉风格：写实电影感\n") {
		t.Fatal("empty style must keep the established realistic default")
	}
}
