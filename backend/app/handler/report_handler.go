package handler

import (
	"errors"
	"movie-app/apperrors"
	"movie-app/dto"
	"movie-app/models"
	"movie-app/repository"
	"movie-app/services"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
)

type ReportHandler struct {
	reportService *services.ReportService
}

func NewReportHandler(reportService *services.ReportService) *ReportHandler {
	return &ReportHandler{reportService: reportService}
}

func (h *ReportHandler) CreateReport(c *gin.Context) {
	userID := c.GetString("userID")
	if userID == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	var req dto.CreateReportRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
		return
	}

	report, err := h.reportService.CreateReport(c.Request.Context(), userID, req)
	if err != nil {
		handleReportError(c, err)
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"message":    "Report submitted successfully",
		"reportCode": report.ReportCode,
	})
}

func (h *ReportHandler) ListAdminReports(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))

	rawTargetType := strings.TrimSpace(strings.ToLower(c.Query("targetType")))
	if rawTargetType == "" {
		rawTargetType = strings.TrimSpace(strings.ToLower(c.Query("target_type")))
	}

	filter := repository.ReportFilter{
		Status:        models.ReportStatus(strings.TrimSpace(strings.ToLower(c.Query("status")))),
		TargetType:    models.ReportTargetType(rawTargetType),
		Reason:        models.ReportReason(strings.TrimSpace(strings.ToLower(c.Query("reason")))),
		TargetOwnerID: strings.TrimSpace(c.Query("targetOwnerId")),
		Search:        strings.TrimSpace(c.Query("search")),
		Page:          page,
		Limit:         limit,
	}

	results, pagination, err := h.reportService.ListAdminReports(c.Request.Context(), filter)
	if err != nil {
		handleReportError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"results":    results,
		"pagination": pagination,
	})
}

func (h *ReportHandler) GetAdminReport(c *gin.Context) {
	report, err := h.reportService.GetAdminReportByID(c.Request.Context(), c.Param("id"))
	if err != nil {
		handleReportError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"report": report,
	})
}

func (h *ReportHandler) ResolveReport(c *gin.Context) {
	adminUserID := c.GetString("userID")
	if adminUserID == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
		return
	}

	var req dto.ResolveReportRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request body"})
		return
	}

	updated, err := h.reportService.ResolveReport(c.Request.Context(), c.Param("id"), adminUserID, req)
	if err != nil {
		handleReportError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "Report updated successfully",
		"report":  updated,
	})
}

func handleReportError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, apperrors.ErrInvalidReportInput):
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
	case errors.Is(err, apperrors.ErrSelfReportNotAllowed):
		c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
	case errors.Is(err, apperrors.ErrReportTargetNotFound), errors.Is(err, apperrors.ErrReportNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
	case errors.Is(err, apperrors.ErrDuplicateOpenReport):
		c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
	case errors.Is(err, apperrors.ErrReportRateLimitExceeded):
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "daily report limit reached"})
	default:
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal server error"})
	}
}
