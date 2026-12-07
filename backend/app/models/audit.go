package models

import (
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type AuditAction string

const (
	// Admin Customer Profile & Account Actions
	AuditActionAdminUserUpdated       AuditAction = "admin.user.updated"
	AuditActionAdminUserStatusChanged AuditAction = "admin.user.status_changed"
	AuditActionAdminUserPasswordReset AuditAction = "admin.user.password_reset"
	AuditActionAdminUser2FAReset      AuditAction = "admin.user.2fa_reset"

	// Customer Self-Service Account Actions
	AuditActionUserSelfDeleted AuditAction = "user.self_deleted"

	// Review Deletion (excludes spoiler-only updates)
	AuditActionReviewDeleted AuditAction = "review.deleted"

	// Word Moderation Triggers (deduplicated)
	AuditActionModerationWordBlocked AuditAction = "moderation.word_blocked"
)

type AuditActorType string

const (
	AuditActorAdmin  AuditActorType = "admin"
	AuditActorUser   AuditActorType = "user"
	AuditActorSystem AuditActorType = "system"
)

type AuditTargetType string

const (
	AuditTargetUser       AuditTargetType = "user"
	AuditTargetReview     AuditTargetType = "review"
	AuditTargetModeration AuditTargetType = "moderation"
)

type AuditActor struct {
	ID        string         `bson:"id,omitempty" json:"id,omitempty"`
	Username  string         `bson:"username,omitempty" json:"username,omitempty"`
	Type      AuditActorType `bson:"type" json:"type"`
	IPAddress string         `bson:"ip_address,omitempty" json:"ipAddress,omitempty"`
	UserAgent string         `bson:"user_agent,omitempty" json:"userAgent,omitempty"`
}

type AuditTarget struct {
	ID    string          `bson:"id,omitempty" json:"id,omitempty"`
	Type  AuditTargetType `bson:"type" json:"type"`
	Label string          `bson:"label,omitempty" json:"label,omitempty"`
}

type AuditFieldChange struct {
	Old any `bson:"old" json:"old"`
	New any `bson:"new" json:"new"`
}

type AuditLog struct {
	ID            bson.ObjectID               `bson:"_id,omitempty" json:"id"`
	Action        AuditAction                 `bson:"action" json:"action"`
	Actor         AuditActor                  `bson:"actor" json:"actor"`
	Target        AuditTarget                 `bson:"target" json:"target"`
	Changes       map[string]AuditFieldChange `bson:"changes,omitempty" json:"changes,omitempty"`
	Metadata      map[string]any              `bson:"metadata,omitempty" json:"metadata,omitempty"`
	DedupKey      string                      `bson:"dedup_key,omitempty" json:"-"`
	HitCount      int                         `bson:"hit_count" json:"hitCount"`
	LastAttemptAt time.Time                   `bson:"last_attempt_at" json:"lastAttemptAt"`
	CreatedAt     time.Time                   `bson:"created_at" json:"createdAt"`
}
