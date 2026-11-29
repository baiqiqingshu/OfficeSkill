package main

import (
	"path/filepath"
	"strings"
	"testing"

	"projectboard/internal/spec"
)

func TestCleanProcessName(t *testing.T) {
	valid := map[string]string{
		"mes-board":      "mes-board",
		"公司内网看板":         "公司内网看板",
		"line one.exe":   "line one",
		" padded ":       "padded",
		"UPPER.NAME.EXE": "UPPER.NAME",
	}
	for input, want := range valid {
		got, err := cleanProcessName(input)
		if err != nil || got != want {
			t.Fatalf("cleanProcessName(%q) = %q, %v；期望 %q", input, got, err, want)
		}
	}
	invalid := []string{"", "bad/name", `bad\name`, "CON", "con.exe", "trailing.", "trailing .exe", strings.Repeat("a", 81)}
	for _, input := range invalid {
		if got, err := cleanProcessName(input); err == nil {
			t.Fatalf("cleanProcessName(%q) 应失败，得到 %q", input, got)
		}
	}
}

func TestOutputProcessNamePrecedence(t *testing.T) {
	p := &spec.Project{Board: spec.Board{ID: "line-board", Distribution: spec.Distribution{ProcessName: "configured"}}}
	if got, err := outputProcessName(p, "cli-name"); err != nil || got != "cli-name" {
		t.Fatalf("CLI 优先失败：%q %v", got, err)
	}
	if got, err := outputProcessName(p, ""); err != nil || got != "configured" {
		t.Fatalf("配置优先失败：%q %v", got, err)
	}
	p.Board.Distribution.ProcessName = ""
	if got, err := outputProcessName(p, ""); err != nil || got != "board_line-board" {
		t.Fatalf("默认进程名失败：%q %v", got, err)
	}
}

func TestProjectRelativePath(t *testing.T) {
	root := t.TempDir()
	got, err := projectRelativePath(root, "assets/icon.ico")
	if err != nil {
		t.Fatal(err)
	}
	if got != filepath.Join(root, "assets", "icon.ico") {
		t.Fatalf("相对路径解析错误：%q", got)
	}
	for _, bad := range []string{"../x.ico", `..\x.ico`, filepath.Join(root, "x.ico"), `\\server\share\x.ico`} {
		if _, err := projectRelativePath(root, bad); err == nil {
			t.Fatalf("路径 %q 应被拒绝", bad)
		}
	}
}
