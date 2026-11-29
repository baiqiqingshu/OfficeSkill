package launcher

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const Service = "asina-factory-board"

type Lock struct {
	PID       int    `json:"pid"`
	Port      int    `json:"port"`
	BoardID   string `json:"boardId"`
	Service   string `json:"service"`
	StartedAt string `json:"startedAt"`
}

func DataDir(exe, id, override string) (string, error) {
	if override != "" {
		return override, os.MkdirAll(override, 0755)
	}
	dir := strings.TrimSuffix(exe, filepath.Ext(exe)) + ".data"
	if e := os.MkdirAll(dir, 0755); e == nil {
		f, e := os.CreateTemp(dir, ".write-")
		if e == nil {
			f.Close()
			os.Remove(f.Name())
			return dir, nil
		}
	}
	base := os.Getenv("LOCALAPPDATA")
	if base == "" {
		base = os.TempDir()
	}
	dir = filepath.Join(base, "AsinaFactoryBoard", id)
	return dir, os.MkdirAll(dir, 0755)
}

// Existing 只允许向回环地址执行健康探测，不执行任何外网请求。
func Existing(dir, id string) (int, bool) {
	b, e := os.ReadFile(filepath.Join(dir, "lock.json"))
	if e != nil {
		return 0, false
	}
	var lock Lock
	if json.Unmarshal(b, &lock) != nil || lock.Service != Service || lock.BoardID != id || lock.Port < 1 || lock.Port > 65535 {
		return 0, false
	}
	conn, e := net.DialTimeout("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(lock.Port)), time.Second)
	if e != nil {
		return 0, false
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(time.Second))
	fmt.Fprintf(conn, "GET /api/health HTTP/1.0\r\nHost: 127.0.0.1:%d\r\n\r\n", lock.Port)
	b, e = io.ReadAll(io.LimitReader(conn, 8192))
	if e != nil {
		return 0, false
	}
	split := strings.SplitN(string(b), "\r\n\r\n", 2)
	if len(split) != 2 {
		return 0, false
	}
	var r struct {
		OK   bool `json:"ok"`
		Data struct {
			BoardID string `json:"boardId"`
			Service string `json:"service"`
		} `json:"data"`
	}
	if json.Unmarshal([]byte(split[1]), &r) != nil {
		return 0, false
	}
	return lock.Port, r.OK && r.Data.BoardID == id && r.Data.Service == Service
}

// DefaultPort 是默认本机端口。避开 8080/18080 等常见开发端口，同时低于常见临时端口段。
const DefaultPort = 28379

type Server struct {
	mu       sync.Mutex
	HTTP     *http.Server
	listener net.Listener
	Port     int
	LAN      bool
	Handler  http.Handler
}

func Start(handler http.Handler, port int, lan bool) (*Server, error) {
	if port < 1 {
		port = DefaultPort
	}
	s := &Server{Handler: handler}
	for i := 0; i <= 20 && port+i <= 65535; i++ {
		if e := s.listen(port+i, lan); e == nil {
			return s, nil
		}
	}
	return nil, fmt.Errorf("端口 %d 至 %d 均被占用，请使用 --port 指定其他端口", port, port+20)
}
func (s *Server) listen(port int, lan bool) error {
	host := "127.0.0.1"
	if lan {
		host = "0.0.0.0"
	}
	l, e := net.Listen("tcp", net.JoinHostPort(host, strconv.Itoa(port)))
	if e != nil {
		return e
	}
	s.Port = port
	s.LAN = lan
	s.listener = l
	s.HTTP = &http.Server{Handler: s.Handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 5 * time.Minute, WriteTimeout: 5 * time.Minute, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 1 << 20}
	go s.HTTP.Serve(l)
	return nil
}
func (s *Server) Shutdown(ctx context.Context) error {
	s.mu.Lock()
	h := s.HTTP
	s.mu.Unlock()
	return h.Shutdown(ctx)
}
func (s *Server) Close() error {
	s.mu.Lock()
	h := s.HTTP
	s.mu.Unlock()
	return h.Close()
}
func (s *Server) Rebind(lan bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.LAN == lan {
		return nil
	}
	old := s.HTTP
	s.listener.Close()
	if e := s.listen(s.Port, lan); e != nil {
		s.listen(s.Port, !lan)
		return e
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		old.Shutdown(ctx)
	}()
	return nil
}
func WriteLock(dir, id string, port int) error {
	b, _ := json.Marshal(Lock{os.Getpid(), port, id, Service, time.Now().Format(time.RFC3339)})
	target := filepath.Join(dir, "lock.json")
	tmp := target + ".tmp"
	if e := os.WriteFile(tmp, b, 0600); e != nil {
		return e
	}
	if e := os.Rename(tmp, target); e != nil {
		os.Remove(tmp)
		return os.WriteFile(target, b, 0600)
	}
	return nil
}
func TrayStub() { /* 原型裁剪：不启动系统托盘，不引入图形库。 */ }

type rolling struct {
	mu   sync.Mutex
	path string
}

func (r *rolling) Write(b []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if st, e := os.Stat(r.path); e == nil && st.Size()+int64(len(b)) > 5<<20 {
		os.Remove(r.path + ".4")
		for i := 3; i >= 1; i-- {
			os.Rename(fmt.Sprintf("%s.%d", r.path, i), fmt.Sprintf("%s.%d", r.path, i+1))
		}
		os.Rename(r.path, r.path+".1")
	}
	f, e := os.OpenFile(r.path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if e != nil {
		return 0, e
	}
	defer f.Close()
	return f.Write(b)
}
func Logger(dir string) *log.Logger {
	return log.New(&rolling{path: filepath.Join(dir, "logs", "runtime.log")}, "", log.LstdFlags)
}
