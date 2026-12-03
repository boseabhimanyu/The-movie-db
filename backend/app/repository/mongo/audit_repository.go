package mongo

import (
	"context"
	"strings"
	"time"

	"movie-app/models"
	"movie-app/repository"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

const auditLogCollection = "audit_logs"

type AuditRepository struct {
	collection *mongo.Collection
}

func NewAuditRepository(db *mongo.Database) repository.AuditRepository {
	return &AuditRepository{
		collection: db.Collection(auditLogCollection),
	}
}

func (r *AuditRepository) Insert(
	ctx context.Context,
	entry *models.AuditLog,
) error {
	now := time.Now().UTC()
	if entry.ID.IsZero() {
		entry.ID = bson.NewObjectID()
	}
	if entry.CreatedAt.IsZero() {
		entry.CreatedAt = now
	}
	if entry.LastAttemptAt.IsZero() {
		entry.LastAttemptAt = entry.CreatedAt
	}
	if entry.HitCount <= 0 {
		entry.HitCount = 1
	}

	_, err := r.collection.InsertOne(ctx, entry)
	return err
}

func (r *AuditRepository) UpsertModerationHit(
	ctx context.Context,
	dedupKey string,
	windowStart time.Time,
	entry *models.AuditLog,
) error {
	now := time.Now().UTC()
	if entry.CreatedAt.IsZero() {
		entry.CreatedAt = now
	}
	if entry.LastAttemptAt.IsZero() {
		entry.LastAttemptAt = now
	}

	filter := bson.M{
		"action":          models.AuditActionModerationWordBlocked,
		"dedup_key":       dedupKey,
		"last_attempt_at": bson.M{"$gte": windowStart},
	}

	update := bson.M{
		"$inc": bson.M{
			"hit_count": 1,
		},
		"$set": bson.M{
			"last_attempt_at": now,
			"metadata":        entry.Metadata,
		},
		"$setOnInsert": bson.M{
			"_id":        bson.NewObjectID(),
			"action":     models.AuditActionModerationWordBlocked,
			"actor":      entry.Actor,
			"target":     entry.Target,
			"dedup_key":  dedupKey,
			"created_at": entry.CreatedAt,
		},
	}

	opts := options.UpdateOne().SetUpsert(true)
	_, err := r.collection.UpdateOne(ctx, filter, update, opts)
	return err
}

func (r *AuditRepository) List(
	ctx context.Context,
	filter repository.AuditLogListFilter,
) ([]*models.AuditLog, int64, error) {
	query := bson.M{}

	if filter.Action != nil && *filter.Action != "" {
		query["action"] = *filter.Action
	}
	if actorID := strings.TrimSpace(filter.ActorID); actorID != "" {
		query["actor.id"] = actorID
	}
	if targetID := strings.TrimSpace(filter.TargetID); targetID != "" {
		query["target.id"] = targetID
	}
	if filter.From != nil || filter.To != nil {
		createdAtFilter := bson.M{}
		if filter.From != nil {
			createdAtFilter["$gte"] = *filter.From
		}
		if filter.To != nil {
			createdAtFilter["$lte"] = *filter.To
		}
		query["created_at"] = createdAtFilter
	}

	total, err := r.collection.CountDocuments(ctx, query)
	if err != nil {
		return nil, 0, err
	}
	if total == 0 {
		return []*models.AuditLog{}, 0, nil
	}

	cursor, err := r.collection.Find(
		ctx,
		query,
		options.Find().
			SetSkip(filter.Skip).
			SetLimit(filter.Limit).
			SetSort(bson.D{
				{Key: "created_at", Value: -1},
			}),
	)
	if err != nil {
		return nil, 0, err
	}
	defer cursor.Close(ctx)

	var logs []*models.AuditLog
	if err := cursor.All(ctx, &logs); err != nil {
		return nil, 0, err
	}

	return logs, total, nil
}
