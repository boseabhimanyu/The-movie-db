package validation

import (
	"errors"
	"strings"
)

var allowedGenders = map[string]bool{
	"male":              true,
	"female":            true,
	"non-binary":        true,
	"prefer-not-to-say": true,
	"other":             true,
}

func ValidateGender(raw string) (string, error) {
	cleaned := strings.ToLower(strings.TrimSpace(raw))
	if cleaned == "" {
		return "", nil
	}
	if !allowedGenders[cleaned] {
		return "", errors.New("invalid gender selection")
	}
	return cleaned, nil
}
