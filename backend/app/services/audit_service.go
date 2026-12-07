package services

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"log"
	"reflect"
	"slices"
	"strings"
	"time"

	"movie-app/apperrors"
	"movie-app/models"
	"movie-app/repository"
)

const moderationDedupWindow = 10 * time.Minute

type AuditListOptions struct {
	Action   *models.AuditAction
	ActorID  string
	TargetID string
	From     *time.Time
	To       *time.Time
	Page     int
	Limit    int
}

type AuditService struct {
	auditRepository repository.AuditRepository
	userRepository  repository.UserRepository
	movieRepository repository.MovieRepository
	showRepository  repository.ShowRepository
	enabled         bool
}

func NewAuditService(
	auditRepository repository.AuditRepository,
	userRepository repository.UserRepository,
	movieRepository repository.MovieRepository,
	showRepository repository.ShowRepository,
	enabled bool,
) *AuditService {
	return &AuditService{
		auditRepository: auditRepository,
		userRepository:  userRepository,
		movieRepository: movieRepository,
		showRepository:  showRepository,
		enabled:         enabled,
	}
}

// LogAdminUserUpdated records field-level changes made by an admin to a customer profile.
// If no fields actually changed (or logging is disabled), it is a no-op.
func (s *AuditService) LogAdminUserUpdated(
	ctx context.Context,
	actor models.AuditActor,
	targetUserID string,
	targetLabel string,
	changes map[string]models.AuditFieldChange,
) {
	if !s.enabled || len(changes) == 0 {
		return
	}

	actor.Type = models.AuditActorAdmin
	entry := &models.AuditLog{
		Action: models.AuditActionAdminUserUpdated,
		Actor:  actor,
		Target: models.AuditTarget{
			ID:    strings.TrimSpace(targetUserID),
			Type:  models.AuditTargetUser,
			Label: strings.TrimSpace(targetLabel),
		},
		Changes: changes,
	}

	if err := s.auditRepository.Insert(ctx, entry); err != nil {
		log.Printf("[audit] failed to log admin user update (target=%s): %v", targetUserID, err)
	}
}

// LogAdminUserAction records discrete admin security/account actions on a user
// (e.g. status change, password reset, 2FA reset).
func (s *AuditService) LogAdminUserAction(
	ctx context.Context,
	action models.AuditAction,
	actor models.AuditActor,
	targetUserID string,
	targetLabel string,
	changes map[string]models.AuditFieldChange,
	metadata map[string]any,
) {
	if !s.enabled {
		return
	}

	actor.Type = models.AuditActorAdmin
	entry := &models.AuditLog{
		Action: action,
		Actor:  actor,
		Target: models.AuditTarget{
			ID:    strings.TrimSpace(targetUserID),
			Type:  models.AuditTargetUser,
			Label: strings.TrimSpace(targetLabel),
		},
		Changes:  changes,
		Metadata: metadata,
	}

	if err := s.auditRepository.Insert(ctx, entry); err != nil {
		log.Printf("[audit] failed to log admin user action %s (target=%s): %v", action, targetUserID, err)
	}
}

// LogReviewDeleted records a review deletion (never called for spoiler-only updates).
func (s *AuditService) LogReviewDeleted(
	ctx context.Context,
	actor models.AuditActor,
	reviewID string,
	targetLabel string,
	metadata map[string]any,
) {
	if !s.enabled {
		return
	}

	entry := &models.AuditLog{
		Action: models.AuditActionReviewDeleted,
		Actor:  actor,
		Target: models.AuditTarget{
			ID:    strings.TrimSpace(reviewID),
			Type:  models.AuditTargetReview,
			Label: strings.TrimSpace(targetLabel),
		},
		Metadata: metadata,
	}

	if err := s.auditRepository.Insert(ctx, entry); err != nil {
		log.Printf("[audit] failed to log review deletion (review=%s): %v", reviewID, err)
	}
}

