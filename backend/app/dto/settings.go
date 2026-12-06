package dto

type PublicSettingsResponse struct {
	RegistrationEnabled bool   `json:"registration_enabled"`
	StreamingEnabled    bool   `json:"streaming_enabled"`
	LoginHint           string `json:"login_hint"`
}

type MenuMaxDepthRequest struct {
	Top    *int `json:"top"`
	Left   *int `json:"left"`
	Bottom *int `json:"bottom"`
}

type MenuMaxDepthResponse struct {
	Top    int `json:"top"`
	Left   int `json:"left"`
	Bottom int `json:"bottom"`
}
type UpdateSettingsRequest struct {
	RegistrationEnabled   *bool                `json:"registration_enabled"`
	TwoFactorEnabled      *bool                `json:"two_factor_enabled"`
	LoginWithPrimaryEmail *bool                `json:"login_with_primary_email"`
	LoginWithUsername     *bool                `json:"login_with_username"`
	LoginWithPhone        *bool                `json:"login_with_phone"`
	UnverifiedMaxReviews  *int                 `json:"unverified_max_reviews"`
	DailyReportLimit      *int                 `json:"daily_report_limit"`
	StreamingEnabled      *bool                `json:"streaming_enabled"`
	StreamingSetupMode    *string              `json:"streaming_setup_mode"`
	MenuMaxDepth          *MenuMaxDepthRequest `json:"menu_max_depth"`
}

type PrivateSettingsResponse struct {
	RegistrationEnabled   bool                 `json:"registration_enabled"`
	TwoFactorEnabled      bool                 `json:"two_factor_enabled"`
	LoginWithPrimaryEmail bool                 `json:"login_with_primary_email"`
	LoginWithUsername     bool                 `json:"login_with_username"`
	LoginWithPhone        bool                 `json:"login_with_phone"`
	UnverifiedMaxReviews  int                  `json:"unverified_max_reviews"`
	DailyReportLimit      int                  `json:"daily_report_limit"`
	StreamingEnabled      bool                 `json:"streaming_enabled"`
	StreamingSetupMode    string               `json:"streaming_setup_mode"`
	MenuMaxDepth          MenuMaxDepthResponse `json:"menu_max_depth"`
}

type CustomerSettingsResponse struct {
	TwoFactorEnabled bool `json:"two_factor_enabled"`
}
