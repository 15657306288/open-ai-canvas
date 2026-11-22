package app

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"os"
	"path/filepath"
	"testing"

	"yingce/backend/internal/model"
)

func TestGenerateLocalImageThumbnailOpaquePNGProducesCompactJPEG(t *testing.T) {
	dir := t.TempDir()
	srcPath := filepath.Join(dir, "large-opaque.png")
	dstDir := filepath.Join(dir, thumbnailDirName)

	// 2048x1024 不透明彩色渐变 PNG（模拟 AI 生成大图）。
	img := image.NewRGBA(image.Rect(0, 0, 2048, 1024))
	for y := 0; y < 1024; y++ {
		for x := 0; x < 2048; x++ {
			img.SetRGBA(x, y, color.RGBA{R: uint8((x * 255) / 2048), G: uint8((y * 255) / 1024), B: uint8((x + y) % 256), A: 255})
		}
	}
	f, err := os.Create(srcPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, img); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()

	res, err := generateLocalImageThumbnail(srcPath, "image/png", dstDir, "resopaque001")
	if err != nil {
		t.Fatalf("generateLocalImageThumbnail() error = %v", err)
	}
	if res.Skip {
		t.Fatalf("expected thumbnail to be generated, got skip")
	}
	if res.OrigWidth != 2048 || res.OrigHeight != 1024 {
		t.Fatalf("orig = %dx%d, want 2048x1024", res.OrigWidth, res.OrigHeight)
	}
	if res.ThumbMimeType != "image/jpeg" || res.ThumbWidth != 1024 || res.ThumbHeight != 512 {
		t.Fatalf("thumb = %#v, want 1024x512 image/jpeg", res)
	}
	thumbPath := filepath.Join(dstDir, "resopaque001.jpg")
	stat, err := os.Stat(thumbPath)
	if err != nil {
		t.Fatalf("expected thumbnail file at %s: %v", thumbPath, err)
	}
	if stat.Size() != res.ThumbSize || res.ThumbSize <= 0 {
		t.Fatalf("thumb size mismatch: stat=%d result=%d", stat.Size(), res.ThumbSize)
	}
}

func TestGenerateLocalImageThumbnailTransparentPNGPreservesAlpha(t *testing.T) {
	dir := t.TempDir()
	srcPath := filepath.Join(dir, "cutout.png")
	dstDir := filepath.Join(dir, thumbnailDirName)

	// 1600x1200 含透明通道商品抠图。
	img := image.NewNRGBA(image.Rect(0, 0, 1600, 1200))
	for y := 200; y < 1000; y++ {
		for x := 200; x < 1400; x++ {
			img.SetNRGBA(x, y, color.NRGBA{R: 220, G: 80, B: 60, A: 255})
		}
	}
	f, err := os.Create(srcPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, img); err != nil {
		f.Close()
		t.Fatal(err)
	}
	f.Close()

	res, err := generateLocalImageThumbnail(srcPath, "image/png", dstDir, "restrans001")
	if err != nil {
		t.Fatalf("generateLocalImageThumbnail() error = %v", err)
	}
	if res.Skip || res.ThumbMimeType != "image/png" || res.ThumbWidth != 1024 || res.ThumbHeight != 768 {
		t.Fatalf("transparent thumb = %#v, want 1024x768 image/png", res)
	}
	thumbFile, err := os.Open(filepath.Join(dstDir, "restrans001.png"))
	if err != nil {
		t.Fatal(err)
	}
	defer thumbFile.Close()
	decoded, err := png.Decode(thumbFile)
	if err != nil {
		t.Fatal(err)
	}
	_, _, _, a := decoded.At(0, 0).RGBA()
	if a != 0 {
		t.Fatalf("corner alpha = %d, want 0 (transparent)", a)
	}
}

func TestGenerateLocalImageThumbnailSkipsSmallImageAndGIF(t *testing.T) {
	dir := t.TempDir()
	dstDir := filepath.Join(dir, thumbnailDirName)

	// 小图直接跳过并保留原始宽高。
	smallPath := filepath.Join(dir, "small.jpg")
	img := image.NewRGBA(image.Rect(0, 0, 400, 300))
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 80}); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(smallPath, buf.Bytes(), 0o640); err != nil {
		t.Fatal(err)
	}
	res, err := generateLocalImageThumbnail(smallPath, "image/jpeg", dstDir, "ressmall001")
	if err != nil {
		t.Fatal(err)
	}
	if !res.Skip || res.OrigWidth != 400 || res.OrigHeight != 300 {
		t.Fatalf("small image result = %#v, want skip with 400x300", res)
	}

	// GIF 直接跳过以保留动图。
	gifRes, err := generateLocalImageThumbnail(smallPath, "image/gif", dstDir, "resgif001")
	if err != nil || !gifRes.Skip {
		t.Fatalf("gif result = %#v err=%v, want skip", gifRes, err)
	}
}

