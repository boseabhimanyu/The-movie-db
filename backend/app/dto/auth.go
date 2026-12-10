package dto

import (
	"movie-app/models"
	"time"
)

// RegisterRequest contains the allowed fields
// for public customer registration.
type RegisterRequest struct {
	FirstName      string `json:"firstName"`
	LastName       string `json:"lastName"`
	Username       string `json:"username"`
	Email          string `json:"email"`
	Phone          string `json:"phone"`
	Password       string `json:"password"`
	TurnstileToken string `json:"turnstileToken"`
}

// ChangePasswordRequest contains the current password
// and the new password for a password change.
type ChangePasswordRequest struct {
	CurrentPassword string `json:"currentPassword"`
	NewPassword     string `json:"newPassword"`
}

type LoginRequest struct {
	Identifier     string `json:"identifier"`
	Password       string `json:"password"`
	TurnstileToken string `json:"turnstileToken"`
}

type LoginResult struct {
	User              *models.User
	AccessToken       string
	RefreshToken      string
	RefreshExpiry     time.Time
	TwoFactorRequired bool
	ChallengeToken    string

	BackupCodesRemaining int
	BackupCodesLow       bool
	IsNewUser            bool `json:"isNewUser,omitempty"`
}

type RefreshResult struct {
	AccessToken   string
	RefreshToken  string
	RefreshExpiry time.Time
}

type VerifyTwoFactorLoginRequest struct {
	ChallengeToken string `json:"challengeToken"`
	Code           string `json:"code"`
}

type DisableTwoFactorRequest struct {
	Code string `json:"code"`
}

type RegenerateBackupCodesRequest struct {
	Code string `json:"code"`
}

type VerifyEmailRequest struct {
	Token string `json:"token" binding:"required"`
}

type ForgotPasswordRequest struct {
	Identifier     string `json:"identifier" binding:"required"`
	TurnstileToken string `json:"turnstileToken"`
}

type ResetPasswordRequest struct {
	Token       string `json:"token" binding:"required"`
	NewPassword string `json:"newPassword" binding:"required"`
	Code        string `json:"code"`
}

type GoogleLoginRequest struct {
	IDToken string `json:"idToken" binding:"required"`
}

type SelfDeleteAccountRequest struct {
	Password     string `json:"password"`
	Code         string `json:"code"`
	Confirmation string `json:"confirmation" binding:"required"`
}
