package app

import (
	"fmt"
	"time"

	"yingce/backend/internal/model"
)

const (
	builtinRefVidAttribution    = "RefVid (refvid.com) · CC BY 4.0"
	builtinRefVidAttributionURL = "https://github.com/refvid/awesome-reference-to-video-prompts"
)

type builtinAIVideoTemplateSpec struct {
	Slug               string
	TitleZh            string
	TitleEn            string
	HeadlineZh         string
	HeadlineEn         string
	SummaryZh          string
	SummaryEn          string
	Categories         []string
	HeatStage          string
	Plays              int64
	Likes              int64
	NewToday           bool
	PublishedAge       time.Duration
	AspectRatio        string
	ReplacementDefault string
	ReplacementChoices []string
	Clips              []AIVideoTemplateClip
	Slots              []AIVideoTemplateSlot
	Options            []AIVideoTemplateOption
	PromptEn           string
	PromptZh           string
	StepsZh            []string
	StepsEn            []string
	FAQZh              []AIVideoTemplateQA
	FAQEn              []AIVideoTemplateQA
	SortOrder          int
}

func (s *Service) EnsureBuiltinAIVideoTemplates() error {
	now := time.Now().UTC()
	for _, spec := range builtinAIVideoTemplateSpecs(now) {
		row := spec.toModel(now)
		if _, err := s.repo.SeedAIVideoTemplateIfMissing(row); err != nil {
			return fmt.Errorf("seed ai video template %s: %w", spec.Slug, err)
		}
	}
	return nil
}

func (spec builtinAIVideoTemplateSpec) toModel(now time.Time) *model.AIVideoTemplate {
	publishedAt := now.Add(-spec.PublishedAge)
	coverURL := ""
	previewURL := ""
	if len(spec.Clips) > 0 {
		coverURL = spec.Clips[0].CoverURL
		previewURL = spec.Clips[0].PreviewURL
	}

	refs := make([]AIVideoTemplatePromptReference, 0, len(spec.Slots)+1)
	if len(spec.Clips) > 0 {
		refs = append(refs, AIVideoTemplatePromptReference{
			Token:  "@Video",
			Kind:   "video",
			ClipID: spec.Clips[0].ID,
		})
	}
	for index, slot := range spec.Slots {
		refs = append(refs, AIVideoTemplatePromptReference{
			Token: fmt.Sprintf("@Image%d", index+1),
			Kind:  "image",
			Slot:  slot.Name,
		})
	}

	prompt := AIVideoTemplatePrompt{
		Text:        spec.PromptEn,
		DisplayText: spec.PromptZh,
		References:  refs,
	}

	content := map[string]AIVideoTemplateContent{
		"zh-CN": {
			Title:          spec.TitleZh,
			Headline:       spec.HeadlineZh,
			SEOTitle:       spec.TitleZh + " · AI 视频模板",
			SEODescription: spec.SummaryZh,
			Summary:        spec.SummaryZh,
			Facts: &AIVideoTemplateContentFacts{
				OriginalCreator: "RefVid",
				FirstPosted:     publishedAt.Format("2006-01-02"),
				Sound:           "支持自然氛围音效",
				Platform:        "短视频与商业展示",
			},
			Sections: []AIVideoTemplateContentSection{
				{
					ID:       "workflow",
					Question: "如何使用「" + spec.TitleZh + "」模板？",
					Answer:   spec.SummaryZh,
					Steps:    spec.StepsZh,
				},
			},
			FAQ: spec.FAQZh,
			Sources: []AIVideoTemplateContentSource{
				{Title: builtinRefVidAttribution, URL: builtinRefVidAttributionURL},
			},
		},
		"en-US": {
			Title:          spec.TitleEn,
			Headline:       spec.HeadlineEn,
			SEOTitle:       spec.TitleEn + " · AI Video Template",
			SEODescription: spec.SummaryEn,
			Summary:        spec.SummaryEn,
			Facts: &AIVideoTemplateContentFacts{
				OriginalCreator: "RefVid",
				FirstPosted:     publishedAt.Format("2006-01-02"),
				Sound:           "Ambient sound ready",
				Platform:        "Short-form commercial video",
			},
			Sections: []AIVideoTemplateContentSection{
				{
					ID:       "workflow",
					Question: "How to create with " + spec.TitleEn,
					Answer:   spec.SummaryEn,
					Steps:    spec.StepsEn,
				},
			},
			FAQ: spec.FAQEn,
			Sources: []AIVideoTemplateContentSource{
				{Title: builtinRefVidAttribution, URL: builtinRefVidAttributionURL},
			},
		},
	}

	return &model.AIVideoTemplate{
		ID:                     "builtin-aivt-" + spec.Slug,
		Slug:                   spec.Slug,
		Title:                  spec.TitleZh,
		Headline:               spec.HeadlineZh,
		CategoriesJSON:         mustMarshalJSON(spec.Categories, "[]"),
		HeatStage:              spec.HeatStage,
		Plays:                  spec.Plays,
		Likes:                  spec.Likes,
		NewToday:               spec.NewToday,
		AspectRatio:            spec.AspectRatio,
		CoverURL:               coverURL,
		PreviewURL:             previewURL,
		ReplacementDefault:     spec.ReplacementDefault,
		ReplacementChoicesJSON: mustMarshalJSON(spec.ReplacementChoices, "[]"),
		ClipsJSON:              mustMarshalJSON(spec.Clips, "[]"),
		SlotsJSON:              mustMarshalJSON(spec.Slots, "[]"),
		OptionsJSON:            mustMarshalJSON(spec.Options, "[]"),
		PromptJSON:             mustMarshalJSON(prompt, "{}"),
		ContentJSON:            mustMarshalJSON(content, "{}"),
		Attribution:            builtinRefVidAttribution,
		AttributionURL:         builtinRefVidAttributionURL,
		DefaultModel:           "",
		Enabled:                true,
		SortOrder:              spec.SortOrder,
		IsBuiltin:              true,
		PublishedAt:            publishedAt,
		CreatedAt:              publishedAt,
		UpdatedAt:              now,
	}
}

func refvidClip(slug, title string, durationMs int64, width, height int, plays, likes int64, uploadDate string) AIVideoTemplateClip {
	base := "/ai-video-templates/refvid/" + slug
	return AIVideoTemplateClip{
		ID:         slug,
		Title:      title,
		Plays:      plays,
		Likes:      likes,
		DurationMs: durationMs,
		Width:      width,
		Height:     height,
		CoverURL:   base + ".jpg",
		PreviewURL: base + ".mp4",
		FullURL:    base + ".mp4",
		UploadDate: uploadDate,
	}
}

func editsClip(id, title string, durationMs int64, plays, likes int64, uploadDate string) AIVideoTemplateClip {
	base := "/ai-video-templates/edits/" + id
	return AIVideoTemplateClip{
		ID:         id,
		Title:      title,
		Plays:      plays,
		Likes:      likes,
		DurationMs: durationMs,
		Width:      720,
		Height:     1280,
		CoverURL:   base + ".jpg",
		PreviewURL: base + ".mp4",
		FullURL:    base + ".mp4",
		UploadDate: uploadDate,
	}
}

