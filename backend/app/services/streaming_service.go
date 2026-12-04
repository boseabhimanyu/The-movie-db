package services

import (
	"context"
	"fmt"
	"net/url"
	"sort"
	"strings"
	"time"

	"movie-app/apperrors"
	"movie-app/config"
	"movie-app/integrations/streaming"
	"movie-app/models"
	"movie-app/repository"
)

type StreamingService struct {
	streamingRepo   repository.StreamingRepository
	streamingClient *streaming.Client
	movieService    *MovieService
	showService     *ShowService
	cfg             config.Config
}

func NewStreamingService(
	streamingRepo repository.StreamingRepository,
	streamingClient *streaming.Client,
	movieService *MovieService,
	showService *ShowService,
	cfg config.Config,
) *StreamingService {
	return &StreamingService{
		streamingRepo:   streamingRepo,
		streamingClient: streamingClient,
		movieService:    movieService,
		showService:     showService,
		cfg:             cfg,
	}
}

func (s *StreamingService) GetMovieAvailability(
	ctx context.Context,
	idOrSlug string,
	countryCode string,
) (*models.StreamingAvailabilityResponse, error) {
	movie, err := s.movieService.GetMovieDetails(ctx, idOrSlug)
	if err != nil {
		return nil, err
	}

	slug := strings.TrimSpace(movie.IDs.Slug)
	if slug == "" {
		slug = strings.TrimSpace(idOrSlug)
	}

	return s.getAvailability(ctx, "movie", movie.IDs.TMDB, slug, countryCode)
}

func (s *StreamingService) GetShowAvailability(
	ctx context.Context,
	idOrSlug string,
	countryCode string,
) (*models.StreamingAvailabilityResponse, error) {
	show, err := s.showService.GetShowDetails(ctx, idOrSlug)
	if err != nil {
		return nil, err
	}

	slug := strings.TrimSpace(show.IDs.Slug)
	if slug == "" {
		slug = strings.TrimSpace(idOrSlug)
	}

	return s.getAvailability(ctx, "show", show.IDs.TMDB, slug, countryCode)
}

func (s *StreamingService) getAvailability(
	ctx context.Context,
	mediaType string,
	tmdbID int,
	slug string,
	countryCode string,
) (*models.StreamingAvailabilityResponse, error) {
	country := s.normalizeCountry(countryCode)
	now := time.Now().UTC()

	resp := &models.StreamingAvailabilityResponse{
		MediaType:          mediaType,
		Slug:               slug,
		TMDBID:             tmdbID,
		Country:            country,
		Cached:             false,
		Verified:           false,
		Options:            []models.StreamingProvider{},
		AvailableCountries: []string{},
	}

	if tmdbID <= 0 {
		return resp, nil
	}

	// 1. Check single global MongoDB document for (mediaType, tmdbID)
	cached, err := s.streamingRepo.GetCached(ctx, mediaType, tmdbID)
	if err == nil && cached != nil && cached.OptionsByCountry != nil {
		// Fresh (< 14 days old): serve requested country immediately with zero API calls
		if cached.ExpireAt.After(now) {
			resp.Cached = true
			resp.Verified = true
			resp.AvailableCountries = extractAvailableCountries(cached.OptionsByCountry)
			resp.Options = s.decorateAffiliateLinks(cached.OptionsByCountry[country])
			return resp, nil
		}
	}

	// Helper to serve stale cache gracefully whenever live refresh isn't possible
	serveStaleFallback := func() (*models.StreamingAvailabilityResponse, error) {
		if cached != nil && cached.OptionsByCountry != nil {
			resp.Cached = true
			resp.Verified = true
			resp.AvailableCountries = extractAvailableCountries(cached.OptionsByCountry)
			resp.Options = s.decorateAffiliateLinks(cached.OptionsByCountry[country])
		}
		return resp, nil
	}

	// 2. If API key is not configured, fall back to stale cache (or empty if never cached)
	if !s.streamingClient.IsConfigured() {
		return serveStaleFallback()
	}

	// 3. Enforce monthly quota safety cap before making 1 global API call
	allowed, err := s.streamingRepo.TryConsumeQuota(ctx, s.cfg.StreamingMonthlyQuotaCap)
	if err != nil || !allowed {
		return serveStaleFallback()
	}

	// 4. Fetch all countries in a single API call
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
	resp.Options = s.decorateAffiliateLinks(providersByCountry[country])
	return resp, nil
}

