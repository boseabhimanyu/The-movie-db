package services

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"movie-app/apperrors"
	"movie-app/dto"
	"movie-app/models"
	"movie-app/repository"
	mongorepo "movie-app/repository/mongo"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
)

type ReportService struct {
	reportRepo      repository.ReportRepository
	reviewRepo      repository.ReviewRepository
	userRepo        repository.UserRepository
	movieRepo       repository.MovieRepository
	showRepo        repository.ShowRepository
	settingsService *SettingsService
}

func NewReportService(
	reportRepo repository.ReportRepository,
	reviewRepo repository.ReviewRepository,
	userRepo repository.UserRepository,
	movieRepo repository.MovieRepository,
	showRepo repository.ShowRepository,
	settingsService *SettingsService,
) *ReportService {
	return &ReportService{
		reportRepo:      reportRepo,
		reviewRepo:      reviewRepo,
		userRepo:        userRepo,
		movieRepo:       movieRepo,
		showRepo:        showRepo,
		settingsService: settingsService,
	}
}

func generateReportCode(now time.Time) (string, error) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // avoids 0/O/1/I confusion
	var b [4]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	suffix := make([]byte, 4)
	for i := range suffix {
		suffix[i] = alphabet[int(b[i])%len(alphabet)]
	}
	return fmt.Sprintf("REP-%s-%s", now.UTC().Format("20060102"), string(suffix)), nil
}

func (s *ReportService) CreateReport(
	ctx context.Context,
	reporterID string,
	req dto.CreateReportRequest,
) (*models.Report, error) {
	if !req.TargetType.IsValid() || !models.IsValidReportReason(req.TargetType, req.Reason) {
		return nil, apperrors.ErrInvalidReportInput
	}

	desc := strings.TrimSpace(req.Description)
	if len(desc) > 500 {
		return nil, apperrors.ErrInvalidReportInput
	}

	reporterOID, err := bson.ObjectIDFromHex(reporterID)
	if err != nil {
		return nil, apperrors.ErrInvalidReportInput
	}

	targetOID, err := bson.ObjectIDFromHex(strings.TrimSpace(req.TargetID))
	if err != nil {
		return nil, apperrors.ErrInvalidReportInput
	}

	var targetOwnerOID bson.ObjectID
	var snapshot bson.M

	switch req.TargetType {
	case models.ReportTargetUser:
		targetUser, err := s.userRepo.FindByID(ctx, targetOID.Hex())
		if err != nil {
			if errors.Is(err, mongo.ErrNoDocuments) || errors.Is(err, apperrors.ErrUserNotFound) {
				return nil, apperrors.ErrReportTargetNotFound
			}
			return nil, err
		}
		targetOwnerOID = targetUser.ID
		snapshot = bson.M{
			"username":  targetUser.Username,
			"firstName": targetUser.FirstName,
			"lastName":  targetUser.LastName,
			"bio":       targetUser.Bio,
			"status":    targetUser.Status,
		}

	case models.ReportTargetReview:
		review, err := s.reviewRepo.FindByID(ctx, targetOID.Hex())
		if err != nil {
			if errors.Is(err, mongo.ErrNoDocuments) {
				return nil, apperrors.ErrReportTargetNotFound
			}
			return nil, err
		}
		targetOwnerOID = review.UserID

		authorUsername := ""
		if author, err := s.userRepo.FindByID(ctx, review.UserID.Hex()); err == nil && author != nil {
			authorUsername = author.Username
		}

		snapshot = bson.M{
			"mediaType":      review.MediaType,
			"mediaId":        review.MediaID.Hex(),
			"rating":         review.Rating,
			"title":          review.Title,
			"body":           review.Body,
			"isSpoiler":      review.IsSpoiler,
			"authorUsername": authorUsername,
		}

		s.attachMediaToSnapshot(ctx, snapshot, string(review.MediaType), review.MediaID.Hex())
	}

	if reporterOID == targetOwnerOID {
		return nil, apperrors.ErrSelfReportNotAllowed
	}

	hasOpen, err := s.reportRepo.HasOpenReport(ctx, reporterID, req.TargetType, targetOID.Hex())
	if err != nil {
		return nil, err
	}
	if hasOpen {
		return nil, apperrors.ErrDuplicateOpenReport
	}

	dailyLimit, err := s.settingsService.GetDailyReportLimit(ctx)
	if err != nil {
		return nil, err
	}
	if dailyLimit == 0 {
		return nil, apperrors.ErrReportRateLimitExceeded
	}

	recentCount, err := s.reportRepo.CountRecentByReporter(
		ctx,
		reporterID,
		time.Now().UTC().Add(-24*time.Hour),
	)

	if err != nil {
		return nil, err
	}
	if recentCount >= int64(dailyLimit) {
		return nil, apperrors.ErrReportRateLimitExceeded
	}

	code, err := generateReportCode(time.Now().UTC())

	report := &models.Report{
		ReportCode:     code,
		ReporterID:     reporterOID,
		TargetType:     req.TargetType,
		TargetID:       targetOID,
		TargetOwnerID:  targetOwnerOID,
		Reason:         req.Reason,
		Description:    desc,
		TargetSnapshot: snapshot,
	}

	return s.reportRepo.Create(ctx, report)
}

