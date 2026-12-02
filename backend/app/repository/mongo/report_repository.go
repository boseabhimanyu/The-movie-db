package mongo

import (
	"context"
	"math"
	"movie-app/apperrors"
	"movie-app/models"
	"movie-app/repository"
	"regexp"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type reportRepository struct {
	col *mongo.Collection
}

func NewReportRepository(db *mongo.Database) repository.ReportRepository {
	return &reportRepository{
		col: db.Collection("reports"),
	}
}

func (r *reportRepository) Create(ctx context.Context, report *models.Report) (*models.Report, error) {
	now := time.Now().UTC()
	report.ID = bson.NewObjectID()
	report.Status = models.ReportStatusPending
	report.ActionTaken = models.ReportActionNone
	report.CreatedAt = now
	report.UpdatedAt = now

	if _, err := r.col.InsertOne(ctx, report); err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return nil, apperrors.ErrDuplicateOpenReport
		}
		return nil, err
	}

	return report, nil
}

func (r *reportRepository) FindByID(ctx context.Context, id string) (*models.Report, error) {
	oid, err := bson.ObjectIDFromHex(id)
	if err != nil {
		return nil, mongo.ErrNoDocuments
	}

	var report models.Report
	if err := r.col.FindOne(ctx, bson.M{"_id": oid}).Decode(&report); err != nil {
		return nil, err
	}
	return &report, nil
}

func (r *reportRepository) FindByCode(ctx context.Context, code string) (*models.Report, error) {
	var report models.Report
	if err := r.col.FindOne(ctx, bson.M{"reportCode": strings.ToUpper(strings.TrimSpace(code))}).Decode(&report); err != nil {
		return nil, err
	}
	return &report, nil
}

func (r *reportRepository) HasOpenReport(
	ctx context.Context,
	reporterID string,
	targetType models.ReportTargetType,
	targetID string,
) (bool, error) {
	repOID, err := bson.ObjectIDFromHex(reporterID)
	if err != nil {
		return false, apperrors.ErrInvalidReportInput
	}
	tgtOID, err := bson.ObjectIDFromHex(targetID)
	if err != nil {
		return false, apperrors.ErrInvalidReportInput
	}

	count, err := r.col.CountDocuments(ctx, bson.M{
		"reporterId": repOID,
		"targetType": targetType,
		"targetId":   tgtOID,
		"status": bson.M{
			"$in": bson.A{models.ReportStatusPending, models.ReportStatusUnderReview},
		},
	})
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

func (r *reportRepository) CountOpenByTarget(
	ctx context.Context,
	targetType models.ReportTargetType,
	targetID bson.ObjectID,
) (int64, error) {
	return r.col.CountDocuments(ctx, bson.M{
		"targetType": targetType,
		"targetId":   targetID,
		"status": bson.M{
			"$in": bson.A{models.ReportStatusPending, models.ReportStatusUnderReview},
		},
	})
}

func (r *reportRepository) List(
	ctx context.Context,
	filter repository.ReportFilter,
) ([]models.Report, int64, error) {
	query := bson.M{}
	var andConditions []bson.M

	if filter.Status.IsValid() {
		query["status"] = filter.Status
	}

	if tt := strings.TrimSpace(string(filter.TargetType)); tt != "" {
		andConditions = append(andConditions, bson.M{
			"$or": bson.A{
				bson.M{"targetType": tt},
				bson.M{"target_type": tt},
			},
		})
	}

	if filter.Reason != "" {
		query["reason"] = filter.Reason
	}

	if filter.TargetOwnerID != "" {
		if ownerOID, err := bson.ObjectIDFromHex(filter.TargetOwnerID); err == nil {
			query["targetOwnerId"] = ownerOID
		} else {
			return []models.Report{}, 0, nil
		}
	}

	if s := strings.TrimSpace(filter.Search); s != "" {
		escaped := regexp.QuoteMeta(s)
		andConditions = append(andConditions, bson.M{
			"$or": bson.A{
				bson.M{"report_code": bson.M{"$regex": escaped, "$options": "i"}},
				bson.M{"reportCode": bson.M{"$regex": escaped, "$options": "i"}},
			},
		})
	}

	if len(andConditions) > 0 {
		query["$and"] = andConditions
	}

	total, err := r.col.CountDocuments(ctx, query)
	if err != nil {
		return nil, 0, err
	}

	page := max(1, filter.Page)
	limit := min(100, max(1, filter.Limit))
	skip := int64((page - 1) * limit)

	opts := options.Find().
		SetSort(bson.D{{Key: "createdAt", Value: -1}}).
		SetSkip(skip).
		SetLimit(int64(limit))

	cursor, err := r.col.Find(ctx, query, opts)
	if err != nil {
		return nil, 0, err
	}
	defer cursor.Close(ctx)

	var reports []models.Report
	if err := cursor.All(ctx, &reports); err != nil {
		return nil, 0, err
	}
	if reports == nil {
		reports = []models.Report{}
	}

	return reports, total, nil
}

func (r *reportRepository) UpdateResolution(
	ctx context.Context,
	reportID string,
	status models.ReportStatus,
	actionTaken models.ReportAction,
	resolutionNote string,
	reviewedBy bson.ObjectID,
	resolvedAt *time.Time,
) (*models.Report, error) {
	oid, err := bson.ObjectIDFromHex(reportID)
	if err != nil {
		return nil, mongo.ErrNoDocuments
	}

	now := time.Now().UTC()
	setFields := bson.M{
		"status":         status,
		"actionTaken":    actionTaken,
		"resolutionNote": resolutionNote,
		"reviewedBy":     reviewedBy,
		"updatedAt":      now,
	}

	update := bson.M{"$set": setFields}
	if resolvedAt != nil {
		setFields["resolvedAt"] = *resolvedAt
	} else {
		update["$unset"] = bson.M{"resolvedAt": ""}
	}

	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)
	var updated models.Report
	if err := r.col.FindOneAndUpdate(ctx, bson.M{"_id": oid}, update, opts).Decode(&updated); err != nil {
		return nil, err
	}

	return &updated, nil
}

