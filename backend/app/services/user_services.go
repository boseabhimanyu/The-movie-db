package services

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"movie-app/apperrors"
	"movie-app/config"
	"movie-app/dto"
	"movie-app/models"
	"movie-app/repository"

	"movie-app/utils"
	"movie-app/validation"

	"golang.org/x/crypto/bcrypt"
)

type UserService struct {
	userRepository repository.UserRepository
	reviewRepo     repository.ReviewRepository
	bookmarkRepo   repository.BookmarkRepository
	movieRepo      repository.MovieRepository
	showRepo       repository.ShowRepository
	reviewService  *ReviewService
	totpService    *TOTPService
	auditService   *AuditService
	config         config.Config
}

func NewUserService(
	userRepository repository.UserRepository,
	reviewRepo repository.ReviewRepository,
	bookmarkRepo repository.BookmarkRepository,
	movieRepo repository.MovieRepository,
	showRepo repository.ShowRepository,
	reviewService *ReviewService,
	totpService *TOTPService,
	auditService *AuditService,
	cfg config.Config,
) *UserService {
	return &UserService{
		userRepository: userRepository,
		reviewRepo:     reviewRepo,
		bookmarkRepo:   bookmarkRepo,
		movieRepo:      movieRepo,
		showRepo:       showRepo,
		reviewService:  reviewService,
		totpService:    totpService,
		auditService:   auditService,
		config:         cfg,
	}
}

func (s *UserService) GetMe(
	ctx context.Context,
	userID string,
) (*models.User, error) {
	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return nil, err
	}
	user.PopulateAuthFlags()
	return user, nil
}

// GetByID returns a user by ID.
func (s *UserService) GetByID(
	ctx context.Context,
	userID string,
) (*models.User, error) {
	user, err := s.userRepository.FindByID(
		ctx,
		userID,
	)
	if err != nil {
		return nil, err
	}
	user.PopulateAuthFlags()
	return user, nil
}

func (s *UserService) GetCustomerByID(
	ctx context.Context,
	customerID string,
) (*models.User, error) {
	user, err := s.userRepository.FindByID(ctx, customerID)
	if err != nil {
		return nil, err
	}

	if user.Role != models.RoleCustomer {
		return nil, apperrors.ErrInvalidUserRole
	}

	return user, nil
}

