package services

import (
	"context"
	"errors"
	"fmt"
	"movie-app/apperrors"
	"movie-app/dto"
	"movie-app/models"
	"movie-app/repository"
	"movie-app/sanitizer"
	"strings"
	"unicode/utf8"

	"go.mongodb.org/mongo-driver/v2/mongo"
)

type ReviewService struct {
	reviewRepo      repository.ReviewRepository
	userRepo        repository.UserRepository
	movieRepo       repository.MovieRepository
	showRepo        repository.ShowRepository
	movieService    *MovieService
	showService     *ShowService
	settingsService *SettingsService
	auditService    *AuditService
}

func NewReviewService(
	reviewRepo repository.ReviewRepository,
	userRepo repository.UserRepository,
	movieRepo repository.MovieRepository,
	showRepo repository.ShowRepository,
	movieService *MovieService,
	showService *ShowService,
	settingsService *SettingsService,
	auditService *AuditService,
) *ReviewService {
	return &ReviewService{
		reviewRepo:      reviewRepo,
		userRepo:        userRepo,
		movieRepo:       movieRepo,
		showRepo:        showRepo,
		movieService:    movieService,
		showService:     showService,
		settingsService: settingsService,
		auditService:    auditService,
	}
}

func (s *ReviewService) resolveMediaID(
	ctx context.Context,
	mediaType models.MediaType,
	idOrSlug string,
) (string, error) {
	switch mediaType {
	case models.MediaTypeMovie:
		m, err := s.movieService.GetMovieDetails(ctx, idOrSlug)
		if err != nil {
			if isMediaNotFoundErr(err) {
				return "", apperrors.ErrMediaNotFound
			}
			return "", err
		}
		return m.ID.Hex(), nil

	case models.MediaTypeShow:
		sh, err := s.showService.GetShowDetails(ctx, idOrSlug)
		if err != nil {
			if isMediaNotFoundErr(err) {
				return "", apperrors.ErrMediaNotFound
			}
			return "", err
		}
		return sh.ID.Hex(), nil

	default:
		return "", fmt.Errorf("%w: unsupported media type", apperrors.ErrInvalidReviewInput)
	}
}

func isMediaNotFoundErr(err error) bool {
	if errors.Is(err, mongo.ErrNoDocuments) || errors.Is(err, apperrors.ErrMediaNotFound) {
		return true
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "not found") || strings.Contains(msg, "404")
}

func (s *ReviewService) sanitizeAndValidateReviewText(
	ctx context.Context,
	actor models.AuditActor,
	source string,
	targetID string,
	rawTitle string,
	rawBody string,
) (string, string, error) {
	// 1. Strip HTML tags and normalize whitespace via bluemonday StrictPolicy
	title := sanitizer.SanitizeStrict(rawTitle)
	body := sanitizer.SanitizeStrict(rawBody)

	// 2. Enforce character length caps on the sanitized plain text
	if utf8.RuneCountInString(title) > 150 {
		return "", "", fmt.Errorf("%w: review title cannot exceed 150 characters", apperrors.ErrInvalidReviewInput)
	}
	if utf8.RuneCountInString(body) > 5000 {
		return "", "", fmt.Errorf("%w: review body cannot exceed 5000 characters", apperrors.ErrInvalidReviewInput)
	}

	// 3. Reject profanity and custom blocked words on both title and body
	matchedTitle := sanitizer.ExtractProfanity(title)
	matchedBody := sanitizer.ExtractProfanity(body)

	if matchedTitle != "" || matchedBody != "" {
		if s.auditService != nil {
			var matched []string
			if matchedTitle != "" {
				matched = append(matched, matchedTitle)
			}
			if matchedBody != "" {
				matched = append(matched, matchedBody)
			}
			s.auditService.LogModerationWordBlocked(
				ctx,
				actor,
				source,
				targetID,
				matched,
			)
		}

		if matchedTitle != "" {
			return "", "", fmt.Errorf("%w: review title contains inappropriate language", apperrors.ErrInvalidReviewInput)
		}
		return "", "", fmt.Errorf("%w: review body contains inappropriate language", apperrors.ErrInvalidReviewInput)
	}

	return title, body, nil
}
func (s *ReviewService) CreateReview(
	ctx context.Context,
	actor models.AuditActor,
	mediaType models.MediaType,
	mediaIDOrSlug string,
	req dto.CreateReviewRequest,
) (*dto.ReviewResponse, error) {

	userID := actor.ID
	if strings.TrimSpace(userID) == "" {
		return nil, fmt.Errorf("%w: invalid user id", apperrors.ErrInvalidReviewInput)
	}

	if req.Rating < 1 || req.Rating > 10 {
		return nil, fmt.Errorf("%w: rating must be between 1 and 10", apperrors.ErrInvalidReviewInput)
	}

	if s.userRepo != nil {
		user, err := s.userRepo.FindByID(ctx, userID)
		if err != nil {
			return nil, err
		}
		if !user.EmailVerified {
			maxReviews, err := s.settingsService.GetUnverifiedMaxReviews(ctx)
			if err != nil {
				return nil, err
			}

			_, totalReviews, err := s.reviewRepo.ListByUser(ctx, userID, mediaType, 1, 1)
			if err != nil {
				return nil, err
			}
			if totalReviews >= int64(maxReviews) {
				if maxReviews == 0 {
					return nil, apperrors.ErrEmailVerificationRequired
				}
				return nil, fmt.Errorf(
					"%w: unverified accounts can post up to %d reviews",
					apperrors.ErrEmailVerificationRequired,
					maxReviews,
				)
			}
		}
	}

	title, body, err := s.sanitizeAndValidateReviewText(
		ctx,
		actor,
		"review.create",
		string(mediaType)+":"+strings.TrimSpace(mediaIDOrSlug),
		req.Title,
		req.Body,
	)

	mediaID, err := s.resolveMediaID(ctx, mediaType, mediaIDOrSlug)
	if err != nil {
		return nil, err
	}

	existing, err := s.reviewRepo.FindByUserAndMedia(ctx, userID, mediaType, mediaID)
	if err == nil && existing != nil {
		return nil, apperrors.ErrReviewAlreadyExists
	}
	if err != nil && !errors.Is(err, mongo.ErrNoDocuments) {
		return nil, err
	}

	saved, err := s.reviewRepo.Create(ctx, userID, mediaType, mediaID, &models.Review{
		Rating:    req.Rating,
		Title:     title,
		Body:      body,
		IsSpoiler: req.IsSpoiler,
	})
	if err != nil {
		return nil, err
	}

	return s.hydrateSingleReview(ctx, saved, userID, false), nil
}

