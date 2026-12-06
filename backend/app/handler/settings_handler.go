package handler

import (
	"errors"
	"net/http"

	"movie-app/config"
	"movie-app/dto"
	"movie-app/services"

	"github.com/gin-gonic/gin"
)

type SettingsHandler struct {
	settingsService *services.SettingsService
}

func NewSettingsHandler(
	settingsService *services.SettingsService,
) *SettingsHandler {
	return &SettingsHandler{
		settingsService: settingsService,
	}
}

func (h *SettingsHandler) GetPublicSettings(c *gin.Context) {
	settings, err := h.settingsService.GetSettings(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to get settings",
		})
		return
	}

	loginHint, err := h.settingsService.GetLoginHint(
		c.Request.Context(),
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to get public settings",
		})
		return
	}

	c.JSON(http.StatusOK, dto.PublicSettingsResponse{
		RegistrationEnabled: settings.RegistrationEnabled,
		StreamingEnabled:    settings.StreamingEnabled,
		LoginHint:           loginHint,
	})
}

func (h *SettingsHandler) GetPrivateSettings(c *gin.Context) {
	settings, err := h.settingsService.GetSettings(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to get settings",
		})
		return
	}

	c.JSON(http.StatusOK, dto.PrivateSettingsResponse{
		RegistrationEnabled:   settings.RegistrationEnabled,
		TwoFactorEnabled:      settings.TwoFactorEnabled,
		LoginWithPrimaryEmail: settings.LoginWithPrimaryEmail,
		LoginWithUsername:     settings.LoginWithUsername,
		LoginWithPhone:        settings.LoginWithPhone,
		UnverifiedMaxReviews:  settings.UnverifiedMaxReviews,
		DailyReportLimit:      settings.DailyReportLimit,
		StreamingEnabled:      settings.StreamingEnabled,
		StreamingSetupMode:    settings.StreamingSetupMode,
		MenuMaxDepth: dto.MenuMaxDepthResponse{
			Top:    settings.MenuMaxDepth.Top,
			Left:   settings.MenuMaxDepth.Left,
			Bottom: settings.MenuMaxDepth.Bottom,
		},
	})
}

func (h *SettingsHandler) Update(c *gin.Context) {
	var req dto.UpdateSettingsRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid request body",
		})
		return
	}

	if req.RegistrationEnabled == nil &&
		req.TwoFactorEnabled == nil &&
		req.LoginWithPrimaryEmail == nil &&
		req.LoginWithUsername == nil &&
		req.LoginWithPhone == nil &&
		req.UnverifiedMaxReviews == nil &&
		req.DailyReportLimit == nil &&
		req.StreamingEnabled == nil &&
		req.StreamingSetupMode == nil &&
		req.MenuMaxDepth == nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "no settings to update",
		})
		return
	}

	actorID := c.GetString("userID")

	if req.RegistrationEnabled != nil {
		if err := h.settingsService.UpdateRegistrationEnabled(
			c.Request.Context(),
			*req.RegistrationEnabled,
			actorID,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to update registration setting",
			})
			return
		}
	}

	if req.TwoFactorEnabled != nil {
		if err := h.settingsService.UpdateTwoFactorEnabled(
			c.Request.Context(),
			*req.TwoFactorEnabled,
			actorID,
		); err != nil {
			switch {
			case errors.Is(err, config.ErrTOTPEncryptionKeyMissing):
				c.JSON(http.StatusBadRequest, gin.H{
					"error": "2FA cannot be enabled because TOTP encryption key is not configured",
				})

			case errors.Is(err, config.ErrTOTPEncryptionKeyTooWeak):
				c.JSON(http.StatusBadRequest, gin.H{
					"error": "2FA cannot be enabled because TOTP encryption key is too weak",
				})

			case errors.Is(err, config.ErrBackupCodeCountTooLow),
				errors.Is(err, config.ErrBackupCodeLowThresholdTooLow),
				errors.Is(err, config.ErrBackupCodeCountTooCloseToThreshold):
				c.JSON(http.StatusBadRequest, gin.H{
					"error": "2FA cannot be enabled because the backup code configuration is invalid",
				})

			default:
				c.JSON(http.StatusInternalServerError, gin.H{
					"error": "failed to update two-factor setting",
				})
			}

			return
		}
	}

	if req.LoginWithPrimaryEmail != nil ||
		req.LoginWithUsername != nil ||
		req.LoginWithPhone != nil {

		settings, err := h.settingsService.GetSettings(
			c.Request.Context(),
		)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to load login settings",
			})
			return
		}

		primaryEmail := settings.LoginWithPrimaryEmail
		username := settings.LoginWithUsername
		phone := settings.LoginWithPhone

		if req.LoginWithPrimaryEmail != nil {
			primaryEmail = *req.LoginWithPrimaryEmail
		}

		if req.LoginWithUsername != nil {
			username = *req.LoginWithUsername
		}

		if req.LoginWithPhone != nil {
			phone = *req.LoginWithPhone
		}

		if err := h.settingsService.UpdateLoginIdentifiers(
			c.Request.Context(),
			primaryEmail,
			username,
			phone,
			actorID,
		); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
			return
		}
	}

	if req.UnverifiedMaxReviews != nil {
		if err := h.settingsService.UpdateUnverifiedMaxReviews(
			c.Request.Context(),
			*req.UnverifiedMaxReviews,
			actorID,
		); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
			return
		}
	}

	if req.DailyReportLimit != nil {
		if err := h.settingsService.UpdateDailyReportLimit(
			c.Request.Context(),
			*req.DailyReportLimit,
			actorID,
		); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
			return
		}
	}

	if req.StreamingEnabled != nil {
		if err := h.settingsService.UpdateStreamingEnabled(
			c.Request.Context(),
			*req.StreamingEnabled,
			actorID,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to update streaming setting",
			})
			return
		}
	}

	if req.StreamingSetupMode != nil {
		if err := h.settingsService.UpdateStreamingSetupMode(
			c.Request.Context(),
			*req.StreamingSetupMode,
			actorID,
		); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
			return
		}
	}

	if req.MenuMaxDepth != nil {
		settings, err := h.settingsService.GetSettings(
			c.Request.Context(),
		)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to load menu depth settings",
			})
			return
		}

		top := settings.MenuMaxDepth.Top
		left := settings.MenuMaxDepth.Left
		bottom := settings.MenuMaxDepth.Bottom

		if req.MenuMaxDepth.Top != nil {
			top = *req.MenuMaxDepth.Top
		}

		if req.MenuMaxDepth.Left != nil {
			left = *req.MenuMaxDepth.Left
		}

		if req.MenuMaxDepth.Bottom != nil {
			bottom = *req.MenuMaxDepth.Bottom
		}

		if err := h.settingsService.UpdateMenuMaxDepth(
			c.Request.Context(),
			top,
			left,
			bottom,
			actorID,
		); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
			return
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "settings updated successfully",
	})
}

func (h *SettingsHandler) GetCustomerSettings(c *gin.Context) {
	settings, err := h.settingsService.GetSettings(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to get settings",
		})
		return
	}

	c.JSON(http.StatusOK, dto.CustomerSettingsResponse{
		TwoFactorEnabled: settings.TwoFactorEnabled,
	})
}
