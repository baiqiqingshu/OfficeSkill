package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"projectboard/internal/api"
	"projectboard/internal/launcher"
	"strconv"
	"syscall"
	"time"
)

func serveContainer(dir, data string, port int, machine bool) error {
	if data == "" {
		data = "/data"
	}
	if port == 0 {
		port = 8080
	}
	if port < 1 || port > 65535 {
		return fmt.Errorf("端口应在 1 至 65535 之间")
	}
	// 容器直接读取挂载文件，不依赖桌面环境的 Python 文件桥。
	if err := os.Setenv("FB_FILE_BRIDGE", "off"); err != nil {
		return err
	}
	p, err := validate(dir)
	if err != nil {
		return validationError{err}
	}
	return serve(p, dir, data, port, true, "container", machine, true)
}

func listenContainer(handler *api.Server, data string, port int, machine bool) error {
	handler.Container = true
	handler.Port = func() int { return port }
	handler.Log = log.New(os.Stderr, "", log.LstdFlags)
	defer handler.Close()

	// 端口映射固定，端口冲突时直接报错，不自动递增或重新绑定。
	addr := net.JoinHostPort("0.0.0.0", strconv.Itoa(port))
	listener, err := net.Listen("tcp4", addr)
	if err != nil {
		return err
	}
	srv := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       5 * time.Minute,
		WriteTimeout:      5 * time.Minute,
		IdleTimeout:       time.Minute,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	done := make(chan error, 1)
	go func() { done <- srv.Serve(listener) }()
	if machine {
		json.NewEncoder(os.Stdout).Encode(map[string]any{"ok": true, "data": map[string]any{"url": "http://" + addr, "dataDir": data, "service": launcher.Service}})
	} else {
		fmt.Printf("看板已监听 %s，数据目录：%s；管理端和 Agent 仅限容器内回环访问。\n", addr, data)
	}
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		timeout, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := srv.Shutdown(timeout); err != nil {
			srv.Close()
			return err
		}
		return nil
	}
}
