package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"movie-app/apperrors"
	"movie-app/dto"
	"movie-app/models"
	"movie-app/services"
	"movie-app/validation"

	"github.com/gin-gonic/gin"
)

type UserHandler struct {
	userService *services.UserService
}

func NewUserHandler(
	userService *services.UserService,
) *UserHandler {
	return &UserHandler{
		userService: userService,
	}
}

func (h *UserHandler) Me(c *gin.Context) {
	userID, exists := c.Get("userID")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "unauthorized",
		})
		return
	}

	userIDString, ok := userID.(string)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "unauthorized",
		})
		return
	}

	user, err := h.userService.GetMe(
		c.Request.Context(),
		userIDString,
	)
	if err != nil {
		if errors.Is(err, apperrors.ErrUserNotFound) {
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})
			return
		}

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "unable to fetch user",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"user": user,
	})
}

func (h *UserHandler) UpdateProfile(c *gin.Context) {
	userID, exists := c.Get("userID")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "unauthorized",
		})
		return
	}

	userIDString, ok := userID.(string)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "unauthorized",
		})
		return
	}

	var req dto.UpdateUserProfileRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid request body",
		})
		return
	}

	user, err := h.userService.UpdateProfile(
		c.Request.Context(),
		userIDString,
		&req,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrUserNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})

		case errors.Is(err, apperrors.ErrEmailChangeNotAllowed):
			c.JSON(http.StatusForbidden, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, apperrors.ErrEmailAlreadyExists),
			errors.Is(err, apperrors.ErrUsernameAlreadyExists),
			errors.Is(err, apperrors.ErrPhoneAlreadyExists):
			c.JSON(http.StatusConflict, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, apperrors.ErrNoFieldsToUpdate):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})

		default:
			// Validation errors from the service also reach here.
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
		}

		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "profile updated successfully",
		"user":    user,
	})
}

func (h *UserHandler) CreateCustomer(c *gin.Context) {
	var req dto.RegisterRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid request body",
		})
		return
	}

	user, err := h.userService.CreateCustomer(
		c.Request.Context(),
		&req,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrEmailAlreadyExists),
			errors.Is(err, apperrors.ErrUsernameAlreadyExists),
			errors.Is(err, apperrors.ErrPhoneAlreadyExists):
			c.JSON(http.StatusConflict, gin.H{
				"error": err.Error(),
			})

		default:
			// Validation errors reach here.
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
		}

		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"message": "customer created successfully",
		"user":    user,
	})
}

func (h *UserHandler) UpdateCustomer(c *gin.Context) {
	customerID := c.Param("id")

	var req dto.UpdateUserProfileRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid request body",
		})
		return
	}

	user, err := h.userService.UpdateCustomer(
		c.Request.Context(),
		buildAuditActor(c),
		customerID,
		&req,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrInvalidUserID):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, apperrors.ErrUserNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": "customer not found",
			})

		case errors.Is(err, apperrors.ErrInvalidUserRole):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": "target user is not a customer",
			})

		case errors.Is(err, apperrors.ErrEmailChangeNotAllowed):
			c.JSON(http.StatusForbidden, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, apperrors.ErrEmailAlreadyExists),
			errors.Is(err, apperrors.ErrUsernameAlreadyExists),
			errors.Is(err, apperrors.ErrPhoneAlreadyExists):
			c.JSON(http.StatusConflict, gin.H{
				"error": err.Error(),
			})

		default:
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
		}

		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "customer updated successfully",
		"user":    user,
	})
}

func (h *UserHandler) ListCustomers(c *gin.Context) {
	var query dto.ListCustomersQuery

	if err := c.ShouldBindQuery(&query); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid query parameters",
		})
		return
	}

	result, err := h.userService.ListCustomers(
		c.Request.Context(),
		query,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrInvalidPage),
			errors.Is(err, apperrors.ErrInvalidLimit),
			errors.Is(err, apperrors.ErrInvalidUserRole):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})

		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "unable to fetch customers",
			})
		}

		return
	}

	c.JSON(http.StatusOK, result)
}

func (h *UserHandler) GetCustomerByID(c *gin.Context) {
	customerID := c.Param("id")

	user, err := h.userService.GetByID(
		c.Request.Context(),
		customerID,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrInvalidUserID):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})

		case errors.Is(err, apperrors.ErrUserNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})

		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "unable to fetch user",
			})
		}

		return
	}

	c.JSON(http.StatusOK, gin.H{
		"customer": user,
	})
}

