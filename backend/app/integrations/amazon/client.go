package amazon

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	USMarketplace    = "www.amazon.com"
	CatalogSearchURL = "https://creatorsapi.amazon/catalog/v1/searchItems"
)

type Config struct {
	CredentialID      string
	CredentialSecret  string
	CredentialVersion string // e.g. "3.1" (LwA) or "2.1" (NA Cognito)
	PartnerTag        string // US Associates tag, e.g. "yourstore-20"
}

type ProductOffer struct {
	ASIN         string
	Title        string
	DetailURL    string // Already includes partnerTag when returned by Creators API
	ImageURL     string
	Price        string
	Currency     string
	IsPrimeVideo bool
	OfferType    string // "subscription", "rent", "buy"
}

type Client struct {
	cfg        Config
	httpClient *http.Client

	mu          sync.Mutex
	accessToken string
	tokenExpiry time.Time
}

func NewClient(cfg Config) *Client {
	ver := strings.TrimSpace(cfg.CredentialVersion)
	if ver == "" {
		ver = "3.1"
	}
	cfg.CredentialID = strings.TrimSpace(cfg.CredentialID)
	cfg.CredentialSecret = strings.TrimSpace(cfg.CredentialSecret)
	cfg.CredentialVersion = ver
	cfg.PartnerTag = strings.TrimSpace(cfg.PartnerTag)

	return &Client{
		cfg: cfg,
		httpClient: &http.Client{
			Timeout: 12 * time.Second,
		},
	}
}

func (c *Client) IsConfigured() bool {
	return c != nil &&
		c.cfg.CredentialID != "" &&
		c.cfg.CredentialSecret != "" &&
		c.cfg.PartnerTag != ""
}

// SearchUSMedia searches US Amazon (www.amazon.com) for Prime Video / digital & disc
// listings matching a movie or TV show title and release year.
func (c *Client) SearchUSMedia(
	ctx context.Context,
	mediaType string,
	title string,
	year int,
) ([]ProductOffer, error) {
	if !c.IsConfigured() {
		return nil, fmt.Errorf("amazon creators API credentials not configured")
	}

	cleanTitle := strings.TrimSpace(title)
	if cleanTitle == "" {
		return nil, fmt.Errorf("empty title for amazon search")
	}

	keywords := cleanTitle
	if year > 0 {
		keywords = fmt.Sprintf("%s %d", cleanTitle, year)
	}

	token, err := c.getAccessToken(ctx)
	if err != nil {
		return nil, err
	}

	// Search MoviesAndTV index on www.amazon.com
	reqBody := searchItemsRequest{
		Keywords:    keywords,
		SearchIndex: "MoviesAndTV",
		ItemCount:   5,
		Marketplace: USMarketplace,
		PartnerTag:  c.cfg.PartnerTag,
		Resources: []string{
			"itemInfo.title",
			"itemInfo.productInfo",
			"images.primary.medium",
			"offersV2.listings.price",
			"offersV2.listings.type",
		},
	}

	rawPayload, err := json.Marshal(reqBody)
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, CatalogSearchURL, bytes.NewReader(rawPayload))
	if err != nil {
		return nil, err
	}

	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("x-marketplace", USMarketplace)
	req.Header.Set("Authorization", c.buildAuthHeader(token))

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound {
		return []ProductOffer{}, nil
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return nil, fmt.Errorf("amazon creators API status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var parsed searchItemsResponse
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return nil, err
	}

	offers := make([]ProductOffer, 0, len(parsed.SearchResult.Items))
	for _, item := range parsed.SearchResult.Items {
		if item.ASIN == "" || item.DetailPageURL == "" {
			continue
		}

		offer := ProductOffer{
			ASIN:      item.ASIN,
			Title:     item.ItemInfo.Title.DisplayValue,
			DetailURL: ensurePartnerTag(item.DetailPageURL, c.cfg.PartnerTag),
			ImageURL:  item.Images.Primary.Medium.URL,
			OfferType: "buy",
		}

		if strings.Contains(strings.ToLower(offer.Title), "prime video") ||
			strings.Contains(strings.ToLower(item.DetailPageURL), "instant-video") {
			offer.IsPrimeVideo = true
			offer.OfferType = "rent"
		}

		if len(item.OffersV2.Listings) > 0 {
			listing := item.OffersV2.Listings[0]
			if listing.Price.Money.DisplayAmount != "" {
				offer.Price = listing.Price.Money.DisplayAmount
				offer.Currency = listing.Price.Money.Currency
			}
			if strings.EqualFold(listing.Type, "RENTAL") {
				offer.OfferType = "rent"
			}
		}

		offers = append(offers, offer)
	}

	return offers, nil
}

