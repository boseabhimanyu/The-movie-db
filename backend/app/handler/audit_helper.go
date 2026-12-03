package handler

import (
	"strings"

	"movie-app/models"

	"github.com/gin-gonic/gin"
)

func buildAuditActor(c *gin.Context) models.AuditActor {
	actorType := models.AuditActorUser
	if strings.EqualFold(strings.TrimSpace(c.GetString("role")), string(models.RoleAdmin)) {
		actorType = models.AuditActorAdmin
	}

	return models.AuditActor{
		ID:        strings.TrimSpace(c.GetString("userID")),
		Username:  strings.TrimSpace(c.GetString("username")),
		Type:      actorType,
		IPAddress: c.ClientIP(),
		UserAgent: c.Request.UserAgent(),
	}
}
