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
	country string,
) (*models.StreamingAvailabilityCache, error) {
	filter := bson.M{
		"media_type": strings.ToLower(strings.TrimSpace(mediaType)),
		"tmdb_id":    tmdbID,
		"country":    strings.ToUpper(strings.TrimSpace(country)),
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
	entry.Country = strings.ToUpper(strings.TrimSpace(entry.Country))
	entry.FetchedAt = now

	filter := bson.M{
		"media_type": entry.MediaType,
		"tmdb_id":    entry.TMDBID,
		"country":    entry.Country,
	}

	update := bson.M{
		"$set": bson.M{
			"slug":       entry.Slug,
			"options":    entry.Options,
			"fetched_at": entry.FetchedAt,
			"expire_at":  entry.ExpireAt,
		},
		"$setOnInsert": bson.M{
			"_id":        bson.NewObjectID(),
			"media_type": entry.MediaType,
			"tmdb_id":    entry.TMDBID,
			"country":    entry.Country,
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
