package mongo

import (
	"context"
	"errors"
	"strings"
	"time"

	"movie-app/models"
	"movie-app/repository"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

const (
	streamingCacheCollection = "streaming_availability"
	apiUsageCollection       = "api_usage"
)

type StreamingRepository struct {
	cacheCol *mongo.Collection
	quotaCol *mongo.Collection
}

func NewStreamingRepository(db *mongo.Database) repository.StreamingRepository {
	return &StreamingRepository{
		cacheCol: db.Collection(streamingCacheCollection),
		quotaCol: db.Collection(apiUsageCollection),
	}
}

func (r *StreamingRepository) GetCached(
	ctx context.Context,
	mediaType string,
	tmdbID int,
) (*models.StreamingAvailabilityCache, error) {
	filter := bson.M{
		"media_type": strings.ToLower(strings.TrimSpace(mediaType)),
		"tmdb_id":    tmdbID,
	}

	var doc models.StreamingAvailabilityCache
	err := r.cacheCol.FindOne(ctx, filter).Decode(&doc)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	return &doc, nil
}

func (r *StreamingRepository) UpsertCache(
	ctx context.Context,
	entry *models.StreamingAvailabilityCache,
) error {
	now := time.Now().UTC()
	entry.MediaType = strings.ToLower(strings.TrimSpace(entry.MediaType))
	entry.FetchedAt = now
	if entry.OptionsByCountry == nil {
		entry.OptionsByCountry = map[string][]models.StreamingProvider{}
	}

	filter := bson.M{
		"media_type": entry.MediaType,
		"tmdb_id":    entry.TMDBID,
	}

	update := bson.M{
		"$set": bson.M{
			"slug":               entry.Slug,
			"options_by_country": entry.OptionsByCountry,
			"fetched_at":         entry.FetchedAt,
			"expire_at":          entry.ExpireAt,
		},
		"$unset": bson.M{
			"country": "",
			"options": "",
		},
		"$setOnInsert": bson.M{
			"_id":        bson.NewObjectID(),
			"media_type": entry.MediaType,
			"tmdb_id":    entry.TMDBID,
		},
	}

	_, err := r.cacheCol.UpdateOne(ctx, filter, update, options.UpdateOne().SetUpsert(true))
	return err
}

func (r *StreamingRepository) TryConsumeQuota(
	ctx context.Context,
	monthlyCap int,
) (bool, error) {
	if monthlyCap <= 0 {
		return false, nil
	}

	now := time.Now().UTC()
	monthKey := "streaming_api:" + now.Format("2006-01")

	_, err := r.quotaCol.UpdateOne(
		ctx,
		bson.M{"_id": monthKey},
		bson.M{
			"$setOnInsert": bson.M{
				"count":      0,
				"created_at": now,
			},
		},
		options.UpdateOne().SetUpsert(true),
	)
	if err != nil {
		return false, err
	}

	res, err := r.quotaCol.UpdateOne(
		ctx,
		bson.M{
			"_id":   monthKey,
			"count": bson.M{"$lt": monthlyCap},
		},
		bson.M{
			"$inc": bson.M{"count": 1},
			"$set": bson.M{"updated_at": now},
		},
	)
	if err != nil {
		return false, err
	}

	return res.ModifiedCount > 0, nil
}

func (r *StreamingRepository) GetMonthlyUsage(
	ctx context.Context,
	monthlyCap int,
) (models.StreamingMonthlyUsage, error) {
	now := time.Now().UTC()
	month := now.Format("2006-01")
	monthKey := "streaming_api:" + month

	var doc struct {
		Count int `bson:"count"`
	}

	err := r.quotaCol.FindOne(ctx, bson.M{"_id": monthKey}).Decode(&doc)
	if err != nil && !errors.Is(err, mongo.ErrNoDocuments) {
		return models.StreamingMonthlyUsage{}, err
	}

	remaining := 0
	if monthlyCap > 0 && monthlyCap > doc.Count {
		remaining = monthlyCap - doc.Count
	}

	return models.StreamingMonthlyUsage{
		Month:     month,
		Used:      doc.Count,
		Limit:     monthlyCap,
		Remaining: remaining,
	}, nil
}
