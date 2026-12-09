package router

import (
	"context"
	"log"
	"movie-app/auth"
	"movie-app/config"
	"movie-app/handler"
	"movie-app/integrations/amazon"
	"movie-app/integrations/fanart"
	"movie-app/integrations/streaming"
	"movie-app/integrations/trakt"
	"movie-app/middleware"
	mongorepo "movie-app/repository/mongo"
	"movie-app/sanitizer"
	"movie-app/services"
	"net/http"
	"strings"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	mongo "go.mongodb.org/mongo-driver/v2/mongo"
)

func NewRouter(
	client *mongo.Client,
	database *mongo.Database,
	cfg config.Config,
) *gin.Engine {
	gin.SetMode(cfg.GinMode)
	r := gin.Default()

	// -------------------------------------------------------------
	// Proxy & Cloudflare Real-IP Configuration
	// -------------------------------------------------------------
	// [Cloudflare-Specific] Read visitor IP from CF-Connecting-IP when behind Cloudflare
	if strings.EqualFold(cfg.GinMode, "release") {
		r.TrustedPlatform = gin.PlatformCloudflare
	}

	// [General Production Improvement] Trust only local reverse-proxy / container subnets
	// Prevents external clients from spoofing X-Forwarded-For / CF-Connecting-IP headers
	if err := r.SetTrustedProxies([]string{
		"127.0.0.1",
		"::1",
		"10.0.0.0/8",
		"172.16.0.0/12",
		"192.168.0.0/16",
	}); err != nil {
		log.Fatalf("failed to set trusted proxies: %v", err)
	}

	// -------------------------------------------------------------
	// CORS Configuration
	// -------------------------------------------------------------

	r.Use(cors.New(cors.Config{
		AllowOrigins: cfg.AllowedOrigins,

		AllowMethods: []string{
			"GET",
			"POST",
			"PUT",
			"PATCH",
			"DELETE",
			"OPTIONS",
		},

		AllowHeaders: []string{
			"Origin",
			"Content-Type",
			"Accept",
			"Authorization",
			"X-Request-ID", // Uncomment these when you want request ID
		},

		AllowCredentials: true,
	}))

	// -------------------------------------------------------------
	// Security Headers (Runs 2nd, right after CORS)
	// -------------------------------------------------------------
	// Development: set ENV=development to disable HTTPS redirection.
	// Production: configure HTTPS before enabling SSLRedirect and HSTS.

	r.Use(middleware.SecurityMiddleware()) //uncomment to enable security module
	// run ENV=development air for development environment
	// run ENV=production air for production environment

	// Custom middleware.
	// Uncomment these when you want request ID and structured logging.
	r.Use(
		gin.Recovery(),
		middleware.RequestID(),
		middleware.Logger(),
	)

	// r.Static("/Uploads", "./Uploads")

	// ------------------------------------------------------------------
	// Dependencies
	// ------------------------------------------------------------------

	userRepository := mongorepo.NewUserRepository(database)
	auditRepository := mongorepo.NewAuditRepository(database)
	movieRepository := mongorepo.NewMovieRepository(database)
	showRepository := mongorepo.NewShowRepository(database)

	settingsRepository := mongorepo.NewApplicationSettingsRepository(database)
	settingsService := services.NewSettingsService(settingsRepository, cfg)
	totpService := services.NewTOTPService(cfg.TOTPIssuer)
	refreshTokenRepository := mongorepo.NewRefreshTokenRepository(database)
	bookmarkRepository := mongorepo.NewBookmarkRepository(database)
	reviewRepository := mongorepo.NewReviewRepository(database)
	emailVerificationRepository := mongorepo.NewEmailVerificationRepository(database)
	passwordResetRepo := mongorepo.NewPasswordResetRepository(database)
	reportRepository := mongorepo.NewReportRepository(database)
	emailService := services.NewEmailService(cfg)
	streamingClient := streaming.NewClient(cfg.StreamingAPIKey, cfg.StreamingAPIHost)
	streamingRepository := mongorepo.NewStreamingRepository(database)

	auditService := services.NewAuditService(
		auditRepository,
		userRepository,
		movieRepository,
		showRepository,
		cfg.AuditLogsEnabled,
	)

	emailVerificationService := services.NewEmailVerificationService(
		userRepository,
		emailVerificationRepository,
		emailService,
		cfg,
	)

	authService := services.NewAuthService(
		userRepository,
		refreshTokenRepository,
		reviewRepository,
		bookmarkRepository,
		settingsService,
		totpService,
		emailVerificationService,
		auditService,
		cfg,
	)

	// Initialize application settings.
	settingsCtx, cancel := context.WithTimeout(
		context.Background(),
		10*time.Second,
	)
	defer cancel()

	if err := settingsRepository.EnsureDefaults(settingsCtx); err != nil {
		log.Printf("failed to initialize application settings: %v", err)
		panic(err)
	}

	// ------------------------------------------------------------------
	// Refresh token callback
	// ------------------------------------------------------------------

	refreshToken := func(
		ctx context.Context,
		refreshToken string,
	) (string, string, time.Time, error) {
		result, err := authService.RefreshToken(ctx, refreshToken)
		if err != nil {
			return "", "", time.Time{}, err
		}

		return result.AccessToken,
			result.RefreshToken,
			result.RefreshExpiry,
			nil
	}

	// ------------------------------------------------------------------
	// Authentication middleware
	// ------------------------------------------------------------------

	authMiddleware := auth.AuthMiddleware(
		cfg.JWTSecret,
		cfg.AuthAccessCookie,
		cfg.AuthRefreshCookie,
		cfg.CookieSecure,
		auth.ParseSameSite(cfg.CookieSameSite),
		cfg.JWTExpiryHours,
		refreshToken,
	)

	optionalAuthMiddleware := auth.OptionalAuthMiddleware(
		cfg.JWTSecret,
		cfg.AuthAccessCookie,
		cfg.AuthRefreshCookie,
		cfg.CookieSecure,
		auth.ParseSameSite(cfg.CookieSameSite),
		cfg.JWTExpiryHours,
		refreshToken,
	)

	// ------------------------------------------------------------------
	// Media integrations, services & handlers
	// ------------------------------------------------------------------

	traktClient := trakt.NewClient(cfg.TraktClientID)
	fanartClient := fanart.NewClient(cfg.FanartAPIKey)

	personRepository := mongorepo.NewPersonRepository(database)
	personService := services.NewPersonService(traktClient, personRepository, cfg)
	personHandler := handler.NewPersonHandler(personService)

	reportService := services.NewReportService(
		reportRepository,
		reviewRepository,
		userRepository,
		movieRepository,
		showRepository,
		settingsService,
	)

	movieService := services.NewMovieService(
		movieRepository,
		traktClient,
		fanartClient,
		cfg,
	)
	showService := services.NewShowService(
		showRepository,
		traktClient,
		fanartClient,
		cfg,
	)

	reviewService := services.NewReviewService(
		reviewRepository,
		userRepository,
		movieRepository,
		showRepository,
		movieService,
		showService,
		settingsService,
		auditService,
	)

	bookmarkService := services.NewBookmarkService(
		bookmarkRepository,
		movieRepository,
		showRepository,
	)

	amazonClient := amazon.NewClient(amazon.Config{
		CredentialID:      cfg.AmazonCreatorsCredentialID,
		CredentialSecret:  cfg.AmazonCreatorsCredentialSecret,
		CredentialVersion: cfg.AmazonCreatorsCredentialVersion,
		PartnerTag:        cfg.AffiliateAmazonTag,
	})

	setupRapidAPICuelinks := services.NewSetupRapidAPICuelinks(
		streamingRepository,
		streamingClient,
		cfg,
	)

	setupAmazonUS := services.NewSetupAmazonUS(
		streamingRepository,
		amazonClient,
		movieService,
		showService,
		cfg,
	)

	streamingService := services.NewStreamingService(
		movieService,
		showService,
		settingsService,
		cfg,
		setupRapidAPICuelinks,
		setupAmazonUS,
	)

	streamingHandler := handler.NewStreamingHandler(streamingService, cfg.StreamingDefaultCountry)
	bookmarkHandler := handler.NewBookmarkHandler(bookmarkService)
	movieHandler := handler.NewMovieHandler(movieService)
	showHandler := handler.NewShowHandler(showService)
	reviewHandler := handler.NewReviewHandler(reviewService)

	// ------------------------------------------------------------------
	// Services / handlers
	// ------------------------------------------------------------------

	userService := services.NewUserService(userRepository, reviewRepository, bookmarkRepository, movieRepository, showRepository, reviewService, totpService, auditService, cfg)
	userHandler := handler.NewUserHandler(userService)
	modWordRepo := mongorepo.NewModerationWordRepository(database)
	pageRepository := mongorepo.NewPageRepository(database)
	menuRepository := mongorepo.NewMenuRepository(database)
	menuService := services.NewMenuService(
		menuRepository,
		pageRepository,
		settingsService,
	)

	passwordResetService := services.NewPasswordResetService(
		userRepository,
		passwordResetRepo,
		refreshTokenRepository,
		userService,
		totpService,
		emailService,
		cfg,
	)
	authHandler := handler.NewAuthHandler(authService, userService, emailVerificationService, passwordResetService, cfg)
	pageService := services.NewPageService(pageRepository)
	pageHandler := handler.NewPageHandler(pageService)
	menuHandler := handler.NewMenuHandler(menuService)
	settingsHandler := handler.NewSettingsHandler(settingsService)

	modWordService := services.NewModerationWordService(modWordRepo)
	modWordHandler := handler.NewModerationWordHandler(modWordService)
	reportHandler := handler.NewReportHandler(reportService)
	auditHandler := handler.NewAuditHandler(
		auditService,
		cfg.AuditLogsEnabled,
		cfg.AuditLogsRetentionDays,
	)

	startupCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if blocked, allowed, err := modWordRepo.GetAllGrouped(startupCtx); err == nil {
		sanitizer.ConfigureProfanityFilter(blocked, allowed)
	} else {
		log.Printf("Failed to load moderation words from db, using defaults: %v", err)
	}

	// ------------------------------------------------------------------
	// Health / readiness
	// ------------------------------------------------------------------

	// Liveness:
	// Only confirms that the application process is running.
	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"ok":     true,
			"status": "application is up",
		})
	})

	// Readiness:
	// Confirms that the application can currently reach MongoDB.

	r.GET("/ready", func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(
			c.Request.Context(),
			2*time.Second,
		)
		defer cancel()

		if err := client.Ping(ctx, nil); err != nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{
				"status": "not_ready",
			})
			return
		}

		c.JSON(http.StatusOK, gin.H{
			"status": "database is up",
		})
	})

	// ------------------------------------------------------------------
	// Authentication routes
	// ------------------------------------------------------------------

	authRoutes := r.Group("/api/v1/auth")
	{
		// Rate limiter config

		loginLimiter := middleware.NewRateLimiter(
			5,
			time.Minute,
		)

		registerLimiter := middleware.NewRateLimiter(
			5,
			time.Minute,
		)

		refreshLimiter := middleware.NewRateLimiter(
			10,
			time.Minute,
		)

		twoFactorLimiter := middleware.NewRateLimiter(
			5,
			time.Minute,
		)

		emailVerificationLimiter := middleware.NewRateLimiter(
			5,
			time.Minute,
		)

		forgotPasswordLimiter := middleware.NewRateLimiter(
			3,
			5*time.Minute,
		)

		// Public
		authRoutes.POST(
			"/register",
			registerLimiter.Middleware(middleware.RateLimitKeyByIP),
			authHandler.Register,
		)

		authRoutes.POST(
			"/google",
			loginLimiter.Middleware(middleware.RateLimitKeyByIP),
			authHandler.GoogleLogin,
		)

		authRoutes.POST(
			"/login",
			loginLimiter.Middleware(middleware.RateLimitKeyByIP),
			authHandler.Login,
		)

		authRoutes.POST(
			"/refresh",
			refreshLimiter.Middleware(middleware.RateLimitKeyByIP),
			authHandler.Refresh,
		)

		authRoutes.POST(
			"/2fa/verify-login",
			twoFactorLimiter.Middleware(middleware.RateLimitKeyByIP),
			authHandler.VerifyTwoFactorLogin,
		)

		authRoutes.POST(
			"/verify-email",
			emailVerificationLimiter.Middleware(middleware.RateLimitKeyByIP),
			authHandler.VerifyEmail,
		)

		authRoutes.POST(
			"/forgot-password",
			forgotPasswordLimiter.Middleware(middleware.RateLimitKeyByIP),
			authHandler.ForgotPassword,
		)

		authRoutes.POST(
			"/reset-password",
			emailVerificationLimiter.Middleware(middleware.RateLimitKeyByIP),
			authHandler.ResetPassword,
		)

		// Authenticated
		protected := authRoutes.Group("")
		protected.Use(authMiddleware)

		protected.PATCH("/password", authHandler.ChangePassword)
		protected.POST("/logout", authHandler.Logout)
		protected.PATCH("/me", userHandler.UpdateProfile)
		protected.PATCH("/me/avatar", userHandler.UpdateAvatar)
		protected.DELETE("/me/avatar", userHandler.DeleteAvatar)
		protected.POST("/me/delete", authHandler.SelfDeleteAccount)
		protected.GET("/settings", settingsHandler.GetCustomerSettings)
		protected.GET("/me", userHandler.Me)
		protected.POST(
			"/send-verification-email",
			emailVerificationLimiter.Middleware(middleware.RateLimitKeyByUserID),
			authHandler.SendVerificationEmail,
		)

		// User report submission (max 10 per 24 hours)
		reportLimiter := middleware.NewRateLimiter(10, 24*time.Hour)
		protected.POST(
			"/reports",
			authMiddleware,
			reportLimiter.Middleware(middleware.RateLimitKeyByUserID),
			reportHandler.CreateReport,
		)

		// Bookmarks
		bookmarks := protected.Group("/bookmarks")
		{
			bookmarks.GET("", bookmarkHandler.List)
			bookmarks.POST("", bookmarkHandler.Add)
			bookmarks.GET("/:mediaType/:mediaId/status", bookmarkHandler.CheckStatus)
			bookmarks.PATCH("/:mediaType/:mediaId", bookmarkHandler.UpdateStatus)
			bookmarks.DELETE("/:mediaType/:mediaId", bookmarkHandler.Remove)
		}

		// 2FA setup
		protected.POST(
			"/2fa/setup",
			twoFactorLimiter.Middleware(middleware.RateLimitKeyByUserID),
			authHandler.StartTwoFactorSetup,
		)

		protected.POST(
			"/2fa/verify-setup",
			twoFactorLimiter.Middleware(middleware.RateLimitKeyByUserID),
			authHandler.VerifyTwoFactorSetup,
		)

		protected.POST(
			"/2fa/disable",
			twoFactorLimiter.Middleware(middleware.RateLimitKeyByUserID),
			authHandler.DisableTwoFactor,
		)

		protected.POST(
			"/2fa/backup-codes/regenerate",
			twoFactorLimiter.Middleware(middleware.RateLimitKeyByUserID),
			authHandler.RegenerateBackupCodes,
		)
	}

	// ------------------------------------------------------------------
	// Customer routes
	// ------------------------------------------------------------------

	adminRoutes := r.Group("/api/v1/customers")

	adminRoutes.Use(
		authMiddleware,
		auth.RequireRoles("admin"),
	)

	adminRoutes.POST("", userHandler.CreateCustomer)
	//--------------------------------------------------------------
	adminRoutes.GET("", userHandler.ListCustomers)
	// List customers.
	//
	// Pagination:
	// GET /api/v1/customers?page=1&limit=20
	//
	// Filter by account status:
	// GET /api/v1/customers?status=true
	// GET /api/v1/customers?status=false
	//
	// Search across first name, last name, username, email,
	// alternate email, and phone:
	// GET /api/v1/customers?search=rahul
	//
	// Filters can be combined:
	// GET /api/v1/customers?page=1&limit=20&status=true&search=rahul

	//--------------------------------------------------------------
	adminRoutes.GET("/:id", userHandler.GetCustomerByID)
	adminRoutes.PATCH("/:id", userHandler.UpdateCustomer)
	adminRoutes.PATCH("/:id/status", userHandler.UpdateUserStatus)
	adminRoutes.PATCH("/:id/password", userHandler.ChangeUserPassword)
	adminRoutes.POST("/:id/2fa/reset", authHandler.AdminResetTwoFactor)

	// ------------------------------------------------------------------
	// Application settings
	// ------------------------------------------------------------------

	r.GET("/api/v1/settings", settingsHandler.GetPublicSettings)
	r.GET("/api/v1/countries", userHandler.ListCountries)

	protectedSettings := r.Group("/api/v1/admin/settings")
	protectedSettings.Use(
		authMiddleware,
		auth.RequireRoles("admin"),
	)
	protectedSettings.PATCH("", settingsHandler.Update)
	protectedSettings.GET("", settingsHandler.GetPrivateSettings)

	// ------------------------------------------------------------------
	// Pages
	// ------------------------------------------------------------------

	api := r.Group("/api/v1")

	// Public / registered pages
	api.GET(
		"/pages/:slug",
		optionalAuthMiddleware,
		pageHandler.GetBySlug,
	)
	api.GET("/pages/homepage", pageHandler.GetHomepage)
	// Admin pages
	admin := api.Group("/admin")
	admin.Use(
		authMiddleware,
		auth.RequireRoles("admin"),
	)

	// Admin reports
	admin.GET("/reports", reportHandler.ListAdminReports)
	admin.GET("/reports/:id", reportHandler.GetAdminReport)
	admin.PATCH("/reports/:id/status", reportHandler.ResolveReport)

	// RapiApi api uasge
	admin.GET("/streaming/usage", streamingHandler.GetMonthlyUsage)

	// Admin pages
	admin.POST("/pages", pageHandler.Create)
	admin.GET("/pages", pageHandler.List)
	admin.GET("/pages/:id", pageHandler.GetByID)
	admin.PATCH("/pages/:id", pageHandler.Update)
	admin.DELETE("/pages/:id", pageHandler.Delete)
	admin.PATCH("/pages/:id/homepage", pageHandler.UpdateHomepage)

	// Add/remove moderation words
	admin.GET("/moderation/words", modWordHandler.ListWords)
	admin.POST("/moderation/words", modWordHandler.AddWords)
	admin.DELETE("/moderation/words", modWordHandler.DeleteWords)

	//Admin review moderation
	admin.PATCH("/reviews/:reviewId/spoiler", reviewHandler.AdminSetReviewSpoiler)
	admin.DELETE("/reviews/:reviewId", reviewHandler.DeleteReview)

	// Admin audit logs (read-only)
	admin.GET("/audit-logs", auditHandler.ListAuditLogs)

	// Public menus
	// api.GET("/menus/:location", menuHandler.GetPublicByLocation)
	api.GET("/menus", menuHandler.GetAllPublic)

	// Admin menus
	menus := admin.Group("/menus")
	menus.POST("", menuHandler.Create)
	menus.GET("", menuHandler.List)
	menus.GET("/:id", menuHandler.Get)
	menus.PATCH("/:id", menuHandler.Update)
	menus.DELETE("/:id", menuHandler.Delete)

	// Menu items
	menus.POST("/:id/items", menuHandler.AddItem)
	menus.PATCH("/:id/items/:itemId", menuHandler.UpdateItem)
	menus.DELETE("/:id/items/:itemId", menuHandler.DeleteItem)
	menus.PATCH("/:id/items/:itemId/order", menuHandler.MoveItem)

	// Movies
	movies := api.Group("/movies")
	movies.GET("/trending", movieHandler.GetTrending)
	movies.GET("/popular", movieHandler.GetPopular)
	movies.GET("/search", movieHandler.Search)
	movies.GET("/:id", movieHandler.GetDetails)
	movies.GET("/:id/streaming", streamingHandler.GetMovieStreaming)

	// Shows
	shows := api.Group("/shows")
	shows.GET("/trending", showHandler.GetTrending)
	shows.GET("/popular", showHandler.GetPopular)
	shows.GET("/search", showHandler.Search)
	shows.GET("/:id", showHandler.GetDetails)
	shows.GET("/:id/streaming", streamingHandler.GetShowStreaming)

	// Admin media search & sync
	admin.GET("/movies/search", movieHandler.AdminSearch)
	admin.POST("/movies/sync", movieHandler.BatchForceSync)
	admin.POST("/movies/:id/sync", movieHandler.ForceSync)

	admin.GET("/shows/search", showHandler.AdminSearch)
	admin.POST("/shows/sync", showHandler.BatchForceSync)
	admin.POST("/shows/:id/sync", showHandler.ForceSync)

	// Person
	api.GET("/people/popular", personHandler.GetPopular)
	api.GET("/people/:id", personHandler.GetDetails)
	api.GET("/people/search", personHandler.Search)

	// Public user profiles
	users := api.Group("/user", optionalAuthMiddleware)
	users.GET("/:username", userHandler.GetPublicProfile)
	users.GET("/:username/reviews", userHandler.GetPublicUserReviews)
	users.GET("/:username/bookmarks", userHandler.GetPublicUserBookmarks)

	// Reviews & ratings
	RegisterReviewRoutes(
		api,
		reviewHandler,
		authMiddleware,
		optionalAuthMiddleware,
	)

	return r
}
