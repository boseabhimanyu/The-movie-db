package models

import (
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type UserRole string

const (
	RoleAdmin    UserRole = "admin"
	RoleCustomer UserRole = "customer"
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

	Gender          string      `bson:"gender" json:"gender"`
	Role            UserRole    `bson:"role" json:"role"`
	Status          bool        `bson:"status" json:"status"`
	IsProfilePublic bool        `bson:"is_profile_public" json:"isProfilePublic"`
	Avatar          *UserAvatar `bson:"avatar,omitempty" json:"avatar,omitempty"`

	PasswordHash string `bson:"password_hash" json:"-"`
	GoogleID     string `bson:"google_id,omitempty" json:"-"`

	IsGoogleAccount bool `bson:"-" json:"isGoogleAccount"`
	HasPassword     bool `bson:"-" json:"hasPassword"`

	CreatedAt   time.Time  `bson:"created_at" json:"createdAt"`
	UpdatedAt   time.Time  `bson:"updated_at" json:"updatedAt"`
	LastLoginAt *time.Time `bson:"last_login_at" json:"lastLoginAt"`
	DateOfBirth *time.Time `bson:"date_of_birth" json:"dateOfBirth"`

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

func NewCustomerUser() User {
	now := time.Now().UTC()
	defaultPublic := true

	return User{
		Role:            RoleCustomer,
		Status:          true,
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