func mapClientOptionsByCountry(
	rawByCountry map[string][]streaming.StreamingOption,
) map[string][]models.StreamingProvider {
	out := make(map[string][]models.StreamingProvider, len(rawByCountry))
	for iso, rawOpts := range rawByCountry {
		providers := make([]models.StreamingProvider, 0, len(rawOpts))
		for _, opt := range rawOpts {
			providers = append(providers, models.StreamingProvider{
				ServiceID:   opt.ServiceID,
				ServiceName: opt.ServiceName,
				Type:        opt.Type,
				Link:        opt.Link,
				VideoLink:   opt.VideoLink,
				Quality:     opt.Quality,
				Price:       opt.Price,
				Currency:    opt.Currency,
				AddonName:   opt.AddonName,
				LogoLight:   opt.LogoLight,
				LogoDark:    opt.LogoDark,
			})
		}
		out[iso] = providers
	}
	return out
}

func (s *StreamingService) normalizeCountry(countryCode string) string {
	code := strings.ToUpper(strings.TrimSpace(countryCode))
	if isValidISO2Country(code) {
		return code
	}
	def := strings.ToUpper(strings.TrimSpace(s.cfg.StreamingDefaultCountry))
	if isValidISO2Country(def) {
		return def
	}
	return "IN"
}

func isValidISO2Country(code string) bool {
	if len(code) != 2 {
		return false
	}
	for i := 0; i < 2; i++ {
		if code[i] < 'A' || code[i] > 'Z' {
			return false
		}
	}
	return code != "XX" && code != "T1"
}

// decorateAffiliateLinks applies Primary (Amazon tag) -> Secondary (Cuelinks) -> plain direct link
// dynamically at read time so changing affiliate IDs in .env updates cached items immediately.
func (s *StreamingService) decorateAffiliateLinks(
	items []models.StreamingProvider,
) []models.StreamingProvider {
	if len(items) == 0 {
		return []models.StreamingProvider{}
	}

	out := make([]models.StreamingProvider, len(items))
	for i, item := range items {
		copyItem := item
		copyItem.Link = s.buildOutboundLink(item.Link, item.ServiceID)
		if item.VideoLink != "" {
			copyItem.VideoLink = s.buildOutboundLink(item.VideoLink, item.ServiceID)
		}
		out[i] = copyItem
	}
	return out
}

func (s *StreamingService) buildOutboundLink(rawURL, serviceID string) string {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return ""
	}

	parsed, err := url.Parse(trimmed)
	if err != nil {
		return trimmed
	}

	host := strings.ToLower(parsed.Hostname())
	isAmazon := strings.EqualFold(serviceID, "prime") ||
		strings.Contains(host, "amazon.") ||
		strings.Contains(host, "primevideo.")

	// 1. Primary: Direct Amazon Associate tag for Prime Video / Amazon links
	if isAmazon && s.cfg.AffiliateAmazonTag != "" {
		q := parsed.Query()
		q.Set("tag", s.cfg.AffiliateAmazonTag)
		parsed.RawQuery = q.Encode()
		return parsed.String()
	}

	// 2. Secondary: Cuelinks universal affiliate redirect wrapper
	if s.cfg.AffiliateCuelinksPubID != "" {
		return fmt.Sprintf(
			"https://linksredirect.com/?pub_id=%s&url=%s",
			url.QueryEscape(s.cfg.AffiliateCuelinksPubID),
			url.QueryEscape(trimmed),
		)
	}

	// 3. Fallback: Clean unmodified deep link
	return trimmed
}

var _ = apperrors.ErrMediaNotFound

type StreamingWarmResult struct {
	RequestsUsed int `json:"requestsUsed"`
	TitlesCached int `json:"titlesCached"`
	MoviesCached int `json:"moviesCached"`
	ShowsCached  int `json:"showsCached"`
}

// WarmPopularCache pre-populates MongoDB with the top popular movies and shows
// globally across all countries using batch search (20 titles per 1 API call).
func (s *StreamingService) WarmPopularCache(
	ctx context.Context,
	pagesPerType int, // e.g., 2 => 40 movies + 40 shows = 80 titles in 4 requests
) (*StreamingWarmResult, error) {
	if !s.streamingClient.IsConfigured() {
		return nil, fmt.Errorf("streaming API key not configured")
	}

	if pagesPerType < 1 {
		pagesPerType = 1
	}
	if pagesPerType > 5 {
		pagesPerType = 5 // safety cap: max 10 requests total (100 movies + 100 shows)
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

func extractAvailableCountries(byCountry map[string][]models.StreamingProvider) []string {
	if len(byCountry) == 0 {
		return []string{}
	}
	countries := make([]string, 0, len(byCountry))
	for code, opts := range byCountry {
		if len(opts) > 0 {
			countries = append(countries, code)
		}
	}
	sort.Strings(countries)
	return countries
}