func (s *ReportService) ListAdminReports(
	ctx context.Context,
	filter repository.ReportFilter,
) ([]dto.AdminReportItem, dto.ReportPagination, error) {
	filter.Page = max(1, filter.Page)
	filter.Limit = min(100, max(1, filter.Limit))

	reports, total, err := s.reportRepo.List(ctx, filter)
	if err != nil {
		return nil, dto.ReportPagination{}, err
	}

	items := make([]dto.AdminReportItem, 0, len(reports))
	for _, r := range reports {
		item := s.enrichReport(ctx, r)
		items = append(items, item)
	}

	pagination := dto.ReportPagination{
		Page:       filter.Page,
		Limit:      filter.Limit,
		Total:      total,
		TotalPages: mongorepo.CalcTotalPages(total, filter.Limit),
	}

	return items, pagination, nil
}

func (s *ReportService) GetAdminReportByID(
	ctx context.Context,
	id string,
) (*dto.AdminReportItem, error) {
	if _, err := bson.ObjectIDFromHex(strings.TrimSpace(id)); err != nil {
		return nil, apperrors.ErrInvalidReportInput
	}

	report, err := s.reportRepo.FindByID(ctx, id)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, apperrors.ErrReportNotFound
		}
		return nil, err
	}

	enriched := s.enrichReport(ctx, *report)
	return &enriched, nil
}

func (s *ReportService) ResolveReport(
	ctx context.Context,
	reportID string,
	adminUserID string,
	req dto.ResolveReportRequest,
) (*dto.AdminReportItem, error) {
	if _, err := bson.ObjectIDFromHex(strings.TrimSpace(reportID)); err != nil {
		return nil, apperrors.ErrInvalidReportInput
	}

	if !req.Status.IsValid() || req.Status == models.ReportStatusPending {
		return nil, apperrors.ErrInvalidReportInput
	}

	action := req.ActionTaken
	if action == "" {
		action = models.ReportActionNone
	}
	if !action.IsValid() {
		return nil, apperrors.ErrInvalidReportInput
	}

	note := strings.TrimSpace(req.ResolutionNote)
	if len(note) > 1000 {
		return nil, apperrors.ErrInvalidReportInput
	}

	adminOID, err := bson.ObjectIDFromHex(adminUserID)
	if err != nil {
		return nil, apperrors.ErrInvalidReportInput
	}

	existing, err := s.reportRepo.FindByID(ctx, reportID)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, apperrors.ErrReportNotFound
		}
		return nil, err
	}

	// Execute optional moderation action on target when resolving
	if req.Status == models.ReportStatusResolved {
		switch action {
		case models.ReportActionReviewDeleted:
			if existing.TargetType == models.ReportTargetReview {
				if err := s.reviewRepo.DeleteByID(ctx, existing.TargetID.Hex()); err != nil && !errors.Is(err, mongo.ErrNoDocuments) {
					return nil, err
				}
			}
		}
	}

	var resolvedAt *time.Time
	if req.Status == models.ReportStatusResolved || req.Status == models.ReportStatusDismissed {
		now := time.Now().UTC()
		resolvedAt = &now
	}

	updated, err := s.reportRepo.UpdateResolution(
		ctx,
		reportID,
		req.Status,
		action,
		note,
		adminOID,
		resolvedAt,
	)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, apperrors.ErrReportNotFound
		}
		return nil, err
	}

	if req.CloseDuplicates && resolvedAt != nil {
		dupNote := strings.TrimSpace(fmt.Sprintf("Closed with %s: %s", updated.ReportCode, note))
		_, _ = s.reportRepo.CloseOpenDuplicates(
			ctx,
			updated.ID,
			updated.TargetType,
			updated.TargetID,
			req.Status,
			action,
			dupNote,
			adminOID,
			*resolvedAt,
		)
	}

	enriched := s.enrichReport(ctx, *updated)
	return &enriched, nil
}