func singleProductSlots() []AIVideoTemplateSlot {
	return []AIVideoTemplateSlot{
		{
			Name:               "image1",
			Kind:               "image",
			Required:           true,
			LabelKey:           "aiVideoTemplates.replacePhoto.product",
			Index:              1,
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
		},
	}
}

func productAndDetailSlots() []AIVideoTemplateSlot {
	return []AIVideoTemplateSlot{
		{
			Name:               "image1",
			Kind:               "image",
			Required:           true,
			LabelKey:           "aiVideoTemplates.replacePhoto.product",
			Index:              1,
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
		},
		{
			Name:     "image2",
			Kind:     "image",
			Required: false,
			LabelKey: "aiVideoTemplates.slots.photoN",
			Index:    2,
		},
	}
}

func presenterAndProductSlots() []AIVideoTemplateSlot {
	return []AIVideoTemplateSlot{
		{
			Name:               "image1",
			Kind:               "image",
			Required:           true,
			LabelKey:           "aiVideoTemplates.replacePhoto.product",
			Index:              1,
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "person", "person_background"},
		},
		{
			Name:     "image2",
			Kind:     "image",
			Required: false,
			LabelKey: "aiVideoTemplates.replacePhoto.person",
			Index:    2,
		},
	}
}

func standardTemplateOptions() []AIVideoTemplateOption {
	return []AIVideoTemplateOption{
		{ID: "keep-background-light", LabelKey: "aiVideoTemplates.options.keepBackgroundLight"},
		{ID: "cinematic-motion", LabelKey: "aiVideoTemplates.options.cinematicMotion"},
		{ID: "macro-detail", LabelKey: "aiVideoTemplates.options.macroDetail"},
		{ID: "studio-lighting", LabelKey: "aiVideoTemplates.options.studioLighting"},
	}
}

