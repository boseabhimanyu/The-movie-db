package models

import (
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type ReportTargetType string

const (
	ReportTargetUser   ReportTargetType = "user"
	ReportTargetReview ReportTargetType = "review"
)

func (t ReportTargetType) IsValid() bool {
	return t == ReportTargetUser || t == ReportTargetReview
}

type ReportReason string

const (
	// Shared reasons
	ReportReasonSpam       ReportReason = "spam"
	ReportReasonHarassment ReportReason = "harassment"
	ReportReasonHateSpeech ReportReason = "hate_speech"
	ReportReasonOther      ReportReason = "other"

	// Review-specific reasons
	ReportReasonSpoilers      ReportReason = "spoilers"
	ReportReasonInappropriate ReportReason = "inappropriate_content"
	ReportReasonOffTopic      ReportReason = "off_topic"

	// User-profile-specific reasons
	ReportReasonInappropriateAvatar ReportReason = "inappropriate_avatar"
	ReportReasonOffensiveProfile    ReportReason = "offensive_bio_or_username"
	ReportReasonImpersonation       ReportReason = "impersonation"
)

func IsValidReportReason(targetType ReportTargetType, reason ReportReason) bool {
	switch targetType {
	case ReportTargetReview:
		switch reason {
		case ReportReasonSpam,
			ReportReasonSpoilers,
			ReportReasonHarassment,
			ReportReasonHateSpeech,
			ReportReasonInappropriate,
			ReportReasonOffTopic,
			ReportReasonOther:
			return true
		}
	case ReportTargetUser:
		switch reason {
		case ReportReasonInappropriateAvatar,
			ReportReasonOffensiveProfile,
			ReportReasonHarassment,
			ReportReasonHateSpeech,
			ReportReasonSpam,
			ReportReasonImpersonation,
			ReportReasonOther:
			return true
		}
	}
	return false
}

type ReportStatus string

const (
	ReportStatusPending     ReportStatus = "pending"
	ReportStatusUnderReview ReportStatus = "under_review"
	ReportStatusResolved    ReportStatus = "resolved"
	ReportStatusDismissed   ReportStatus = "dismissed"
)

func (s ReportStatus) IsValid() bool {
	switch s {
	case ReportStatusPending, ReportStatusUnderReview, ReportStatusResolved, ReportStatusDismissed:
		return true
	}
	return false
}

type ReportAction string

const (
	ReportActionNone           ReportAction = "none"
	ReportActionReviewDeleted  ReportAction = "review_deleted"
	ReportActionProfileCleared ReportAction = "profile_cleared"
	ReportActionUserWarned     ReportAction = "user_warned"
	ReportActionUserSuspended  ReportAction = "user_suspended"
)

func (a ReportAction) IsValid() bool {
	switch a {
	case ReportActionNone,
		ReportActionReviewDeleted,
		ReportActionProfileCleared,
		ReportActionUserWarned,
		ReportActionUserSuspended:
		return true
	}
	return false
}

type Report struct {
	ID             bson.ObjectID    `bson:"_id,omitempty" json:"id"`
	ReportCode     string           `bson:"report_code" json:"reportCode"`
	ReporterID     bson.ObjectID    `bson:"reporter_id" json:"reporterId"`
	TargetType     ReportTargetType `bson:"target_type" json:"targetType"`
	TargetID       bson.ObjectID    `bson:"target_id" json:"targetId"`
	TargetOwnerID  bson.ObjectID    `bson:"target_owner_id" json:"targetOwnerId"`
	Reason         ReportReason     `bson:"reason" json:"reason"`
	Description    string           `bson:"description,omitempty" json:"description,omitempty"`
	TargetSnapshot bson.M           `bson:"target_snapshot" json:"targetSnapshot"`
	Status         ReportStatus     `bson:"status" json:"status"`
	ActionTaken    ReportAction     `bson:"action_taken" json:"actionTaken"`
	ResolutionNote string           `bson:"resolution_note,omitempty" json:"resolutionNote,omitempty"`
	ReviewedBy     *bson.ObjectID   `bson:"reviewed_by,omitempty" json:"reviewedBy,omitempty"`
	ResolvedAt     *time.Time       `bson:"resolved_at,omitempty" json:"resolvedAt,omitempty"`
	CreatedAt      time.Time        `bson:"created_at" json:"createdAt"`
	UpdatedAt      time.Time        `bson:"updated_at" json:"updatedAt"`
}