func TestGenerateLocalImageThumbnailRespectsJPEGExifOrientation(t *testing.T) {
	dir := t.TempDir()
	dstDir := filepath.Join(dir, thumbnailDirName)

	// 构造 1600x800 横向 JPEG 并注入 EXIF Orientation=6（顺时针旋转 90° 后应为 800x1600 竖图）。
	img := image.NewRGBA(image.Rect(0, 0, 1600, 800))
	for y := 0; y < 800; y++ {
		for x := 0; x < 1600; x++ {
			img.SetRGBA(x, y, color.RGBA{R: uint8(x % 255), G: uint8(y % 255), B: 120, A: 255})
		}
	}
	var raw bytes.Buffer
	if err := jpeg.Encode(&raw, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatal(err)
	}
	jpegBytes := injectExifOrientation(raw.Bytes(), 6)
	srcPath := filepath.Join(dir, "rotated.jpg")
	if err := os.WriteFile(srcPath, jpegBytes, 0o640); err != nil {
		t.Fatal(err)
	}

	if got := readJPEGExifOrientation(srcPath); got != 6 {
		t.Fatalf("readJPEGExifOrientation = %d, want 6", got)
	}
	res, err := generateLocalImageThumbnail(srcPath, "image/jpeg", dstDir, "resrot001")
	if err != nil {
		t.Fatal(err)
	}
	if res.Skip || res.OrigWidth != 800 || res.OrigHeight != 1600 || res.ThumbWidth != 512 || res.ThumbHeight != 1024 {
		t.Fatalf("rotated thumb = %#v, want orig 800x1600 thumb 512x1024", res)
	}
}

func injectExifOrientation(jpegData []byte, orientation uint16) []byte {
	// 构造最小合法 APP1 EXIF 块（Little-Endian TIFF + 1 条 IFD0 Orientation 记录）。
	var tiff bytes.Buffer
	tiff.WriteString("II")
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(42))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(8))
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(1))
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(0x0112))
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(3))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(1))
	_ = binary.Write(&tiff, binary.LittleEndian, orientation)
	_ = binary.Write(&tiff, binary.LittleEndian, uint16(0))
	_ = binary.Write(&tiff, binary.LittleEndian, uint32(0))

	payload := append([]byte("Exif\x00\x00"), tiff.Bytes()...)
	var out bytes.Buffer
	out.Write(jpegData[:2])
	out.Write([]byte{0xFF, 0xE1})
	_ = binary.Write(&out, binary.BigEndian, uint16(len(payload)+2))
	out.Write(payload)
	out.Write(jpegData[2:])
	return out.Bytes()
}

func TestCloudResourceDeletionJobsIncludeDerivedThumbnail(t *testing.T) {
	res := &model.Resource{
		ID:                "rescloud001",
		UserID:            "user-1",
		Kind:              "image",
		Provider:          "tencent",
		Endpoint:          "https://cos.yingce.cc.cd",
		Bucket:            "yingce-canvas-1302187878",
		ObjectKey:         "open-ai-canvas/users/user-1/image/2026/11/22/hero.png",
		ThumbnailStatus:   model.ThumbnailStatusReady,
		ThumbnailMimeType: "image/jpeg",
	}
	jobs := resourceDeletionJobs("user-1", map[string]*model.Resource{"k1": res})
	if len(jobs) != 2 {
		t.Fatalf("deletion jobs = %d, want 2 (original + derived thumb)", len(jobs))
	}
	keys := map[string]bool{}
	for _, j := range jobs {
		keys[j.ObjectKey] = true
	}
	if !keys["open-ai-canvas/users/user-1/image/2026/11/22/hero.png"] || !keys["open-ai-canvas/users/user-1/image/2026/11/22/thumbs/hero.jpg"] {
		t.Fatalf("unexpected deletion job keys: %#v", keys)
	}
}
