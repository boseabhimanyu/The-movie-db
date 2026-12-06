package services

import (
	"context"
	"strings"
	"time"

	"movie-app/config"
	"movie-app/integrations/amazon"
	"movie-app/models"
	"movie-app/repository"
)

const amazonUSCacheSuffix = "_amazon_us"

type SetupAmazonUS struct {
	streamingRepo repository.StreamingRepository
	amazonClient  *amazon.Client
	movieService  *MovieService
	showService   *ShowService
	cfg           config.Config
}

func NewSetupAmazonUS(
	streamingRepo repository.StreamingRepository,
	amazonClient *amazon.Client,
	movieService *MovieService,
	showService *ShowService,
	cfg config.Config,
) *SetupAmazonUS {
	return &SetupAmazonUS{
		streamingRepo: streamingRepo,
		amazonClient:  amazonClient,
		movieService:  movieService,
		showService:   showService,
		cfg:           cfg,
	}
}

func (s *SetupAmazonUS) ID() string {
	return StreamingAmazon
}

func (s *SetupAmazonUS) GetAvailability(
	ctx context.Context,
	mediaType string,
	tmdbID int,
	slug string,
	country string,
) (*models.StreamingAvailabilityResponse, error) {
	now := time.Now().UTC()
	cacheKeyType := mediaType + amazonUSCacheSuffix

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

	// 1. Check isolated US Amazon cache (24h max TTL per Amazon Associates license)
	cached, err := s.streamingRepo.GetCached(ctx, cacheKeyType, tmdbID)
	if err == nil && cached != nil && cached.OptionsByCountry != nil && cached.ExpireAt.After(now) {
		resp.Cached = true
		resp.Verified = true
		resp.AvailableCountries = extractAvailableCountries(cached.OptionsByCountry)
		if country == "US" {
			resp.Options = cached.OptionsByCountry["US"]
		}
		return resp, nil
	}

	// 2. If Amazon Creators API credentials are not configured yet, return empty safely
	if !s.amazonClient.IsConfigured() {
		return resp, nil
	}

	// 3. Resolve title & release year for Creators API SearchItems lookup
	title, year := s.resolveTitleAndYear(ctx, mediaType, slug)
	if title == "" {
		return resp, nil
	}

	// 4. Query US Amazon Creators API (www.amazon.com)
	offers, err := s.amazonClient.SearchUSMedia(ctx, mediaType, title, year)
	if err != nil {
		return resp, nil
	}

	providers := make([]models.StreamingProvider, 0, len(offers))
	for _, offer := range offers {
		serviceID := "amazon_us"
		serviceName := "Amazon"
		if offer.IsPrimeVideo {
			serviceID = "prime_us"
			serviceName = "Amazon Prime Video"
		}

		providers = append(providers, models.StreamingProvider{
			ServiceID:   serviceID,
			ServiceName: serviceName,
			Type:        offer.OfferType,
			Link:        offer.DetailURL,
			Price:       offer.Price,
			Currency:    offer.Currency,
			AddonName:   offer.Title,
			LogoLight:   offer.ImageURL,
			LogoDark:    offer.ImageURL,
		})
	}

	byCountry := map[string][]models.StreamingProvider{}
	if len(providers) > 0 {
		byCountry["US"] = providers
	}

	// Amazon Associates IP License caps offer/price caching at 24 hours
	_ = s.streamingRepo.UpsertCache(ctx, &models.StreamingAvailabilityCache{
		MediaType:        cacheKeyType,
		TMDBID:           tmdbID,
		Slug:             slug,
		OptionsByCountry: byCountry,
		ExpireAt:         now.Add(24 * time.Hour),
	})

	resp.Verified = true
	resp.AvailableCountries = extractAvailableCountries(byCountry)
	if country == "US" {
		resp.Options = providers
	}
	return resp, nil
}

func (s *SetupAmazonUS) resolveTitleAndYear(ctx context.Context, mediaType, slug string) (string, int) {
	if strings.EqualFold(mediaType, "show") {
		if s.showService == nil {
			return "", 0
		}
		show, err := s.showService.GetShowDetails(ctx, slug)
		if err != nil || show == nil {
			return "", 0
		}
		return strings.TrimSpace(show.Title), show.Year
	}

	if s.movieService == nil {
		return "", 0
	}
	movie, err := s.movieService.GetMovieDetails(ctx, slug)
	if err != nil || movie == nil {
		return "", 0
	}
	return strings.TrimSpace(movie.Title), movie.Year
}
