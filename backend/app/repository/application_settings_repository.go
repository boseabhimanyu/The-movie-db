package repository

import (
	"context"

	"movie-app/models"
)

type ApplicationSettingsRepository interface {
	Get(ctx context.Context) (*models.ApplicationSettings, error)
	EnsureDefaults(ctx context.Context) error
	UpdateRegistrationEnabled(ctx context.Context, enabled bool, updatedBy string) error
	UpdateTwoFactorEnabled(ctx context.Context, enabled bool, updatedBy string) error
	UpdateLoginIdentifiers(ctx context.Context, primaryEmail bool, username bool, phone bool, updatedBy string) error
	UpdateMenuMaxDepth(ctx context.Context, top int, left int, bottom int, updatedBy string) error
	UpdateUnverifiedMaxReviews(ctx context.Context, maxReviews int, updatedBy string) error
	UpdateDailyReportLimit(ctx context.Context, limit int, updatedBy string) error
	UpdateStreamingEnabled(ctx context.Context, enabled bool, updatedBy string) error
	UpdateStreamingSetupMode(ctx context.Context, mode string, updatedBy string) error
}
