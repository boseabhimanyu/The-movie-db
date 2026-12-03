package repository

import (
	"context"
	"time"

	"movie-app/models"
)

type AuditLogListFilter struct {
	Action   *models.AuditAction
	ActorID  string
	TargetID string
	From     *time.Time
	To       *time.Time
	Skip     int64
	Limit    int64
}

type AuditRepository interface {
	Insert(ctx context.Context, entry *models.AuditLog) error
	UpsertModerationHit(ctx context.Context, dedupKey string, windowStart time.Time, entry *models.AuditLog) error
	List(ctx context.Context, filter AuditLogListFilter) ([]*models.AuditLog, int64, error)
}