func (c *Client) buildAuthHeader(token string) string {
	// v2.x Cognito credentials require ", Version <ver>" suffix; v3.x LwA uses plain Bearer token
	if strings.HasPrefix(c.cfg.CredentialVersion, "2.") {
		return fmt.Sprintf("Bearer %s, Version %s", token, c.cfg.CredentialVersion)
	}
	return "Bearer " + token
}

func (c *Client) getAccessToken(ctx context.Context) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.accessToken != "" && time.Now().UTC().Before(c.tokenExpiry) {
		return c.accessToken, nil
	}

	tokenURL := "https://api.amazon.com/auth/o2/token"
	scope := "creatorsapi::default"
	if strings.HasPrefix(c.cfg.CredentialVersion, "2.") {
		tokenURL = "https://creatorsapi.auth.us-east-1.amazoncognito.com/oauth2/token"
		scope = "creatorsapi/default"
	}

	bodyBytes, err := json.Marshal(map[string]string{
		"grant_type":    "client_credentials",
		"client_id":     c.cfg.CredentialID,
		"client_secret": c.cfg.CredentialSecret,
		"scope":         scope,
	})
	if err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, tokenURL, bytes.NewReader(bodyBytes))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		rawErr, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return "", fmt.Errorf("amazon oauth status %d: %s", resp.StatusCode, strings.TrimSpace(string(rawErr)))
	}

	var tokenResp struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&tokenResp); err != nil {
		return "", err
	}
	if tokenResp.AccessToken == "" {
		return "", fmt.Errorf("empty access_token from amazon oauth")
	}

	ttl := time.Duration(tokenResp.ExpiresIn-60) * time.Second
	if ttl <= 0 {
		ttl = 50 * time.Minute
	}

	c.accessToken = tokenResp.AccessToken
	c.tokenExpiry = time.Now().UTC().Add(ttl)
	return c.accessToken, nil
}

func ensurePartnerTag(rawURL, partnerTag string) string {
	u, err := url.Parse(rawURL)
	if err != nil || partnerTag == "" {
		return rawURL
	}
	q := u.Query()
	if q.Get("tag") == "" {
		q.Set("tag", partnerTag)
		u.RawQuery = q.Encode()
	}
	return u.String()
}

type searchItemsRequest struct {
	Keywords    string   `json:"keywords"`
	SearchIndex string   `json:"searchIndex"`
	ItemCount   int      `json:"itemCount"`
	Marketplace string   `json:"marketplace"`
	PartnerTag  string   `json:"partnerTag"`
	Resources   []string `json:"resources"`
}

type searchItemsResponse struct {
	SearchResult struct {
		Items []struct {
			ASIN          string `json:"asin"`
			DetailPageURL string `json:"detailPageURL"`
			ItemInfo      struct {
				Title struct {
					DisplayValue string `json:"displayValue"`
				} `json:"title"`
			} `json:"itemInfo"`
			Images struct {
				Primary struct {
					Medium struct {
						URL string `json:"url"`
					} `json:"medium"`
				} `json:"primary"`
			} `json:"images"`
			OffersV2 struct {
				Listings []struct {
					Type  string `json:"type"`
					Price struct {
						Money struct {
							DisplayAmount string `json:"displayAmount"`
							Currency      string `json:"currency"`
						} `json:"money"`
					} `json:"price"`
				} `json:"listings"`
			} `json:"offersV2"`
		} `json:"items"`
	} `json:"searchResult"`
}