func (s *ReviewService) PatchReviewByMedia(
	ctx context.Context,
	actor models.AuditActor,
	mediaType models.MediaType,
	mediaIDOrSlug string,
	req dto.PatchReviewRequest,
) (*dto.ReviewResponse, error) {
	userID := actor.ID
	if strings.TrimSpace(userID) == "" {
		return nil, fmt.Errorf("%w: invalid user id", apperrors.ErrInvalidReviewInput)
	}

	mediaID, err := s.resolveMediaID(ctx, mediaType, mediaIDOrSlug)
	if err != nil {
		return nil, err
	}

	existing, err := s.reviewRepo.FindByUserAndMedia(ctx, userID, mediaType, mediaID)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, apperrors.ErrReviewNotFound
		}
		return nil, err
	}

	return s.applyReviewPatch(ctx, actor, existing, req)
}

func (s *ReviewService) PatchReviewByID(
	ctx context.Context,
	reviewID string,
	actor models.AuditActor,
	req dto.PatchReviewRequest,
) (*dto.ReviewResponse, error) {
	userID := actor.ID
	if strings.TrimSpace(userID) == "" {
		return nil, fmt.Errorf("%w: invalid user id", apperrors.ErrInvalidReviewInput)
	}

	existing, err := s.reviewRepo.FindByID(ctx, reviewID)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, apperrors.ErrReviewNotFound
		}
		return nil, err
	}

	if existing.UserID.Hex() != userID {
		return nil, apperrors.ErrReviewForbidden
	}

	return s.applyReviewPatch(ctx, actor, existing, req)
}

func (s *ReviewService) applyReviewPatch(
	ctx context.Context,
	actor models.AuditActor,
	existing *models.Review,
	req dto.PatchReviewRequest,
) (*dto.ReviewResponse, error) {
	if req.Rating == nil && req.Title == nil && req.Body == nil && req.IsSpoiler == nil {
		return nil, fmt.Errorf("%w: at least one field must be provided", apperrors.ErrInvalidReviewInput)
	}

	if req.Rating != nil {
		if *req.Rating < 1 || *req.Rating > 10 {
			return nil, fmt.Errorf("%w: rating must be between 1 and 10", apperrors.ErrInvalidReviewInput)
		}
		existing.Rating = *req.Rating
	}

	nextTitle := existing.Title
	if req.Title != nil {
		nextTitle = *req.Title
	}
	nextBody := existing.Body
	if req.Body != nil {
		nextBody = *req.Body
	}

	cleanTitle, cleanBody, err := s.sanitizeAndValidateReviewText(
		ctx,
		actor,
		"review.update",
		existing.ID.Hex(),
		nextTitle,
		nextBody,
	)
	if err != nil {
		return nil, err
	}
	existing.Title = cleanTitle
	existing.Body = cleanBody

	if req.IsSpoiler != nil {
		existing.IsSpoiler = *req.IsSpoiler
	}

	updated, err := s.reviewRepo.Update(ctx, existing)
	if err != nil {
		return nil, err
	}

	return s.hydrateSingleReview(ctx, updated, actor.ID, false), nil
}

