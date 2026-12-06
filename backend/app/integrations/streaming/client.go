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
			Timeout: 12 * time.Second,
		},
	}
}

func (c *Client) IsConfigured() bool {
	return c != nil && c.apiKey != ""
}

func mapRawOptionsByCountry(
	rawByCountry map[string][]apiStreamingOption,
) map[string][]StreamingOption {
	byCountry := make(map[string][]StreamingOption, len(rawByCountry))
	for code, rawList := range rawByCountry {
		iso := strings.ToUpper(strings.TrimSpace(code))
		if len(iso) != 2 {
			continue
		}
		byCountry[iso] = mapRawOptions(rawList)
	}
	return byCountry
}

// GetAllCountriesByTMDB fetches streaming options across all available countries
// for a single movie ("movie") or TV show ("show"/"series") in one API call.
func (c *Client) GetAllCountriesByTMDB(
	ctx context.Context,
	mediaType string,
	tmdbID int,
) (map[string][]StreamingOption, error) {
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

	endpoint := fmt.Sprintf(
		"https://%s/shows/%s/%d?series_granularity=show",
		c.apiHost,
		url.PathEscape(apiType),
		tmdbID,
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
		return map[string][]StreamingOption{}, nil
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, fmt.Errorf("streaming API status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var parsed apiShowResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}

	return mapRawOptionsByCountry(parsed.StreamingOptions), nil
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
