package webshell

import (
	"bytes"
	"encoding/json"
	"io"
	"strconv"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"

	"github.com/gorilla/websocket"
)

const (
	wsPongWait       = 60 * time.Second
	wsPingPeriod     = (wsPongWait * 9) / 10
	minResizeCols    = 20
	maxResizeCols    = 500
	minResizeRows    = 5
	maxResizeRows    = 200
	wsReadBufferSize = 32 * 1024
)

type clientControl struct {
	Type string `json:"type"`
	Data string `json:"data,omitempty"`
	Cols int    `json:"cols,omitempty"`
	Rows int    `json:"rows,omitempty"`
}

type serverControl struct {
	Type      string `json:"type"`
	Code      string `json:"code,omitempty"`
	Reason    string `json:"reason,omitempty"`
	SessionID string `json:"sessionId,omitempty"`
	HostID    uint64 `json:"hostId,omitempty"`
}

type wsWriter struct {
	mu        sync.Mutex
	conn      *websocket.Conn
	writeWait time.Duration
}

func (w *wsWriter) writeMessage(messageType int, data []byte) error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if err := w.conn.SetWriteDeadline(time.Now().Add(w.writeWait)); err != nil {
		return err
	}
	return w.conn.WriteMessage(messageType, data)
}

func (w *wsWriter) writeJSON(message serverControl) error {
	payload, err := json.Marshal(message)
	if err != nil {
		return err
	}
	return w.writeMessage(websocket.TextMessage, payload)
}

func (w *wsWriter) writeClose(code int, reason string) {
	if len(reason) > 120 {
		reason = reason[:120]
	}
	_ = w.writeMessage(websocket.CloseMessage, websocket.FormatCloseMessage(code, reason))
}

func parseClientControl(raw []byte, maxInput int) (clientControl, bool) {
	var message clientControl
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&message); err != nil {
		return clientControl{}, false
	}
	var extra any
	if decoder.Decode(&extra) != io.EOF {
		return clientControl{}, false
	}
	switch message.Type {
	case "input":
		if message.Cols != 0 || message.Rows != 0 || len(message.Data) > maxInput || !utf8.ValidString(message.Data) {
			return clientControl{}, false
		}
	case "resize":
		if message.Data != "" || message.Cols < minResizeCols || message.Cols > maxResizeCols ||
			message.Rows < minResizeRows || message.Rows > maxResizeRows {
			return clientControl{}, false
		}
	case "ping", "close":
		if message.Data != "" || message.Cols != 0 || message.Rows != 0 {
			return clientControl{}, false
		}
	default:
		return clientControl{}, false
	}
	return message, true
}

func (h *Handler) streamShellOutput(writer *wsWriter, shell remoteaccess.ShellSession, recording RecordingHandle, recordedAt time.Time, done <-chan struct{}, closeAll func(), wg *sync.WaitGroup) {
	defer wg.Done()
	defer closeAll()
	buffer := make([]byte, wsReadBufferSize)
	for {
		n, err := shell.Read(buffer)
		if n > 0 {
			if recording != nil {
				recording.OnOutput(time.Since(recordedAt), string(buffer[:n]))
			}
			if writeErr := writer.writeMessage(websocket.BinaryMessage, buffer[:n]); writeErr != nil {
				return
			}
		}
		if err != nil {
			reason := shell.CloseReason()
			if reason == "" {
				reason = "remote_exit"
			}
			_ = writer.writeJSON(serverControl{Type: "exit", Reason: reason})
			writer.writeClose(websocket.CloseNormalClosure, "exit")
			return
		}
		select {
		case <-done:
			return
		default:
		}
	}
}

func pingLoop(writer *wsWriter, done <-chan struct{}, closeAll func(), wg *sync.WaitGroup) {
	defer wg.Done()
	ticker := time.NewTicker(wsPingPeriod)
	defer ticker.Stop()
	for {
		select {
		case <-done:
			return
		case <-ticker.C:
			if err := writer.writeMessage(websocket.PingMessage, nil); err != nil {
				closeAll()
				return
			}
		}
	}
}