func (s *ReviewService) GetMediaReviews(
	ctx context.Context,
	mediaType models.MediaType,
	mediaIDOrSlug string,
	viewerID string,
	sort repository.ReviewSort,
	onlyWritten bool,
	page, limit int,
) (dto.MediaReviewsListResponse, error) {
	page, limit = normalizePagination(page, limit)

	mediaID, err := s.resolveMediaID(ctx, mediaType, mediaIDOrSlug)
	if err != nil {
		return dto.MediaReviewsListResponse{}, err
	}

	stats, err := s.reviewRepo.GetMediaStats(ctx, mediaType, mediaID)
	if err != nil {
		return dto.MediaReviewsListResponse{}, err
	}

	reviews, total, err := s.reviewRepo.ListByMedia(ctx, mediaType, mediaID, sort, onlyWritten, page, limit)
	if err != nil {
		return dto.MediaReviewsListResponse{}, err
	}

	var myReview *dto.ReviewResponse
	if viewerID != "" {
		if mine, mineErr := s.reviewRepo.FindByUserAndMedia(ctx, viewerID, mediaType, mediaID); mineErr == nil && mine != nil {
			myReview = s.hydrateSingleReview(ctx, mine, viewerID, false)
		}
	}

	hydrated := s.hydrateReviews(ctx, reviews, viewerID, false)
	totalPages := int((total + int64(limit) - 1) / int64(limit))

	return dto.MediaReviewsListResponse{
		Stats:    stats,
		MyReview: myReview,
		Results:  hydrated,
		Pagination: dto.PaginationResponse{
			Page:       page,
			Limit:      limit,
			TotalPages: totalPages,
			TotalItems: int(total),
		},
	}, nil
}

func (s *ReviewService) GetUserReviews(
	ctx context.Context,
	targetUserID string,
	viewerID string,
	mediaType models.MediaType,
	page, limit int,
) ([]dto.ReviewResponse, dto.PaginationResponse, error) {
	page, limit = normalizePagination(page, limit)

	if strings.TrimSpace(targetUserID) == "" {
		return nil, dto.PaginationResponse{}, fmt.Errorf("%w: invalid user id", apperrors.ErrInvalidReviewInput)
	}

	reviews, total, err := s.reviewRepo.ListByUser(ctx, targetUserID, mediaType, page, limit)
	if err != nil {
		return nil, dto.PaginationResponse{}, err
	}

	totalPages := int((total + int64(limit) - 1) / int64(limit))
	return s.hydrateReviews(ctx, reviews, viewerID, true), dto.PaginationResponse{
		Page:       page,
		Limit:      limit,
		TotalPages: totalPages,
		TotalItems: int(total),
	}, nil
}

func (s *ReviewService) ToggleHelpful(
	ctx context.Context,
	reviewID string,
	userID string,
) (*dto.ReviewResponse, bool, error) {
	existing, err := s.reviewRepo.FindByID(ctx, reviewID)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, false, apperrors.ErrReviewNotFound
		}
		return nil, false, err
	}

	if existing.UserID.Hex() == userID {
		return nil, false, apperrors.ErrSelfHelpfulVote
	}

	updated, added, err := s.reviewRepo.ToggleHelpful(ctx, reviewID, userID)
	if err != nil {
		return nil, false, err
	}

	return s.hydrateSingleReview(ctx, updated, userID, false), added, nil
}

func (s *ReviewService) DeleteReview(
	ctx context.Context,
	reviewID string,
	actor models.AuditActor,
	isAdmin bool,
) error {
	existing, err := s.reviewRepo.FindByID(ctx, reviewID)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return apperrors.ErrReviewNotFound
		}
		return err
	}

	if !isAdmin && existing.UserID.Hex() != actor.ID {
		return apperrors.ErrReviewForbidden
	}

	if err := s.reviewRepo.DeleteByID(ctx, reviewID); err != nil {
		return err
	}

	if s.auditService != nil && isAdmin {
		actor.Type = models.AuditActorAdmin

		label := strings.TrimSpace(existing.Title)
		if label == "" {
			label = string(existing.MediaType) + ":" + existing.MediaID.Hex()
		}

		s.auditService.LogReviewDeleted(
			ctx,
			actor,
			existing.ID.Hex(),
			label,
			map[string]any{
				"reviewAuthorId": existing.UserID.Hex(),
				"mediaType":      existing.MediaType,
				"mediaId":        existing.MediaID.Hex(),
				"rating":         existing.Rating,
				"title":          existing.Title,
				"body":           existing.Body,
				"isSpoiler":      existing.IsSpoiler,
			},
		)
	}

	return nil
}

