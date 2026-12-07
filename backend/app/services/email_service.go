package services

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"html/template"
	"log"
	"movie-app/config"
	"net/smtp"
	"strings"
)

type EmailService struct {
	cfg config.Config
}

type emailTemplateData struct {
	AppName     string
	Greeting    string
	Title       string
	Message     string
	ButtonLabel string
	ActionURL   string
	ExpiryNote  string
	FooterNote  string
}

const baseEmailHTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{{.Title}}</title>
</head>
<body style="margin:0;padding:0;background-color:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f4f5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#09090b;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#18181b;border:1px solid #27272a;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 16px 32px;border-bottom:1px solid #27272a;">
              <span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#fbbf24;">{{.AppName}}</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <h1 style="margin:0 0 16px 0;font-size:20px;font-weight:700;color:#ffffff;">{{.Title}}</h1>
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#d4d4d8;">{{.Greeting}},</p>
              <p style="margin:0 0 24px 0;font-size:15px;line-height:1.6;color:#d4d4d8;">{{.Message}}</p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px 0;">
                <tr>
                  <td style="border-radius:10px;background-color:#fbbf24;">
                    <a href="{{.ActionURL}}" target="_blank" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#09090b;text-decoration:none;">{{.ButtonLabel}}</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 16px 0;font-size:13px;line-height:1.5;color:#a1a1aa;">{{.ExpiryNote}}</p>
              <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;word-break:break-all;">
                If the button does not work, copy and paste this link into your browser:<br />
                <a href="{{.ActionURL}}" style="color:#fbbf24;text-decoration:underline;">{{.ActionURL}}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px;background-color:#121215;border-top:1px solid #27272a;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">{{.FooterNote}}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

var parsedEmailTmpl = template.Must(template.New("email").Parse(baseEmailHTML))

func NewEmailService(cfg config.Config) *EmailService {
	return &EmailService{cfg: cfg}
}

func (s *EmailService) appName() string {
	name := strings.TrimSpace(s.cfg.SMTPFromName)
	if name == "" {
		return "Account Security"
	}
	return name
}

func formatGreeting(firstName string) string {
	trimmed := strings.TrimSpace(firstName)
	if trimmed != "" {
		return fmt.Sprintf("Hi %s", trimmed)
	}
	return "Hi"
}

func (s *EmailService) SendVerificationEmail(toEmail, firstName, verifyURL string) error {
	app := s.appName()
	subject := fmt.Sprintf("Verify your %s email address", app)
	greeting := formatGreeting(firstName)
	expiryNote := fmt.Sprintf("This verification link expires in %d hours.", s.cfg.EmailVerificationExpiryHours)
	footerNote := "If you did not create an account, you can safely ignore this email."

	plainBody := fmt.Sprintf(
		"%s,\r\n\r\nPlease verify your email address by clicking the link below:\r\n%s\r\n\r\n%s\r\n%s\r\n",
		greeting,
		verifyURL,
		expiryNote,
		footerNote,
	)

	if strings.TrimSpace(s.cfg.SMTPHost) == "" {
		log.Printf("[DEV EMAIL] To: %s | Subject: %s | Verify URL: %s", toEmail, subject, verifyURL)
		return nil
	}

	htmlBody, err := renderEmailHTML(emailTemplateData{
		AppName:     app,
		Greeting:    greeting,
		Title:       "Verify your email address",
		Message:     fmt.Sprintf("Thanks for signing up for %s. Confirm your email address using the button below to activate full account features.", app),
		ButtonLabel: "Verify Email Address",
		ActionURL:   verifyURL,
		ExpiryNote:  expiryNote,
		FooterNote:  footerNote,
	})
	if err != nil {
		return err
	}

	return s.sendMultipartEmail(toEmail, subject, plainBody, htmlBody)
}

func (s *EmailService) SendPasswordResetEmail(toEmail, firstName, resetURL string) error {
	app := s.appName()
	subject := fmt.Sprintf("Reset your %s password", app)
	greeting := formatGreeting(firstName)
	expiryNote := fmt.Sprintf("This password reset link expires in %d minutes.", s.cfg.PasswordResetExpiryMinutes)
	footerNote := "If you did not request a password reset, you can safely ignore this email—your password will remain unchanged."

	plainBody := fmt.Sprintf(
		"%s,\r\n\r\nWe received a request to reset your password. Click the link below to choose a new password:\r\n%s\r\n\r\n%s\r\n%s\r\n",
		greeting,
		resetURL,
		expiryNote,
		footerNote,
	)

	if strings.TrimSpace(s.cfg.SMTPHost) == "" {
		log.Printf("[DEV EMAIL] To: %s | Subject: %s | Reset URL: %s", toEmail, subject, resetURL)
		return nil
	}

	htmlBody, err := renderEmailHTML(emailTemplateData{
		AppName:     app,
		Greeting:    greeting,
		Title:       "Reset your password",
		Message:     fmt.Sprintf("We received a request to reset the password for your %s account. Click the button below to choose a new password.", app),
		ButtonLabel: "Reset Password",
		ActionURL:   resetURL,
		ExpiryNote:  expiryNote,
		FooterNote:  footerNote,
	})
	if err != nil {
		return err
	}

	return s.sendMultipartEmail(toEmail, subject, plainBody, htmlBody)
}

func renderEmailHTML(data emailTemplateData) (string, error) {
	var buf bytes.Buffer
	if err := parsedEmailTmpl.Execute(&buf, data); err != nil {
		return "", err
	}
	return buf.String(), nil
}

func generateBoundary() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "alt-boundary-fallback-001"
	}
	return "alt-" + hex.EncodeToString(b)
}

func (s *EmailService) sendMultipartEmail(toEmail, subject, plainBody, htmlBody string) error {
	from := strings.TrimSpace(s.cfg.SMTPFromEmail)
	if from == "" {
		from = strings.TrimSpace(s.cfg.SMTPUsername)
	}

	fromHeader := from
	if name := strings.TrimSpace(s.cfg.SMTPFromName); name != "" {
		fromHeader = fmt.Sprintf("%s <%s>", name, from)
	}

	boundary := generateBoundary()

	msg := strings.Join([]string{
		fmt.Sprintf("From: %s", fromHeader),
		fmt.Sprintf("To: %s", toEmail),
		fmt.Sprintf("Subject: %s", subject),
		"MIME-Version: 1.0",
		fmt.Sprintf("Content-Type: multipart/alternative; boundary=%q", boundary),
		"",
		fmt.Sprintf("--%s", boundary),
		"Content-Type: text/plain; charset=\"UTF-8\"",
		"Content-Transfer-Encoding: 8bit",
		"",
		plainBody,
		"",
		fmt.Sprintf("--%s", boundary),
		"Content-Type: text/html; charset=\"UTF-8\"",
		"Content-Transfer-Encoding: 8bit",
		"",
		htmlBody,
		"",
		fmt.Sprintf("--%s--", boundary),
	}, "\r\n")

	addr := fmt.Sprintf("%s:%d", s.cfg.SMTPHost, s.cfg.SMTPPort)
	var auth smtp.Auth
	if s.cfg.SMTPUsername != "" && s.cfg.SMTPPassword != "" {
		auth = smtp.PlainAuth("", s.cfg.SMTPUsername, s.cfg.SMTPPassword, s.cfg.SMTPHost)
	}

	return smtp.SendMail(addr, auth, from, []string{toEmail}, []byte(msg))
}