// UpdateProfile updates general user information.
func (s *UserService) UpdateProfile(
	ctx context.Context,
	userID string,
	req *dto.UpdateUserProfileRequest,
) (*models.User, error) {
	if req == nil {
		return nil, apperrors.ErrNoFieldsToUpdate
	}

	currentUser, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return nil, err
	}

	if !currentUser.Status {
		return nil, apperrors.ErrInvalidCredentials
	}

	// Work on a copy. The database is changed only after all validation passes.
	user := *currentUser
	hasUpdates := false

	if req.FirstName != nil {
		firstName, err := validation.ValidateName(
			*req.FirstName,
			"first name",
		)
		if err != nil {
			return nil, err
		}

		user.FirstName = firstName
		hasUpdates = true
	}

	if req.LastName != nil {
		lastName, err := validation.ValidateName(
			*req.LastName,
			"last name",
		)
		if err != nil {
			return nil, err
		}

		user.LastName = lastName
		hasUpdates = true
	}

	if req.Username != nil {
		username, err := validation.ValidateUsername(*req.Username)
		if err != nil {
			return nil, err
		}

		user.Username = username
		hasUpdates = true
	}

	if req.Email != nil {
		email, err := validation.ValidateEmail(*req.Email, true)
		if err != nil {
			return nil, err
		}

		if email != currentUser.Email && strings.TrimSpace(currentUser.GoogleID) != "" {
			return nil, apperrors.ErrEmailChangeNotAllowed
		}

		user.Email = email
		hasUpdates = true
	}

	if req.Bio != nil {
		bio, err := validation.ValidateBio(*req.Bio)
		if err != nil {
			return nil, err
		}

		user.Bio = bio
		hasUpdates = true
	}

	if req.Country != nil {
		country, err := validation.ValidateCountry(*req.Country)
		if err != nil {
			return nil, err
		}

		user.Country = country
		hasUpdates = true
	}

	if req.Phone != nil {
		trimmedPhone := strings.TrimSpace(*req.Phone)
		if trimmedPhone == "" {
			user.Phone = ""
		} else {
			phone, err := validation.ValidatePhone(trimmedPhone)
			if err != nil {
				return nil, err
			}
			user.Phone = phone
		}
		hasUpdates = true
	}

	if req.DateOfBirth != nil {
		dateOfBirth, err := validation.ValidateDateOfBirth(
			*req.DateOfBirth,
		)
		if err != nil {
			return nil, err
		}

		user.DateOfBirth = dateOfBirth
		hasUpdates = true
	}

	if req.IsProfilePublic != nil {
		user.IsProfilePublic = *req.IsProfilePublic
		hasUpdates = true
	}

	if req.Gender != nil {
		gender, err := validation.ValidateGender(*req.Gender)
		if err != nil {
			return nil, err
		}

		user.Gender = gender
		hasUpdates = true
	}

	if !hasUpdates {
		return nil, apperrors.ErrNoFieldsToUpdate
	}

	// Primary email must not belong to another user's email/alternate email.
	if user.Email != currentUser.Email {
		existingUser, err := s.userRepository.FindByAnyEmail(
			ctx,
			user.Email,
		)
		if err == nil &&
			existingUser != nil &&
			existingUser.ID != currentUser.ID {
			return nil, apperrors.ErrEmailAlreadyExists
		}

		if err != nil &&
			!errors.Is(err, apperrors.ErrUserNotFound) {
			return nil, err
		}
	}

	if user.Username != currentUser.Username {
		existingUser, err := s.userRepository.FindByUsername(
			ctx,
			user.Username,
		)
		if err == nil &&
			existingUser != nil &&
			existingUser.ID != currentUser.ID {
			return nil, apperrors.ErrUsernameAlreadyExists
		}

		if err != nil &&
			!errors.Is(err, apperrors.ErrUserNotFound) {
			return nil, err
		}
	}

	if user.Phone != currentUser.Phone && user.Phone != "" {
		existingUser, err := s.userRepository.FindByPhone(
			ctx,
			user.Phone,
		)
		if err == nil &&
			existingUser != nil &&
			existingUser.ID != currentUser.ID {
			return nil, apperrors.ErrPhoneAlreadyExists
		}

		if err != nil &&
			!errors.Is(err, apperrors.ErrUserNotFound) {
			return nil, err
		}
	}

	if user.Email != currentUser.Email {
		user.EmailVerified = false
		user.EmailVerifiedAt = nil
	}

	if err := s.userRepository.Update(ctx, &user); err != nil {
		return nil, err
	}

	user.PopulateAuthFlags()

	return &user, nil
}

// Status of user account
func (s *UserService) UserStatus(
	ctx context.Context,
	actor models.AuditActor,
	userID string,
	status bool,
) error {
	if actor.ID == userID {
		return apperrors.ErrCannotChangeOwnStatus
	}

	targetUser, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return err
	}

	beforeStatus := targetUser.Status

	if err := s.userRepository.UserStatus(ctx, userID, status); err != nil {
		return err
	}

	if s.auditService != nil && beforeStatus != status {
		changes := map[string]models.AuditFieldChange{
			"status": {Old: beforeStatus, New: status},
		}
		s.auditService.LogAdminUserAction(
			ctx,
			models.AuditActionAdminUserStatusChanged,
			actor,
			targetUser.ID.Hex(),
			targetUser.Username,
			changes,
			nil,
		)
	}

	return nil
}

