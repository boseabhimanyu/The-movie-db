package services

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"strings"
	"time"

	"movie-app/apperrors"
	"movie-app/auth"
	"movie-app/config"
	"movie-app/dto"
	"movie-app/models"
	"movie-app/repository"
	"movie-app/validation"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
	"google.golang.org/api/idtoken"
)

type AuthService struct {
	userRepository           repository.UserRepository
	refreshTokenRepository   repository.RefreshTokenRepository
	reviewRepository         repository.ReviewRepository
	bookmarkRepository       repository.BookmarkRepository
	settingsService          *SettingsService
	totpService              *TOTPService
	emailVerificationService *EmailVerificationService
	auditService             *AuditService
	config                   config.Config
}

func NewAuthService(
	userRepository repository.UserRepository,
	refreshTokenRepository repository.RefreshTokenRepository,
	reviewRepository repository.ReviewRepository,
	bookmarkRepository repository.BookmarkRepository,
	settingsService *SettingsService,
	totpService *TOTPService,
	emailVerificationService *EmailVerificationService,
	auditService *AuditService,
	cfg config.Config,
) *AuthService {
	return &AuthService{
		userRepository:           userRepository,
		refreshTokenRepository:   refreshTokenRepository,
		reviewRepository:         reviewRepository,
		bookmarkRepository:       bookmarkRepository,
		settingsService:          settingsService,
		totpService:              totpService,
		emailVerificationService: emailVerificationService,
		auditService:             auditService,
		config:                   cfg,
	}
}

// RegisterUser creates a new customer account.
func (s *AuthService) RegisterUser(
	ctx context.Context,
	req *dto.RegisterRequest,
) (*models.User, error) {

	registrationEnabled, err := s.settingsService.IsRegistrationEnabled(ctx)
	if err != nil {
		return nil, err
	}

	if !registrationEnabled {
		return nil, apperrors.ErrRegistrationDisabled
	}

	firstName, err := validation.ValidateName(
		req.FirstName,
		"first name",
	)
	if err != nil {
		return nil, err
	}

	lastName, err := validation.ValidateName(
		req.LastName,
		"last name",
	)
	if err != nil {
		return nil, err
	}

	username, err := validation.ValidateUsername(req.Username)
	if err != nil {
		return nil, err
	}

	email, err := validation.ValidateEmail(req.Email, true)
	if err != nil {
		return nil, err
	}

	phone := strings.TrimSpace(req.Phone)
	if phone != "" {
		validatedPhone, err := validation.ValidatePhone(phone)
		if err != nil {
			return nil, err
		}
		phone = validatedPhone
	}

	if err := validation.ValidatePassword(req.Password); err != nil {
		return nil, err
	}

	existingUser, err := s.userRepository.FindByAnyEmail(ctx, email)
	if err == nil && existingUser != nil {
		return nil, apperrors.ErrEmailAlreadyExists
	}

	if err != nil && !errors.Is(err, apperrors.ErrUserNotFound) {
		return nil, err
	}

	existingUser, err = s.userRepository.FindByUsername(ctx, username)
	if err == nil && existingUser != nil {
		return nil, apperrors.ErrUsernameAlreadyExists
	}

	if err != nil && !errors.Is(err, apperrors.ErrUserNotFound) {
		return nil, err
	}

	if phone != "" {
		existingUser, err = s.userRepository.FindByPhone(ctx, phone)
		if err == nil && existingUser != nil {
			return nil, apperrors.ErrPhoneAlreadyExists
		}

		if err != nil && !errors.Is(err, apperrors.ErrUserNotFound) {
			return nil, err
		}
	}

	passwordHash, err := bcrypt.GenerateFromPassword(
		[]byte(req.Password),
		bcrypt.DefaultCost,
	)
	if err != nil {
		return nil, err
	}

	user := models.NewCustomerUser()

	user.FirstName = firstName
	user.LastName = lastName
	user.Username = username
	user.Email = email
	user.Phone = phone
	user.PasswordHash = string(passwordHash)

	if err := s.userRepository.Create(ctx, &user); err != nil {
		return nil, err
	}

	if s.emailVerificationService != nil {
		go func(uid string) {
			bgCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			_ = s.emailVerificationService.SendVerification(bgCtx, uid)
		}(user.ID.Hex())
	}

	user.PopulateAuthFlags()

	return &user, nil
}

