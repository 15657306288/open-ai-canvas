// 本地与云端（COS/OSS/S3 等）图片画布缩略图生成、启动回填与分发读取。
//
// 画布展示节点默认请求 variant=thumbnail；不透明大图压为 1024px JPEG，含透明通道的 PNG/WebP
// 保留 Alpha 通道压为 1024px PNG；已足够小的原图或动图标记 none，直接走原件。
// 云端缩略图对象键固定由 assets.ThumbnailObjectKey(ObjectKey, ThumbnailMimeType) 派生，不单独持久化。

package app

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
	"yingce/backend/internal/assets"
	"yingce/backend/internal/model"
)

const (
	thumbnailDirName            = "thumbnails"
	thumbnailMaxEdge            = 1024
	thumbnailJPEGQuality        = 82
	thumbnailSkipSizeBytes      = 180 * 1024
	thumbnailMaxDecodePixels    = 100_000_000
	thumbnailCloudMaxDownloadMB = 64
	thumbnailCloudOpTimeout     = 2 * time.Minute
	thumbnailQueueCapacity      = 512
	thumbnailWorkerCount        = 2
	thumbnailBackfillDelay      = 5 * time.Second
	thumbnailBackfillPause      = 30 * time.Millisecond
	thumbnailBackfillBatchLen   = 20
)

type generatedImageThumbnail struct {
	Skip          bool
	OrigWidth     int
	OrigHeight    int
	ThumbWidth    int
	ThumbHeight   int
	ThumbSize     int64
	ThumbMimeType string
	Bytes         []byte
}

func thumbnailLocalPath(dataDir, resourceID, mimeType string) (string, error) {
	validID := assets.ValidID(resourceID)
	if validID == "" {
		return "", errors.New("资源 ID 无效")
	}
	ext := assets.ThumbnailFileExtension(mimeType)
	if ext == "" {
		return "", fmt.Errorf("不支持的缩略图类型 %q", mimeType)
	}
	return filepath.Join(dataDir, thumbnailDirName, validID+ext), nil
}

func (s *Service) imageThumbnailQueue() chan string {
	s.thumbnailQueueOnce.Do(func() {
		s.thumbnailQueue = make(chan string, thumbnailQueueCapacity)
	})
	return s.thumbnailQueue
}

func (s *Service) startImageThumbnailWorkers() {
	queue := s.imageThumbnailQueue()
	for worker := 0; worker < thumbnailWorkerCount; worker++ {
		s.runWorkerLoop(func(ctx context.Context) {
			for {
				select {
				case <-ctx.Done():
					return
				case resourceID := <-queue:
					s.thumbnailQueued.Delete(resourceID)
					s.processImageThumbnailByID(resourceID)
				}
			}
		})
	}
	s.runWorkerLoop(func(ctx context.Context) {
		timer := time.NewTimer(thumbnailBackfillDelay)
		defer timer.Stop()
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		s.BackfillImageThumbnails(ctx)
	})
}

// maybeStartImageThumbnail 将本地或云端待处理的图片加入有界缩略图队列；队列满或已排队时直接跳过，不阻塞主链路。
func (s *Service) maybeStartImageThumbnail(resource *model.Resource) {
	if s == nil || s.repo == nil || resource == nil {
		return
	}
	if resource.Kind != "image" || resource.Status != model.ResourceStatusReady {
		return
	}
	if resource.Provider == "local" && s.dataDir == "" {
		return
	}
	if resource.ThumbnailStatus != "" {
		return
	}
	id := assets.ValidID(resource.ID)
	if id == "" {
		return
	}
	if _, already := s.thumbnailQueued.LoadOrStore(id, struct{}{}); already {
		return
	}
	select {
	case s.imageThumbnailQueue() <- id:
	default:
		s.thumbnailQueued.Delete(id)
	}
}

func (s *Service) processImageThumbnailByID(resourceID string) {
	if s == nil || s.repo == nil || resourceID == "" {
		return
	}
	claimed, err := s.repo.ClaimImageThumbnail(resourceID)
	if err != nil || !claimed {
		return
	}
	resource, err := s.repo.Resource(resourceID)
	if err != nil || resource == nil {
		return
	}
	s.generateAndPersistImageThumbnail(resource)
}

