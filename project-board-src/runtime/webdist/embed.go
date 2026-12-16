package webdist

import "embed"

// Files 包含构建时复制的离线前端。
//
//go:embed all:*
var Files embed.FS