// ChangePassword changes or sets a user's password.
func (s *AuthService) ChangePassword(
	ctx context.Context,
	userID string,
	req *dto.ChangePasswordRequest,
) error {
	if req == nil {
		return errors.New("change password request is required")
	}

	userID = strings.TrimSpace(userID)
	if userID == "" {
		return apperrors.ErrInvalidUserID
	}

	// Do not trim passwords.
	currentPassword := req.CurrentPassword
	newPassword := req.NewPassword

	if err := validation.ValidatePassword(newPassword); err != nil {
		return err
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return err
	}

	// Verify current password only when the user already has one set.
	if strings.TrimSpace(user.PasswordHash) != "" {
		if err := bcrypt.CompareHashAndPassword(
			[]byte(user.PasswordHash),
			[]byte(currentPassword),
		); err != nil {
			return apperrors.ErrInvalidPassword
		}
	}

	// Hash the new password.
	passwordHash, err := bcrypt.GenerateFromPassword(
		[]byte(newPassword),
		bcrypt.DefaultCost,
	)
	if err != nil {
		return err
	}

	return s.userRepository.UpdatePassword(
		ctx,
		userID,
		string(passwordHash),
	)
}

func (s *AuthService) Login(
	ctx context.Context,
	req *dto.LoginRequest,
) (*dto.LoginResult, error) {
	identifier := strings.ToLower(
		strings.TrimSpace(req.Identifier),
	)

	if identifier == "" || req.Password == "" {
		return nil, apperrors.ErrInvalidCredentials
	}

	user, err := s.userRepository.FindByLoginIdentifier(
		ctx,
		identifier,
	)

	if err != nil {
		if errors.Is(err, apperrors.ErrUserNotFound) {
			return nil, apperrors.ErrInvalidCredentials
		}

		return nil, err
	}

	settings, err := s.settingsService.GetSettings(ctx)
	if err != nil {
		return nil, err
	}

	loginAllowed := false

	switch identifier {
	case strings.ToLower(user.Username):
		loginAllowed = settings.LoginWithUsername

	case strings.ToLower(user.Email):
		loginAllowed = settings.LoginWithPrimaryEmail

	case user.Phone:
		loginAllowed = settings.LoginWithPhone
	}

	if !loginAllowed {
		return nil, apperrors.ErrInvalidCredentials
	}

	if !user.Status {
		return nil, apperrors.ErrInvalidCredentials
	}

	if strings.TrimSpace(user.PasswordHash) == "" {
		return nil, apperrors.ErrInvalidCredentials
	}

	if err := bcrypt.CompareHashAndPassword(
		[]byte(user.PasswordHash),
		[]byte(req.Password),
	); err != nil {
		return nil, apperrors.ErrInvalidCredentials
	}

	backupCodesRemaining := 0
	backupCodesLow := false

	if user.TwoFactorEnabled {
		backupCodesRemaining = len(user.BackupCodeHashes)
		backupCodesLow = backupCodesRemaining <= s.config.BackupCodeLowThreshold
	}

	twoFactorEnabled, err := s.settingsService.IsTwoFactorEnabled(ctx)

	if err != nil {
		return nil, err
	}

	if twoFactorEnabled && user.TwoFactorEnabled {
		challengeToken, err := auth.GenerateTwoFactorChallenge(
			user.ID.Hex(),
			s.config.JWTSecret,
			5,
		)
		if err != nil {
			return nil, err
		}

		user.PopulateAuthFlags()

		return &dto.LoginResult{
			User:                 user,
			TwoFactorRequired:    true,
			ChallengeToken:       challengeToken,
			BackupCodesRemaining: backupCodesRemaining,
			BackupCodesLow:       backupCodesLow,
		}, nil
	}

	accessToken, err := auth.GenerateToken(
		user.ID.Hex(),
		string(user.Role),
		s.config.JWTSecret,
		s.config.JWTExpiryHours,
	)
	if err != nil {
		return nil, err
	}

	refreshToken, refreshExpiry, err := auth.GenerateRefreshToken(
		user.ID.Hex(),
		s.config.JWTSecret,
		s.config.RefreshTokenExpiryDays,
	)
	if err != nil {
		return nil, err
	}

	refreshTokenModel := &models.RefreshToken{
		UserID:    user.ID,
		TokenHash: auth.HashRefreshToken(refreshToken),
		ExpiresAt: refreshExpiry,
	}

	if err := s.refreshTokenRepository.Create(ctx, refreshTokenModel); err != nil {
		return nil, err
	}

	now := time.Now().UTC()

	if err := s.userRepository.UpdateLastLoginAt(
		ctx,
		user.ID.Hex(),
		now,
	); err != nil {
		return nil, err
	}

	user.LastLoginAt = &now
	user.PopulateAuthFlags()

	return &dto.LoginResult{
		User:                 user,
		AccessToken:          accessToken,
		RefreshToken:         refreshToken,
		RefreshExpiry:        refreshExpiry,
		BackupCodesRemaining: backupCodesRemaining,
		BackupCodesLow:       backupCodesLow,
	}, nil
}

