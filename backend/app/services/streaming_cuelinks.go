package services

import (
	"context"
	"fmt"
	"net/url"
	"strings"
	"time"

	"movie-app/config"
	"movie-app/integrations/streaming"
	"movie-app/models"
	"movie-app/repository"
)

type SetupRapidAPICuelinks struct {
	streamingRepo   repository.StreamingRepository
	streamingClient *streaming.Client
	cfg             config.Config
}

func NewSetupRapidAPICuelinks(
	streamingRepo repository.StreamingRepository,
	streamingClient *streaming.Client,
	cfg config.Config,
) *SetupRapidAPICuelinks {
	return &SetupRapidAPICuelinks{
		streamingRepo:   streamingRepo,
		streamingClient: streamingClient,
		cfg:             cfg,
	}
}

func (s *SetupRapidAPICuelinks) ID() string {
	return StreamingRapidAPICuelinks
}

func (s *SetupRapidAPICuelinks) GetAvailability(
	ctx context.Context,
	mediaType string,
	tmdbID int,
	slug string,
	country string,
) (*models.StreamingAvailabilityResponse, error) {
	now := time.Now().UTC()

	resp := &models.StreamingAvailabilityResponse{
		Enabled:            true,
		MediaType:          mediaType,
		Slug:               slug,
		TMDBID:             tmdbID,
		Country:            country,
		Cached:             false,
		Verified:           false,
		Options:            []models.StreamingProvider{},
		AvailableCountries: []string{},
	}

	// 1. Check single global MongoDB document for (mediaType, tmdbID)
	cached, err := s.streamingRepo.GetCached(ctx, mediaType, tmdbID)
	if err == nil && cached != nil && cached.OptionsByCountry != nil {
		// Fresh (< 14 days old): serve requested country immediately with zero API calls
		if cached.ExpireAt.After(now) {
			resp.Cached = true
			resp.Verified = true
			resp.AvailableCountries = extractAvailableCountries(cached.OptionsByCountry)
			resp.Options = s.decorateAffiliateLinks(cached.OptionsByCountry[country], mediaType)
			return resp, nil
		}
	}

	serveStaleFallback := func() (*models.StreamingAvailabilityResponse, error) {
		if cached != nil && cached.OptionsByCountry != nil {
			resp.Cached = true
			resp.Verified = true
			resp.AvailableCountries = extractAvailableCountries(cached.OptionsByCountry)
			resp.Options = s.decorateAffiliateLinks(cached.OptionsByCountry[country], mediaType)
		}
		return resp, nil
	}

	// 2. If RapidAPI key is not configured, fall back to stale cache (or empty if never cached)
	if !s.streamingClient.IsConfigured() {
		return serveStaleFallback()
	}

	// 3. Enforce monthly quota safety cap before making 1 global API call
	allowed, err := s.streamingRepo.TryConsumeQuota(ctx, s.cfg.StreamingMonthlyQuotaCap)
	if err != nil || !allowed {
		return serveStaleFallback()
	}

	// 4. Fetch all countries in a single RapidAPI call
	rawByCountry, err := s.streamingClient.GetAllCountriesByTMDB(ctx, mediaType, tmdbID)
	if err != nil {
		return serveStaleFallback()
	}

	providersByCountry := mapClientOptionsByCountry(rawByCountry)

	// 5. Persist single global document and reset the 14-day freshness window
	ttl := time.Duration(s.cfg.StreamingCacheTTLHours) * time.Hour
	if ttl <= 0 {
		ttl = 336 * time.Hour
	}

	_ = s.streamingRepo.UpsertCache(ctx, &models.StreamingAvailabilityCache{
		MediaType:        mediaType,
		TMDBID:           tmdbID,
		Slug:             slug,
		OptionsByCountry: providersByCountry,
		ExpireAt:         now.Add(ttl),
	})

	resp.Verified = true
	resp.AvailableCountries = extractAvailableCountries(providersByCountry)
	resp.Options = s.decorateAffiliateLinks(providersByCountry[country], mediaType)
	return resp, nil
}

// decorateAffiliateLinks applies Cuelinks affiliate redirect wrapping dynamically at read time
// so changing AFFILIATE_CUELINKS_PUB_ID in .env updates cached items immediately.
func (s *SetupRapidAPICuelinks) decorateAffiliateLinks(
	items []models.StreamingProvider,
	mediaType string,
) []models.StreamingProvider {
	if len(items) == 0 {
		return []models.StreamingProvider{}
	}

	out := make([]models.StreamingProvider, len(items))
	for i, item := range items {
		copyItem := item
		copyItem.Link = s.buildOutboundLink(item.Link, mediaType)
		if item.VideoLink != "" {
			copyItem.VideoLink = s.buildOutboundLink(item.VideoLink, mediaType)
		}
		out[i] = copyItem
	}
	return out
}

func (s *SetupRapidAPICuelinks) buildOutboundLink(rawURL, subID string) string {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return ""
	}

	pubID := strings.TrimSpace(s.cfg.AffiliateCuelinksPubID)
	if pubID == "" {
		return trimmed
	}

	q := url.Values{}
	q.Set("pub_id", pubID)
	q.Set("url", trimmed)
	if subID != "" {
		q.Set("subid", subID)
	}

	return "https://linksredirect.com/?" + q.Encode()
}

// WarmPopularCache pre-populates MongoDB with the top popular movies and shows
// globally across all countries using batch search (20 titles per 1 API call).
func (s *SetupRapidAPICuelinks) WarmPopularCache(
	ctx context.Context,
	pagesPerType int,
) (*StreamingWarmResult, error) {
	if !s.streamingClient.IsConfigured() {
		return nil, fmt.Errorf("streaming API key not configured")
	}

	if pagesPerType < 1 {
		pagesPerType = 1
	}
	if pagesPerType > 5 {
		pagesPerType = 5
	}

	ttl := time.Duration(s.cfg.StreamingCacheTTLHours) * time.Hour
	if ttl <= 0 {
		ttl = 336 * time.Hour
	}

	res := &StreamingWarmResult{}
	now := time.Now().UTC()

	for _, mediaType := range []string{"movie", "show"} {
		cursor := ""
		for p := 0; p < pagesPerType; p++ {
			allowed, err := s.streamingRepo.TryConsumeQuota(ctx, s.cfg.StreamingMonthlyQuotaCap)
			if err != nil || !allowed {
				return res, nil
			}

			items, nextCursor, hasMore, err := s.streamingClient.SearchPopularBatch(ctx, mediaType, cursor)
			if err != nil {
				return res, err
			}
			res.RequestsUsed++

			for _, item := range items {
				err := s.streamingRepo.UpsertCache(ctx, &models.StreamingAvailabilityCache{
					MediaType:        item.MediaType,
					TMDBID:           item.TMDBID,
					OptionsByCountry: mapClientOptionsByCountry(item.OptionsByCountry),
					ExpireAt:         now.Add(ttl),
				})
				if err == nil {
					res.TitlesCached++
					if item.MediaType == "movie" {
						res.MoviesCached++
					} else {
						res.ShowsCached++
					}
				}
			}

			if !hasMore || nextCursor == "" {
				break
			}
			cursor = nextCursor
		}
	}

	return res, nil
}

func (s *SetupRapidAPICuelinks) GetMonthlyUsage(
	ctx context.Context,
) (models.StreamingMonthlyUsage, error) {
	return s.streamingRepo.GetMonthlyUsage(ctx, s.cfg.StreamingMonthlyQuotaCap)
}