func (s *ReviewService) hydrateSingleReview(
	ctx context.Context,
	r *models.Review,
	viewerID string,
	includeMedia bool,
) *dto.ReviewResponse {
	list := s.hydrateReviews(ctx, []models.Review{*r}, viewerID, includeMedia)
	if len(list) == 0 {
		return nil
	}
	return &list[0]
}

func (s *ReviewService) hydrateReviews(
	ctx context.Context,
	reviews []models.Review,
	viewerID string,
	includeMedia bool,
) []dto.ReviewResponse {
	authorCache := make(map[string]dto.ReviewAuthorResponse)
	mediaCache := make(map[string]*dto.ReviewMediaSummary)
	out := make([]dto.ReviewResponse, 0, len(reviews))

	for _, r := range reviews {
		authorID := r.UserID.Hex()
		author, ok := authorCache[authorID]
		if !ok {
			author = dto.ReviewAuthorResponse{
				ID:       authorID,
				Username: "member",
			}
			if s.userRepo != nil {
				if u, err := s.userRepo.FindByID(ctx, authorID); err == nil && u != nil {
					if u.Username != "" {
						author.Username = u.Username
					}
					author.Avatar = u.Avatar
				}
			}
			authorCache[authorID] = author
		}

		var mediaSummary *dto.ReviewMediaSummary
		mediaIDHex := r.MediaID.Hex()
		if includeMedia {
			cacheKey := string(r.MediaType) + ":" + mediaIDHex
			cachedMedia, found := mediaCache[cacheKey]
			if !found {
				cachedMedia = s.lookupMediaSummary(ctx, r.MediaType, mediaIDHex)
				mediaCache[cacheKey] = cachedMedia
			}
			mediaSummary = cachedMedia
		}

		isHelpful := false
		if viewerID != "" {
			for _, uid := range r.HelpfulUserIDs {
				if uid.Hex() == viewerID {
					isHelpful = true
					break
				}
			}
		}

		out = append(out, dto.ReviewResponse{
			ID:           r.ID.Hex(),
			User:         author,
			MediaType:    r.MediaType,
			MediaID:      mediaIDHex,
			Media:        mediaSummary,
			Rating:       r.Rating,
			Title:        r.Title,
			Body:         r.Body,
			IsSpoiler:    r.IsSpoiler,
			HelpfulCount: r.HelpfulCount,
			IsHelpful:    isHelpful,
			IsOwner:      viewerID != "" && authorID == viewerID,
			CreatedAt:    r.CreatedAt,
			UpdatedAt:    r.UpdatedAt,
		})
	}

	return out
}

func (s *ReviewService) lookupMediaSummary(
	ctx context.Context,
	mediaType models.MediaType,
	mediaID string,
) *dto.ReviewMediaSummary {
	switch mediaType {
	case models.MediaTypeMovie:
		if s.movieRepo != nil {
			if m, err := s.movieRepo.FindByIDOrSlug(ctx, mediaID); err == nil && m != nil {
				return &dto.ReviewMediaSummary{
					ID:     m.ID.Hex(),
					Type:   models.MediaTypeMovie,
					Slug:   m.IDs.Slug,
					Title:  m.Title,
					Year:   m.Year,
					Poster: m.Artwork.Poster,
				}
			}
		}
	case models.MediaTypeShow:
		if s.showRepo != nil {
			if sh, err := s.showRepo.FindByIDOrSlug(ctx, mediaID); err == nil && sh != nil {
				return &dto.ReviewMediaSummary{
					ID:     sh.ID.Hex(),
					Type:   models.MediaTypeShow,
					Slug:   sh.IDs.Slug,
					Title:  sh.Title,
					Year:   sh.Year,
					Poster: sh.Artwork.Poster,
				}
			}
		}
	}
	return nil
}

func (s *ReviewService) AdminSetReviewSpoiler(
	ctx context.Context,
	reviewID string,
	viewerID string,
	isSpoiler bool,
) (*dto.ReviewResponse, error) {
	updated, err := s.reviewRepo.SetSpoiler(ctx, reviewID, isSpoiler)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, apperrors.ErrReviewNotFound
		}
		return nil, err
	}

	return s.hydrateSingleReview(ctx, updated, viewerID, true), nil
}