func (s *AuthService) RefreshToken(ctx context.Context, refreshToken string) (*dto.RefreshResult, error) {
	claims, err := auth.ValidateRefreshToken(refreshToken, s.config.JWTSecret)
	if err != nil {
		return nil, apperrors.ErrInvalidRefreshToken
	}

	user, err := s.userRepository.FindByID(ctx, claims.UserID)
	if err != nil {
		return nil, apperrors.ErrInvalidRefreshToken
	}

	if !user.Status {
		return nil, apperrors.ErrInvalidRefreshToken
	}

	tokenHash := auth.HashRefreshToken(refreshToken)

	storedToken, err := s.refreshTokenRepository.FindByTokenHash(ctx, tokenHash)
	if err != nil {
		return nil, apperrors.ErrInvalidRefreshToken
	}

	accessToken, err := auth.GenerateToken(
		user.ID.Hex(),
		string(user.Role),
		s.config.JWTSecret,
		s.config.JWTExpiryHours,
	)
	if err != nil {
		return nil, err
	}

	if err := s.refreshTokenRepository.Touch(ctx, storedToken.ID.Hex()); err != nil {
		return nil, err
	}

	return &dto.RefreshResult{
		AccessToken:   accessToken,
		RefreshToken:  refreshToken,
		RefreshExpiry: storedToken.ExpiresAt,
	}, nil
}

func (s *AuthService) Logout(ctx context.Context, refreshToken string) error {
	claims, err := auth.ValidateRefreshToken(refreshToken, s.config.JWTSecret)
	if err != nil {
		return apperrors.ErrInvalidRefreshToken
	}

	if _, err := s.userRepository.FindByID(ctx, claims.UserID); err != nil {
		return apperrors.ErrInvalidRefreshToken
	}

	tokenHash := auth.HashRefreshToken(refreshToken)

	storedToken, err := s.refreshTokenRepository.FindByTokenHash(ctx, tokenHash)
	if err != nil {
		return apperrors.ErrInvalidRefreshToken
	}

	return s.refreshTokenRepository.Revoke(ctx, storedToken.ID.Hex())
}

func (s *AuthService) VerifyTwoFactorLogin(
	ctx context.Context,
	req *dto.VerifyTwoFactorLoginRequest,
) (*dto.LoginResult, error) {
	challenge := strings.TrimSpace(req.ChallengeToken)
	code := strings.TrimSpace(req.Code)

	if challenge == "" || code == "" {
		return nil, apperrors.ErrInvalidTOTPCode
	}

	claims, err := auth.ValidateTwoFactorChallenge(
		challenge,
		s.config.JWTSecret,
	)
	if err != nil {
		if errors.Is(err, jwt.ErrTokenExpired) {
			return nil, apperrors.ErrTwoFactorChallengeExpired
		}
		return nil, apperrors.ErrInvalidTOTPCode
	}

	user, err := s.userRepository.FindByID(
		ctx,
		claims.UserID,
	)
	if err != nil {
		if errors.Is(err, apperrors.ErrUserNotFound) {
			return nil, apperrors.ErrInvalidCredentials
		}

		return nil, err
	}

	if !user.Status || !user.TwoFactorEnabled {
		return nil, apperrors.ErrInvalidCredentials
	}

	backupCodesRemaining := len(user.BackupCodeHashes)
	backupCodesLow := backupCodesRemaining <= s.config.BackupCodeLowThreshold

	if len(code) == 6 {
		totpEncryptionService, err := s.getTOTPEncryptionService()
		if err != nil {
			return nil, err
		}

		decryptedSecret, err := totpEncryptionService.Decrypt(
			user.TwoFactorSecret,
		)
		if err != nil {
			return nil, apperrors.ErrInvalidTOTPCode
		}

		if err := s.totpService.VerifyCode(
			decryptedSecret,
			code,
		); err != nil {
			return nil, apperrors.ErrInvalidTOTPCode
		}
	} else {
		backupCodesRemaining, err = s.verifyBackupCode(
			ctx,
			user,
			code,
		)
		if err != nil {
			return nil, apperrors.ErrInvalidTOTPCode
		}

		backupCodesLow = backupCodesRemaining <= s.config.BackupCodeLowThreshold
	}

	accessToken, err := auth.GenerateToken(
		user.ID.Hex(),
		string(user.Role),
		s.config.JWTSecret,
		s.config.JWTExpiryHours,
	)
	if err != nil {
		return nil, err
	}

	refreshToken, refreshExpiry, err := auth.GenerateRefreshToken(
		user.ID.Hex(),
		s.config.JWTSecret,
		s.config.RefreshTokenExpiryDays,
	)
	if err != nil {
		return nil, err
	}

	refreshTokenModel := &models.RefreshToken{
		UserID:    user.ID,
		TokenHash: auth.HashRefreshToken(refreshToken),
		ExpiresAt: refreshExpiry,
	}

	if err := s.refreshTokenRepository.Create(
		ctx,
		refreshTokenModel,
	); err != nil {
		return nil, err
	}

	now := time.Now().UTC()

	if err := s.userRepository.UpdateLastLoginAt(
		ctx,
		user.ID.Hex(),
		now,
	); err != nil {
		return nil, err
	}

	user.LastLoginAt = &now
	user.PopulateAuthFlags()

	return &dto.LoginResult{
		User:                 user,
		AccessToken:          accessToken,
		RefreshToken:         refreshToken,
		RefreshExpiry:        refreshExpiry,
		BackupCodesRemaining: backupCodesRemaining,
		BackupCodesLow:       backupCodesLow,
	}, nil
}

