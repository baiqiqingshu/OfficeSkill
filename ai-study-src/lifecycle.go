package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"time"
)

type instance struct {
	Port  int    `json:"port"`
	Token string `json:"token"`
}

func serviceDirPath() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, "ai-study"), nil
}

func serviceDir() (string, error) {
	dir, err := serviceDirPath()
	if err != nil {
		return "", err
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	return dir, checkDir(dir)
}

func (s instance) origin() string { return fmt.Sprintf("http://127.0.0.1:%d", s.Port) }

func (s instance) id() string {
	return fmt.Sprintf("%x", sha256.Sum256([]byte(s.origin()+"\x00"+s.Token)))
}

func verifyInstance(client *http.Client, dir string) (instance, error) {
	var s instance
	if err := readJSON(filepath.Join(dir, "instance.json"), &s); err != nil {
		return s, err
	}
	if s.Port < 1 || s.Port > 65535 || s.Token == "" {
		return s, errors.New("无效的服务记录")
	}
	resp, err := client.Get(s.origin() + "/api/instance")
	if err != nil {
		return s, err
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent || resp.Header.Get("X-AI-Study-Instance") != s.id() {
		return s, fmt.Errorf("%s 服务身份验证失败", s.origin())
	}
	return s, nil
}

// The launcher serializes discovery through readiness. The child independently
// owns service.lock until shutdown, even if its launcher exits prematurely.
func manageService(opts serviceOptions) (string, error) {
	dir, err := serviceDir()
	if err != nil {
		return "", err
	}
	guard, err := lockProject(filepath.Join(dir, "launcher.lock"))
	if err != nil {
		return "", err
	}
	defer guard.Close()
	client := &http.Client{
		Transport:     &http.Transport{Proxy: nil},
		Timeout:       4 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	defer client.CloseIdleConnections()
	lockPath := filepath.Join(dir, "service.lock")
	free, err := tryServiceLock(lockPath)
	if err != nil {
		return "", err
	}
	var s instance
	if free != nil {
		free.Close()
		if opts.mode == "stop" {
			fmt.Println("当前用户的服务未运行")
			return "", nil
		}
		s, err = launchBackground(client, dir, opts.port)
	} else {
		s, err = verifyInstance(client, dir)
	}
	if err != nil {
		return "", err
	}
	if opts.mode == "stop" {
		return "", s.stop(client, lockPath)
	}
	client.Timeout = 60 * time.Second
	target := s.origin() + "/"
	for _, dir := range opts.scans {
		if _, err := s.register(client, "scan", dir); err != nil {
			return "", err
		}
	}
	if opts.root != "" {
		id, err := s.register(client, "load", opts.root)
		if err != nil {
			return "", err
		}
		if id == "" {
			return "", errors.New("服务未返回指定知识库的 ID")
		}
		target += "?kb=" + url.QueryEscape(id)
	}
	return target, nil
}

func launchBackground(client *http.Client, dir string, port int) (instance, error) {
	exe, err := os.Executable()
	if err != nil {
		return instance{}, err
	}
	cmd := exec.Command(exe, "--internal-service", strconv.Itoa(port))
	cmd.Env = append(os.Environ(), "AI_STUDY_CHILD=1")
	cmd.Dir = dir
	// A one-shot readiness pipe avoids ever probing a stale record left by a
	// crashed service before our child publishes its own listener and token.
	reader, writer, err := os.Pipe()
	if err != nil {
		return instance{}, err
	}
	defer reader.Close()
	cmd.Stdout = writer
	err = startBackground(cmd)
	writer.Close()
	if err != nil {
		return instance{}, err
	}
	exited := make(chan error, 1)
	go func() { exited <- cmd.Wait() }()
	ready := make(chan error, 1)
	go func() {
		var detail string
		err := json.NewDecoder(reader).Decode(&detail)
		if errors.Is(err, io.EOF) {
			// Normal startup failures send their exact cause as a JSON string.
			// If the child died before reporting, surface its exit status.
			err = <-exited
			if err == nil {
				err = errors.New("后台进程在报告就绪前退出")
			}
		} else if err == nil && detail != "" {
			err = errors.New(detail)
		}
		ready <- err
	}()
	select {
	case err := <-ready:
		if err != nil {
			return instance{}, fmt.Errorf("后台服务启动失败：%w", err)
		}
		return verifyInstance(client, dir)
	case <-time.After(15 * time.Second):
		return instance{}, errors.New("等待后台服务启动超时")
	}
}

func (s instance) register(client *http.Client, action, path string) (string, error) {
	data, err := json.Marshal(map[string]string{"path": path})
	if err != nil {
		return "", err
	}
	resp, err := client.Post(s.origin()+"/api/libraries/"+action, "application/json", bytes.NewReader(data))
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	var result struct{ Selected, Error string }
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return "", err
	}
	if resp.StatusCode/100 != 2 || result.Error != "" {
		return "", fmt.Errorf("%s (%s): %s", path, resp.Status, result.Error)
	}
	return result.Selected, nil
}

func (s instance) stop(client *http.Client, lockPath string) error {
	req, err := http.NewRequest(http.MethodPost, s.origin()+"/api/instance/"+s.id()+"/stop", nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+s.Token)
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent || resp.Header.Get("X-AI-Study-Instance") != s.id() {
		return fmt.Errorf("%s 未确认停止请求", s.origin())
	}
	deadline := time.Now().Add(16 * time.Second)
	for time.Now().Before(deadline) {
		free, err := tryServiceLock(lockPath)
		if err != nil {
			return err
		}
		if free != nil {
			free.Close()
			fmt.Println("服务已停止：" + s.origin())
			return nil
		}
		time.Sleep(50 * time.Millisecond)
	}
	return errors.New("等待服务停止超时")
}