func builtinAIVideoTemplateSpecs(now time.Time) []builtinAIVideoTemplateSpec {
	day := 24 * time.Hour
	dToday := now.Format("2006-01-02")
	dWeek := now.Add(-3 * day).Format("2006-01-02")
	dMonth := now.Add(-12 * day).Format("2006-01-02")
	dEarlier := now.Add(-35 * day).Format("2006-01-02")

	return []builtinAIVideoTemplateSpec{
		{
			Slug:               "perfume-reveal",
			TitleZh:            "香水暖光雾气大片",
			TitleEn:            "Perfume Warm Mist Reveal",
			HeadlineZh:         "暖调逆光水雾环绕，呈现奢华玻璃瓶身折射质感",
			HeadlineEn:         "Warm Backlit Mist Reveal for Glass Fragrance Bottles",
			SummaryZh:          "模拟高奢香氛广告运镜：柔雾缓缓升腾，暖金色逆光穿透玻璃瓶身与液面折射出细腻高光，适合香水、精华与高定瓶装单品。",
			SummaryEn:          "Cinematic fragrance commercial shot with fine backlit mist, warm golden rim lighting, and crisp glass refraction around your bottle.",
			Categories:         []string{"beauty", "ecommerce"},
			HeatStage:          "peak",
			Plays:              184200,
			Likes:              14680,
			NewToday:           false,
			PublishedAge:       2 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("perfume-reveal", "暖光雾气主镜头", 5000, 720, 1280, 184200, 14680, dWeek),
				editsClip("perfume-light-story", "光影叙事混剪版", 20160, 96400, 7820, dWeek),
			},
			Slots:   productAndDetailSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Cinematic luxury fragrance commercial following @Video camera motion. Place the bottle from @Image1 centered on a dark stone pedestal as warm amber backlight cuts through delicate mist. One graceful burst of fine spray catches golden light particles while glass edges and label details remain sharp and undistorted.",
			PromptZh: "参考 @Video 的高奢香氛广告运镜，将 @Image1 中的瓶身置于深色石台中央，暖琥珀色逆光穿透轻盈水雾，一道细腻喷雾在光束中缓缓散开，完整保留瓶身轮廓、玻璃折射与标签细节。",
			StepsZh: []string{
				"上传一张瓶身清晰、标签正面朝向镜头的产品照片",
				"选择参考镜头与画面模式（推荐保留模板光影）",
				"点击生成，等待成片渲染并预览对比效果",
			},
			StepsEn: []string{
				"Upload a sharp front-facing photo of your bottle with clear label lighting",
				"Pick a reference clip and continuity mode",
				"Generate and compare your finished commercial clip side by side",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "透明或深色玻璃瓶都能适配吗？", Answer: "支持。建议上传轮廓清晰、正面无杂物遮挡的棚拍图，系统会自动融合暖调逆光折射。"},
				{Question: "是否保留瓶身文字与 logo？", Answer: "上传高分辨率正面图并在模式 A 下生成，可最大化保持包装比例与标签清晰度。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Does it work for both clear and dark tinted glass?", Answer: "Yes. Clean studio photos with clear contours adapt naturally to the warm backlit mist."},
				{Question: "How do I keep label lettering crisp?", Answer: "Upload a high-resolution straight-on product shot and keep Mode A enabled."},
			},
			SortOrder: 10,
		},
		{
			Slug:               "product-3d-billboard",
			TitleZh:            "城市地标裸眼 3D 大屏",
			TitleEn:            "City Corner 3D Billboard",
			HeadlineZh:         "商品冲破城市拐角曲面巨幕，打造吸睛户外事件大片",
			HeadlineEn:         "Anamorphic 3D Billboard Showcase Above City Traffic",
			SummaryZh:          "以仰拍视角呈现繁华都市拐角 L 型曲面 LED 巨幕，你的核心产品从画面深处立体探出，制造极具传播力的地标户外广告视觉冲击。",
			SummaryEn:          "Eye-level street perspective looking up at a curved corner LED billboard as your product pushes out in bold anamorphic 3D above city streets.",
			Categories:         []string{"creative", "ecommerce"},
			HeatStage:          "peak",
			Plays:              229500,
			Likes:              19340,
			NewToday:           true,
			PublishedAge:       3 * time.Hour,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("product-3d-billboard", "裸眼 3D 地标主镜头", 5000, 720, 1280, 229500, 19340, dToday),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Street-level upward shot matching @Video camera framing of a massive curved L-shaped urban LED billboard at golden dusk. The product from @Image1 emerges in dramatic anamorphic 3D beyond the screen frame above slow-moving city traffic, with crisp LED pixel glow and realistic ambient reflections.",
			PromptZh: "复刻 @Video 的街头仰拍视角，在黄昏都市拐角的巨型 L 型曲面大屏上，将 @Image1 中的商品以震撼裸眼 3D 效果探出屏框，下方车流缓缓穿梭，屏幕发光与建筑环境光自然融合。",
			StepsZh: []string{
				"上传主体鲜明、四边完整的商品图或包装主视觉",
				"保持 9:16 竖屏比例，按需添加额外品牌氛围描述",
				"一键生成地标级 3D 户外大屏创意短视频",
			},
			StepsEn: []string{
				"Upload a crisp product visual with clear edges",
				"Keep vertical 9:16 framing and add optional creative cues",
				"Generate an eye-catching urban 3D billboard showcase",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "什么品类最适合裸眼 3D 大屏模板？", Answer: "球鞋、耳机、饮品罐、美妆礼盒、潮玩与数码旗舰等立体造型鲜明的产品出片率最高。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Which products shine most in the 3D billboard shot?", Answer: "Sculptural items such as sneakers, headphones, beverage cans, fragrance boxes, and flagship gadgets stand out strongly."},
			},
			SortOrder: 20,
		},
		{
			Slug:               "product-in-hand-ugc",
			TitleZh:            "达人手持种草口播 UGC",
			TitleEn:            "Presenter In-Hand UGC",
			HeadlineZh:         "第一视角自然手持展示商品，还原高信任感真实种草",
			HeadlineEn:         "Authentic Handheld Creator Showcase with Your Product",
			SummaryZh:          "贴近真实生活窗光与手机自拍焦段，出镜达人自然举起你的商品向镜头展示细节，节奏亲切流畅，适合信息流投流与日常种草。",
			SummaryEn:          "Natural smartphone-framed UGC video where a presenter holds your actual product toward the camera in warm indoor daylight.",
			Categories:         []string{"ecommerce", "lifestyle"},
			HeatStage:          "peak",
			Plays:              176300,
			Likes:              13210,
			NewToday:           false,
			PublishedAge:       2 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "person", "person_background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("product-in-hand-ugc", "手持种草标准镜头", 10000, 720, 1280, 176300, 13210, dWeek),
				editsClip("skincare-ugc-story", "开箱种草叙事混剪", 30160, 88500, 6940, dWeek),
			},
			Slots:   presenterAndProductSlots(),
			Options: []AIVideoTemplateOption{
				{ID: "keep-background-light", LabelKey: "aiVideoTemplates.options.keepBackgroundLight"},
				{ID: "keep-hair", LabelKey: "aiVideoTemplates.options.keepHair"},
				{ID: "outfit-mine", LabelKey: "aiVideoTemplates.options.outfitMine"},
				{ID: "cinematic-motion", LabelKey: "aiVideoTemplates.options.cinematicMotion"},
			},
			PromptEn: "Authentic vertical handheld UGC clip following @Video pacing and eye-level framing. A warm, approachable presenter naturally holds the real product from @Image1 up toward the camera in soft daylight, tilting it gently so the front label stays legible and realistic throughout the motion.",
			PromptZh: "参考 @Video 的真实手机自拍焦段与手持节奏，出镜达人在柔和自然光下将 @Image1 中的真实商品举向镜头并轻缓转动展示，整体画面亲切自然且包装标识保持清晰稳定。",
			StepsZh: []string{
				"第 1 槽位上传清晰的商品实拍图，第 2 槽位可选上传出镜人物参考图",
				"在补充指令中可描述手持展示动作或室内场景风格",
				"生成自然真实的达人手持种草视频",
			},
			StepsEn: []string{
				"Upload your product photo in Slot 1 and an optional presenter photo in Slot 2",
				"Optionally specify hand gestures or room atmosphere",
				"Generate a natural handheld UGC product clip",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "只上传商品照片不传人物图可以吗？", Answer: "可以。第 2 张人物槽位为选填，仅上传商品图即可快速生成手持种草画面。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Can I upload only a product photo?", Answer: "Yes. The presenter slot is optional; a single clear product photo is enough to generate."},
			},
			SortOrder: 30,
		},
		{
			Slug:               "skincare-texture-macro",
			TitleZh:            "护肤微距质地特写",
			TitleEn:            "Skincare Texture Macro",
			HeadlineZh:         "丝滑膏体与精华微距特写衔接瓶身定格，放大成分高级感",
			HeadlineEn:         "Macro Skincare Texture Landing to Soft-Light Bottle Hero",
			SummaryZh:          "先以极近微距捕捉乳霜、凝露或精华液的绵密光泽与流动肌理，再流畅过渡到柔光下的正装产品，直击美妆护肤核心卖点。",
			SummaryEn:          "Ultra-close macro texture shot transitioning smoothly to your skincare bottle bathed in clean diffused studio light.",
			Categories:         []string{"beauty", "ecommerce"},
			HeatStage:          "rising",
			Plays:              149800,
			Likes:              11920,
			NewToday:           false,
			PublishedAge:       4 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("skincare-texture-macro", "微距质地主镜头", 5000, 720, 1280, 149800, 11920, dWeek),
				editsClip("skincare-texture-story", "护肤质地四镜混剪", 20160, 74300, 5810, dWeek),
			},
			Slots:   productAndDetailSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Clean beauty macro commercial matching @Video rhythm. Opens on luminous skincare texture gliding across a smooth cream surface, then pulls smoothly to reveal the skincare container from @Image1 in soft diffused daylight with pristine label fidelity and delicate specular highlights.",
			PromptZh: "参考 @Video 的美妆护肤微距镜头节奏，以水润绵密的质地特写起幅，随后平滑拉镜定格于柔光台面上的 @Image1 正装产品，凸显精致材质光泽与干净通透的成分质感。",
			StepsZh: []string{
				"上传护肤品正装高清图，可选补充第 2 张膏体或滴管特写图",
				"推荐开启「微距细节」与「棚拍布光」微调选项",
				"一键输出高质感护肤品主图短视频",
			},
			StepsEn: []string{
				"Upload your skincare bottle photo and an optional texture closeup",
				"Enable Macro Detail and Studio Lighting for crisp gloss",
				"Generate a polished vertical beauty product clip",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "精华、面霜、防晒、面膜都适用吗？", Answer: "适用。可在补充指令中写明质地类型（如透明水感精华、丝绒面霜或轻薄乳液）。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Does it fit serums, creams, and sunscreens?", Answer: "Yes. Mention the exact texture in Additional Details (gel serum, whipped cream, or milky lotion) to tailor the macro feel."},
			},
			SortOrder: 40,
		},
		{
			Slug:               "product-bullet-time",
			TitleZh:            "子弹时间水花环绕",
			TitleEn:            "Bullet Time Water Splash",
			HeadlineZh:         "水珠腾空定格瞬间 360° 环绕运镜，释放极速清爽张力",
			HeadlineEn:         "Frozen Water Burst with 360-Degree Bullet-Time Camera Orbit",
			SummaryZh:          "高速摄影级凝固水花在产品四周定格悬浮，镜头平稳绕行捕捉每一颗水滴折射光影，适合运动饮品、补水护肤与户外科技单品。",
			SummaryEn:          "High-speed photography aesthetic where crystal water droplets hang frozen around your product while the camera orbits smoothly.",
			Categories:         []string{"creative", "ecommerce"},
			HeatStage:          "rising",
			Plays:              162400,
			Likes:              13850,
			NewToday:           true,
			PublishedAge:       5 * time.Hour,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("product-bullet-time", "子弹时间水花镜头", 5000, 720, 1280, 162400, 13850, dToday),
				refvidClip("product-water-splash", "高速入水飞溅镜头", 5000, 720, 1280, 118900, 9420, dWeek),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "High-speed commercial bullet-time shot following @Video orbital trajectory. The product from @Image1 floats crisply at center surrounded by crystal-clear water droplets and dynamic splash ribbons frozen in mid-air while the camera arcs smoothly around it under bright studio rim light.",
			PromptZh: "参考 @Video 的子弹时间环绕轨道，将 @Image1 中的产品置于画面中心，晶莹水花与细密水珠在半空瞬间凝固，镜头平滑绕行展现通透折射光效与立体机身轮廓。",
			StepsZh: []string{
				"上传清晰的白底或纯色背景商品主图",
				"选择子弹时间环绕镜头或高速水花飞溅镜头",
				"生成极具冲击力的高速摄影风格大片",
			},
			StepsEn: []string{
				"Upload a crisp product image against a clean background",
				"Choose between bullet-time orbit or dynamic water splash clip",
				"Generate a high-speed commercial hero shot",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "白底电商图直接上传能融合吗？", Answer: "完全可以。纯色或白底商品图反而能让主体边缘更利落，水花反射过渡更自然。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Can I use a clean white-background e-commerce photo?", Answer: "Yes. Clean cutout or studio white backgrounds keep edges crisp and reflections natural."},
			},
			SortOrder: 50,
		},
		{
			Slug:               "product-ingredient-splash",
			TitleZh:            "鲜果成分慢动作飞溅",
			TitleEn:            "Ingredient Fruit Splash",
			HeadlineZh:         "核心鲜果原料慢镜头迸发环绕，直观传递新鲜风味",
			HeadlineEn:         "Slow-Motion Fresh Ingredients Bursting Around Your Product",
			SummaryZh:          "清甜果片、汁水与植物元素围绕瓶罐慢动作旋转绽放，色彩明快诱人，是果汁茶饮、风味零食与植萃洗护的爆款视觉表达。",
			SummaryEn:          "Vibrant slow-motion commercial where fresh botanical and fruit ingredients tumble dynamically around your bottle or package.",
			Categories:         []string{"food", "ecommerce"},
			HeatStage:          "peak",
			Plays:              171900,
			Likes:              14120,
			NewToday:           false,
			PublishedAge:       3 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("product-ingredient-splash", "鲜果环绕飞溅镜头", 5000, 720, 1280, 171900, 14120, dWeek),
				refvidClip("product-water-splash", "清澈水浪冲击镜头", 5000, 720, 1280, 118900, 9420, dWeek),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Vibrant high-speed beverage commercial following @Video motion. Fresh fruit slices, botanical leaves, and sparkling liquid droplets burst and tumble in silky slow motion around the product from @Image1, keeping the packaging upright, sharp, and brightly lit.",
			PromptZh: "参考 @Video 的高速鲜果广告运动轨迹，新鲜果片、嫩叶与晶莹汁液围绕 @Image1 中的包装慢动作翻飞绽放，色彩饱满通透且瓶身正标始终清晰稳固。",
			StepsZh: []string{
				"上传饮品瓶罐或食品包装正面清晰图",
				"可在补充指令指定原料元素（如青柠、蜜桃、草莓或薄荷叶）",
				"生成高饱和度慢动作美食饮品大片",
			},
			StepsEn: []string{
				"Upload a front-facing photo of your beverage or food package",
				"Optionally specify key ingredients such as citrus, peach, berries, or mint",
				"Generate a vibrant slow-motion splash commercial",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "可以指定飞溅的水果或原料种类吗？", Answer: "可以。在补充指令填写原料名称（例如“鲜橙切片与薄荷叶”）即可精准匹配产品口味。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Can I customize the splashing ingredients?", Answer: "Yes. Add specific fruit or botanical notes in Additional Details to match your flavor profile."},
			},
			SortOrder: 60,
		},
		{
			Slug:               "tech-gadget-reveal",
			TitleZh:            "暗夜光束数码发布会",
			TitleEn:            "Keynote Tech Gadget Reveal",
			HeadlineZh:         "16:9 宽屏暗调扫描光束勾勒机身曲线，媲美旗舰发布会开场",
			HeadlineEn:         "Widescreen Keynote Light-Trace Reveal for Tech Hardware",
			SummaryZh:          "深邃暗黑影棚中一道精准轮廓光沿机身棱线缓缓游走，随后以发布会主视角弧线推镜亮出全貌，凸显精密工业设计与金属哑光质感。",
			SummaryEn:          "Widescreen 16:9 keynote launch shot where a precision beam of light traces your gadget in darkness before a sweeping hero arc.",
			Categories:         []string{"tech", "creative"},
			HeatStage:          "peak",
			Plays:              158600,
			Likes:              13490,
			NewToday:           true,
			PublishedAge:       6 * time.Hour,
			AspectRatio:        "16:9",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("tech-gadget-reveal", "发布会宽屏光束镜头", 5000, 1280, 720, 158600, 13490, dToday),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Widescreen 16:9 flagship hardware launch film matching @Video lighting sweep. In a sleek matte-black studio, a crisp razor line of cool rim light glides across the contours of the device from @Image1, followed by a smooth keynote-style orbital reveal showcasing precision aluminum and glass details.",
			PromptZh: "参考 @Video 的 16:9 旗舰发布会光影运镜，在深邃哑光黑影棚中，一道冷白轮廓光沿 @Image1 数码设备机身线条缓缓扫过，随即优雅弧线推镜展示金属与玻璃精密细节。",
			StepsZh: []string{
				"上传数码硬件、耳机、手机、相机或家电的四分之三角度图",
				"推荐开启「棚拍布光」与「电影运镜」选项",
				"生成 16:9 宽屏旗舰新品发布片头",
			},
			StepsEn: []string{
				"Upload a clean three-quarter shot of your hardware or gadget",
				"Enable Studio Lighting and Cinematic Motion for crisp highlights",
				"Generate a widescreen 16:9 keynote reveal clip",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "是否适合横屏官网 Banner 与详情页首屏？", Answer: "非常适合。本模板采用 16:9 宽画幅构图，直接适配官网首屏、新品发布页与大屏演示。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Is this suited for website hero banners?", Answer: "Yes. The native 16:9 widescreen composition fits product launch pages and keynote decks cleanly."},
			},
			SortOrder: 70,
		},
		{
			Slug:               "fashion-lookbook-walk",
			TitleZh:            "都市街拍穿搭 Lookbook",
			TitleEn:            "Urban Fashion Lookbook Walk",
			HeadlineZh:         "模特自信迈步街头动态跟拍，立体呈现服装剪裁与垂坠感",
			HeadlineEn:         "Dynamic Streetwear Lookbook Walk with Natural Fabric Motion",
			SummaryZh:          "流畅追踪模特沿都市日光街景行走的全景与中景切换，充分展现衣身版型、面料摆动与穿搭层次，适合服饰上新与品牌型录。",
			SummaryEn:          "Smooth street tracking shot capturing confident runway-inspired movement, crisp tailoring, and natural garment drape in city daylight.",
			Categories:         []string{"fashion", "lifestyle"},
			HeatStage:          "peak",
			Plays:              144200,
			Likes:              11260,
			NewToday:           false,
			PublishedAge:       5 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "person",
			ReplacementChoices: []string{"person", "product", "person_background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("fashion-lookbook-walk", "街头行进主镜头", 10000, 720, 1280, 144200, 11260, dWeek),
				editsClip("fashion-city-story", "城市时尚多镜故事", 25160, 82100, 6750, dWeek),
			},
			Slots: []AIVideoTemplateSlot{
				{
					Name:               "image1",
					Kind:               "image",
					Required:           true,
					LabelKey:           "aiVideoTemplates.replacePhoto.person",
					Index:              1,
					ReplacementDefault: "person",
					ReplacementChoices: []string{"person", "product", "person_background"},
				},
				{
					Name:     "image2",
					Kind:     "image",
					Required: false,
					LabelKey: "aiVideoTemplates.replacePhoto.product",
					Index:    2,
				},
			},
			Options: []AIVideoTemplateOption{
				{ID: "keep-background-light", LabelKey: "aiVideoTemplates.options.keepBackgroundLight"},
				{ID: "outfit-mine", LabelKey: "aiVideoTemplates.options.outfitMine"},
				{ID: "keep-hair", LabelKey: "aiVideoTemplates.options.keepHair"},
				{ID: "cinematic-motion", LabelKey: "aiVideoTemplates.options.cinematicMotion"},
			},
			PromptEn: "Editorial fashion lookbook tracking shot matching @Video stride and camera glide. The model wearing the outfit from @Image1 walks naturally down a sunlit urban avenue while the camera glides smoothly ahead, highlighting natural fabric drape, tailoring structure, and shallow background bokeh.",
			PromptZh: "参考 @Video 的都市时装型录跟拍轨迹，身着 @Image1 穿搭的模特在晴朗城市街景中自然迈步前行，镜头平滑跟随展现服饰剪裁、面料垂坠摆动与柔和景深。",
			StepsZh: []string{
				"上传全身或半身清晰穿搭照片，光线明亮无遮挡",
				"可选在模式 B 中替换目标街景或季节光影",
				"生成高级感时装 Lookbook 动态视频",
			},
			StepsEn: []string{
				"Upload a clear full-body or three-quarter outfit photo",
				"Optionally switch to Mode B to adapt the street setting",
				"Generate a fluid editorial fashion lookbook video",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "服装颜色与版型能保持一致吗？", Answer: "建议上传全身轮廓清晰的正面或微侧面实拍图，并保持「我的服装」选项开启，可高度还原衣身配色与轮廓。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Will garment colors and silhouette remain faithful?", Answer: "Yes. A clear full-length photo with Keep My Outfit preserves silhouette, drape, and palette."},
			},
			SortOrder: 80,
		},
		{
			Slug:               "product-unboxing",
			TitleZh:            "沉浸式第一视角开箱",
			TitleEn:            "Hands-On Product Unboxing",
			HeadlineZh:         "双手轻启礼盒取出主角并转向镜头，营造满满仪式感",
			HeadlineEn:         "Tactile Overhead Unboxing Reveal with Crisp Label Turn",
			SummaryZh:          "模拟高转化开箱测评运镜：干净桌面光影下双手缓缓掀开盒盖、取出你的商品并正面转向镜头，细节扎实富有信赖感。",
			SummaryEn:          "Tactile unboxing sequence where hands open a clean box, lift out your product, and turn it gently toward the lens with crisp packaging detail.",
			Categories:         []string{"ecommerce", "lifestyle"},
			HeatStage:          "rising",
			Plays:              138900,
			Likes:              10430,
			NewToday:           false,
			PublishedAge:       6 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("product-unboxing", "双手开箱完整镜头", 10000, 720, 1280, 138900, 10430, dWeek),
				refvidClip("product-hero-reveal", "纯景主体亮相镜头", 5000, 720, 1280, 91200, 7180, dMonth),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Clean tabletop unboxing video following @Video hand movement and camera angle. Natural hands smoothly open a minimalist gift box on a warm neutral desk, lift out the exact product from @Image1, and turn its front face clearly toward the camera under soft window light.",
			PromptZh: "参考 @Video 的桌面第一视角开箱节奏，双手在温暖简洁桌面上缓缓打开包装盒，取出 @Image1 中的真实商品并优雅转向镜头展示正面细节，光影柔和真实。",
			StepsZh: []string{
				"上传商品主体实拍图或带外盒的产品图",
				"可在补充指令中描述包装盒颜色或桌面材质（如浅橡木、大理石）",
				"生成真实自然的第一视角开箱视频",
			},
			StepsEn: []string{
				"Upload a clear photo of your product",
				"Optionally specify box finish or desk surface in Additional Details",
				"Generate a clean hands-on unboxing clip",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "是否支持自定义桌面与礼盒配色？", Answer: "支持。在补充指令中说明“米白色磁吸礼盒、浅色亚麻桌面”即可自然融入风格。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Can I customize box and tabletop colors?", Answer: "Yes. Describe your desired box color and tabletop material in Additional Details."},
			},
			SortOrder: 90,
		},
		{
			Slug:               "iced-drink-frost",
			TitleZh:            "冰爽凝霜冷饮广告",
			TitleEn:            "Iced Drink Frost Commercial",
			HeadlineZh:         "碎冰环绕、冰霜攀爬瓶身与晶莹冷凝水珠滑落特写",
			HeadlineEn:         "Crushed Ice, Climbing Frost, and Condensation Drops",
			SummaryZh:          "饱满清凉感冷饮广告镜头：瓶罐稳立碎冰堆中，细密霜雾沿冷冽金属或玻璃表面蔓延，晶莹水珠顺着标签滑落，唤醒夏日味蕾。",
			SummaryEn:          "Chilled beverage commercial set in crushed ice with frost creeping up the sides and crisp condensation beads rolling down the label.",
			Categories:         []string{"food", "ecommerce"},
			HeatStage:          "rising",
			Plays:              131400,
			Likes:              10890,
			NewToday:           true,
			PublishedAge:       8 * time.Hour,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("iced-drink-frost", "碎冰凝霜特写镜头", 5000, 720, 1280, 131400, 10890, dToday),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Refreshing cold beverage macro commercial following @Video slow push-in. The chilled can or bottle from @Image1 sits nestled in glistening crushed ice as delicate cold mist drifts around it and fresh condensation droplets glide cleanly down the crisp front label.",
			PromptZh: "参考 @Video 的冷饮微距推镜，将 @Image1 中的罐装或瓶装饮品嵌入晶莹碎冰之中，冰冷白雾轻盈缭绕，透亮冷凝水珠沿瓶身缓缓滑落，展现极致冰爽视觉张力。",
			StepsZh: []string{
				"上传易拉罐、气泡水、冰咖啡或瓶装冷饮正面高清图",
				"开启「微距细节」放大水珠与冰晶折射",
				"一键生成夏日冷饮商业广告片",
			},
			StepsEn: []string{
				"Upload a crisp front photo of your can or chilled bottle",
				"Enable Macro Detail to emphasize frost and condensation beads",
				"Generate a refreshing chilled beverage commercial",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "易拉罐和透明饮料瓶都适配吗？", Answer: "都适配。金属罐会凸显凝霜与冷光高光，透明瓶则会呈现液体冰透质感。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Does it work for both aluminum cans and glass bottles?", Answer: "Yes. Metal cans pick up crisp frost sheen while clear bottles glow with chilled refraction."},
			},
			SortOrder: 100,
		},
		{
			Slug:               "lipstick-swatch",
			TitleZh:            "口红微距丝绒试色",
			TitleEn:            "Lipstick Velvet Swatch Macro",
			HeadlineZh:         "奶油台面丝滑推开一笔色泽，紧接高定管身精致定格",
			HeadlineEn:         "Glossy Macro Swatch Stroke to Luxury Tube Showcase",
			SummaryZh:          "极具诱惑力的彩妆微距模板：丰润饱满的色膏在细腻奶白基底上丝滑延展，随后焦点切至你的口红或唇釉管身，色彩还原精准高级。",
			SummaryEn:          "Macro cosmetics commercial opening on a lush velvety swatch stroke on a cream surface before revealing your lipstick case in warm studio light.",
			Categories:         []string{"beauty", "ecommerce"},
			HeatStage:          "rising",
			Plays:              124700,
			Likes:              9860,
			NewToday:           false,
			PublishedAge:       6 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("lipstick-swatch", "微距试色主镜头", 5000, 720, 1280, 124700, 9860, dWeek),
				refvidClip("product-petal-fall", "花瓣轻落氛围镜头", 5000, 720, 1280, 108400, 8910, dMonth),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Luxury cosmetics macro sequence matching @Video motion. Opens with a rich, luminous lipstick swatch sweeping cleanly across a smooth cream backdrop, then glides gracefully to reveal the lipstick tube from @Image1 in soft sculptural studio light with faithful metallic and shade tones.",
			PromptZh: "参考 @Video 的高定彩妆微距运镜，浓郁顺滑的色泽在奶油质感台面上优雅推开，随后镜头轻移定格于 @Image1 口红管身，精准还原色号饱和度与金属外壳光泽。",
			StepsZh: []string{
				"上传口红、唇釉或腮红产品的高清正面实拍图",
				"可在补充指令备注具体质地（哑光丝绒、镜面水光或细闪珠光）",
				"生成高级彩妆微距试色短视频",
			},
			StepsEn: []string{
				"Upload a sharp studio shot of your lipstick or lip gloss",
				"Specify finish (velvet matte, high-gloss, or satin shimmer) if desired",
				"Generate a luxury beauty swatch showcase",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "是否适用于唇釉、眼影或气垫？", Answer: "适用。口红与唇釉契合度最高，眼影与腮红也可通过补充指令调整涂抹笔触。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Can I use it for lip gloss or cream blush?", Answer: "Yes. It works smoothly across lipsticks, glosses, and creamy color cosmetics."},
			},
			SortOrder: 110,
		},
		{
			Slug:               "handbag-street-style",
			TitleZh:            "阳光街角手袋特写",
			TitleEn:            "Sunlit Street Style Handbag",
			HeadlineZh:         "腰际低机位跟拍都市步伐，让包袋成为整条街的视觉焦点",
			HeadlineEn:         "Hip-Height Sunlit Street Tracking Shot for Handbags",
			SummaryZh:          "午后柔和暖阳洒落街角，镜头以腰际黄金构图稳步跟随手提或斜挎包袋摆动，清晰展现皮质纹理、五金光泽与上身比例。",
			SummaryEn:          "Golden-hour urban street shot framed at hip height, keeping your handbag centered in motion to highlight leather grain, hardware, and scale.",
			Categories:         []string{"fashion", "ecommerce"},
			HeatStage:          "rising",
			Plays:              116800,
			Likes:              9120,
			NewToday:           false,
			PublishedAge:       9 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "person", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("handbag-street-style", "街头手袋跟拍镜头", 5000, 720, 1280, 116800, 9120, dMonth),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Editorial street-style handbag commercial following @Video hip-height tracking motion. A stylish woman carries the exact handbag from @Image1 down a sunlit European-style city sidewalk, keeping the bag centered with crisp leather grain, stitching, and subtle hardware reflections.",
			PromptZh: "参考 @Video 的腰际街拍跟拍运镜，时尚穿搭人物手提 @Image1 中的包袋行走在午后暖阳街头，画面居中聚焦包身廓形、细腻皮质纹理与五金反光。",
			StepsZh: []string{
				"上传包袋正面清晰实拍图（可保留提手与肩带结构）",
				"保持模式 A 即可自动匹配午后街拍自然光影",
				"生成高级感包袋种草与穿搭展示视频",
			},
			StepsEn: []string{
				"Upload a clear straight-on photo of your handbag",
				"Use Mode A to preserve natural golden-hour street motion",
				"Generate a street-style handbag showcase video",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "托特包、腋下包、斜挎包都支持吗？", Answer: "均支持。系统会依据上传包袋的实际大小与提手形态自然调整手提或肩背姿态。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Does it adapt to totes, clutches, and crossbody bags?", Answer: "Yes. Carry posture adapts naturally to the proportions and straps of your uploaded bag."},
			},
			SortOrder: 120,
		},
		{
			Slug:               "jewelry-on-hand",
			TitleZh:            "丝绸窗光珠宝佩戴",
			TitleEn:            "Silk Window-Light Jewelry",
			HeadlineZh:         "1:1 优雅方画幅，纤手佩戴珠宝在奶油丝绸窗光中轻缓流转",
			HeadlineEn:         "Square 1:1 Editorial Shot of Fine Jewelry Worn on Cream Silk",
			SummaryZh:          "温柔窗光漫射于奶油色真丝布面，优雅手部佩戴你的戒指、手链或腕表缓慢转动，细腻呈现金属抛光与宝石火彩。",
			SummaryEn:          "Intimate 1:1 square luxury shot where a graceful hand wearing your ring, bracelet, or watch turns slowly over cream silk in soft window light.",
			Categories:         []string{"fashion", "beauty"},
			HeatStage:          "rising",
			Plays:              112300,
			Likes:              8940,
			NewToday:           false,
			PublishedAge:       11 * day,
			AspectRatio:        "1:1",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("jewelry-on-hand", "丝绸窗光佩戴镜头", 5000, 1080, 1080, 112300, 8940, dMonth),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Square 1:1 fine jewelry macro film following @Video gentle movement. A graceful hand wearing the exact jewelry piece from @Image1 turns slowly above draped cream silk in soft natural window light, capturing authentic metallic luster and delicate gemstone sparkle.",
			PromptZh: "参考 @Video 的 1:1 优雅珠宝特写运镜，纤细手部佩戴 @Image1 中的珠宝单品在奶油色真丝褶皱上轻缓转动，柔和窗光勾勒精致金属光泽与剔透火彩。",
			StepsZh: []string{
				"上传戒指、手镯、手链或腕表的高清细节图",
				"推荐开启「微距细节」保留精致镶嵌与切面反光",
				"生成适配社交方图与商品首图的优雅佩戴视频",
			},
			StepsEn: []string{
				"Upload a sharp closeup of your ring, bracelet, or watch",
				"Enable Macro Detail to highlight metal polish and stone brilliance",
				"Generate a serene 1:1 luxury jewelry clip",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "适合戒指还是手链？", Answer: "戒指、手链、手镯与女士腕表均可自然适配，画幅为经典 1:1 质感方屏。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Does it work for both rings and bracelets?", Answer: "Yes. Rings, cuffs, chains, and dress watches all look balanced in this 1:1 square framing."},
			},
			SortOrder: 130,
		},
		{
			Slug:               "product-floating",
			TitleZh:            "零重力极简悬浮旋转",
			TitleEn:            "Zero-Gravity Floating Spin",
			HeadlineZh:         "纯净影棚柔和投影之上，商品零重力缓缓悬浮展示 360° 轮廓",
			HeadlineEn:         "Minimalist Zero-Gravity Product Levitation and Slow Turn",
			SummaryZh:          "极简美学商业视觉：你的产品轻盈悬浮于干净浅调空间中缓慢旋转，底部投下柔和圆润软影，百搭鞋服、数码、香氛与设计家居。",
			SummaryEn:          "Clean minimalist studio showcase where your product floats weightlessly in mid-air and rotates smoothly above a soft diffused shadow.",
			Categories:         []string{"creative", "tech"},
			HeatStage:          "rising",
			Plays:              128500,
			Likes:              9760,
			NewToday:           false,
			PublishedAge:       10 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("product-floating", "极简悬浮旋转镜头", 5000, 720, 1280, 128500, 9760, dMonth),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Minimalist zero-gravity studio commercial following @Video smooth levitation. The product from @Image1 floats weightlessly in mid-air against a clean softly lit studio backdrop, rotating slowly to reveal sculpted form while casting a soft rounded shadow below.",
			PromptZh: "参考 @Video 的极简零重力悬浮动效，将 @Image1 中的商品轻盈悬浮于纯净柔光影棚空间中央，缓缓优雅转动展示机身立体造型，下方映射自然圆润柔影。",
			StepsZh: []string{
				"上传轮廓干净、比例完整的单品高清图",
				"可根据品牌调性在补充指令指定纯色背景氛围",
				"生成高级极简悬浮展示视频",
			},
			StepsEn: []string{
				"Upload a clean isolated or well-framed product photo",
				"Optionally set a studio backdrop tone in Additional Details",
				"Generate a sleek minimalist floating product reveal",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "这款模板适合哪些行业？", Answer: "几乎全品类通用，尤其适合消费电子、潮鞋、小家电、香氛瓶与极简设计师品牌。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Which industries fit this minimalist template?", Answer: "It fits virtually any category—consumer tech, footwear, fragrances, and industrial design products shine."},
			},
			SortOrder: 140,
		},
		{
			Slug:               "food-pour-steam",
			TitleZh:            "热气腾腾美食倾倒特写",
			TitleEn:            "Hot Pour & Rising Steam",
			HeadlineZh:         "琥珀热饮丝滑注入杯中、袅袅热气升腾，瞬间拉满食欲氛围",
			HeadlineEn:         "Silky Hot Beverage Pour with Delicate Rising Steam",
			SummaryZh:          "温暖治愈系餐饮特写：热茶、手冲咖啡或浓汤优雅倾倒并腾起细腻白雾，柔暖晨光勾勒液面光泽，适合咖啡茶饮与餐饮品牌。",
			SummaryEn:          "Cozy culinary closeup capturing a silky hot pour with delicate rising steam in warm morning cafe light.",
			Categories:         []string{"food", "lifestyle"},
			HeatStage:          "new",
			Plays:              94600,
			Likes:              7840,
			NewToday:           false,
			PublishedAge:       4 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("food-pour-steam", "热饮倾倒蒸汽镜头", 5000, 720, 1280, 94600, 7840, dWeek),
				editsClip("coffee-morning-story", "晨间咖啡故事四镜版", 20160, 61200, 5190, dWeek),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Warm culinary commercial matching @Video slow macro framing. Rich aromatic hot liquid pours smoothly beside and into the cup or vessel from @Image1 as delicate sunlit steam curls upward on a cozy wooden cafe table with shallow depth of field.",
			PromptZh: "参考 @Video 的暖调餐饮微距镜头，温润浓郁的热饮在柔和晨光中顺滑倾注于 @Image1 器皿与杯身之中，细密白色热气袅袅升腾，营造治愈高级的味蕾氛围。",
			StepsZh: []string{
				"上传咖啡杯、茶具、挂耳包或热食单品的高清实拍图",
				"可在补充指令注明饮品类型（如手冲黑咖、抹茶拿铁或红茶）",
				"一键生成暖心美食饮品氛围视频",
			},
			StepsEn: []string{
				"Upload a clear photo of your mug, kettle, coffee bag, or hot dish",
				"Optionally mention the drink style (pour-over coffee, matcha, or tea)",
				"Generate a warm steamy food & beverage clip",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "咖啡豆、茶包或马克杯都能用吗？", Answer: "可以。既可突出杯具器皿，也能将外包装自然融入温暖桌景之中。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Can I feature coffee beans, tea tins, or mugs?", Answer: "Yes. Both beverage vessels and tabletop packaging blend smoothly into the warm cafe scene."},
			},
			SortOrder: 150,
		},
		{
			Slug:               "sneaker-street-walk",
			TitleZh:            "球鞋低机位街头迈步",
			TitleEn:            "Sneaker Low-Angle Street Walk",
			HeadlineZh:         "贴地低机位动态跟拍城市步伐，定格鞋身流畅线条与缓震细节",
			HeadlineEn:         "Low-Angle Urban Tracking Shot and Mid-Step Sneaker Closeup",
			SummaryZh:          "紧贴城市路面低角度跟拍球鞋行进动势，紧接抬脚落地的近景特写，利落呈现鞋面拼色、中底质感与街头潮流张力。",
			SummaryEn:          "Dynamic low-angle city street tracking shot following your sneakers in motion before a crisp mid-step closeup highlighting sole and upper details.",
			Categories:         []string{"fashion", "ecommerce"},
			HeatStage:          "cooling",
			Plays:              109300,
			Likes:              8270,
			NewToday:           false,
			PublishedAge:       18 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("sneaker-street-walk", "低机位街头跟拍镜头", 5000, 720, 1280, 109300, 8270, dMonth),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Energetic low-angle sneaker commercial matching @Video ground-level tracking shot. The exact sneakers from @Image1 stride crisply across sunlit urban pavement, transitioning into a sharp mid-step closeup showcasing colorway panels, laces, and sculpted midsole texture.",
			PromptZh: "参考 @Video 的贴地低机位街头跟拍运镜，将 @Image1 中的鞋款穿行于阳光都市路面之上，紧接迈步瞬间的利落近景特写，清晰展现鞋面拼色、鞋带与中底线条。",
			StepsZh: []string{
				"上传球鞋侧面或四分之三角度的高清实拍图",
				"保持模式 A 复刻经典低机位街拍跟拍节奏",
				"生成潮流鞋履动态上脚广告短片",
			},
			StepsEn: []string{
				"Upload a crisp side or three-quarter photo of your sneaker",
				"Keep Mode A to replicate the low-angle urban stride tracking",
				"Generate a kinetic streetwear footwear showcase",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "单只鞋侧面图可以生成双脚上脚效果吗？", Answer: "可以。单只清晰侧面棚拍图即可精准保持配色与鞋型特征。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Does a single side-profile shoe photo work?", Answer: "Yes. A clear side profile gives the model strong geometry and colorway fidelity."},
			},
			SortOrder: 160,
		},
		{
			Slug:               "morning-routine",
			TitleZh:            "清晨日光居家生活感",
			TitleEn:            "Sunlit Morning Routine",
			HeadlineZh:         "柔和晨光透过百叶窗洒满桌面，让产品自然融入松弛日常",
			HeadlineEn:         "Warm Morning Window Light Lifestyle & Home Showcase",
			SummaryZh:          "自带松弛感的生活方式镜头组，包含晨光日常、居家陈列与俯拍平铺三种切换视角，适合家居好物、香薰、护肤与精品咖啡。",
			SummaryEn:          "Relaxed sunlit lifestyle template pairing morning routine, home vignette, and overhead flat-lay clips for effortless everyday storytelling.",
			Categories:         []string{"lifestyle", "food"},
			HeatStage:          "new",
			Plays:              89400,
			Likes:              7350,
			NewToday:           false,
			PublishedAge:       5 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("morning-routine", "晨间日光日常镜头", 5000, 720, 1280, 89400, 7350, dWeek),
				refvidClip("product-lifestyle-home", "居家柔光陈列镜头", 5000, 720, 1280, 76800, 6120, dMonth),
				refvidClip("product-flat-lay", "桌面美学俯拍镜头", 5000, 720, 1280, 72100, 5890, dMonth),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Serene sunlit morning lifestyle clip following @Video gentle camera drift. Soft golden window shadows fall across a tidy wooden bedside or kitchen counter where the product from @Image1 sits naturally among everyday accents with warm authentic color grading.",
			PromptZh: "参考 @Video 的温柔晨光生活感运镜，清透金色窗影斜洒在整洁温润的居家台面上，@Image1 中的产品自然融入日常陈列氛围，画面松弛治愈且色调高级。",
			StepsZh: []string{
				"上传家居、香薰、护肤或饮品实拍图",
				"在三个生活感参考镜头间自由切换（日常/居家/俯拍）",
				"一键生成自然治愈系生活方式短视频",
			},
			StepsEn: []string{
				"Upload a photo of your home, beauty, or lifestyle item",
				"Switch freely among Morning Routine, Home Vignette, and Flat-Lay clips",
				"Generate a warm everyday lifestyle reel",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "三个参考镜头有什么区别？", Answer: "分别为晨间动态手部互动、居家静物柔光陈列与极简俯拍构图，可按需一键切换。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "How do the three reference clips differ?", Answer: "You can choose between an active morning routine shot, a calm home tabletop vignette, or a crisp overhead flat-lay."},
			},
			SortOrder: 170,
		},
		{
			Slug:               "product-christmas-gift",
			TitleZh:            "节日礼盒惊喜开启",
			TitleEn:            "Holiday Gift Box Reveal",
			HeadlineZh:         "星光礼树与霓虹大促双氛围切换，礼盒轻启主角惊艳登场",
			HeadlineEn:         "Festive Gift Box Unboxing & Holiday Campaign Reveal",
			SummaryZh:          "专为圣诞、年末礼赠与大促节点打造的营销模板，内置圣诞星光开盒、黑五霓虹大促与节日礼赠故事三款镜头，即刻点亮转化氛围。",
			SummaryEn:          "Festive campaign template featuring a glowing Christmas gift box lift, neon holiday showcase, and multi-shot gifting edit.",
			Categories:         []string{"holiday", "ecommerce"},
			HeatStage:          "rising",
			Plays:              136200,
			Likes:              11040,
			NewToday:           false,
			PublishedAge:       32 * day,
			AspectRatio:        "9:16",
			ReplacementDefault: "product",
			ReplacementChoices: []string{"product", "background"},
			Clips: []AIVideoTemplateClip{
				refvidClip("product-christmas-gift", "圣诞星光礼盒镜头", 5000, 720, 1280, 136200, 11040, dEarlier),
				refvidClip("product-black-friday", "黑五霓虹大促镜头", 5000, 720, 1280, 121500, 9640, dEarlier),
				editsClip("perfume-gift-story", "节日礼赠故事混剪", 20160, 84300, 6810, dEarlier),
			},
			Slots:   singleProductSlots(),
			Options: standardTemplateOptions(),
			PromptEn: "Festive holiday gift reveal matching @Video warm cinematic push-in. Beneath glowing golden bokeh lights, the lid of a refined wrapped gift box lifts gently to unveil the exact product from @Image1 bathed in celebratory warm rim lighting with crisp label clarity.",
			PromptZh: "参考 @Video 的节日礼赠暖光推镜，在璀璨星光与温暖氛围光斑映衬下，精致丝带礼盒缓缓开启，@Image1 中的核心产品作为惊喜主角惊艳亮相，质感闪耀动人。",
			StepsZh: []string{
				"上传节日礼盒、单品或限定套装高清产品图",
				"在圣诞开盒、黑五霓虹与礼赠混剪三款镜头中挑选所需氛围",
				"生成高转化节日营销推广短视频",
			},
			StepsEn: []string{
				"Upload a crisp photo of your holiday product or gift set",
				"Choose between Christmas Gift Box, Neon Promo, or Holiday Story clips",
				"Generate a festive seasonal campaign video",
			},
			FAQZh: []AIVideoTemplateQA{
				{Question: "除了圣诞节，其他大促节点也能用吗？", Answer: "可以。切换到第二支霓虹大促镜头，或在模式 B 中自定义新春、情人节、周年庆氛围即可。"},
			},
			FAQEn: []AIVideoTemplateQA{
				{Question: "Can this work for non-Christmas campaigns too?", Answer: "Yes. Switch to the Neon Promo clip or customize the seasonal setting in Mode B for Lunar New Year, Valentine's, or store anniversaries."},
			},
			SortOrder: 180,
		},
	}
}