func (s *AuthService) verifyBackupCode(
	ctx context.Context,
	user *models.User,
	code string,
) (int, error) {
	code = strings.ToUpper(strings.TrimSpace(code))

	if code == "" {
		return 0, apperrors.ErrInvalidBackupCode
	}

	for index, hash := range user.BackupCodeHashes {
		if err := bcrypt.CompareHashAndPassword(
			[]byte(hash),
			[]byte(code),
		); err != nil {
			continue
		}

		user.BackupCodeHashes = append(
			user.BackupCodeHashes[:index],
			user.BackupCodeHashes[index+1:]...,
		)

		if err := s.userRepository.Update(ctx, user); err != nil {
			return 0, err
		}

		return len(user.BackupCodeHashes), nil
	}

	return 0, apperrors.ErrInvalidBackupCode
}

func (s *AuthService) getTOTPEncryptionService() (
	*TOTPEncryptionService,
	error,
) {
	return NewTOTPEncryptionService(
		s.config.TOTPEncryptionKey,
	)
}

func (s *AuthService) LoginWithGoogle(
	ctx context.Context,
	req *dto.GoogleLoginRequest,
) (*dto.LoginResult, error) {
	if strings.TrimSpace(s.config.GoogleClientID) == "" {
		return nil, apperrors.ErrGoogleLoginDisabled
	}

	if req == nil || strings.TrimSpace(req.IDToken) == "" {
		return nil, apperrors.ErrInvalidGoogleToken
	}

	payload, err := idtoken.Validate(
		ctx,
		strings.TrimSpace(req.IDToken),
		s.config.GoogleClientID,
	)
	if err != nil {
		return nil, apperrors.ErrInvalidGoogleToken
	}

	googleID := strings.TrimSpace(payload.Subject)
	if googleID == "" {
		return nil, apperrors.ErrInvalidGoogleToken
	}

	emailVerified, _ := payload.Claims["email_verified"].(bool)
	if !emailVerified {
		return nil, apperrors.ErrGoogleEmailNotVerified
	}

	rawEmail, _ := payload.Claims["email"].(string)
	email, err := validation.ValidateEmail(rawEmail, true)
	if err != nil {
		return nil, apperrors.ErrInvalidGoogleToken
	}

	isNewUser := false

	// 1. Check if this Google account already exists.
	user, err := s.userRepository.FindByGoogleID(ctx, googleID)
	if err != nil && !errors.Is(err, apperrors.ErrUserNotFound) {
		return nil, err
	}

	if user != nil {
		if user.Role != models.RoleCustomer {
			return nil, apperrors.ErrGoogleAdminNotAllowed
		}
		if !user.Status {
			return nil, apperrors.ErrInvalidCredentials
		}
	} else {
		// 2. Never auto-link existing email/password accounts.
		existingByEmail, err := s.userRepository.FindByAnyEmail(ctx, email)
		if err != nil && !errors.Is(err, apperrors.ErrUserNotFound) {
			return nil, err
		}
		if existingByEmail != nil {
			return nil, apperrors.ErrGoogleAccountConflict
		}

		// 3. Respect registration toggle for brand-new users.
		registrationEnabled, err := s.settingsService.IsRegistrationEnabled(ctx)
		if err != nil {
			return nil, err
		}
		if !registrationEnabled {
			return nil, apperrors.ErrRegistrationDisabled
		}

		givenName, _ := payload.Claims["given_name"].(string)
		familyName, _ := payload.Claims["family_name"].(string)
		firstName, lastName := resolveGoogleNames(givenName, familyName, email)

		username, err := s.generateUniqueGoogleUsername(ctx, email, firstName)
		if err != nil {
			return nil, err
		}

		now := time.Now().UTC()
		newUser := models.NewCustomerUser()
		newUser.FirstName = firstName
		newUser.LastName = lastName
		newUser.Username = username
		newUser.Email = email
		newUser.GoogleID = googleID
		newUser.EmailVerified = true
		newUser.EmailVerifiedAt = &now

		if err := s.userRepository.Create(ctx, &newUser); err != nil {
			return nil, err
		}

		user = &newUser
		isNewUser = true
	}

	// 4. Handle 2FA if the user later enabled it.
	backupCodesRemaining := 0
	backupCodesLow := false

	if user.TwoFactorEnabled {
		backupCodesRemaining = len(user.BackupCodeHashes)
		backupCodesLow = backupCodesRemaining <= s.config.BackupCodeLowThreshold
	}

	twoFactorEnabled, err := s.settingsService.IsTwoFactorEnabled(ctx)
	if err != nil {
		return nil, err
	}

	if twoFactorEnabled && user.TwoFactorEnabled {
		challengeToken, err := auth.GenerateTwoFactorChallenge(
			user.ID.Hex(),
			s.config.JWTSecret,
			5,
		)
		if err != nil {
			return nil, err
		}

		user.PopulateAuthFlags()

		return &dto.LoginResult{
			User:                 user,
			TwoFactorRequired:    true,
			ChallengeToken:       challengeToken,
			BackupCodesRemaining: backupCodesRemaining,
			BackupCodesLow:       backupCodesLow,
		}, nil
	}

	// 5. Issue access + refresh tokens.
	accessToken, err := auth.GenerateToken(
		user.ID.Hex(),
		string(user.Role),
		s.config.JWTSecret,
		s.config.JWTExpiryHours,
	)
	if err != nil {
		return nil, err
	}

	refreshToken, refreshExpiry, err := auth.GenerateRefreshToken(
		user.ID.Hex(),
		s.config.JWTSecret,
		s.config.RefreshTokenExpiryDays,
	)
	if err != nil {
		return nil, err
	}

	refreshTokenModel := &models.RefreshToken{
		UserID:    user.ID,
		TokenHash: auth.HashRefreshToken(refreshToken),
		ExpiresAt: refreshExpiry,
	}

	if err := s.refreshTokenRepository.Create(ctx, refreshTokenModel); err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	if err := s.userRepository.UpdateLastLoginAt(ctx, user.ID.Hex(), now); err != nil {
		return nil, err
	}

	user.LastLoginAt = &now
	user.PopulateAuthFlags()

	return &dto.LoginResult{
		User:                 user,
		AccessToken:          accessToken,
		RefreshToken:         refreshToken,
		RefreshExpiry:        refreshExpiry,
		BackupCodesRemaining: backupCodesRemaining,
		BackupCodesLow:       backupCodesLow,
		IsNewUser:            isNewUser,
	}, nil
}

