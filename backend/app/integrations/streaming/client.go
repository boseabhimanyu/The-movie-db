package streaming

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Client struct {
	apiKey     string
	apiHost    string
	httpClient *http.Client
}

type StreamingOption struct {
	ServiceID   string `json:"serviceId"`
	ServiceName string `json:"serviceName"`
	Type        string `json:"type"` // "subscription", "rent", "buy", "free", "addon"
	Link        string `json:"link"`
	VideoLink   string `json:"videoLink,omitempty"`
	Quality     string `json:"quality,omitempty"`
	Price       string `json:"price,omitempty"`
	Currency    string `json:"currency,omitempty"`
	AddonName   string `json:"addonName,omitempty"`
	LogoLight   string `json:"logoLight,omitempty"`
	LogoDark    string `json:"logoDark,omitempty"`
}

// Raw API response structs for Movie of the Night Streaming Availability API v4
type apiShowResponse struct {
	StreamingOptions map[string][]apiStreamingOption `json:"streamingOptions"`
}

type apiStreamingOption struct {
	Service struct {
		ID       string `json:"id"`
		Name     string `json:"name"`
		ImageSet struct {
			LightThemeImage string `json:"lightThemeImage"`
			DarkThemeImage  string `json:"darkThemeImage"`
		} `json:"imageSet"`
	} `json:"service"`
	Type      string `json:"type"`
	Link      string `json:"link"`
	VideoLink string `json:"videoLink"`
	Quality   string `json:"quality"`
	Addon     *struct {
		Name string `json:"name"`
	} `json:"addon"`
	Price *struct {
		Amount    string `json:"amount"`
		Currency  string `json:"currency"`
		Formatted string `json:"formatted"`
	} `json:"price"`
}

func NewClient(apiKey, apiHost string) *Client {
	host := strings.TrimSpace(apiHost)
	if host == "" {
		host = "streaming-availability.p.rapidapi.com"
	}
	return &Client{
		apiKey:  strings.TrimSpace(apiKey),
		apiHost: host,
		httpClient: &http.Client{
			Timeout: 10 * time.Second,
		},
	}
}

func (c *Client) IsConfigured() bool {
	return c != nil && c.apiKey != ""
}