func (r *reportRepository) CloseOpenDuplicates(
	ctx context.Context,
	excludeReportID bson.ObjectID,
	targetType models.ReportTargetType,
	targetID bson.ObjectID,
	status models.ReportStatus,
	actionTaken models.ReportAction,
	resolutionNote string,
	reviewedBy bson.ObjectID,
	resolvedAt time.Time,
) (int64, error) {
	filter := bson.M{
		"_id":        bson.M{"$ne": excludeReportID},
		"targetType": targetType,
		"targetId":   targetID,
		"status": bson.M{
			"$in": bson.A{models.ReportStatusPending, models.ReportStatusUnderReview},
		},
	}

	update := bson.M{
		"$set": bson.M{
			"status":         status,
			"actionTaken":    actionTaken,
			"resolutionNote": resolutionNote,
			"reviewedBy":     reviewedBy,
			"resolvedAt":     resolvedAt,
			"updatedAt":      resolvedAt,
		},
	}

	res, err := r.col.UpdateMany(ctx, filter, update)
	if err != nil {
		return 0, err
	}
	return res.ModifiedCount, nil
}

func CalcTotalPages(total int64, limit int) int {
	if limit <= 0 || total == 0 {
		return 1
	}
	return int(math.Ceil(float64(total) / float64(limit)))
}

func (r *reportRepository) CountRecentByReporter(
	ctx context.Context,
	reporterID string,
	since time.Time,
) (int64, error) {
	reporterOID, err := bson.ObjectIDFromHex(reporterID)
	if err != nil {
		return 0, err
	}

	return r.col.CountDocuments(ctx, bson.M{
		"reporter_id": reporterOID,
		"created_at":  bson.M{"$gte": since},
	})
}