func (s *UserService) CreateCustomer(
	ctx context.Context,
	req *dto.RegisterRequest,
) (*models.User, error) {
	if req == nil {
		return nil, errors.New("create customer request is required")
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

	return &user, nil
}

// ChangeUserPassword allows an administrator to reset the password
// of a customer user.
func (s *UserService) ChangeUserPassword(
	ctx context.Context,
	actor models.AuditActor,
	userID string,
	req *dto.ChangeUserPasswordRequest,
) error {

	if req == nil {
		return errors.New("change user password request is required")
	}

	userID = strings.TrimSpace(userID)
	if userID == "" {
		return apperrors.ErrInvalidUserID
	}

	if err := validation.ValidatePassword(req.NewPassword); err != nil {
		return err
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return err
	}

	if user.Role != models.RoleCustomer {
		return apperrors.ErrInvalidUserRole
	}

	passwordHash, err := bcrypt.GenerateFromPassword(
		[]byte(req.NewPassword),
		bcrypt.DefaultCost,
	)
	if err != nil {
		return err
	}

	if err := s.userRepository.UpdatePassword(
		ctx,
		userID,
		string(passwordHash),
	); err != nil {
		return err
	}

	if s.auditService != nil {
		s.auditService.LogAdminUserAction(
			ctx,
			models.AuditActionAdminUserPasswordReset,
			actor,
			user.ID.Hex(),
			user.Username,
			nil,
			nil,
		)
	}

	return nil
}
func (s *UserService) UpdateCustomer(
	ctx context.Context,
	actor models.AuditActor,
	customerID string,
	req *dto.UpdateUserProfileRequest,
) (*models.User, error) {
	customer, err := s.userRepository.FindByID(
		ctx,
		customerID,
	)
	if err != nil {
		return nil, err
	}

	if customer.Role != models.RoleCustomer {
		return nil, apperrors.ErrInvalidUserRole
	}

	before := *customer

	updated, err := s.UpdateProfile(ctx, customerID, req)
	if err != nil {
		return nil, err
	}

	if s.auditService != nil {
		changes := make(map[string]models.AuditFieldChange)
		DiffField(changes, "firstName", before.FirstName, updated.FirstName)
		DiffField(changes, "lastName", before.LastName, updated.LastName)
		DiffField(changes, "username", before.Username, updated.Username)
		DiffField(changes, "email", before.Email, updated.Email)
		DiffField(changes, "bio", before.Bio, updated.Bio)
		DiffField(changes, "country", before.Country, updated.Country)
		DiffField(changes, "phone", before.Phone, updated.Phone)
		DiffField(changes, "dateOfBirth", before.DateOfBirth, updated.DateOfBirth)
		DiffField(changes, "gender", before.Gender, updated.Gender)

		s.auditService.LogAdminUserUpdated(
			ctx,
			actor,
			updated.ID.Hex(),
			updated.Username,
			changes,
		)
	}

	return updated, nil
}

func (s *UserService) ListCustomers(
	ctx context.Context,
	query dto.ListCustomersQuery,
) (*dto.CustomerListResponse, error) {
	page := query.Page
	if page == 0 {
		page = 1
	}

	if page < 1 {
		return nil, apperrors.ErrInvalidPage
	}

	limit := query.Limit
	if limit == 0 {
		limit = 20
	}

	if limit < 1 || limit > 100 {
		return nil, apperrors.ErrInvalidLimit
	}

	search := strings.TrimSpace(query.Search)

	role := strings.ToLower(strings.TrimSpace(query.Role))
	if role != "" && role != string(models.RoleCustomer) && role != string(models.RoleAdmin) {
		return nil, apperrors.ErrInvalidUserRole
	}

	customers, total, err := s.userRepository.ListCustomers(
		ctx,
		repository.CustomerListFilter{
			Role:   role,
			Status: query.Status,
			Search: search,
			Skip:   int64(page-1) * int64(limit),
			Limit:  int64(limit),
		},
	)
	if err != nil {
		return nil, err
	}

	totalPages := int64(0)
	if total > 0 {
		totalPages = (total + int64(limit) - 1) / int64(limit)
	}

	return &dto.CustomerListResponse{
		Customers: customers,
		Pagination: dto.Pagination{
			Page:       page,
			Limit:      limit,
			Total:      total,
			TotalPages: totalPages,
		},
	}, nil
}

func (s *UserService) StartTwoFactorSetup(
	ctx context.Context,
	userID string,
) (string, string, error) {
	userID = strings.TrimSpace(userID)

	if userID == "" {
		return "", "", apperrors.ErrInvalidUserID
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return "", "", err
	}

	if !user.Status {
		return "", "", apperrors.ErrInvalidCredentials
	}

	if !user.EmailVerified {
		return "", "", apperrors.ErrEmailNotVerified
	}

	if user.TwoFactorEnabled {
		return "", "", apperrors.ErrTwoFactorAlreadyEnabled
	}

	setup, err := s.totpService.GenerateSecret(user.Username)
	if err != nil {
		return "", "", err
	}

	totpEncryptionService, err := s.getTOTPEncryptionService()
	if err != nil {
		return "", "", err
	}

	encryptedSecret, err := totpEncryptionService.Encrypt(
		setup.Secret,
	)
	if err != nil {
		return "", "", err
	}

	user.TwoFactorPendingSecret = encryptedSecret

	if err := s.userRepository.Update(ctx, user); err != nil {
		return "", "", err
	}

	return setup.Secret, setup.OTPAuthURL, nil
}

func (s *UserService) VerifyTwoFactorSetup(
	ctx context.Context,
	userID string,
	code string,
) ([]string, error) {
	userID = strings.TrimSpace(userID)

	if userID == "" {
		return nil, apperrors.ErrInvalidUserID
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return nil, err
	}

	if !user.Status {
		return nil, apperrors.ErrInvalidCredentials
	}

	if !user.EmailVerified {
		return nil, apperrors.ErrEmailNotVerified
	}

	if user.TwoFactorEnabled {
		return nil, apperrors.ErrTwoFactorAlreadyEnabled
	}

	pendingSecret := strings.TrimSpace(
		user.TwoFactorPendingSecret,
	)

	if pendingSecret == "" {
		return nil, apperrors.ErrTwoFactorSetupNotStarted
	}

	totpEncryptionService, err := s.getTOTPEncryptionService()
	if err != nil {
		return nil, err
	}

	decryptedSecret, err := totpEncryptionService.Decrypt(
		pendingSecret,
	)
	if err != nil {
		return nil, err
	}

	if err := s.totpService.VerifyCode(
		decryptedSecret,
		code,
	); err != nil {
		return nil, err
	}

	encryptedSecret, err := totpEncryptionService.Encrypt(
		decryptedSecret,
	)
	if err != nil {
		return nil, err
	}

	backupCodes, backupCodeHashes, err := utils.GenerateBackupCodes(
		s.config.BackupCodeCount,
	)
	if err != nil {
		return nil, err
	}

	user.TwoFactorSecret = encryptedSecret
	user.TwoFactorPendingSecret = ""
	user.TwoFactorEnabled = true
	user.BackupCodeHashes = backupCodeHashes

	if err := s.userRepository.Update(ctx, user); err != nil {
		return nil, err
	}

	return backupCodes, nil
}

func (s *UserService) DisableTwoFactor(
	ctx context.Context,
	userID string,
	code string,
) error {
	userID = strings.TrimSpace(userID)
	code = strings.ToUpper(strings.TrimSpace(code))

	if userID == "" {
		return apperrors.ErrInvalidUserID
	}

	if code == "" {
		return apperrors.ErrInvalidTOTPCode
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return err
	}

	if !user.Status {
		return apperrors.ErrInvalidCredentials
	}

	if !user.TwoFactorEnabled ||
		strings.TrimSpace(user.TwoFactorSecret) == "" {
		return apperrors.ErrTwoFactorNotEnabled
	}

	// A TOTP code is exactly 6 digits.
	if len(code) == 6 {
		totpEncryptionService, err := s.getTOTPEncryptionService()
		if err != nil {
			return err
		}

		decryptedSecret, err := totpEncryptionService.Decrypt(
			user.TwoFactorSecret,
		)
		if err != nil {
			return apperrors.ErrInvalidTOTPCode
		}

		if err := s.totpService.VerifyCode(
			decryptedSecret,
			code,
		); err != nil {
			return apperrors.ErrInvalidTOTPCode
		}
	} else {
		backupCodeValid := false

		for _, hash := range user.BackupCodeHashes {
			if err := bcrypt.CompareHashAndPassword(
				[]byte(hash),
				[]byte(code),
			); err == nil {
				backupCodeValid = true
				break
			}
		}

		if !backupCodeValid {
			return apperrors.ErrInvalidBackupCode
		}
	}

	user.TwoFactorEnabled = false
	user.TwoFactorSecret = ""
	user.TwoFactorPendingSecret = ""
	user.BackupCodeHashes = nil

	return s.userRepository.Update(ctx, user)
}

func (s *UserService) VerifyBackupCode(
	ctx context.Context,
	userID string,
	code string,
) (int, error) {
	userID = strings.TrimSpace(userID)
	code = strings.ToUpper(strings.TrimSpace(code))

	if userID == "" {
		return 0, apperrors.ErrInvalidUserID
	}

	if code == "" {
		return 0, apperrors.ErrInvalidBackupCode
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return 0, err
	}

	if !user.Status || !user.TwoFactorEnabled {
		return 0, apperrors.ErrInvalidCredentials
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

		remaining := len(user.BackupCodeHashes)

		return remaining, nil
	}

	return 0, apperrors.ErrInvalidBackupCode
}

func (s *UserService) RegenerateBackupCodes(
	ctx context.Context,
	userID string,
	code string,
) ([]string, error) {
	userID = strings.TrimSpace(userID)
	code = strings.ToUpper(strings.TrimSpace(code))

	if userID == "" {
		return nil, apperrors.ErrInvalidUserID
	}

	if code == "" {
		return nil, apperrors.ErrInvalidTOTPCode
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return nil, err
	}

	if !user.Status {
		return nil, apperrors.ErrInvalidCredentials
	}

	if !user.TwoFactorEnabled ||
		strings.TrimSpace(user.TwoFactorSecret) == "" {
		return nil, apperrors.ErrTwoFactorNotEnabled
	}

	// A TOTP code is exactly 6 digits.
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
		backupCodeValid := false

		for _, hash := range user.BackupCodeHashes {
			if err := bcrypt.CompareHashAndPassword(
				[]byte(hash),
				[]byte(code),
			); err == nil {
				backupCodeValid = true
				break
			}
		}

		if !backupCodeValid {
			return nil, apperrors.ErrInvalidBackupCode
		}
	}

	backupCodes, backupCodeHashes, err := utils.GenerateBackupCodes(
		s.config.BackupCodeCount,
	)
	if err != nil {
		return nil, err
	}

	// Replaces the entire old set.
	// Therefore all previous backup codes become invalid.
	user.BackupCodeHashes = backupCodeHashes

	if err := s.userRepository.Update(ctx, user); err != nil {
		return nil, err
	}

	return backupCodes, nil
}