func (h *UserHandler) UpdateUserStatus(c *gin.Context) {
	targetUserID := strings.TrimSpace(c.Param("id"))

	if targetUserID == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "user id is required",
		})
		return
	}

	var req dto.UserStatusRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid request body",
		})
		return
	}

	if req.Status == nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "status is required",
		})
		return
	}

	err := h.userService.UserStatus(
		c.Request.Context(),
		buildAuditActor(c),
		targetUserID,
		*req.Status,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrUserNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})

		case errors.Is(err, apperrors.ErrCannotChangeOwnStatus):
			c.JSON(http.StatusForbidden, gin.H{
				"error": "you cannot change your own account status",
			})

		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "user status updated successfully",
		"status":  *req.Status,
	})
}

func (h *UserHandler) ChangeUserPassword(c *gin.Context) {
	userID := strings.TrimSpace(c.Param("id"))
	if userID == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "user id is required",
		})
		return
	}

	var req dto.ChangeUserPasswordRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid request body",
		})
		return
	}

	if err := h.userService.ChangeUserPassword(
		c.Request.Context(),
		buildAuditActor(c),
		userID,
		&req,
	); err != nil {
		switch {
		case errors.Is(err, apperrors.ErrUserNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})

		case errors.Is(err, apperrors.ErrInvalidUserID):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": "invalid user id",
			})

		case errors.Is(err, apperrors.ErrInvalidUserRole):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": "password can only be reset for customer users",
			})

		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
		}

		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "user password changed successfully",
	})
}

func (h *UserHandler) ListCountries(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{
		"countries": validation.Countries,
	})
}

func (h *UserHandler) GetPublicProfile(c *gin.Context) {
	username := c.Param("username")
	viewerID := c.GetString("userID")
	viewerRole := c.GetString("role")

	profile, err := h.userService.GetPublicProfile(
		c.Request.Context(),
		username,
		viewerID,
		viewerRole,
	)
	if err != nil {
		if errors.Is(err, apperrors.ErrUserNotFound) {
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})
			return
		}

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "unable to fetch user profile",
		})
		return
	}

	c.JSON(http.StatusOK, profile)
}

func (h *UserHandler) GetPublicUserReviews(c *gin.Context) {
	username := c.Param("username")
	viewerID := c.GetString("userID")
	viewerRole := c.GetString("role")

	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "10"))
	mediaType := models.MediaType(strings.TrimSpace(c.Query("mediaType")))

	res, err := h.userService.GetPublicUserReviews(
		c.Request.Context(),
		username,
		viewerID,
		viewerRole,
		mediaType,
		page,
		limit,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrUserNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})
		case errors.Is(err, apperrors.ErrPrivateProfile):
			c.JSON(http.StatusForbidden, gin.H{
				"error": "this profile is private",
			})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "unable to fetch user reviews",
			})
		}
		return
	}

	c.JSON(http.StatusOK, res)
}

func (h *UserHandler) GetPublicUserBookmarks(c *gin.Context) {
	username := c.Param("username")
	viewerID := c.GetString("userID")
	viewerRole := c.GetString("role")

	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))

	var mediaTypePtr *models.BookmarkMediaType
	if rawType := strings.TrimSpace(c.Query("mediaType")); rawType != "" {
		mt := models.BookmarkMediaType(rawType)
		if mt == models.BookmarkMediaTypeMovie || mt == models.BookmarkMediaTypeShow {
			mediaTypePtr = &mt
		}
	}

	res, err := h.userService.GetPublicUserBookmarks(
		c.Request.Context(),
		username,
		viewerID,
		viewerRole,
		mediaTypePtr,
		page,
		limit,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrUserNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})
		case errors.Is(err, apperrors.ErrPrivateProfile):
			c.JSON(http.StatusForbidden, gin.H{
				"error": "this profile is private",
			})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "unable to fetch user bookmarks",
			})
		}
		return
	}

	c.JSON(http.StatusOK, res)
}

func (h *UserHandler) UpdateAvatar(c *gin.Context) {
	userID, exists := c.Get("userID")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "unauthorized",
		})
		return
	}

	userIDString, ok := userID.(string)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "unauthorized",
		})
		return
	}

	var req dto.UpdateUserAvatarRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "invalid request body",
		})
		return
	}

	user, err := h.userService.UpdateAvatar(
		c.Request.Context(),
		userIDString,
		&req,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrUserNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})
		default:
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "avatar updated successfully",
		"user":    user,
	})
}

func (h *UserHandler) DeleteAvatar(c *gin.Context) {
	userID, exists := c.Get("userID")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "unauthorized",
		})
		return
	}

	userIDString, ok := userID.(string)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "unauthorized",
		})
		return
	}

	user, err := h.userService.UpdateAvatar(
		c.Request.Context(),
		userIDString,
		nil,
	)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrUserNotFound):
			c.JSON(http.StatusNotFound, gin.H{
				"error": "user not found",
			})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "unable to remove avatar",
			})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "avatar removed successfully",
		"user":    user,
	})
}