func (s *Service) generateAndPersistImageThumbnail(resource *model.Resource) string {
	status := model.ThumbnailStatusFailed
	defer func() {
		if r := recover(); r != nil {
			slog.Error("image thumbnail panic", "resourceId", resource.ID, "panic", r)
			_, _ = s.repo.UpdateResourceThumbnail(resource.UserID, resource.ID, map[string]any{
				"thumbnail_status": model.ThumbnailStatusFailed,
			})
		}
	}()

	var (
		result *generatedImageThumbnail
		err    error
	)
	if resource.Provider == "local" {
		srcPath := filepath.Join(s.dataDir, "resources", filepath.FromSlash(resource.ObjectKey))
		dstDir := filepath.Join(s.dataDir, thumbnailDirName)
		result, err = generateLocalImageThumbnail(srcPath, resource.MimeType, dstDir, resource.ID)
	} else {
		result, err = s.generateCloudImageThumbnail(resource)
	}

	updates := map[string]any{}
	if err != nil {
		slog.Warn("image thumbnail generation failed", "resourceId", resource.ID, "provider", resource.Provider, "mimeType", resource.MimeType, "error", err)
		updates["thumbnail_status"] = model.ThumbnailStatusFailed
		_, _ = s.repo.UpdateResourceThumbnail(resource.UserID, resource.ID, updates)
		return model.ThumbnailStatusFailed
	}
	if result.OrigWidth > 0 && result.OrigHeight > 0 && (resource.Width <= 0 || resource.Height <= 0) {
		updates["width"] = result.OrigWidth
		updates["height"] = result.OrigHeight
	}
	if result.Skip {
		status = model.ThumbnailStatusNone
		updates["thumbnail_status"] = model.ThumbnailStatusNone
		updates["thumbnail_mime_type"] = ""
		updates["thumbnail_size"] = int64(0)
		updates["thumbnail_width"] = 0
		updates["thumbnail_height"] = 0
	} else {
		status = model.ThumbnailStatusReady
		updates["thumbnail_status"] = model.ThumbnailStatusReady
		updates["thumbnail_mime_type"] = result.ThumbMimeType
		updates["thumbnail_size"] = result.ThumbSize
		updates["thumbnail_width"] = result.ThumbWidth
		updates["thumbnail_height"] = result.ThumbHeight
	}
	if _, updateErr := s.repo.UpdateResourceThumbnail(resource.UserID, resource.ID, updates); updateErr != nil {
		slog.Warn("image thumbnail persist failed", "resourceId", resource.ID, "error", updateErr)
	}
	return status
}