// LogModerationWordBlocked deduplicates matched blocked words and collapses repeated
// triggers from the same actor/context within moderationDedupWindow into a single hit_count.
func (s *AuditService) LogModerationWordBlocked(
	ctx context.Context,
	actor models.AuditActor,
	source string,
	targetID string,
	matchedWords []string,
) {
	if !s.enabled || len(matchedWords) == 0 {
		return
	}

	uniqueWords := deduplicateWords(matchedWords)
	if len(uniqueWords) == 0 {
		return
	}

	normalizedSource := strings.ToLower(strings.TrimSpace(source))
	normalizedTarget := strings.TrimSpace(targetID)
	dedupKey := buildModerationDedupKey(actor.ID, actor.IPAddress, normalizedSource, normalizedTarget, uniqueWords)

	entry := &models.AuditLog{
		Action: models.AuditActionModerationWordBlocked,
		Actor:  actor,
		Target: models.AuditTarget{
			ID:    normalizedTarget,
			Type:  models.AuditTargetModeration,
			Label: normalizedSource,
		},
		Metadata: map[string]any{
			"source":       normalizedSource,
			"matchedWords": uniqueWords,
		},
	}

	windowStart := time.Now().UTC().Add(-moderationDedupWindow)
	if err := s.auditRepository.UpsertModerationHit(ctx, dedupKey, windowStart, entry); err != nil {
		log.Printf("[audit] failed to log moderation word hit (actor=%s): %v", actor.ID, err)
	}
}

// List returns paginated audit logs for the admin audit log viewer.
func (s *AuditService) List(
	ctx context.Context,
	opts AuditListOptions,
) ([]*models.AuditLog, int64, int, int, error) {
	page := opts.Page
	if page == 0 {
		page = 1
	}
	if page < 1 {
		return nil, 0, 0, 0, apperrors.ErrInvalidPage
	}

	limit := opts.Limit
	if limit == 0 {
		limit = 20
	}
	if limit < 1 || limit > 100 {
		return nil, 0, 0, 0, apperrors.ErrInvalidLimit
	}

	logs, total, err := s.auditRepository.List(
		ctx,
		repository.AuditLogListFilter{
			Action:   opts.Action,
			ActorID:  opts.ActorID,
			TargetID: opts.TargetID,
			From:     opts.From,
			To:       opts.To,
			Skip:     int64(page-1) * int64(limit),
			Limit:    int64(limit),
		},
	)
	if err != nil {
		return nil, 0, 0, 0, err
	}

	totalPages := 0
	if total > 0 {
		totalPages = int((total + int64(limit) - 1) / int64(limit))
	}

	s.hydrateAuditLogs(ctx, logs)

	return logs, total, page, totalPages, nil
}

// DiffField records a change into the diff map only when oldVal != newVal.
func DiffField(changes map[string]models.AuditFieldChange, field string, oldVal, newVal any) {
	if reflect.DeepEqual(oldVal, newVal) {
		return
	}
	changes[field] = models.AuditFieldChange{
		Old: oldVal,
		New: newVal,
	}
}

func deduplicateWords(words []string) []string {
	seen := make(map[string]struct{}, len(words))
	result := make([]string, 0, len(words))
	for _, w := range words {
		normalized := strings.ToLower(strings.TrimSpace(w))
		if normalized == "" {
			continue
		}
		if _, exists := seen[normalized]; exists {
			continue
		}
		seen[normalized] = struct{}{}
		result = append(result, normalized)
	}
	slices.Sort(result)
	return result
}