func (s *UserService) ResetTwoFactor(
	ctx context.Context,
	actor models.AuditActor,
	userID string,
) error {
	userID = strings.TrimSpace(userID)

	if userID == "" {
		return apperrors.ErrInvalidUserID
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return err
	}

	if user.Role == models.RoleAdmin {
		return apperrors.ErrTwoFactorResetNotAllowed
	}

	wasEnabled := user.TwoFactorEnabled

	user.TwoFactorEnabled = false
	user.TwoFactorSecret = ""
	user.TwoFactorPendingSecret = ""
	user.BackupCodeHashes = nil

	if err := s.userRepository.Update(ctx, user); err != nil {
		return err
	}

	if s.auditService != nil && wasEnabled {
		changes := map[string]models.AuditFieldChange{
			"twoFactorEnabled": {Old: true, New: false},
		}
		s.auditService.LogAdminUserAction(
			ctx,
			models.AuditActionAdminUser2FAReset,
			actor,
			user.ID.Hex(),
			user.Username,
			changes,
			nil,
		)
	}

	return nil
}

func (s *UserService) getTOTPEncryptionService() (
	*TOTPEncryptionService,
	error,
) {
	return NewTOTPEncryptionService(
		s.config.TOTPEncryptionKey,
	)
}

func (s *UserService) resolveActivePublicUser(
	ctx context.Context,
	username string,
) (*models.User, error) {
	cleaned := strings.TrimPrefix(strings.TrimSpace(username), "@")
	if cleaned == "" {
		return nil, apperrors.ErrUserNotFound
	}

	user, err := s.userRepository.FindByUsername(ctx, cleaned)
	if err != nil {
		return nil, err
	}

	if !user.Status {
		return nil, apperrors.ErrUserNotFound
	}

	return user, nil
}

