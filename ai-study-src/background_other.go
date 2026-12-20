//go:build !windows

package main

import "errors"

func (p project) launchBackground(port int) error {
	return errors.New("后台启动仅支持 Windows，请使用 serve 在前台运行服务")
}
