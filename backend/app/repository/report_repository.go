package repository

import (
	"context"
	"movie-app/models"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type ReportFilter struct {
	Status        models.ReportStatus
	TargetType    models.ReportTargetType
	Reason        models.ReportReason
	TargetOwnerID string
	Search        string // matches reportCode
	Page          int
	Limit         int
}

type ReportRepository interface {
	Create(ctx context.Context, report *models.Report) (*models.Report, error)
	FindByID(ctx context.Context, id string) (*models.Report, error)
	FindByCode(ctx context.Context, code string) (*models.Report, error)
	HasOpenReport(ctx context.Context, reporterID string, targetType models.ReportTargetType, targetID string) (bool, error)
	CountRecentByReporter(ctx context.Context, reporterID string, since time.Time) (int64, error)
	CountOpenByTarget(ctx context.Context, targetType models.ReportTargetType, targetID bson.ObjectID) (int64, error)
	List(ctx context.Context, filter ReportFilter) ([]models.Report, int64, error)
	UpdateResolution(
		ctx context.Context,
		reportID string,
		status models.ReportStatus,
		actionTaken models.ReportAction,
		resolutionNote string,
		reviewedBy bson.ObjectID,
		resolvedAt *time.Time,
	) (*models.Report, error)
	CloseOpenDuplicates(
		ctx context.Context,
		excludeReportID bson.ObjectID,
		targetType models.ReportTargetType,
		targetID bson.ObjectID,
		status models.ReportStatus,
		actionTaken models.ReportAction,
		resolutionNote string,
		reviewedBy bson.ObjectID,
		resolvedAt time.Time,
	) (int64, error)
}
