package repository

import (
	"context"

	"movie-app/models"
)

type StreamingRepository interface {
	GetCached(ctx context.Context, mediaType string, tmdbID int) (*models.StreamingAvailabilityCache, error)
	UpsertCache(ctx context.Context, entry *models.StreamingAvailabilityCache) error
	TryConsumeQuota(ctx context.Context, monthlyCap int) (bool, error)
	GetMonthlyUsage(ctx context.Context, monthlyCap int) (models.StreamingMonthlyUsage, error)
}
