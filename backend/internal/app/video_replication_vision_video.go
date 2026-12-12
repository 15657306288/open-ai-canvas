package app

import (
	"context"
	"encoding/base64"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"time"

	"yingce/backend/internal/protocol"
)

// Keep the complete timeline and existing audio within a single inline request.
// The original resource remains unchanged; only this analysis copy is compressed.
const videoReplicationVisionTotalBytes int64 = 12 << 20

func validateVideoReplicationVisionProtocol(cfg ecommerceProviderConfig, registries ...*protocol.Registry) error {
	if cfg.TextProvider == nil {
		return fmt.Errorf("当前模型无法分析完整参考视频，请在后台选择支持视频输入的 Gemini 多模态模型或 Qwen3.8-Omni-Flash")
	}
	p := cfg.TextProvider
	declared := p.CapabilityConfig != nil && p.CapabilityConfig.Text != nil && p.CapabilityConfig.Text.References.MaxVideos > 0
	native := p.InterfaceType == "gemini-generate-content" || p.InterfaceType == "gemini-multimodal-text" || p.InterfaceType == "vertex-gemini"
	if !native && !declared && !videoReplicationUsesInlineMedia(cfg) && !qwenOmniChatVideo(*p) {
		return fmt.Errorf("当前模型未声明视频理解能力，请在后台选择支持完整视频输入的模型")
	}
	if len(registries) > 0 {
		adapter, ok := registries[0].Resolve(p.InterfaceType)
		if !ok || !adapter.Metadata().Enabled {
			return fmt.Errorf("视频理解协议 %s 未安装或未启用，请在后台配置可用插件", p.InterfaceType)
		}
	}
	return nil
}

func videoReplicationVisionFileBudget(cfg ecommerceProviderConfig, count int) int64 {
	budget := videoReplicationVisionTotalBytes / int64(max(1, count))
	if cfg.TextProvider != nil && qwenOmniChatVideo(*cfg.TextProvider) {
		// The encoded Qwen Omni file must stay below 10 MB after Base64 expansion.
		budget = min(budget, 7_400_000)
	}
	return budget
}

func prepareVideoReplicationVisionVideo(ctx context.Context, ffmpegBin, source string, probe videoReplicationProbe, budget int64) (string, error) {
	if budget <= 0 || probe.DurationMs <= 0 {
		return "", fmt.Errorf("视频理解的时长或大小预算无效")
	}
	dir, err := os.MkdirTemp("", "yingce-video-vision-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(dir)
	path := filepath.Join(dir, "full-video.mp4")
	// Reserve room for audio, MP4 overhead and bitrate variability. Never trim
	// or drop the audio to force a clip under the request limit.
	bits := budget * 8 * 1000 / probe.DurationMs
	videoBits := bits*8/10 - 64000
	if videoBits < 96000 {
		return "", fmt.Errorf("完整视频超过当前内联请求容量，请减少参考视频数量")
	}
	ctx, cancel := context.WithTimeout(ctx, 4*time.Minute)
	defer cancel()
	args := []string{"-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", source,
		"-map", "0:v:0", "-map", "0:a:0?", "-vf", "scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2", "-r", "15",
		"-c:v", "libx264", "-preset", "veryfast", "-b:v", strconv.FormatInt(videoBits, 10), "-maxrate", strconv.FormatInt(videoBits, 10), "-bufsize", strconv.FormatInt(videoBits*2, 10),
		"-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", path}
	if output, err := exec.CommandContext(ctx, ffmpegBin, args...).CombinedOutput(); err != nil {
		return "", fmt.Errorf("完整视频预处理失败：%s", clipText(string(output), 300))
	}
	normalized, err := probeVideoReplicationFile(ctx, path)
	if err != nil {
		return "", err
	}
	if normalized.DurationMs < probe.DurationMs-150 || normalized.DurationMs > probe.DurationMs+150 || normalized.HasAudio != probe.HasAudio {
		return "", fmt.Errorf("完整视频预处理校验失败：时长或音轨不一致")
	}
	info, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	if info.Size() > budget {
		return "", fmt.Errorf("完整视频超过当前内联请求容量，请减少参考视频数量")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return "data:video/mp4;base64," + base64.StdEncoding.EncodeToString(data), nil
}