func (s *ReportService) enrichReport(ctx context.Context, r models.Report) dto.AdminReportItem {
	item := dto.AdminReportItem{
		Report: r,
	}

	if r.TargetType == models.ReportTargetReview && item.TargetSnapshot != nil {
		existingTitle, _ := item.TargetSnapshot["mediaTitle"].(string)
		if existingTitle == "" {
			mediaType, _ := item.TargetSnapshot["mediaType"].(string)
			if mediaType == "" {
				mediaType, _ = item.TargetSnapshot["media_type"].(string)
			}

			mediaID, _ := item.TargetSnapshot["mediaId"].(string)
			if mediaID == "" {
				mediaID, _ = item.TargetSnapshot["media_id"].(string)
			}

			s.attachMediaToSnapshot(ctx, item.TargetSnapshot, mediaType, mediaID)
		}
	}

	if reporter, err := s.userRepo.FindByID(ctx, r.ReporterID.Hex()); err == nil && reporter != nil {
		item.Reporter = &dto.ReportUserSummary{
			ID:        reporter.ID.Hex(),
			Username:  reporter.Username,
			FirstName: reporter.FirstName,
			LastName:  reporter.LastName,
		}
	}

	if owner, err := s.userRepo.FindByID(ctx, r.TargetOwnerID.Hex()); err == nil && owner != nil {
		item.TargetOwner = &dto.ReportUserSummary{
			ID:        owner.ID.Hex(),
			Username:  owner.Username,
			FirstName: owner.FirstName,
			LastName:  owner.LastName,
		}
	}

	if r.ReviewedBy != nil {
		if reviewer, err := s.userRepo.FindByID(ctx, r.ReviewedBy.Hex()); err == nil && reviewer != nil {
			item.ReviewedByUser = &dto.ReportUserSummary{
				ID:        reviewer.ID.Hex(),
				Username:  reviewer.Username,
				FirstName: reviewer.FirstName,
				LastName:  reviewer.LastName,
			}
		}
	}

	if count, err := s.reportRepo.CountOpenByTarget(ctx, r.TargetType, r.TargetID); err == nil {
		item.OpenReportsOnTarget = count
	}

	return item
}

func (s *ReportService) attachMediaToSnapshot(
	ctx context.Context,
	snapshot bson.M,
	mediaType string,
	mediaID string,
) {
	if snapshot == nil || strings.TrimSpace(mediaID) == "" {
		return
	}

	switch strings.ToLower(strings.TrimSpace(mediaType)) {
	case "movie":
		if s.movieRepo != nil {
			if m, err := s.movieRepo.FindByIDOrSlug(ctx, mediaID); err == nil && m != nil {
				snapshot["mediaTitle"] = m.Title
				snapshot["mediaSlug"] = m.IDs.Slug
			}
		}
	case "show", "tv":
		if s.showRepo != nil {
			if sh, err := s.showRepo.FindByIDOrSlug(ctx, mediaID); err == nil && sh != nil {
				snapshot["mediaTitle"] = sh.Title
				snapshot["mediaSlug"] = sh.IDs.Slug
			}
		}
	}
}