func buildModerationDedupKey(actorID, ip, source, targetID string, sortedWords []string) string {
	identity := strings.TrimSpace(actorID)
	if identity == "" {
		identity = strings.TrimSpace(ip)
	}
	raw := strings.Join([]string{
		identity,
		source,
		targetID,
		strings.Join(sortedWords, ","),
	}, "|")
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

type resolvedMedia struct {
	title     string
	slug      string
	mediaType string // "movie" | "show"
}

func (s *AuditService) hydrateAuditLogs(ctx context.Context, logs []*models.AuditLog) {
	if len(logs) == 0 {
		return
	}

	userCache := make(map[string]string)
	mediaCache := make(map[string]*resolvedMedia)

	resolveUsername := func(userID string) string {
		if userID == "" {
			return ""
		}
		if cached, ok := userCache[userID]; ok {
			return cached
		}
		if s.userRepository == nil {
			return ""
		}
		u, err := s.userRepository.FindByID(ctx, userID)
		if err != nil || u == nil || u.Username == "" {
			userCache[userID] = ""
			return ""
		}
		userCache[userID] = u.Username
		return u.Username
	}

	resolveMedia := func(mediaTypeHint, mediaID string) *resolvedMedia {
		if mediaID == "" {
			return nil
		}
		cacheKey := mediaTypeHint + ":" + mediaID
		if cached, ok := mediaCache[cacheKey]; ok {
			return cached
		}

		// Try movie first if hinted or unknown
		if (mediaTypeHint == "" || mediaTypeHint == "movie") && s.movieRepository != nil {
			if m, err := s.movieRepository.FindByIDOrSlug(ctx, mediaID); err == nil && m != nil && m.Title != "" {
				res := &resolvedMedia{title: m.Title, slug: m.IDs.Slug, mediaType: "movie"}
				mediaCache[cacheKey] = res
				return res
			}
		}

		// Try show if hinted or fallback
		if (mediaTypeHint == "" || mediaTypeHint == "show" || mediaTypeHint == "tv") && s.showRepository != nil {
			if sh, err := s.showRepository.FindByIDOrSlug(ctx, mediaID); err == nil && sh != nil && sh.Title != "" {
				res := &resolvedMedia{title: sh.Title, slug: sh.IDs.Slug, mediaType: "show"}
				mediaCache[cacheKey] = res
				return res
			}
		}

		mediaCache[cacheKey] = nil
		return nil
	}

	for _, entry := range logs {
		if entry == nil {
			continue
		}
		if entry.Metadata == nil {
			entry.Metadata = make(map[string]interface{})
		}

		// 1. Hydrate Actor Username
		if entry.Actor.ID != "" && (entry.Actor.Username == "" || entry.Actor.Username == "unknown") {
			if uname := resolveUsername(entry.Actor.ID); uname != "" {
				entry.Actor.Username = uname
			}
		}

		// 2. Hydrate Target User Label (@username)
		if entry.Target.Type == "user" && entry.Target.ID != "" {
			if uname := resolveUsername(entry.Target.ID); uname != "" {
				entry.Target.Label = "@" + uname
				entry.Metadata["targetUsername"] = uname
			}
		}

		// 3. Hydrate Review Author Username (for review.deleted)
		if authorID, ok := entry.Metadata["reviewAuthorId"].(string); ok && authorID != "" {
			if uname := resolveUsername(authorID); uname != "" {
				entry.Metadata["reviewAuthorUsername"] = uname
			}
		}

		// 4. Hydrate Movie / Show Title & Slug
		mediaTypeHint, _ := entry.Metadata["mediaType"].(string)
		mediaID, _ := entry.Metadata["mediaId"].(string)

		// Moderation hits store target.id as "movie:<bsonId>" or "show:<bsonId>"
		if mediaID == "" && strings.Contains(entry.Target.ID, ":") {
			parts := strings.SplitN(entry.Target.ID, ":", 2)
			if len(parts) == 2 && (parts[0] == "movie" || parts[0] == "show" || parts[0] == "tv") {
				mediaTypeHint = parts[0]
				mediaID = parts[1]
			}
		}

		if mediaID != "" {
			if resolved := resolveMedia(mediaTypeHint, mediaID); resolved != nil {
				entry.Metadata["mediaTitle"] = resolved.title
				entry.Metadata["mediaSlug"] = resolved.slug
				entry.Metadata["mediaType"] = resolved.mediaType

				// Replace raw BSON target labels with human-readable title
				if entry.Target.Label == "" || entry.Target.Label == entry.Target.ID || strings.Contains(entry.Target.Label, mediaID) {
					entry.Target.Label = resolved.title
				}
			}
		}
	}
}

// LogUserSelfDeleted records a customer self-service account deletion using the
// scrubbed tombstone handle so no pre-deletion PII is persisted in audit logs.
func (s *AuditService) LogUserSelfDeleted(
	ctx context.Context,
	userID string,
	maskedUsername string,
	reviewsDeleted int64,
	bookmarksDeleted int64,
) {
	if !s.enabled {
		return
	}

	cleanID := strings.TrimSpace(userID)
	cleanUsername := strings.TrimSpace(maskedUsername)

	entry := &models.AuditLog{
		Action: models.AuditActionUserSelfDeleted,
		Actor: models.AuditActor{
			ID:       cleanID,
			Username: cleanUsername,
			Type:     models.AuditActorUser,
		},
		Target: models.AuditTarget{
			ID:    cleanID,
			Type:  models.AuditTargetUser,
			Label: "@" + cleanUsername,
		},
		Metadata: map[string]any{
			"reviewsDeleted":   reviewsDeleted,
			"bookmarksDeleted": bookmarksDeleted,
		},
	}

	if err := s.auditRepository.Insert(ctx, entry); err != nil {
		log.Printf("[audit] failed to log user self-deletion (user=%s): %v", cleanID, err)
	}
}