func (s *UserService) GetPublicProfile(
	ctx context.Context,
	username string,
	viewerID string,
	viewerRole string,
) (*dto.PublicUserProfileResponse, error) {
	user, err := s.resolveActivePublicUser(ctx, username)
	if err != nil {
		return nil, err
	}

	userID := user.ID.Hex()
	isOwner := viewerID != "" && viewerID == userID
	isAdmin := viewerRole == string(models.RoleAdmin)
	isPublic := user.IsProfilePublic

	if !isPublic && !isOwner && !isAdmin {
		return &dto.PublicUserProfileResponse{
			ID:              userID,
			Username:        user.Username,
			Avatar:          user.Avatar,
			IsProfilePublic: false,
			IsOwner:         false,
		}, nil
	}

	totalReviews, avgRating, err := s.reviewRepo.GetUserStats(ctx, userID)
	if err != nil {
		return nil, err
	}

	_, totalBookmarks, err := s.bookmarkRepo.List(ctx, repository.BookmarkListFilter{
		UserID: userID,
		Skip:   0,
		Limit:  1,
	})
	if err != nil {
		return nil, err
	}

	memberSince := user.CreatedAt

	return &dto.PublicUserProfileResponse{
		ID:              userID,
		Username:        user.Username,
		Bio:             user.Bio,
		Avatar:          user.Avatar,
		IsProfilePublic: isPublic,
		IsOwner:         isOwner,
		MemberSince:     &memberSince,
		Stats: &dto.PublicUserStats{
			TotalReviews:   totalReviews,
			AverageRating:  avgRating,
			TotalBookmarks: totalBookmarks,
		},
	}, nil
}

