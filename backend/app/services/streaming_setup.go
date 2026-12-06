package services

import (
	"context"
	"sort"

	"movie-app/integrations/streaming"
	"movie-app/models"
)

// StreamingSetup defines the contract every setup mode ("setup1", "setup2", etc.) implements.
type StreamingSetup interface {
	ID() string
	GetAvailability(
		ctx context.Context,
		mediaType string,
		tmdbID int,
		slug string,
		country string,
	) (*models.StreamingAvailabilityResponse, error)
}

// StreamingCacheWarmer is an optional capability for setups that support batch cache pre-warming.
type StreamingCacheWarmer interface {
	WarmPopularCache(ctx context.Context, pagesPerType int) (*StreamingWarmResult, error)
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