func resolveGoogleNames(givenName, familyName, email string) (string, string) {
	first, err := validation.ValidateName(givenName, "first name")
	if err != nil {
		localPart := strings.SplitN(email, "@", 2)[0]
		first, err = validation.ValidateName(localPart, "first name")
		if err != nil {
			first = "Member"
		}
	}

	last, err := validation.ValidateName(familyName, "last name")
	if err != nil {
		last = "User"
	}

	return first, last
}

var nonUsernameCharsRegex = regexp.MustCompile(`[^a-z0-9]+`)

func (s *AuthService) generateUniqueGoogleUsername(
	ctx context.Context,
	email string,
	firstName string,
) (string, error) {
	base := strings.ToLower(strings.SplitN(email, "@", 2)[0])
	base = nonUsernameCharsRegex.ReplaceAllString(base, "")

	if len(base) < 3 {
		base = strings.ToLower(nonUsernameCharsRegex.ReplaceAllString(firstName, ""))
	}
	if len(base) < 3 {
		base = "user"
	}
	if len(base) > 15 {
		base = base[:15]
	}

	for attempt := 0; attempt < 20; attempt++ {
		n, err := rand.Int(rand.Reader, big.NewInt(90000))
		if err != nil {
			return "", err
		}
		candidate := fmt.Sprintf("%s%d", base, 10000+n.Int64())
		validated, err := validation.ValidateUsername(candidate)
		if err != nil {
			continue
		}

		_, err = s.userRepository.FindByUsername(ctx, validated)
		if errors.Is(err, apperrors.ErrUserNotFound) {
			return validated, nil
		}
		if err != nil {
			return "", err
		}
	}

	return "", errors.New("unable to generate unique username")
}