func (s *UserService) GetPublicUserReviews(
	ctx context.Context,
	username string,
	viewerID string,
	viewerRole string,
	mediaType models.MediaType,
	page, limit int,
) (dto.PublicUserReviewsResponse, error) {
	user, err := s.resolveActivePublicUser(ctx, username)
	if err != nil {
		return dto.PublicUserReviewsResponse{}, err
	}

	userID := user.ID.Hex()
	isOwner := viewerID != "" && viewerID == userID
	isAdmin := viewerRole == string(models.RoleAdmin)
	if !user.IsProfilePublic && !isOwner && !isAdmin {
		return dto.PublicUserReviewsResponse{}, apperrors.ErrPrivateProfile
	}

	results, pagination, err := s.reviewService.GetUserReviews(
		ctx,
		userID,
		viewerID,
		mediaType,
		page,
		limit,
	)
	if err != nil {
		return dto.PublicUserReviewsResponse{}, err
	}

	return dto.PublicUserReviewsResponse{
		Results:    results,
		Pagination: pagination,
	}, nil
}

func (s *UserService) GetPublicUserBookmarks(
	ctx context.Context,
	username string,
	viewerID string,
	viewerRole string,
	mediaType *models.BookmarkMediaType,
	page, limit int,
) (dto.PublicUserBookmarksResponse, error) {
	user, err := s.resolveActivePublicUser(ctx, username)
	if err != nil {
		return dto.PublicUserBookmarksResponse{}, err
	}

	userID := user.ID.Hex()
	isOwner := viewerID != "" && viewerID == userID
	isAdmin := viewerRole == string(models.RoleAdmin)
	if !user.IsProfilePublic && !isOwner && !isAdmin {
		return dto.PublicUserBookmarksResponse{}, apperrors.ErrPrivateProfile
	}

	page, limit = normalizePagination(page, limit)
	skip := int64((page - 1) * limit)

	bookmarks, total, err := s.bookmarkRepo.List(ctx, repository.BookmarkListFilter{
		UserID:    userID,
		MediaType: mediaType,
		Skip:      skip,
		Limit:     int64(limit),
	})
	if err != nil {
		return dto.PublicUserBookmarksResponse{}, err
	}

	mediaCache := make(map[string]*dto.ReviewMediaSummary)
	items := make([]dto.PublicUserBookmarkItem, 0, len(bookmarks))

	for _, b := range bookmarks {
		cacheKey := string(b.MediaType) + ":" + b.MediaID
		mediaSummary, cached := mediaCache[cacheKey]
		if !cached {
			mediaSummary = s.lookupBookmarkMedia(ctx, b.MediaType, b.MediaID)
			mediaCache[cacheKey] = mediaSummary
		}

		items = append(items, dto.PublicUserBookmarkItem{
			ID:        b.ID.Hex(),
			MediaType: b.MediaType,
			MediaID:   b.MediaID,
			Media:     mediaSummary,
			CreatedAt: b.CreatedAt,
		})
	}

	totalPages := int((total + int64(limit) - 1) / int64(limit))

	return dto.PublicUserBookmarksResponse{
		Results: items,
		Pagination: dto.PaginationResponse{
			Page:       page,
			Limit:      limit,
			TotalPages: totalPages,
			TotalItems: int(total),
		},
	}, nil
}