// GetByTMDB fetches streaming options for a movie ("movie") or TV show ("series") by TMDB ID and ISO-2 country code.
func (c *Client) GetByTMDB(
	ctx context.Context,
	mediaType string,
	tmdbID int,
	countryCode string,
) ([]StreamingOption, error) {
	if !c.IsConfigured() {
		return nil, fmt.Errorf("streaming API key not configured")
	}
	if tmdbID <= 0 {
		return nil, fmt.Errorf("invalid tmdbID: %d", tmdbID)
	}

	apiType := "movie"
	if strings.EqualFold(mediaType, "show") || strings.EqualFold(mediaType, "series") {
		apiType = "tv"
	}

	country := strings.ToLower(strings.TrimSpace(countryCode))
	if len(country) != 2 {
		country = "in"
	}

	endpoint := fmt.Sprintf(
		"https://%s/shows/%s/%d?country=%s&series_granularity=show",
		c.apiHost,
		url.PathEscape(apiType),
		tmdbID,
		url.QueryEscape(country),
	)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-RapidAPI-Key", c.apiKey)
	req.Header.Set("X-RapidAPI-Host", c.apiHost)
	req.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	// 404 simply means the title is not yet indexed in Streaming Availability API
	if resp.StatusCode == http.StatusNotFound {
		return []StreamingOption{}, nil
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, fmt.Errorf("streaming API status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var parsed apiShowResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}

	rawList := parsed.StreamingOptions[country]
	if len(rawList) == 0 {
		rawList = parsed.StreamingOptions[strings.ToUpper(country)]
	}

	seen := make(map[string]struct{}, len(rawList))
	results := make([]StreamingOption, 0, len(rawList))

	for _, item := range rawList {
		dedupKey := strings.ToLower(item.Service.ID + ":" + item.Type + ":" + item.Link)
		if _, exists := seen[dedupKey]; exists {
			continue
		}
		seen[dedupKey] = struct{}{}

		opt := StreamingOption{
			ServiceID:   item.Service.ID,
			ServiceName: item.Service.Name,
			Type:        strings.ToLower(item.Type),
			Link:        item.Link,
			VideoLink:   item.VideoLink,
			Quality:     strings.ToUpper(item.Quality),
			LogoLight:   item.Service.ImageSet.LightThemeImage,
			LogoDark:    item.Service.ImageSet.DarkThemeImage,
		}
		if item.Addon != nil {
			opt.AddonName = item.Addon.Name
		}
		if item.Price != nil {
			opt.Price = item.Price.Formatted
			opt.Currency = item.Price.Currency
		}
		results = append(results, opt)
	}

	return results, nil
}

type BatchStreamingItem struct {
	MediaType string            `json:"mediaType"` // "movie" or "show"
	TMDBID    int               `json:"tmdbId"`
	Title     string            `json:"title"`
	Options   []StreamingOption `json:"options"`
}

type apiSearchFiltersResponse struct {
	Shows      []apiSearchShowItem `json:"shows"`
	HasMore    bool                `json:"hasMore"`
	NextCursor string              `json:"nextCursor"`
}

type apiSearchShowItem struct {
	ShowType         string                          `json:"showType"` // "movie" or "series"
	TMDBID           string                          `json:"tmdbId"`   // e.g. "movie/238" or "tv/84773"
	Title            string                          `json:"title"`
	StreamingOptions map[string][]apiStreamingOption `json:"streamingOptions"`
}

func parseTMDBIDString(raw string) int {
	trimmed := strings.TrimSpace(raw)
	if idx := strings.LastIndex(trimmed, "/"); idx != -1 {
		trimmed = trimmed[idx+1:]
	}
	var id int
	_, _ = fmt.Sscanf(trimmed, "%d", &id)
	return id
}

func mapRawOptions(rawList []apiStreamingOption) []StreamingOption {
	seen := make(map[string]struct{}, len(rawList))
	results := make([]StreamingOption, 0, len(rawList))

	for _, item := range rawList {
		dedupKey := strings.ToLower(item.Service.ID + ":" + item.Type + ":" + item.Link)
		if _, exists := seen[dedupKey]; exists {
			continue
		}
		seen[dedupKey] = struct{}{}

		opt := StreamingOption{
			ServiceID:   item.Service.ID,
			ServiceName: item.Service.Name,
			Type:        strings.ToLower(item.Type),
			Link:        item.Link,
			VideoLink:   item.VideoLink,
			Quality:     strings.ToUpper(item.Quality),
			LogoLight:   item.Service.ImageSet.LightThemeImage,
			LogoDark:    item.Service.ImageSet.DarkThemeImage,
		}
		if item.Addon != nil {
			opt.AddonName = item.Addon.Name
		}
		if item.Price != nil {
			opt.Price = item.Price.Formatted
			opt.Currency = item.Price.Currency
		}
		results = append(results, opt)
	}
	return results
}

// SearchPopularBatch fetches up to 20 popular titles per request for a country
// using cursor pagination, drastically reducing API quota usage for pre-warming.
func (c *Client) SearchPopularBatch(
	ctx context.Context,
	mediaType string, // "movie", "show", or "" for both
	countryCode string,
	cursor string,
) ([]BatchStreamingItem, string, bool, error) {
	if !c.IsConfigured() {
		return nil, "", false, fmt.Errorf("streaming API key not configured")
	}

	country := strings.ToLower(strings.TrimSpace(countryCode))
	if len(country) != 2 {
		country = "in"
	}

	params := url.Values{}
	params.Set("country", country)
	params.Set("order_by", "popularity_1year")
	params.Set("order_direction", "desc")
	params.Set("series_granularity", "show")

	if strings.EqualFold(mediaType, "movie") {
		params.Set("show_type", "movie")
	} else if strings.EqualFold(mediaType, "show") || strings.EqualFold(mediaType, "series") {
		params.Set("show_type", "series")
	}

	if strings.TrimSpace(cursor) != "" {
		params.Set("cursor", strings.TrimSpace(cursor))
	}

	endpoint := fmt.Sprintf("https://%s/shows/search/filters?%s", c.apiHost, params.Encode())

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, "", false, err
	}
	req.Header.Set("X-RapidAPI-Key", c.apiKey)
	req.Header.Set("X-RapidAPI-Host", c.apiHost)
	req.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, "", false, err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, "", false, fmt.Errorf("streaming batch API status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var parsed apiSearchFiltersResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, "", false, err
	}

	items := make([]BatchStreamingItem, 0, len(parsed.Shows))
	for _, s := range parsed.Shows {
		tmdbID := parseTMDBIDString(s.TMDBID)
		if tmdbID <= 0 {
			continue
		}

		normalizedType := "movie"
		if strings.EqualFold(s.ShowType, "series") || strings.EqualFold(s.ShowType, "show") {
			normalizedType = "show"
		}

		rawList := s.StreamingOptions[country]
		if len(rawList) == 0 {
			rawList = s.StreamingOptions[strings.ToUpper(country)]
		}

		items = append(items, BatchStreamingItem{
			MediaType: normalizedType,
			TMDBID:    tmdbID,
			Title:     s.Title,
			Options:   mapRawOptions(rawList),
		})
	}

	return items, parsed.NextCursor, parsed.HasMore, nil
}
