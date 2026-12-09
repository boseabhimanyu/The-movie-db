package middleware

import (
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

type rateLimitEntry struct {
	count     int
	expiresAt time.Time
}

type RateLimiter struct {
	mu      sync.Mutex
	entries map[string]rateLimitEntry
	limit   int
	window  time.Duration
}

func NewRateLimiter(limit int, window time.Duration) *RateLimiter {
	rl := &RateLimiter{
		entries: make(map[string]rateLimitEntry),
		limit:   limit,
		window:  window,
	}

	// Periodically evict expired entries so memory stays flat in production
	go func() {
		ticker := time.NewTicker(window)
		defer ticker.Stop()
		for range ticker.C {
			now := time.Now()
			rl.mu.Lock()
			for k, v := range rl.entries {
				if now.After(v.expiresAt) {
					delete(rl.entries, k)
				}
			}
			rl.mu.Unlock()
		}
	}()

	return rl
}

func (r *RateLimiter) Middleware(keyFunc func(*gin.Context) string) gin.HandlerFunc {
	return func(c *gin.Context) {
		key := strings.TrimSpace(keyFunc(c))
		if key == "" {
			c.Next()
			return
		}

		now := time.Now()

		r.mu.Lock()
		entry, exists := r.entries[key]

		if !exists || now.After(entry.expiresAt) {
			entry = rateLimitEntry{
				count:     0,
				expiresAt: now.Add(r.window),
			}
		}

		entry.count++

		if entry.count > r.limit {
			retryAfter := int(time.Until(entry.expiresAt).Seconds())
			if retryAfter < 1 {
				retryAfter = 1
			}

			r.entries[key] = entry
			r.mu.Unlock()

			c.Header("Retry-After", strconv.Itoa(retryAfter))
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{
				"error": "too many requests",
			})
			return
		}

		r.entries[key] = entry
		r.mu.Unlock()

		c.Next()
	}
}

// GetClientIP returns the real visitor IP (reads CF-Connecting-IP when gin.PlatformCloudflare is set).
func GetClientIP(c *gin.Context) string {
	return strings.TrimSpace(c.ClientIP())
}

func RateLimitKeyByIP(c *gin.Context) string {
	return GetClientIP(c)
}

func RateLimitKeyByUserID(c *gin.Context) string {
	return c.GetString("userID")
}
