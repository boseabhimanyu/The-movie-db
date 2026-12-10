package security

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"time"
)

type siteverifyRequest struct {
	Secret   string `json:"secret"`
	Response string `json:"response"`
	RemoteIP string `json:"remoteip,omitempty"`
}

type siteverifyResponse struct {
	Success    bool     `json:"success"`
	ErrorCodes []string `json:"error-codes"`
}

func VerifyTurnstile(ctx context.Context, secretKey, token, clientIP string) (bool, error) {
	if secretKey == "" {
		return true, nil // Skip verification if key is unset in local dev
	}
	if token == "" {
		return false, nil
	}

	payload, err := json.Marshal(siteverifyRequest{
		Secret:   secretKey,
		Response: token,
		RemoteIP: clientIP,
	})
	if err != nil {
		return false, err
	}

	req, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		"https://challenges.cloudflare.com/turnstile/v0/siteverify",
		bytes.NewReader(payload),
	)
	if err != nil {
		return false, err
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return false, err
	}
	defer resp.Body.Close()

	var result siteverifyResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return false, err
	}
	return result.Success, nil
}
