package models

import (
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type StreamingProvider struct {
	ServiceID   string `bson:"service_id" json:"serviceId"`
	ServiceName string `bson:"service_name" json:"serviceName"`
	Type        string `bson:"type" json:"type"` // "subscription", "rent", "buy", "free", "addon"
	Link        string `bson:"link" json:"link"`
	VideoLink   string `bson:"video_link,omitempty" json:"videoLink,omitempty"`
	Quality     string `bson:"quality,omitempty" json:"quality,omitempty"`
	Price       string `bson:"price,omitempty" json:"price,omitempty"`
	Currency    string `bson:"currency,omitempty" json:"currency,omitempty"`
	AddonName   string `bson:"addon_name,omitempty" json:"addonName,omitempty"`
	LogoLight   string `bson:"logo_light,omitempty" json:"logoLight,omitempty"`
	LogoDark    string `bson:"logo_dark,omitempty" json:"logoDark,omitempty"`
}

type StreamingAvailabilityCache struct {
	ID               bson.ObjectID                  `bson:"_id,omitempty" json:"id"`
	MediaType        string                         `bson:"media_type" json:"mediaType"` // "movie" | "show"
	TMDBID           int                            `bson:"tmdb_id" json:"tmdbId"`
	Slug             string                         `bson:"slug" json:"slug"`
	OptionsByCountry map[string][]StreamingProvider `bson:"options_by_country" json:"optionsByCountry"`
	FetchedAt        time.Time                      `bson:"fetched_at" json:"fetchedAt"`
	ExpireAt         time.Time                      `bson:"expire_at" json:"expireAt"`
}

type StreamingAvailabilityResponse struct {
	Enabled            bool                `json:"enabled"`
	MediaType          string              `json:"mediaType"`
	Slug               string              `json:"slug"`
	TMDBID             int                 `json:"tmdbId"`
	Country            string              `json:"country"`
	AvailableCountries []string            `json:"availableCountries"`
	Cached             bool                `json:"cached"`
	Verified           bool                `json:"verified"`
	Options            []StreamingProvider `json:"options"`
}

type StreamingMonthlyUsage struct {
	Month     string `json:"month"`
	Used      int    `json:"used"`
	Limit     int    `json:"limit"`
	Remaining int    `json:"remaining"`
}
