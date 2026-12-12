package database

import (
	"errors"
	"fmt"

	"gorm.io/gorm"
)

const (
	studioV1871AnchorVersion  int64 = 55
	studioV1871AnchorName           = "provider_catalog_source"
	studioV1871AnchorChecksum       = "sha256:provider-catalog-source-v55"

	studioV1871YingceAnchorVersion  int64 = 5
	studioV1871YingceAnchorName           = "ai_video_templates"
	studioV1871YingceAnchorChecksum       = "sha256:ai-video-templates-v5-20261127"

	studioV1871SyncVersion  int64 = 122
	studioV1871SyncName           = "mye_upstream_schema_sync"
	studioV1871SyncChecksum       = "sha256:mye-upstream-schema-sync-v122-20261212"
)

type legacyMigrationRecord struct {
	version  int64
	name     string
	checksum string
}

// studioV1871LegacyTail preserves the exact v55–v121 migration ledger deployed
// on merge/yc-studio-v1871 databases so upgrading to mye/main does not fail
// checksum validation before running the MYE-only schema additions in v122.
var studioV1871LegacyTail = []legacyMigrationRecord{
	{55, "provider_catalog_source", "sha256:provider-catalog-source-v55"},
	{56, "sql_perf_indexes", "sha256:sql-perf-indexes-v56-20261016"},
	{57, "canvas_multi_session_sync", "sha256:canvas-multi-session-sync-v57"},
	{58, "agent_memory_proposals", "sha256:agent-memory-proposals-v58"},
	{59, "channel_model_protocol_length", "sha256:channel-model-protocol-length-v59"},
	{60, "user_feedbacks", "sha256:user-feedbacks-v60-20261020"},
	{61, "drama_production", "sha256:drama-production-v61-20261024"},
	{62, "drama_shot_segments", "sha256:drama-shot-segments-v62-20261024"},
	{63, "drama_job_attempts", "sha256:drama-job-attempts-v63-20261024"},
	{64, "drama_media_release", "sha256:drama-media-release-v64-20261024"},
	{65, "drama_shot_transition", "sha256:drama-shot-transition-v65-20261025"},
	{66, "drama_prompt_overrides", "sha256:drama-prompt-overrides-v66-20261025"},
	{67, "drama_segment_production", "sha256:drama-segment-production-v67-20261026"},
	{68, "drama_segment_revision", "sha256:drama-segment-revision-v68-20261026"},
	{69, "storage_products", "sha256:storage-products-v69-20261026"},
	{70, "resource_offload_jobs", "sha256:resource-offload-jobs-v70-20261026"},
	{71, "drama_segment_mode", "sha256:drama-segment-mode-v71-20261026"},
	{72, "referral_center", "sha256:referral-center-v72-20261027"},
	{73, "drama_episode_source_format", "sha256:drama-episode-source-format-v73-20261027"},
	{74, "drama_segment_references", "sha256:drama-segment-references-v74-20261027"},
	{75, "user_groups_pricing_currency", "sha256:user-groups-pricing-currency-v75-20261028"},
	{76, "agent_memory_document_skill_discovery", "sha256:agent-memory-document-skill-discovery-v76-20261028"},
	{77, "agent_memory_document_columns", "sha256:agent-memory-document-columns-v77-20261028"},
	{78, "drama_cast_voice_looks", "sha256:drama-cast-voice-looks-v78-20261101"},
	{79, "ecommerce_agent_and_knowledge", "sha256:ecommerce-agent-and-knowledge-v79-20261101"},
	{80, "payment_order_charge_method", "sha256:payment-order-charge-method-v80-20261104"},
	{81, "ark_portrait_assets", "sha256:ark-portrait-assets-v81-20261104"},
	{82, "token_cache_write_price", "sha256:token-cache-write-price-v82-20261105"},
	{83, "skill_admin_edits", "sha256:skill-admin-edits-v83-20261105"},
	{84, "token_price_rules", "sha256:token-price-rules-v84-20261105"},
	{85, "pose_library", "sha256:pose-library-v85-20261105"},
	{86, "ark_asset_groups", "sha256:ark-asset-groups-v86-20261105"},
	{87, "inspiration_feed", "sha256:inspiration-feed-v87-20261105"},
	{88, "reference_video_billing", "sha256:reference-video-billing-v88-20261106"},
	{89, "reference_video_cost_price", "sha256:reference-video-cost-price-v89-20261106"},
	{90, "drama_draft_form", "sha256:drama-draft-form-v90-20261106"},
	{91, "email_logs_and_notifications", "sha256:email-logs-and-notifications-v91-20261106"},
	{92, "drama_reference_controls", "sha256:drama-reference-controls-v92"},
	{93, "ecommerce_video_replication", "sha256:ecommerce-video-replication-v93-20261108"},
	{94, "ecommerce_round_history", "sha256:ecommerce-round-history-v94-20261109"},
	{95, "drama_cast_styles_import", "sha256:drama-cast-styles-import-v95"},
	{96, "ark_private_asset_binding_identity", "sha256:ark-private-asset-binding-identity-v96"},
	{97, "canvas_unified_text_nodes", canvasNodeModelChecksum},
	{98, "channel_websites", "sha256:channel-websites-v98-20261110"},
	{99, "api_log_generation_content", "sha256:api-log-generation-content-v99"},
	{100, "site_traffic_events", "sha256:site-traffic-events-v100-20261111"},
	{101, "agent_mcp_connections", "sha256:agent-mcp-connections-v101"},
	{102, "creation_conversation_history", "sha256:creation-conversation-history-v102"},
	{103, "ecommerce_video_replication", "sha256:ecommerce-video-replication-v103-20261112"},
	{104, "wechat_oauth", "sha256:wechat-oauth-v104-20261113"},
	{105, "mcp_tenant_boundaries", "sha256:mcp-tenant-boundaries-v105"},
	{106, "agent_storage_limits", "sha256:agent-storage-limits-v106"},
	{107, "image_usage_billing", "sha256:image-usage-billing-v107"},
	{108, "team_workspaces", "sha256:team-workspaces-v108"},
	{109, "company_workgroups", "sha256:company-workgroups-v109"},
	{110, "shared_workspace_content", "sha256:shared-workspace-content-v110"},
	{111, "model_protocol_releases", "sha256:model-protocol-releases-v111"},
	{112, "cloud_agent_history_archives", "sha256:cloud-agent-history-archives-v112-20261123"},
	{113, "redeem_batch_limits_and_capability_pools", "sha256:redeem-batch-limits-and-capability-pools-v113-20261125"},
	{114, "drama_cast_category", "sha256:drama-cast-category-v114"},
	{115, "drama_episode_rewrite_review", "sha256:drama-episode-rewrite-review-v115"},
	{116, "api_log_protocol_snapshot", "sha256:api-log-protocol-snapshot-v116"},
	{117, "drama_episode_novel_dialogue_mode", "sha256:drama-episode-novel-dialogue-mode-v117"},
	{118, "drama_episode_source_windows", "sha256:drama-episode-source-windows-v118"},
	{119, "drama_settings_presets", "sha256:drama-settings-presets-v119"},
	{120, "drama_video_edit_points", "sha256:drama-video-edit-points-v120"},
	{121, "creative_mcp_market_templates", "sha256:creative-mcp-market-templates-v121"},
}