// SelfDeleteAccount permanently deletes a customer's reviews and bookmarks,
// revokes active refresh tokens, and scrubs all PII from their user record.
func (s *AuthService) SelfDeleteAccount(
	ctx context.Context,
	userID string,
	req *dto.SelfDeleteAccountRequest,
) error {
	if req == nil {
		return errors.New("self delete request is required")
	}

	userID = strings.TrimSpace(userID)
	if userID == "" {
		return apperrors.ErrInvalidUserID
	}

	if !strings.EqualFold(strings.TrimSpace(req.Confirmation), "delete account") {
		return errors.New("please type \"delete account\" to confirm")
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return err
	}

	if user.IsDeleted() {
		return apperrors.ErrUserNotFound
	}

	if user.Role == models.RoleAdmin {
		return apperrors.ErrAdminSelfDeleteNotAllowed
	}

	user.PopulateAuthFlags()

	// 1. Verify password when the account has a password set.
	if user.HasPassword {
		if req.Password == "" {
			return apperrors.ErrInvalidPassword
		}
		if err := bcrypt.CompareHashAndPassword(
			[]byte(user.PasswordHash),
			[]byte(req.Password),
		); err != nil {
			return apperrors.ErrInvalidPassword
		}
	}

	// 2. Verify 2FA code (TOTP or backup code) when 2FA is enabled.
	if user.TwoFactorEnabled {
		code := strings.TrimSpace(req.Code)
		if code == "" {
			return apperrors.ErrInvalidTOTPCode
		}

		if len(code) == 6 {
			totpEncryptionService, err := s.getTOTPEncryptionService()
			if err != nil {
				return err
			}

			decryptedSecret, err := totpEncryptionService.Decrypt(user.TwoFactorSecret)
			if err != nil {
				return apperrors.ErrInvalidTOTPCode
			}

			if err := s.totpService.VerifyCode(decryptedSecret, code); err != nil {
				return apperrors.ErrInvalidTOTPCode
			}
		} else {
			if _, err := s.verifyBackupCode(ctx, user, code); err != nil {
				return apperrors.ErrInvalidTOTPCode
			}
		}
	}

	// 3. Delete all reviews and bookmarks owned by this user.
	var reviewsDeleted int64
	if s.reviewRepository != nil {
		deleted, err := s.reviewRepository.DeleteAllByUserID(ctx, userID)
		if err != nil {
			return err
		}
		reviewsDeleted = deleted
	}

	var bookmarksDeleted int64
	if s.bookmarkRepository != nil {
		deleted, err := s.bookmarkRepository.DeleteAllByUserID(ctx, userID)
		if err != nil {
			return err
		}
		bookmarksDeleted = deleted
	}

	// 4. Revoke all active refresh tokens across all sessions/devices.
	if s.refreshTokenRepository != nil {
		if err := s.refreshTokenRepository.RevokeAllByUserID(ctx, userID); err != nil {
			return err
		}
	}

	// 5. Scrub PII and credentials from the user document (tombstone record).
	if err := s.userRepository.SelfDelete(ctx, user); err != nil {
		return err
	}

	// 6. Record PII-safe audit entry using the masked tombstone username.
	if s.auditService != nil {
		s.auditService.LogUserSelfDeleted(
			ctx,
			user.ID.Hex(),
			user.Username,
			reviewsDeleted,
			bookmarksDeleted,
		)
	}

	return nil
}