func (s *Service) generateCloudImageThumbnail(resource *model.Resource) (*generatedImageThumbnail, error) {
	normalizedMime := strings.ToLower(strings.TrimSpace(resource.MimeType))
	if normalizedMime == "image/svg+xml" || normalizedMime == "image/gif" {
		return &generatedImageThumbnail{Skip: true}, nil
	}
	// 已知尺寸且体积已足够小的小图直接标记 none，免去一次云端下载回源流量。
	if resource.Width > 0 && resource.Height > 0 && maxInt(resource.Width, resource.Height) <= thumbnailMaxEdge &&
		resource.Size > 0 && resource.Size <= thumbnailSkipSizeBytes {
		return &generatedImageThumbnail{Skip: true, OrigWidth: resource.Width, OrigHeight: resource.Height}, nil
	}
	maxBytes := int64(thumbnailCloudMaxDownloadMB) << 20
	if resource.Size > maxBytes {
		return nil, fmt.Errorf("云端图片超过 %dMB，跳过缩略图生成", thumbnailCloudMaxDownloadMB)
	}
	setting, err := s.ossSettingForResource(resource.UserID, resource)
	if err != nil {
		return nil, err
	}
	setting = s.storageSettingWithRuntimePolicy(setting)
	stream, err := getOriginOSSObjectRange(setting, resource.ObjectKey, "")
	if err != nil {
		return nil, err
	}
	defer stream.Body.Close()
	data, err := io.ReadAll(io.LimitReader(stream.Body, maxBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > maxBytes {
		return nil, fmt.Errorf("云端图片超过 %dMB，跳过缩略图生成", thumbnailCloudMaxDownloadMB)
	}
	result, err := generateImageThumbnailFromBytes(data, resource.MimeType)
	if err != nil || result.Skip {
		return result, err
	}
	thumbKey := assets.ThumbnailObjectKey(resource.ObjectKey, result.ThumbMimeType)
	if thumbKey == "" {
		return &generatedImageThumbnail{Skip: true, OrigWidth: result.OrigWidth, OrigHeight: result.OrigHeight}, nil
	}
	uploadCtx, cancel := context.WithTimeout(context.Background(), thumbnailCloudOpTimeout)
	defer cancel()
	if _, err := putOSSObjectContext(uploadCtx, setting, thumbKey, result.ThumbMimeType, result.ThumbSize, bytes.NewReader(result.Bytes)); err != nil {
		return nil, err
	}
	result.Bytes = nil
	return result, nil
}

// BackfillImageThumbnails 在服务启动后低优先级顺序回填存量本地/云端图片缩略图（最新优先，每张间歇让出磁盘 IO）。
func (s *Service) BackfillImageThumbnails(ctx context.Context) {
	if s == nil || s.repo == nil {
		return
	}
	if err := s.repo.ResetStuckImageThumbnails(); err != nil {
		slog.Warn("reset stuck image thumbnails failed", "error", err)
	}
	var processed, ready, skipped, failed int
	for {
		if ctx != nil && ctx.Err() != nil {
			return
		}
		resources, err := s.repo.ThumbnailPendingImages(thumbnailBackfillBatchLen)
		if err != nil {
			slog.Warn("query pending image thumbnails failed", "error", err)
			return
		}
		if len(resources) == 0 {
			break
		}
		batchClaimed := 0
		for i := range resources {
			if ctx != nil && ctx.Err() != nil {
				return
			}
			claimed, claimErr := s.repo.ClaimImageThumbnail(resources[i].ID)
			if claimErr != nil || !claimed {
				continue
			}
			batchClaimed++
			processed++
			switch s.generateAndPersistImageThumbnail(&resources[i]) {
			case model.ThumbnailStatusReady:
				ready++
			case model.ThumbnailStatusNone:
				skipped++
			default:
				failed++
			}
			if ctx != nil {
				select {
				case <-ctx.Done():
					return
				case <-time.After(thumbnailBackfillPause):
				}
			}
		}
		if batchClaimed == 0 {
			break
		}
	}
	if processed > 0 {
		slog.Info("image thumbnail backfill completed", "processed", processed, "ready", ready, "skipped", skipped, "failed", failed)
	}
}

// OpenResourceThumbnailRange 打开本地图片缩略图；若磁盘文件缺失则平滑回落原件并异步重置重生成。
// 返回值 fellBack 为 true 时表示实际输出的是原件而非缩略图。
func (s *Service) OpenResourceThumbnailRange(userID string, resource *model.Resource) (*ResourceStream, bool, error) {
	if resource == nil || resource.Status != model.ResourceStatusReady || resource.Provider != "local" ||
		resource.ThumbnailStatus != model.ThumbnailStatusReady || resource.ThumbnailMimeType == "" {
		stream, err := s.openResourceRange(userID, resource, "")
		return stream, true, err
	}
	thumbPath, err := thumbnailLocalPath(s.dataDir, resource.ID, resource.ThumbnailMimeType)
	if err != nil {
		stream, openErr := s.openResourceRange(userID, resource, "")
		return stream, true, openErr
	}
	body, err := os.Open(thumbPath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			// 缩略图文件缺失时回落原件，避免画布破图，并重置状态以便下次重建。
			if _, resetErr := s.repo.UpdateResourceThumbnail(resource.UserID, resource.ID, map[string]any{
				"thumbnail_status":    "",
				"thumbnail_mime_type": "",
				"thumbnail_size":      int64(0),
				"thumbnail_width":     0,
				"thumbnail_height":    0,
			}); resetErr == nil {
				clone := *resource
				clone.ThumbnailStatus = ""
				s.maybeStartImageThumbnail(&clone)
			}
			stream, openErr := s.openResourceRange(userID, resource, "")
			return stream, true, openErr
		}
		return nil, false, err
	}
	thumbResource := *resource
	thumbResource.MimeType = resource.ThumbnailMimeType
	size := resource.ThumbnailSize
	if st, statErr := body.Stat(); statErr == nil {
		size = st.Size()
	}
	thumbResource.Size = size
	return &ResourceStream{
		Resource:      &thumbResource,
		Body:          body,
		StatusCode:    http.StatusOK,
		ContentLength: size,
		AcceptRanges:  "bytes",
	}, false, nil
}

func (s *Service) deleteLocalThumbnailFiles(resourceID string) {
	if s == nil || s.dataDir == "" {
		return
	}
	validID := assets.ValidID(resourceID)
	if validID == "" {
		return
	}
	for _, ext := range []string{".jpg", ".png"} {
		_ = os.Remove(filepath.Join(s.dataDir, thumbnailDirName, validID+ext))
	}
}

func generateLocalImageThumbnail(srcPath, mimeType, dstDir, resourceID string) (*generatedImageThumbnail, error) {
	normalizedMime := strings.ToLower(strings.TrimSpace(mimeType))
	if normalizedMime == "image/svg+xml" || normalizedMime == "image/gif" {
		return &generatedImageThumbnail{Skip: true}, nil
	}
	validID := assets.ValidID(resourceID)
	if validID == "" {
		return nil, errors.New("资源 ID 无效")
	}
	data, err := os.ReadFile(srcPath)
	if err != nil {
		return nil, err
	}
	result, err := generateImageThumbnailFromBytes(data, mimeType)
	if err != nil || result.Skip {
		return result, err
	}

	if err := os.MkdirAll(dstDir, 0o750); err != nil {
		return nil, err
	}
	ext := assets.ThumbnailFileExtension(result.ThumbMimeType)
	finalPath := filepath.Join(dstDir, validID+ext)
	tmpPath := finalPath + ".tmp"
	if err := os.WriteFile(tmpPath, result.Bytes, 0o640); err != nil {
		_ = os.Remove(tmpPath)
		return nil, err
	}
	if err := os.Rename(tmpPath, finalPath); err != nil {
		_ = os.Remove(tmpPath)
		return nil, err
	}
	// 若此前存在另一后缀的旧缩略图文件，顺手清理避免孤儿文件。
	otherExt := ".png"
	if ext == ".png" {
		otherExt = ".jpg"
	}
	_ = os.Remove(filepath.Join(dstDir, validID+otherExt))
	result.Bytes = nil
	return result, nil
}

func generateImageThumbnailFromBytes(data []byte, mimeType string) (*generatedImageThumbnail, error) {
	normalizedMime := strings.ToLower(strings.TrimSpace(mimeType))
	if normalizedMime == "image/svg+xml" || normalizedMime == "image/gif" {
		return &generatedImageThumbnail{Skip: true}, nil
	}
	origSize := int64(len(data))
	if origSize <= 0 {
		return &generatedImageThumbnail{Skip: true}, nil
	}

	orientation := 1
	if normalizedMime == "image/jpeg" || normalizedMime == "image/jpg" {
		orientation = readJPEGExifOrientationBytes(data)
	}

	cfg, _, cfgErr := image.DecodeConfig(bytes.NewReader(data))
	if cfgErr != nil {
		return nil, cfgErr
	}
	origW, origH := cfg.Width, cfg.Height
	if orientation >= 5 && orientation <= 8 {
		origW, origH = origH, origW
	}
	if origW <= 0 || origH <= 0 {
		return &generatedImageThumbnail{Skip: true}, nil
	}
	if int64(origW)*int64(origH) > thumbnailMaxDecodePixels {
		return nil, fmt.Errorf("图片像素过大（%dx%d），跳过缩略图生成", origW, origH)
	}
	if maxInt(origW, origH) <= thumbnailMaxEdge && origSize <= thumbnailSkipSizeBytes {
		return &generatedImageThumbnail{Skip: true, OrigWidth: origW, OrigHeight: origH}, nil
	}

	decoded, _, decodeErr := image.Decode(bytes.NewReader(data))
	if decodeErr != nil {
		return nil, decodeErr
	}

	oriented := applyExifOrientation(decoded, orientation)
	bounds := oriented.Bounds()
	origW, origH = bounds.Dx(), bounds.Dy()
	opaque := imageIsOpaque(oriented)
	resized := scaleThumbnailImage(oriented, thumbnailMaxEdge, opaque)
	outBounds := resized.Bounds()
	outW, outH := outBounds.Dx(), outBounds.Dy()

	var buf bytes.Buffer
	outMime := "image/jpeg"
	if opaque {
		if err := jpeg.Encode(&buf, resized, &jpeg.Options{Quality: thumbnailJPEGQuality}); err != nil {
			return nil, err
		}
	} else {
		outMime = "image/png"
		encoder := png.Encoder{CompressionLevel: png.DefaultCompression}
		if err := encoder.Encode(&buf, resized); err != nil {
			return nil, err
		}
	}

	// 若未缩尺寸且压缩后收益不足 15%，直接沿用原图，避免无谓的重复存储或二次有损。
	if maxInt(origW, origH) <= thumbnailMaxEdge && int64(buf.Len()) >= origSize*85/100 {
		return &generatedImageThumbnail{Skip: true, OrigWidth: origW, OrigHeight: origH}, nil
	}

	return &generatedImageThumbnail{
		OrigWidth:     origW,
		OrigHeight:    origH,
		ThumbWidth:    outW,
		ThumbHeight:   outH,
		ThumbSize:     int64(buf.Len()),
		ThumbMimeType: outMime,
		Bytes:         buf.Bytes(),
	}, nil
}

func scaleThumbnailImage(src image.Image, maxEdge int, opaque bool) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= maxEdge && h <= maxEdge {
		return src
	}
	var dstW, dstH int
	if w >= h {
		dstW = maxEdge
		dstH = maxInt(1, int(int64(h)*int64(maxEdge)/int64(w)))
	} else {
		dstH = maxEdge
		dstW = maxInt(1, int(int64(w)*int64(maxEdge)/int64(h)))
	}
	dstRect := image.Rect(0, 0, dstW, dstH)
	if opaque {
		dst := image.NewRGBA(dstRect)
		xdraw.BiLinear.Scale(dst, dstRect, src, b, xdraw.Src, nil)
		return dst
	}
	dst := image.NewNRGBA(dstRect)
	xdraw.BiLinear.Scale(dst, dstRect, src, b, xdraw.Src, nil)
	return dst
}