var myeOnlyMigrationVersions = []int64{
	55, 56, 57, 58, 59,
	64, 65, 66, 69, 70, 71, 72,
	79, 80, 82, 83, 87, 97, 98,
	106, 107, 118, 130, 131,
}

func isLegacyStudioV1871Schema(db *gorm.DB) (bool, error) {
	if !db.Migrator().HasTable(&schemaMigration{}) {
		return false, nil
	}
	var row schemaMigration
	err := db.First(&row, "version = ?", studioV1871AnchorVersion).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("读取数据库迁移 %d：%w", studioV1871AnchorVersion, err)
	}
	return row.Name == studioV1871AnchorName && row.Checksum == studioV1871AnchorChecksum, nil
}

func studioV1871MigrationPlan(base []migration) []migration {
	byName := make(map[string]func(*gorm.DB) error, len(schemaMigrations))
	byVersion := make(map[int64]migration, len(schemaMigrations))
	for _, item := range schemaMigrations {
		byVersion[item.version] = item
		if _, exists := byName[item.name]; !exists {
			byName[item.name] = item.apply
		}
	}

	plan := make([]migration, 0, 54+len(studioV1871LegacyTail)+1)
	for _, item := range base {
		if item.version <= 54 {
			plan = append(plan, item)
		}
	}
	noop := func(*gorm.DB) error { return nil }
	for _, legacy := range studioV1871LegacyTail {
		apply := byName[legacy.name]
		if apply == nil {
			apply = noop
		}
		plan = append(plan, migration{
			version:  legacy.version,
			name:     legacy.name,
			checksum: legacy.checksum,
			apply:    apply,
		})
	}
	plan = append(plan, migration{
		version:  studioV1871SyncVersion,
		name:     studioV1871SyncName,
		checksum: studioV1871SyncChecksum,
		apply: func(tx *gorm.DB) error {
			for _, ver := range myeOnlyMigrationVersions {
				item, ok := byVersion[ver]
				if !ok {
					return fmt.Errorf("缺少上游同步迁移定义 v%d", ver)
				}
				if err := item.apply(tx); err != nil {
					return fmt.Errorf("同步上游迁移 v%d（%s）：%w", item.version, item.name, err)
				}
			}
			return nil
		},
	})
	return plan
}

func yingceMigrationsForDatabase(db *gorm.DB) ([]migration, error) {
	if !db.Migrator().HasTable(&yingceSchemaMigration{}) {
		return append([]migration(nil), yingceSchemaMigrations...), nil
	}
	var row yingceSchemaMigration
	err := db.First(&row, "version = ?", studioV1871YingceAnchorVersion).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return append([]migration(nil), yingceSchemaMigrations...), nil
	}
	if err != nil {
		return nil, fmt.Errorf("读取出彩数据库迁移 %d：%w", studioV1871YingceAnchorVersion, err)
	}
	if row.Name != studioV1871YingceAnchorName || row.Checksum != studioV1871YingceAnchorChecksum {
		return append([]migration(nil), yingceSchemaMigrations...), nil
	}
	noop := func(*gorm.DB) error { return nil }
	plan := make([]migration, 0, len(yingceSchemaMigrations)+2)
	for _, item := range yingceSchemaMigrations {
		if item.version <= 4 {
			plan = append(plan, item)
		}
	}
	plan = append(plan,
		migration{version: 5, name: studioV1871YingceAnchorName, checksum: studioV1871YingceAnchorChecksum, apply: noop},
		migration{version: 6, name: "home_featured_works", checksum: "sha256:home-featured-works-v6-20261127", apply: noop},
		migration{version: 7, name: "membership_cards", checksum: "sha256:yingce-membership-cards-v1", apply: migrateMembershipCards},
	)
	return plan, nil
}