func (h *Handler) handleControlMessage(message clientControl, shell remoteaccess.ShellSession, writer *wsWriter, recording RecordingHandle, recordedAt time.Time, sessionID string) bool {
	switch message.Type {
	case "input":
		if recording != nil {
			recording.OnInput(time.Since(recordedAt), message.Data)
		}
		if _, writeErr := shell.Write([]byte(message.Data)); writeErr != nil {
			return false
		}
	case "resize":
		if recording != nil {
			recording.OnResize(time.Since(recordedAt), message.Cols, message.Rows)
		}
		if shell.Resize(message.Cols, message.Rows) != nil {
			return false
		}
	case "ping":
		if writeErr := writer.writeJSON(serverControl{Type: "pong"}); writeErr != nil {
			return false
		}
	case "close":
		_ = writer.writeJSON(serverControl{Type: "closed"})
		writer.writeClose(websocket.CloseNormalClosure, "closed")
		h.service.CancelSession(sessionID, "client_closed")
		return false
	}
	return true
}

func (h *Handler) bridge(conn *websocket.Conn, handle *AttachHandle, limits remoteaccess.Limits) {
	writer := &wsWriter{conn: conn, writeWait: limits.WriteWait}
	shell := handle.Shell
	recording := handle.Recording
	recordedAt := time.Now()
	done := make(chan struct{})
	var closeOnce sync.Once
	closeAll := func() {
		closeOnce.Do(func() {
			close(done)
			if shell != nil {
				_ = shell.Close()
			}
			_ = conn.Close()
		})
	}
	defer closeAll()
	defer func() {
		if recording != nil {
			recording.Close("bridge_closed")
		}
	}()

	configureBridgeConn(conn, limits)
	if err := writer.writeJSON(serverControl{Type: "ready", SessionID: handle.SessionID, HostID: handle.HostID}); err != nil {
		return
	}
	var wg sync.WaitGroup
	wg.Add(2)
	go h.streamShellOutput(writer, shell, recording, recordedAt, done, closeAll, &wg)
	go pingLoop(writer, done, closeAll, &wg)

	h.readBridgeLoop(conn, writer, handle, limits, shell, recording, recordedAt, done)
	closeAll()
	wg.Wait()
}

func configureBridgeConn(conn *websocket.Conn, limits remoteaccess.Limits) {
	conn.SetReadLimit(limits.WSReadLimit)
	_ = conn.SetReadDeadline(time.Now().Add(wsPongWait))
	conn.SetPongHandler(func(string) error {
		_ = conn.SetReadDeadline(time.Now().Add(wsPongWait))
		return nil
	})
}

func (h *Handler) violateBridge(writer *wsWriter, handle *AttachHandle, actor string) {
	_ = writer.writeJSON(serverControl{Type: "error", Code: KeyProtocolInvalid})
	writer.writeClose(websocket.ClosePolicyViolation, KeyProtocolInvalid)
	h.service.RecordBridgeViolation(handle.TenantID, handle.HostID, actor, handle.SessionID, KeyProtocolInvalid)
	h.service.CancelSession(handle.SessionID, "protocol_error")
}

func (h *Handler) readBridgeLoop(conn *websocket.Conn, writer *wsWriter, handle *AttachHandle, limits remoteaccess.Limits, shell remoteaccess.ShellSession, recording RecordingHandle, recordedAt time.Time, done <-chan struct{}) {
	actor := strconv.FormatUint(handle.UserID, 10)
	for {
		if !h.readBridgeMessage(conn, writer, handle, limits, shell, recording, recordedAt, done, actor) {
			return
		}
	}
}

func (h *Handler) readBridgeMessage(conn *websocket.Conn, writer *wsWriter, handle *AttachHandle, limits remoteaccess.Limits, shell remoteaccess.ShellSession, recording RecordingHandle, recordedAt time.Time, done <-chan struct{}, actor string) bool {
	_ = conn.SetReadDeadline(time.Now().Add(wsPongWait))
	messageType, data, err := conn.ReadMessage()
	if err != nil {
		return false
	}
	if messageType != websocket.TextMessage {
		h.violateBridge(writer, handle, actor)
		return false
	}
	message, ok := parseClientControl(data, limits.MaxInputBytes)
	if !ok {
		h.violateBridge(writer, handle, actor)
		return false
	}
	if !h.handleControlMessage(message, shell, writer, recording, recordedAt, handle.SessionID) {
		return false
	}
	select {
	case <-done:
		return false
	default:
		return true
	}
}
