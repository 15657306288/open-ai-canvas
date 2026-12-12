package app

import (
	"strings"
	"testing"

	"yingce/backend/internal/model"
)

// 用户 2026-11-10：换人物就只换人物，不能把原片背景、衣服也换掉；换脸只换脸。
func TestVideoReplicationPersonSwapKeepsBackgroundAndOutfit(t *testing.T) {
	params := VideoReplicationParameters{PromptMaxChars: 8000, MaxReferenceVideos: 1, ReferenceMode: "reference"}
	model1 := []map[string]string{{"category": model.VideoReplicationAssetModelImage}}
	prompt := videoReplicationEditPrompt("model", params, VideoReplicationShot{}, VideoReplicationStoryboard{}, "", model1)
	keep := prompt[strings.Index(prompt, "保持不变："):]
	keep = keep[:strings.Index(keep, "\n")]
	for _, want := range []string{"场景", "背景", "人物身上的服装与配饰", "光线"} {
		if !strings.Contains(keep, want) {
			t.Fatalf("model swap keep list misses %q: %s", want, keep)
		}
	}
	for _, want := range []string{"服装沿用 @视频1 原人物的", "不采用图中的表情、姿势、头部角度、光线、背景、服装和道具", "场景背景仍是 @视频1 的"} {
		if !strings.Contains(prompt, want) {
			t.Fatalf("model swap prompt misses %q:\n%s", want, prompt)
		}
	}

	face := []map[string]string{{"category": model.VideoReplicationAssetFaceImage}}
	prompt = videoReplicationEditPrompt("face", params, VideoReplicationShot{}, VideoReplicationStoryboard{}, "", face)
	if !strings.Contains(prompt, "只换脸：") || !strings.Contains(prompt, "发型、身材和配饰沿用 @视频1 原人物") || strings.Contains(prompt, "五官、脸型、发型") {
		t.Fatalf("face swap should keep hair and body:\n%s", prompt)
	}
	if !strings.Contains(prompt, "人物发型") {
		t.Fatalf("face swap keep list misses hair:\n%s", prompt)
	}

	// 同时换人和服装时，服装按服饰图换，不再锁原片服装。
	both := []map[string]string{{"category": model.VideoReplicationAssetModelImage}, {"category": model.VideoReplicationAssetApparelImage}}
	prompt = videoReplicationEditPrompt("model,apparel", params, VideoReplicationShot{}, VideoReplicationStoryboard{}, "", both)
	if strings.Contains(prompt, "人物身上的服装与配饰") || !strings.Contains(prompt, "服装按服饰参考图换") {
		t.Fatalf("model+apparel swap should change outfit:\n%s", prompt)
	}

	// 非原片编辑模式（参考图模型）同样只换目标、背景按原视频。
	shot := videoReplicationShotPrompt("model", VideoReplicationParameters{}, VideoReplicationShot{Prompt: "女生在厨房介绍锅"}, "", model1)
	if !strings.Contains(shot, "不取图中的背景、场景、服装和道具") {
		t.Fatalf("shot prompt should not take background from model photo:\n%s", shot)
	}
	shot = videoReplicationShotPrompt("product", VideoReplicationParameters{}, VideoReplicationShot{Prompt: "女生在厨房介绍锅"}, "", []map[string]string{{"category": model.VideoReplicationAssetProductImage}})
	if !strings.Contains(shot, "不用商品图里的布景") {
		t.Fatalf("shot prompt should not take product photo scenery:\n%s", shot)
	}
}

// 语速按本段字数 / 时长：太快的要吐字清楚不抢拍，太慢的不一字一顿，正常的照原片聊天语速。
func TestVideoReplicationPaceRule(t *testing.T) {
	if got := videoReplicationPaceRule("", 5); got != "" {
		t.Fatalf("no lines should give no pace rule: %q", got)
	}
	if got := videoReplicationPaceRule("这个颜色真的超级显白，涂上去整个人都亮了", 4); !strings.Contains(got, "约每秒 5 个字") {
		t.Fatalf("normal pace: %q", got)
	}
	if got := videoReplicationPaceRule(strings.Repeat("快快快快快", 8), 5); !strings.Contains(got, "轻快利落") {
		t.Fatalf("fast pace: %q", got)
	}
	if got := videoReplicationPaceRule("好看", 6); !strings.Contains(got, "不一字一顿") {
		t.Fatalf("slow pace: %q", got)
	}
	sound := videoReplicationSound{Edit: true, SpeechSegment: true, Pace: videoReplicationPaceRule("这个颜色真的超级显白", 3)}
	prompt := videoReplicationWithVoicePrompt("画面", "这个颜色真的超级显白", 0, nil, sound, videoReplicationPromptBudgetFor(VideoReplicationParameters{}))
	if !strings.Contains(prompt, "语速：") {
		t.Fatalf("voice prompt misses pace:\n%s", prompt)
	}
}

// 爆款策划每段保留情境表演要求，并在提交前校验完整提示词上限。
func TestViralRealismInstructions(t *testing.T) {
	talk := viralRealismInstructions(&ViralScriptInputs{}, true)
	for _, want := range []string{"## 真人表演", "情绪随情境变化", "不统一微笑或兴奋", "不僵硬", "语速和日常聊天一样自然", "不像机器人念稿"} {
		if !strings.Contains(talk, want) {
			t.Fatalf("realism misses %q: %s", want, talk)
		}
	}
	if quiet := viralRealismInstructions(&ViralScriptInputs{DisplayOnly: true}, true); strings.Contains(quiet, "口播") {
		t.Fatalf("display-only should not mention speech: %s", quiet)
	}
	params := VideoReplicationParameters{}
	short := "女生拿起口红" + talk
	if !viralPromptFits(short, false, 2, params, &VideoCapabilityConfig{References: VideoReferenceConfig{PromptMaxChars: 2000}}, "") {
		t.Fatal("short prompt should fit")
	}
	if viralPromptFits(short, false, 2, params, &VideoCapabilityConfig{References: VideoReferenceConfig{PromptMaxChars: 50}}, "") {
		t.Fatal("prompt over admin limit should not fit")
	}
	if viralPromptFits(strings.Repeat("画", 1700)+talk, false, 2, params, nil, "nezhagate-seedance-25-30s") {
		t.Fatal("prompt over 5000 bytes should not fit nezhagate")
	}
}
