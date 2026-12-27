//go:build !windows

package main

import "context"

func runTray(context.Context, string, *catalog, context.CancelFunc) {}
