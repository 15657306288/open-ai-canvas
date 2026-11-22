package app

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestVideoReplicationProbeInterruptedMapsToRetryable503(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), -time.Second)
	defer cancel()
	err := videoReplicationProbeFailure(ctx, errors.New("signal: killed"))
	if !errors.Is(err, errVideoReplicationProbeInterrupted) {
		t.Fatalf("expected interrupted error, got %v", err)
	}
	appErr, ok := videoReplicationProbeUserError(err).(*AppError)
	if !ok || appErr.Status != 503 || !appErr.Retryable {
		t.Fatalf("expected retryable 503, got %#v", videoReplicationProbeUserError(err))
	}
}

func TestVideoReplicationProbeBrokenFileMapsTo400(t *testing.T) {
	if _, err := exec.LookPath("ffprobe"); err != nil {
		t.Skip("ffprobe not installed")
	}
	path := filepath.Join(t.TempDir(), "broken.mp4")
	if err := os.WriteFile(path, []byte("not a video at all"), 0o644); err != nil {
		t.Fatal(err)
	}
	_, err := probeVideoReplicationFile(context.Background(), path)
	if err == nil {
		t.Fatal("expected probe failure")
	}
	if errors.Is(err, errVideoReplicationProbeInterrupted) {
		t.Fatalf("broken file should not be treated as interrupted: %v", err)
	}
	appErr, ok := videoReplicationProbeUserError(err).(*AppError)
	if !ok || appErr.Status != 400 {
		t.Fatalf("expected 400 for broken file, got %#v", videoReplicationProbeUserError(err))
	}
}

func TestVideoReplicationProbeUnavailableMapsTo503(t *testing.T) {
	appErr, ok := videoReplicationProbeUserError(errMediaProbeUnavailable).(*AppError)
	if !ok || appErr.Status != 503 || !appErr.Retryable {
		t.Fatalf("expected retryable 503, got %#v", videoReplicationProbeUserError(errMediaProbeUnavailable))
	}
}

func TestVideoReplicationFFmpegErrorNeverLeavesBlankReason(t *testing.T) {
	timeoutCtx, cancelTimeout := context.WithTimeout(context.Background(), -time.Second)
	defer cancelTimeout()
	if err := videoReplicationFFmpegError(timeoutCtx, "抽取关键帧", nil, errors.New("signal: killed")); !strings.Contains(err.Error(), "抽取关键帧失败：处理超时") {
		t.Fatalf("timeout error = %q", err.Error())
	}

	canceledCtx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := videoReplicationFFmpegError(canceledCtx, "抽取关键帧", []byte("   "), errors.New("signal: killed")); !strings.Contains(err.Error(), "抽取关键帧失败：处理已取消") {
		t.Fatalf("canceled error = %q", err.Error())
	}

	if err := videoReplicationFFmpegError(context.Background(), "抽取关键帧", nil, errors.New("signal: killed")); err.Error() != "抽取关键帧失败：signal: killed" {
		t.Fatalf("fallback error = %q", err.Error())
	}

	if err := videoReplicationFFmpegError(context.Background(), "抽取关键帧", []byte("Invalid data found\n"), errors.New("exit status 1")); err.Error() != "抽取关键帧失败：Invalid data found" {
		t.Fatalf("stderr error = %q", err.Error())
	}
}

func TestPrepareVideoReplicationAnalysisProxySkipsStandardVideo(t *testing.T) {
	for _, probe := range []videoReplicationProbe{
		{Width: 720, Height: 1280, FPS: 30},
		{Width: 1080, Height: 1920, FPS: 30},
	} {
		got, err := prepareVideoReplicationAnalysisProxy(context.Background(), "nonexistent-ffmpeg", "/tmp/input.mp4", probe, "/tmp/proxy.mp4")
		if err != nil {
			t.Fatalf("%dx%d@%.0f unexpected error: %v", probe.Width, probe.Height, probe.FPS, err)
		}
		if got != "/tmp/input.mp4" {
			t.Fatalf("%dx%d@%.0f proxy path = %q, want original path", probe.Width, probe.Height, probe.FPS, got)
		}
	}
}
