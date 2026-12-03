package models

import (
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type BookmarkMediaType string

const (
	BookmarkMediaTypeMovie BookmarkMediaType = "movie"
	BookmarkMediaTypeShow  BookmarkMediaType = "show"
)

type BookmarkStatus string

const (
	BookmarkStatusWillWatch BookmarkStatus = "will_watch"
	BookmarkStatusWatching  BookmarkStatus = "watching"
	BookmarkStatusWatched   BookmarkStatus = "watched"
)

func IsValidBookmarkMediaType(mediaType string) bool {
	return mediaType == string(BookmarkMediaTypeMovie) || mediaType == string(BookmarkMediaTypeShow)
}

func IsValidBookmarkStatus(status string) bool {
	return status == string(BookmarkStatusWillWatch) ||
		status == string(BookmarkStatusWatching) ||
		status == string(BookmarkStatusWatched)
}

type Bookmark struct {
	ID        bson.ObjectID     `bson:"_id,omitempty" json:"id"`
	UserID    bson.ObjectID     `bson:"user_id" json:"userId"`
	MediaType BookmarkMediaType `bson:"media_type" json:"mediaType"`
	MediaID   string            `bson:"media_id" json:"mediaId"`
	Status    BookmarkStatus    `bson:"status" json:"status"`
	CreatedAt time.Time         `bson:"created_at" json:"createdAt"`
	UpdatedAt time.Time         `bson:"updated_at" json:"updatedAt"`
}