func (s *UserService) lookupBookmarkMedia(
	ctx context.Context,
	mediaType models.BookmarkMediaType,
	mediaID string,
) *dto.ReviewMediaSummary {
	switch mediaType {
	case models.BookmarkMediaTypeMovie:
		if s.movieRepo != nil {
			if m, err := s.movieRepo.FindByIDOrSlug(ctx, mediaID); err == nil && m != nil {
				return &dto.ReviewMediaSummary{
					ID:     m.ID.Hex(),
					Type:   models.MediaTypeMovie,
					Slug:   m.IDs.Slug,
					Title:  m.Title,
					Year:   m.Year,
					Poster: m.Artwork.Poster,
				}
			}
		}
	case models.BookmarkMediaTypeShow:
		if s.showRepo != nil {
			if sh, err := s.showRepo.FindByIDOrSlug(ctx, mediaID); err == nil && sh != nil {
				return &dto.ReviewMediaSummary{
					ID:     sh.ID.Hex(),
					Type:   models.MediaTypeShow,
					Slug:   sh.IDs.Slug,
					Title:  sh.Title,
					Year:   sh.Year,
					Poster: sh.Artwork.Poster,
				}
			}
		}
	}
	return nil
}

var allowedAvatarStyles = map[string]bool{
	"adventurer": true,
	"avataaars":  true,
	"bottts":     true,
	"lorelei":    true,
	"micah":      true,
	"notionists": true,
	"open-peeps": true,
	"personas":   true,
	"pixel-art":  true,
	"shapes":     true,
}

func (s *UserService) UpdateAvatar(
	ctx context.Context,
	userID string,
	req *dto.UpdateUserAvatarRequest,
) (*models.User, error) {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return nil, apperrors.ErrInvalidUserID
	}

	user, err := s.userRepository.FindByID(ctx, userID)
	if err != nil {
		return nil, err
	}

	if !user.Status {
		return nil, apperrors.ErrInvalidCredentials
	}

	// Empty payload or empty style resets the avatar back to default initials
	if req == nil || strings.TrimSpace(req.Style) == "" {
		if err := s.userRepository.UpdateAvatar(ctx, userID, nil); err != nil {
			return nil, err
		}
		user.Avatar = nil
		return user, nil
	}

	style := strings.ToLower(strings.TrimSpace(req.Style))
	if !allowedAvatarStyles[style] {
		return nil, errors.New("unsupported avatar style")
	}

	seed := strings.TrimSpace(req.Seed)
	if seed == "" || len(seed) > 64 {
		return nil, errors.New("avatar seed must be between 1 and 64 characters")
	}

	var cleanOptions map[string]any
	if len(req.Options) > 0 {
		if len(req.Options) > 30 {
			return nil, errors.New("too many avatar customization options")
		}
		rawBytes, err := json.Marshal(req.Options)
		if err != nil || len(rawBytes) > 2048 {
			return nil, errors.New("avatar options payload is invalid or exceeds 2KB")
		}
		cleanOptions = req.Options
	}

	avatar := &models.UserAvatar{
		Style:   style,
		Seed:    seed,
		Options: cleanOptions,
	}

	if err := s.userRepository.UpdateAvatar(ctx, userID, avatar); err != nil {
		return nil, err
	}

	user.Avatar = avatar
	return user, nil
}
