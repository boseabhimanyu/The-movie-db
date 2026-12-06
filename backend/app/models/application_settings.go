package models

import (
	"time"
)

const ApplicationSettingsID = "application"

type ApplicationSettings struct {
	ID                    string               `bson:"_id" json:"-"`
	RegistrationEnabled   bool                 `bson:"registration_enabled" json:"registrationEnabled"`
	TwoFactorEnabled      bool                 `bson:"two_factor_enabled" json:"twoFactorEnabled"`
	LoginWithPrimaryEmail bool                 `bson:"login_with_primary_email" json:"loginWithPrimaryEmail"`
	LoginWithUsername     bool                 `bson:"login_with_username" json:"loginWithUsername"`
	LoginWithPhone        bool                 `bson:"login_with_phone" json:"loginWithPhone"`
	UnverifiedMaxReviews  int                  `bson:"unverified_max_reviews" json:"unverifiedMaxReviews"`
	DailyReportLimit      int                  `bson:"daily_report_limit" json:"daily_report_limit"`
	MenuMaxDepth          MenuMaxDepthSettings `bson:"menu_max_depth" json:"menuMaxDepth"`
	StreamingEnabled      bool                 `bson:"streaming_enabled" json:"streamingEnabled"`
	StreamingSetupMode    string               `bson:"streaming_setup_mode" json:"streamingSetupMode"`
	UpdatedAt             time.Time            `bson:"updated_at" json:"-"`
	UpdatedBy             string               `bson:"updated_by" json:"-"`
}
type MenuMaxDepthSettings struct {
	Top    int `bson:"top" json:"top"`
	Left   int `bson:"left" json:"left"`
	Bottom int `bson:"bottom" json:"bottom"`
}
