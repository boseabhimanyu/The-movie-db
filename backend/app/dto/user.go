package dto

import (
	"movie-app/models"
	"time"
)

// UpdateUserProfileRequest contains fields that can be
// partially updated.
//
// nil means the field was not provided.
type UpdateUserProfileRequest struct {
	FirstName *string `json:"firstName"`
	LastName  *string `json:"lastName"`
	Username  *string `json:"username"`
	Email     *string `json:"email"`

	Bio             *string `json:"bio"`
	Country         *string `json:"country"`
	Phone           *string `json:"phone"`
	Gender          *string `json:"gender"`
	DateOfBirth     *string `json:"dateOfBirth"`
	IsProfilePublic *bool   `json:"isProfilePublic"`
}

type ChangeUserPasswordRequest struct {
	NewPassword string `json:"newPassword"`
}

type ListCustomersQuery struct {
	Page   int    `form:"page"`
	Limit  int    `form:"limit"`
	Role   string `form:"role"`
	Status *bool  `form:"status"`
	Search string `form:"search"`
}

type CustomerListResponse struct {
	Customers  []models.User `json:"customers"`
	Pagination Pagination    `json:"pagination"`
}

type Pagination struct {
	Page       int   `json:"page"`
	Limit      int   `json:"limit"`
	Total      int64 `json:"total"`
	TotalPages int64 `json:"totalPages"`
}

type UserStatusRequest struct {
	Status *bool `json:"status"`
}

type PublicUserStats struct {
	TotalReviews   int64   `json:"totalReviews"`
	AverageRating  float64 `json:"averageRating"`
	TotalBookmarks int64   `json:"totalBookmarks"`
}

type PublicUserProfileResponse struct {
	ID              string             `json:"id"`
	Username        string             `json:"username"`
	Bio             string             `json:"bio,omitempty"`
	Avatar          *models.UserAvatar `json:"avatar,omitempty"`
	IsProfilePublic bool               `json:"isProfilePublic"`
	IsOwner         bool               `json:"isOwner"`
	MemberSince     *time.Time         `json:"memberSince,omitempty"`
	Stats           *PublicUserStats   `json:"stats,omitempty"`
}

type PublicUserBookmarkItem struct {
	ID        string                   `json:"id"`
	MediaType models.BookmarkMediaType `json:"mediaType"`
	MediaID   string                   `json:"mediaId"`
	Media     *ReviewMediaSummary      `json:"media"`
	CreatedAt time.Time                `json:"createdAt"`
}

type PublicUserReviewsResponse struct {
	Results    []ReviewResponse   `json:"results"`
	Pagination PaginationResponse `json:"pagination"`
}

type PublicUserBookmarksResponse struct {
	Results    []PublicUserBookmarkItem `json:"results"`
	Pagination PaginationResponse       `json:"pagination"`
}

type UpdateUserAvatarRequest struct {
	Style   string         `json:"style"`
	Seed    string         `json:"seed"`
	Options map[string]any `json:"options,omitempty"`
}
