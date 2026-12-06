package services

import (
	"context"
	"fmt"
	"strings"

	"movie-app/apperrors"
	"movie-app/config"
	"movie-app/models"
)

const (
	StreamingRapidAPICuelinks = "cuelinks"
	StreamingAmazon           = "amazonaffiliate"
)

type StreamingUsageReporter interface {
	GetMonthlyUsage(ctx context.Context) (models.StreamingMonthlyUsage, error)
}

type StreamingWarmResult struct {
	RequestsUsed int `json:"requestsUsed"`
	TitlesCached int `json:"titlesCached"`
	MoviesCached int `json:"moviesCached"`
	ShowsCached  int `json:"showsCached"`
}

type StreamingService struct {
	setups          map[string]StreamingSetup
	defaultSetupID  string
	movieService    *MovieService
	showService     *ShowService
	settingsService *SettingsService
	cfg             config.Config
}

func NewStreamingService(
	movieService *MovieService,
	showService *ShowService,
	settingsService *SettingsService,
	cfg config.Config,
	setups ...StreamingSetup,
) *StreamingService {
	setupMap := make(map[string]StreamingSetup, len(setups))
	for _, setup := range setups {
		if setup != nil {
			setupMap[setup.ID()] = setup
		}
	}

	return &StreamingService{
		setups:          setupMap,
		defaultSetupID:  StreamingRapidAPICuelinks,
		movieService:    movieService,
		showService:     showService,
		settingsService: settingsService,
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

	enabled := false
	if s.settingsService != nil {
		if val, err := s.settingsService.IsStreamingEnabled(ctx); err == nil {
			enabled = val
		}
	}

	emptyResp := &models.StreamingAvailabilityResponse{
		Enabled:            enabled,
		MediaType:          mediaType,
		Slug:               slug,
		TMDBID:             tmdbID,
		Country:            country,
		Cached:             false,
		Verified:           false,
		Options:            []models.StreamingProvider{},
		AvailableCountries: []string{},
	}

	// Switch 1: Master visibility off -> skip cache & provider calls completely
	if !enabled || tmdbID <= 0 {
		return emptyResp, nil
	}

	// Switch 2: Pick active setup strategy ("cuelinks", "amazonaffiliate", ...)
	setup := s.resolveActiveSetup(ctx)
	if setup == nil {
		return emptyResp, nil
	}

	resp, err := setup.GetAvailability(ctx, mediaType, tmdbID, slug, country)
	if err != nil {
		return nil, err
	}
	if resp != nil {
		resp.Enabled = enabled
	}
	return resp, nil
}

func (s *StreamingService) WarmPopularCache(
	ctx context.Context,
	pagesPerType int,
) (*StreamingWarmResult, error) {
	setup := s.resolveActiveSetup(ctx)
	if setup == nil {
		return nil, fmt.Errorf("active streaming setup is not configured")
	}

	warmer, ok := setup.(StreamingCacheWarmer)
	if !ok {
		return nil, fmt.Errorf("setup %q does not support batch cache warming", setup.ID())
	}

	return warmer.WarmPopularCache(ctx, pagesPerType)
}

func (s *StreamingService) resolveActiveSetup(ctx context.Context) StreamingSetup {
	mode := s.defaultSetupID
	if s.settingsService != nil {
		if val, err := s.settingsService.GetStreamingSetupMode(ctx); err == nil && val != "" {
			mode = val
		}
	}
	return s.setups[mode]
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

func (s *StreamingService) GetMonthlyUsage(ctx context.Context) (models.StreamingMonthlyUsage, error) {
	setup := s.resolveActiveSetup(ctx)
	if setup == nil {
		return models.StreamingMonthlyUsage{}, nil
	}

	reporter, ok := setup.(StreamingUsageReporter)
	if !ok {
		return models.StreamingMonthlyUsage{}, nil
	}

	return reporter.GetMonthlyUsage(ctx)
}

var _ = apperrors.ErrMediaNotFound
