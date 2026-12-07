package models

import (
	"fmt"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type UserRole string

const (
	RoleAdmin    UserRole = "admin"
	RoleCustomer UserRole = "customer"
)

type UserAccountStatus string

const (
	AccountStatusActive    UserAccountStatus = "active"
	AccountStatusSuspended UserAccountStatus = "suspended"
	AccountStatusDeleted   UserAccountStatus = "deleted"
)

type User struct {
	ID bson.ObjectID `bson:"_id" json:"id"`

	FirstName string `bson:"first_name" json:"firstName"`
	LastName  string `bson:"last_name" json:"lastName"`
	Username  string `bson:"username" json:"username"`
	Email     string `bson:"email" json:"email"`
	Bio       string `bson:"bio" json:"bio"`
	Country   string `bson:"country" json:"country"`
	Phone     string `bson:"phone" json:"phone"`

	Gender          string            `bson:"gender" json:"gender"`
	Role            UserRole          `bson:"role" json:"role"`
	Status          bool              `bson:"status" json:"status"`
	AccountStatus   UserAccountStatus `bson:"account_status,omitempty" json:"accountStatus,omitempty"`
	IsProfilePublic bool              `bson:"is_profile_public" json:"isProfilePublic"`
	Avatar          *UserAvatar       `bson:"avatar,omitempty" json:"avatar,omitempty"`

	PasswordHash string `bson:"password_hash" json:"-"`
	GoogleID     string `bson:"google_id,omitempty" json:"-"`

	IsGoogleAccount bool `bson:"-" json:"isGoogleAccount"`
	HasPassword     bool `bson:"-" json:"hasPassword"`

	CreatedAt   time.Time  `bson:"created_at" json:"createdAt"`
	UpdatedAt   time.Time  `bson:"updated_at" json:"updatedAt"`
	LastLoginAt *time.Time `bson:"last_login_at" json:"lastLoginAt"`
	DateOfBirth *time.Time `bson:"date_of_birth" json:"dateOfBirth"`
	DeletedAt   *time.Time `bson:"deleted_at,omitempty" json:"deletedAt,omitempty"`

	TwoFactorEnabled       bool     `bson:"two_factor_enabled" json:"twoFactorEnabled"`
	TwoFactorSecret        string   `bson:"two_factor_secret" json:"-"`
	TwoFactorPendingSecret string   `bson:"two_factor_pending_secret" json:"-"`
	BackupCodeHashes       []string `bson:"backup_code_hashes" json:"-"`

	EmailVerified   bool       `bson:"email_verified" json:"emailVerified"`
	EmailVerifiedAt *time.Time `bson:"email_verified_at" json:"emailVerifiedAt"`
}

func (u *User) PopulateAuthFlags() {
	if u == nil {
		return
	}
	u.IsGoogleAccount = strings.TrimSpace(u.GoogleID) != ""
	u.HasPassword = strings.TrimSpace(u.PasswordHash) != ""
}

func (u *User) IsDeleted() bool {
	if u == nil {
		return false
	}
	return u.AccountStatus == AccountStatusDeleted || u.DeletedAt != nil
}

func (u *User) shortHexSuffix() string {
	hex := u.ID.Hex()
	if len(hex) > 8 {
		return hex[len(hex)-8:]
	}
	return hex
}

func (u *User) BuildMaskedUsername() string {
	clean := strings.TrimSpace(strings.ToLower(u.Username))
	prefix := "usr"
	if len(clean) >= 2 {
		prefix = clean[:2]
	} else if len(clean) == 1 {
		prefix = clean
	}

	return fmt.Sprintf("%s_del_%s", prefix, u.shortHexSuffix())
}

func (u *User) BuildMaskedEmail() string {
	clean := strings.TrimSpace(strings.ToLower(u.Email))
	localPart := clean
	if atIdx := strings.Index(clean, "@"); atIdx != -1 {
		localPart = clean[:atIdx]
	}

	prefix := "usr"
	if len(localPart) >= 2 {
		prefix = localPart[:2]
	} else if len(localPart) == 1 {
		prefix = localPart
	}

	return fmt.Sprintf("%s_del_%s@deleted.invalid", prefix, u.shortHexSuffix())
}

func NewCustomerUser() User {
	now := time.Now().UTC()
	defaultPublic := true

	return User{
		Role:            RoleCustomer,
		Status:          true,
		AccountStatus:   AccountStatusActive,
		IsProfilePublic: defaultPublic,
		CreatedAt:       now,
		UpdatedAt:       now,
	}
}

type UserAvatar struct {
	Style   string         `bson:"style" json:"style"`
	Seed    string         `bson:"seed" json:"seed"`
	Options map[string]any `bson:"options,omitempty" json:"options,omitempty"`
}