func maxInt(a, b int) int {
	if a >= b {
		return a
	}
	return b
}

// readJPEGExifOrientation 解析 JPEG APP1/EXIF 的 Orientation 标签（1–8），失败时返回 1。
func readJPEGExifOrientation(path string) int {
	f, err := os.Open(path)
	if err != nil {
		return 1
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, 128*1024))
	if err != nil {
		return 1
	}
	return readJPEGExifOrientationBytes(data)
}

func readJPEGExifOrientationBytes(data []byte) int {
	if len(data) > 128*1024 {
		data = data[:128*1024]
	}
	if len(data) < 4 || data[0] != 0xFF || data[1] != 0xD8 {
		return 1
	}
	pos := 2
	for pos+4 <= len(data) {
		if data[pos] != 0xFF {
			return 1
		}
		for pos < len(data) && data[pos] == 0xFF {
			pos++
		}
		if pos >= len(data) {
			return 1
		}
		marker := data[pos]
		pos++
		if marker == 0xDA || marker == 0xD9 {
			return 1
		}
		if pos+2 > len(data) {
			return 1
		}
		segLen := int(binary.BigEndian.Uint16(data[pos : pos+2]))
		if segLen < 2 || pos+segLen > len(data) {
			return 1
		}
		seg := data[pos+2 : pos+segLen]
		pos += segLen
		if marker != 0xE1 || len(seg) < 14 || string(seg[:6]) != "Exif\x00\x00" {
			continue
		}
		tiff := seg[6:]
		var order binary.ByteOrder
		switch string(tiff[:2]) {
		case "II":
			order = binary.LittleEndian
		case "MM":
			order = binary.BigEndian
		default:
			return 1
		}
		if order.Uint16(tiff[2:4]) != 42 {
			return 1
		}
		ifdOffset := int(order.Uint32(tiff[4:8]))
		if ifdOffset < 8 || ifdOffset+2 > len(tiff) {
			return 1
		}
		entryCount := int(order.Uint16(tiff[ifdOffset : ifdOffset+2]))
		offset := ifdOffset + 2
		for i := 0; i < entryCount && offset+12 <= len(tiff); i++ {
			tag := order.Uint16(tiff[offset : offset+2])
			if tag == 0x0112 {
				val := int(order.Uint16(tiff[offset+8 : offset+10]))
				if val >= 1 && val <= 8 {
					return val
				}
				return 1
			}
			offset += 12
		}
		return 1
	}
	return 1
}

func applyExifOrientation(src image.Image, orientation int) image.Image {
	if orientation <= 1 || orientation > 8 {
		return src
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	dstW, dstH := w, h
	if orientation >= 5 && orientation <= 8 {
		dstW, dstH = h, w
	}
	dst := image.NewNRGBA(image.Rect(0, 0, dstW, dstH))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			c := src.At(b.Min.X+x, b.Min.Y+y)
			var dx, dy int
			switch orientation {
			case 2:
				dx, dy = w-1-x, y
			case 3:
				dx, dy = w-1-x, h-1-y
			case 4:
				dx, dy = x, h-1-y
			case 5:
				dx, dy = y, x
			case 6:
				dx, dy = h-1-y, x
			case 7:
				dx, dy = h-1-y, w-1-x
			case 8:
				dx, dy = y, w-1-x
			default:
				dx, dy = x, y
			}
			dst.Set(dx, dy, c)
		}
	}
	return dst
}
