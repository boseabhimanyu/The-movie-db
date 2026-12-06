package mongo

import (
	"context"
	"movie-app/models"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	mongodriver "go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// User Indexes

func EnsureUserIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("users")

	// Drop the old non-partial unique_phone index if it already exists in MongoDB,
	// otherwise CreateMany will fail with IndexOptionsConflict.

	// if err := collection.Indexes().DropOne(ctx, "unique_phone"); err != nil {
	// 	var cmdErr mongodriver.CommandError
	// 	// Code 27 = IndexNotFound (safe to ignore on fresh databases)
	// 	if !errors.As(err, &cmdErr) || cmdErr.Code != 27 {
	// 		return err
	// 	}
	// }

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "email", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_email"),
		},
		{
			Keys: bson.D{
				{Key: "username", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_username"),
		},
		{
			Keys: bson.D{
				{Key: "phone", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_phone").
				SetPartialFilterExpression(bson.D{
					{Key: "phone", Value: bson.D{
						{Key: "$type", Value: "string"},
						{Key: "$gt", Value: ""},
					}},
				}),
		},
		{
			Keys: bson.D{{Key: "google_id", Value: 1}},
			Options: options.Index().
				SetUnique(true).
				SetSparse(true).
				SetName("idx_users_google_id_unique"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Refresh Token index

func EnsureRefreshTokenIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("refresh_tokens")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "token_hash", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_token_hash"),
		},
		{
			Keys: bson.D{
				{Key: "user_id", Value: 1},
			},
			Options: options.Index().
				SetName("refresh_token_user_id"),
		},
		{
			Keys: bson.D{{Key: "google_id", Value: 1}},
			Options: options.Index().
				SetUnique(true).
				SetName("idx_users_google_id_unique").
				SetPartialFilterExpression(bson.D{
					{Key: "google_id", Value: bson.D{
						{Key: "$type", Value: "string"},
						{Key: "$gt", Value: ""},
					}},
				}),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Page indexes

func EnsurePageIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("pages")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "slug", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_page_slug"),
		},
		{
			Keys: bson.D{
				{Key: "visibility", Value: 1},
				{Key: "created_at", Value: -1},
			},
			Options: options.Index().
				SetName("page_visibility_created_at"),
		},
		{
			Keys: bson.D{
				{Key: "author_id", Value: 1},
				{Key: "created_at", Value: -1},
			},
			Options: options.Index().
				SetName("page_author_created_at"),
		},
		{
			Keys: bson.D{
				{Key: "is_homepage", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetPartialFilterExpression(
					bson.M{"is_homepage": true},
				),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Movie indexes

func EnsureMovieIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("movies")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "ids.trakt", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_movie_trakt_id"),
		},
		{
			Keys: bson.D{
				{Key: "ids.slug", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetSparse(true).
				SetName("unique_movie_slug"),
		},
		{
			Keys: bson.D{
				{Key: "title", Value: 1},
			},
			Options: options.Index().
				SetName("movie_title"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Show indexes

func EnsureShowIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("shows")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "ids.trakt", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_show_trakt_id"),
		},
		{
			Keys: bson.D{
				{Key: "ids.slug", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetSparse(true).
				SetName("unique_show_slug"),
		},
		{
			Keys: bson.D{
				{Key: "title", Value: 1},
			},
			Options: options.Index().
				SetName("show_title"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

func EnsureReviewIndexes(ctx context.Context, db *mongo.Database) error {
	col := db.Collection("reviews")
	indexes := []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "userId", Value: 1},
				{Key: "mediaType", Value: 1},
				{Key: "mediaId", Value: 1},
			},
			Options: options.Index().SetUnique(true),
		},
		{
			Keys: bson.D{
				{Key: "mediaType", Value: 1},
				{Key: "mediaId", Value: 1},
				{Key: "createdAt", Value: -1},
			},
		},
		{
			Keys: bson.D{
				{Key: "mediaType", Value: 1},
				{Key: "mediaId", Value: 1},
				{Key: "helpfulCount", Value: -1},
			},
		},
		{
			Keys: bson.D{
				{Key: "userId", Value: 1},
				{Key: "updatedAt", Value: -1},
			},
		},
	}

	_, err := col.Indexes().CreateMany(ctx, indexes)
	return err
}

// Moderation Word Indexes

func EnsureModerationWordIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("moderation_words")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "word", Value: 1},
				{Key: "type", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_word_type"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Email Verification Token Indexes

func EnsureEmailVerificationIndexes(
	ctx context.Context,
	db *mongo.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection(emailVerificationCollection)

	indexes := []mongo.IndexModel{
		{
			Keys: bson.D{
				{Key: "token_hash", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_verification_token_hash"),
		},
		{
			Keys: bson.D{
				{Key: "expires_at", Value: 1},
			},
			Options: options.Index().
				SetExpireAfterSeconds(0).
				SetName("ttl_verification_expires_at"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Person indexes

func EnsurePersonIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("people")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "ids.trakt", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_person_trakt_id"),
		},
		{
			Keys: bson.D{
				{Key: "ids.slug", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetSparse(true).
				SetName("unique_person_slug"),
		},
		{
			Keys: bson.D{
				{Key: "name", Value: 1},
			},
			Options: options.Index().
				SetName("person_name"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Bookmark indexes

func EnsureBookmarkIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("bookmarks")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "user_id", Value: 1},
				{Key: "media_type", Value: 1},
				{Key: "media_id", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_user_media_bookmark"),
		},
		{
			Keys: bson.D{
				{Key: "user_id", Value: 1},
				{Key: "created_at", Value: -1},
			},
			Options: options.Index().
				SetName("bookmark_user_created_at"),
		},
		{
			Keys: bson.D{
				{Key: "user_id", Value: 1},
				{Key: "status", Value: 1},
				{Key: "updated_at", Value: -1},
			},
			Options: options.Index().
				SetName("bookmark_user_status_updated_at"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Menu Indexes

func EnsureMenuIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("menus")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "location", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_menu_location"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Report indexes

func EnsureReportIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("reports")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "report_code", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_report_code"),
		},
		{
			Keys: bson.D{
				{Key: "reporter_id", Value: 1},
				{Key: "target_type", Value: 1},
				{Key: "target_id", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_open_user_target_report").
				SetPartialFilterExpression(bson.M{
					"status": bson.M{
						"$in": bson.A{
							models.ReportStatusPending,
							models.ReportStatusUnderReview,
						},
					},
				}),
		},
		{
			Keys: bson.D{
				{Key: "status", Value: 1},
				{Key: "created_at", Value: -1},
			},
			Options: options.Index().
				SetName("report_status_created_at"),
		},
		{
			Keys: bson.D{
				{Key: "target_type", Value: 1},
				{Key: "target_id", Value: 1},
			},
			Options: options.Index().
				SetName("report_target"),
		},
		{
			Keys: bson.D{
				{Key: "target_owner_id", Value: 1},
				{Key: "created_at", Value: -1},
			},
			Options: options.Index().
				SetName("report_target_owner_created_at"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}

// Audit log indexes

func EnsureAuditLogIndexes(
	ctx context.Context,
	db *mongodriver.Database,
	retentionDays int,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	if retentionDays <= 0 {
		retentionDays = 60
	}

	expireAfterSeconds := int32(retentionDays * 24 * 60 * 60)
	collection := db.Collection("audit_logs")

	if err := ensureAuditLogTTLIndex(ctx, db, collection, expireAfterSeconds); err != nil {
		return err
	}

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "action", Value: 1},
				{Key: "created_at", Value: -1},
			},
			Options: options.Index().
				SetName("audit_log_action_created_at"),
		},
		{
			Keys: bson.D{
				{Key: "actor.id", Value: 1},
				{Key: "created_at", Value: -1},
			},
			Options: options.Index().
				SetName("audit_log_actor_created_at"),
		},
		{
			Keys: bson.D{
				{Key: "target.id", Value: 1},
				{Key: "created_at", Value: -1},
			},
			Options: options.Index().
				SetName("audit_log_target_created_at"),
		},
		{
			Keys: bson.D{
				{Key: "action", Value: 1},
				{Key: "dedup_key", Value: 1},
				{Key: "last_attempt_at", Value: -1},
			},
			Options: options.Index().
				SetName("audit_log_moderation_dedup").
				SetPartialFilterExpression(bson.M{
					"dedup_key": bson.M{"$exists": true, "$gt": ""},
				}),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)
	return err
}

func ensureAuditLogTTLIndex(
	ctx context.Context,
	db *mongodriver.Database,
	collection *mongodriver.Collection,
	expireAfterSeconds int32,
) error {
	const ttlIndexName = "audit_log_created_at_ttl"

	cursor, err := collection.Indexes().List(ctx)
	if err != nil {
		return err
	}
	defer cursor.Close(ctx)

	var existing []struct {
		Name               string `bson:"name"`
		ExpireAfterSeconds *int32 `bson:"expireAfterSeconds"`
	}
	if err := cursor.All(ctx, &existing); err != nil {
		return err
	}

	for _, idx := range existing {
		if idx.Name != ttlIndexName {
			continue
		}
		if idx.ExpireAfterSeconds != nil && *idx.ExpireAfterSeconds == expireAfterSeconds {
			return nil
		}
		// Retention days changed in .env -> update TTL in place via collMod
		modCmd := bson.D{
			{Key: "collMod", Value: collection.Name()},
			{Key: "index", Value: bson.D{
				{Key: "name", Value: ttlIndexName},
				{Key: "expireAfterSeconds", Value: expireAfterSeconds},
			}},
		}
		return db.RunCommand(ctx, modCmd).Err()
	}

	_, err = collection.Indexes().CreateOne(ctx, mongodriver.IndexModel{
		Keys: bson.D{
			{Key: "created_at", Value: 1},
		},
		Options: options.Index().
			SetName(ttlIndexName).
			SetExpireAfterSeconds(expireAfterSeconds),
	})
	return err
}

// Streaming availability indexes

// Streaming availability indexes

func EnsureStreamingIndexes(
	ctx context.Context,
	db *mongodriver.Database,
) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	collection := db.Collection("streaming_availability")

	indexes := []mongodriver.IndexModel{
		{
			Keys: bson.D{
				{Key: "media_type", Value: 1},
				{Key: "tmdb_id", Value: 1},
			},
			Options: options.Index().
				SetUnique(true).
				SetName("unique_streaming_media_tmdb"),
		},
	}

	_, err := collection.Indexes().CreateMany(ctx, indexes)

	return err
}
