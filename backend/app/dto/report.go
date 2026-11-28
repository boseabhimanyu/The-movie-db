package dto

import (
	"movie-app/models"
)

type CreateReportRequest struct {
	TargetType  models.ReportTargetType `json:"targetType" binding:"required"`
	TargetID    string                  `json:"targetId" binding:"required"`
	Reason      models.ReportReason     `json:"reason" binding:"required"`
	Description string                  `json:"description"`
}

type ResolveReportRequest struct {
	Status          models.ReportStatus `json:"status" binding:"required"`
	ActionTaken     models.ReportAction `json:"actionTaken"`
	ResolutionNote  string              `json:"resolutionNote"`
	CloseDuplicates bool                `json:"closeDuplicates"`
}

type ReportUserSummary struct {
	ID        string `json:"id"`
	Username  string `json:"username"`
	FirstName string `json:"firstName,omitempty"`
	LastName  string `json:"lastName,omitempty"`
}

type AdminReportItem struct {
	models.Report
	Reporter            *ReportUserSummary `json:"reporter,omitempty"`
	TargetOwner         *ReportUserSummary `json:"targetOwner,omitempty"`
	ReviewedByUser      *ReportUserSummary `json:"reviewedByUser,omitempty"`
	OpenReportsOnTarget int64              `json:"openReportsOnTarget"`
}

type ReportPagination struct {
	Page       int   `json:"page"`
	Limit      int   `json:"limit"`
	Total      int64 `json:"total"`
	TotalPages int   `json:"totalPages"`
}
