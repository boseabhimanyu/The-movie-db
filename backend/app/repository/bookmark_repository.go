package repository

import (
	"context"

	"movie-app/models"
)

type BookmarkListFilter struct {
	UserID    string
	MediaType *models.BookmarkMediaType
	Status    *models.BookmarkStatus
	Skip      int64
	Limit     int64
}

type BookmarkRepository interface {
	Upsert(ctx context.Context, bookmark *models.Bookmark) (*models.Bookmark, error)
	UpdateStatus(ctx context.Context, userID string, mediaType models.BookmarkMediaType, mediaID string, status models.BookmarkStatus) (*models.Bookmark, error)
	Delete(ctx context.Context, userID string, mediaType models.BookmarkMediaType, mediaID string) (bool, error)
	DeleteAllByUserID(ctx context.Context, userID string) (int64, error)
	GetStatus(ctx context.Context, userID string, mediaType models.BookmarkMediaType, mediaID string) (*models.BookmarkStatus, error)
	List(ctx context.Context, filter BookmarkListFilter) ([]*models.Bookmark, int64, error)
}
