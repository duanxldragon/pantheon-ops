package webshell

// CreateSessionResponse describes a pending one-time WebShell session.
type CreateSessionResponse struct {
	SessionID     string `json:"sessionId"`
	HostID        uint64 `json:"hostId"`
	HostName      string `json:"hostName"`
	State         string `json:"state"`
	CreatedAt     string `json:"createdAt"`
	ExpiresAt     string `json:"expiresAt"`
	WebSocketPath string `json:"websocketPath"`
}
