package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"movie-app/apperrors"
	"movie-app/models"
	"movie-app/services"

	"github.com/gin-gonic/gin"
)

type AuditHandler struct {
	auditService  *services.AuditService
	enabled       bool
	retentionDays int
}

func NewAuditHandler(
	auditService *services.AuditService,
	enabled bool,
	retentionDays int,
) *AuditHandler {
	return &AuditHandler{
		auditService:  auditService,
		enabled:       enabled,
		retentionDays: retentionDays,
	}
}

// ListAuditLogs handles GET /api/v1/admin/audit-logs
func (h *AuditHandler) ListAuditLogs(c *gin.Context) {
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))

	opts := services.AuditListOptions{
		ActorID:  strings.TrimSpace(c.Query("actorId")),
		TargetID: strings.TrimSpace(c.Query("targetId")),
		Page:     page,
		Limit:    limit,
	}

	if rawAction := strings.TrimSpace(c.Query("action")); rawAction != "" {
		action := models.AuditAction(rawAction)
		opts.Action = &action
	}

	if rawFrom := strings.TrimSpace(c.Query("from")); rawFrom != "" {
		parsed, err := parseAuditTimeFilter(rawFrom, false)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": "invalid 'from' timestamp (use RFC3339 or YYYY-MM-DD)",
			})
			return
		}
		opts.From = &parsed
	}

	if rawTo := strings.TrimSpace(c.Query("to")); rawTo != "" {
		parsed, err := parseAuditTimeFilter(rawTo, true)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": "invalid 'to' timestamp (use RFC3339 or YYYY-MM-DD)",
			})
			return
		}
		opts.To = &parsed
	}

	logs, total, currentPage, totalPages, err := h.auditService.List(c.Request.Context(), opts)
	if err != nil {
		switch {
		case errors.Is(err, apperrors.ErrInvalidPage),
			errors.Is(err, apperrors.ErrInvalidLimit):
			c.JSON(http.StatusBadRequest, gin.H{
				"error": err.Error(),
			})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "unable to fetch audit logs",
			})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"results": logs,
		"pagination": gin.H{
			"page":       currentPage,
			"limit":      limit,
			"total":      total,
			"totalPages": totalPages,
		},
		"config": gin.H{
			"enabled":       h.enabled,
			"retentionDays": h.retentionDays,
		},
	})
}

func parseAuditTimeFilter(raw string, endOfDay bool) (time.Time, error) {
	if t, err := time.Parse(time.RFC3339, raw); err == nil {
		return t.UTC(), nil
	}
	t, err := time.Parse("2006-01-02", raw)
	if err != nil {
		return time.Time{}, err
	}
	if endOfDay {
		return t.UTC().Add(23*time.Hour + 59*time.Minute + 59*time.Second), nil
	}
	return t.UTC(), nil
}
