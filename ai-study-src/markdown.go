package main

import (
	"bytes"
	"errors"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/renderer/html"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

var markdown = goldmark.New(
	goldmark.WithExtensions(extension.GFM),
	goldmark.WithRendererOptions(html.WithHardWraps()),
)

func renderMarkdown(data []byte) (map[string]string, error) {
	var req struct {
		Text *string `json:"text"`
	}
	if err := decodeJSON(data, &req); err != nil {
		return nil, err
	}
	if req.Text == nil {
		return nil, errors.New("必须提供字符串 text")
	}

	rendered, err := markdownHTML([]byte(*req.Text))
	if err != nil {
		return nil, err
	}
	return map[string]string{"html": rendered}, nil
}

func markdownHTML(source []byte) (string, error) {
	doc := markdown.Parser().Parse(text.NewReader(source))
	// Goldmark checks literal destinations, but not autolinks or encoded schemes.
	var blocked []*ast.AutoLink
	ast.Walk(doc, func(node ast.Node, entering bool) (ast.WalkStatus, error) {
		if entering {
			switch n := node.(type) {
			case *ast.AutoLink:
				if html.IsDangerousURL(n.URL(source)) {
					blocked = append(blocked, n)
				}
			case *ast.Link:
				if html.IsDangerousURL(util.URLEscape(n.Destination, true)) {
					n.Destination = nil
				}
			case *ast.Image:
				if html.IsDangerousURL(util.URLEscape(n.Destination, true)) {
					n.Destination = nil
				}
			}
		}
		return ast.WalkContinue, nil
	})
	for _, n := range blocked {
		n.Parent().ReplaceChild(n.Parent(), n, ast.NewString(n.Label(source)))
	}

	var out bytes.Buffer
	if err := markdown.Renderer().Render(&out, source, doc); err != nil {
		return "", err
	}
	return out.String(), nil
}
