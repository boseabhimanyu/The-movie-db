package handler

import (
	"net/http"
	"strings"

	"movie-app/services"

	"github.com/gin-gonic/gin"
)

type StreamingHandler struct {
	streamingService *services.StreamingService
	defaultCountry   string
}

func NewStreamingHandler(
	streamingService *services.StreamingService,
	defaultCountry string,
) *StreamingHandler {
	return &StreamingHandler{
		streamingService: streamingService,
		defaultCountry:   defaultCountry,
	}
}

func (h *StreamingHandler) GetMovieStreaming(c *gin.Context) {
	idOrSlug := strings.TrimSpace(c.Param("id"))
	if idOrSlug == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "movie id or slug is required",
		})
		return
	}

	country := h.resolveCountry(c)
	availability, err := h.streamingService.GetMovieAvailability(
		c.Request.Context(),
		idOrSlug,
		country,
	)
	if err != nil {
		handleMediaError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"availability": availability,
	})
}

func (h *StreamingHandler) GetShowStreaming(c *gin.Context) {
	idOrSlug := strings.TrimSpace(c.Param("id"))
	if idOrSlug == "" {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "show id or slug is required",
		})
		return
	}

	country := h.resolveCountry(c)
	availability, err := h.streamingService.GetShowAvailability(
		c.Request.Context(),
		idOrSlug,
		country,
	)
	if err != nil {
		handleMediaError(c, err)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"availability": availability,
	})
}

func (h *StreamingHandler) resolveCountry(c *gin.Context) string {
	// 1. Explicit query parameter override (?country=US)
	if q := strings.ToUpper(strings.TrimSpace(c.Query("country"))); isValidISO2(q) {
		return q
	}

	// 2. Cloudflare automatic geo header
	if cf := strings.ToUpper(strings.TrimSpace(c.GetHeader("CF-IPCountry"))); isValidISO2(cf) {
		return cf
	}

	// 3. Fallback to STREAMING_DEFAULT_COUNTRY from config
	if def := strings.ToUpper(strings.TrimSpace(h.defaultCountry)); isValidISO2(def) {
		return def
	}

	return "IN"
}

func isValidISO2(code string) bool {
	if len(code) != 2 {
		return false
	}
	for i := 0; i < 2; i++ {
		if code[i] < 'A' || code[i] > 'Z' {
			return false
		}
	}
	return code != "XX" && code != "T1"
}

func (h *StreamingHandler) GetMonthlyUsage(c *gin.Context) {
	if h.streamingService == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"error": "streaming service unavailable",
		})
		return
	}

	usage, err := h.streamingService.GetMonthlyUsage(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "unable to fetch streaming usage",
		})
		return
	}

	c.JSON(http.StatusOK, usage)
}
