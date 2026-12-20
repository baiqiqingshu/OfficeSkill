package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unicode/utf8"

	"github.com/ledongthuc/pdf"
	"golang.org/x/net/html"
	"golang.org/x/net/html/charset"
)

type SearchHit struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	Snippet string `json:"snippet"`
}

func (p project) searchDocuments(docs []Doc, topicID, query string) []SearchHit {
	hits := []SearchHit{}
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return hits
	}
	for _, doc := range docs {
		if topicID != "" && doc.TopicID != topicID {
			continue
		}
		path, err := p.existingDocPath(doc)
		if err != nil {
			continue
		}
		data, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		text := string(data)
		lower := strings.ToLower(text)
		pos := strings.Index(lower, q)
		if pos < 0 {
			if !strings.Contains(strings.ToLower(doc.Title), q) {
				continue
			}
			pos = 0
		}
		// 大小写转换可能改变字节长度，按字符截取原文。
		start := max(0, utf8.RuneCountInString(lower[:pos])-45)
		runes := []rune(text)
		end := min(len(runes), start+160)
		snippet := strings.Join(strings.Fields(string(runes[start:end])), " ")
		if start > 0 {
			snippet = "…" + snippet
		}
		if end < len(runes) {
			snippet += "…"
		}
		hits = append(hits, SearchHit{doc.ID, doc.Title, snippet})
	}
	return hits
}

func extractDocument(filename string, data []byte) (string, error) {
	switch strings.ToLower(filepath.Ext(filename)) {
	case ".pdf":
		return pdfText(data)
	case ".htm", ".html":
		_, text, err := htmlText(data, "")
		return text, err
	case ".txt", ".md", ".markdown":
		return documentText(string(data))
	default:
		return "", errors.New("仅支持 PDF、HTML、TXT 和 Markdown 文件")
	}
}

func documentText(text string) (string, error) {
	text = strings.TrimSpace(strings.TrimPrefix(text, "\uFEFF"))
	if text == "" {
		return "", errors.New("未提取到正文")
	}
	if !utf8.ValidString(text) || strings.ContainsRune(text, 0) {
		return "", errors.New("正文不是有效的 UTF-8 文本")
	}
	return text, nil
}

func pdfText(data []byte) (text string, err error) {
	// 第三方解析器在读取损坏的页树时可能 panic。
	defer func() {
		if recover() != nil {
			text, err = "", errors.New("PDF 结构无效")
		}
	}()
	r, err := pdf.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return "", fmt.Errorf("无法打开 PDF：%w", err)
	}
	pages := r.NumPage()
	if pages > 3000 {
		return "", errors.New("PDF 超过 3000 页")
	}
	var out strings.Builder
	for i := 1; i <= pages; i++ {
		page, err := r.Page(i).GetPlainText(nil)
		if err != nil {
			return "", fmt.Errorf("PDF 第 %d 页解析失败：%w", i, err)
		}
		if out.Len()+len(page) > 16<<20 {
			return "", errors.New("PDF 正文超过 16 MiB")
		}
		out.WriteString(page)
		out.WriteByte('\n')
	}
	if strings.TrimSpace(out.String()) == "" {
		return "", errors.New("PDF 没有可提取的文本层，扫描件请先进行 OCR")
	}
	return documentText(out.String())
}

func htmlText(data []byte, contentType string) (string, string, error) {
	var reader io.Reader = bytes.NewReader(data)
	if !utf8.Valid(data) {
		decoded, err := charset.NewReader(reader, contentType)
		if err != nil {
			return "", "", err
		}
		reader = decoded
	}
	root, err := html.Parse(reader)
	if err != nil {
		return "", "", err
	}
	var title, body strings.Builder
	var walk func(*html.Node, *strings.Builder)
	walk = func(n *html.Node, out *strings.Builder) {
		switch n.Type {
		case html.TextNode:
			if out != nil {
				out.WriteString(n.Data)
			}
		case html.ElementNode:
			switch n.Data {
			case "script", "style", "noscript", "template", "svg", "iframe":
				return
			case "title":
				out = &title
			case "body":
				out = &body
			case "br", "p", "div", "li", "section", "article", "tr", "td", "th", "pre", "h1", "h2", "h3", "h4", "h5", "h6":
				if out != nil {
					out.WriteByte('\n')
					defer out.WriteByte('\n')
				}
			}
		}
		for child := n.FirstChild; child != nil; child = child.NextSibling {
			walk(child, out)
		}
	}
	walk(root, nil)
	var lines strings.Builder
	for line := range strings.SplitSeq(body.String(), "\n") {
		if s := strings.Join(strings.Fields(line), " "); s != "" {
			lines.WriteString(s)
			lines.WriteByte('\n')
		}
	}
	text, err := documentText(lines.String())
	return strings.Join(strings.Fields(title.String()), " "), text, err
}

// 在 DNS 解析后、实际连接前检查每个地址，包括重定向后的连接。
func checkPublicAddress(_, address string, _ syscall.RawConn) error {
	target, err := netip.ParseAddrPort(address)
	if err != nil {
		return err
	}
	ip := target.Addr().Unmap()
	denied := errors.New("仅允许访问公网地址")
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.Zone() != "" {
		return denied
	}
	if ip.Is6() && !netip.MustParsePrefix("2000::/3").Contains(ip) {
		return denied
	}
	// 排除共享、协议保留、文档、基准测试、隧道及云平台特殊地址。
	for _, cidr := range []string{
		"0.0.0.0/8", "100.64.0.0/10", "168.63.129.16/32", "192.0.0.0/24",
		"192.0.2.0/24", "192.88.99.0/24", "198.18.0.0/15", "198.51.100.0/24",
		"203.0.113.0/24", "240.0.0.0/4", "2001::/23", "2001:db8::/32",
		"2002::/16", "3fff::/20",
	} {
		if netip.MustParsePrefix(cidr).Contains(ip) {
			return denied
		}
	}
	return nil
}

func fetchDocument(rawURL string) (title, text string, err error) {
	req, err := http.NewRequest(http.MethodGet, strings.TrimSpace(rawURL), nil)
	if err != nil {
		return "", "", err
	}
	check := func(r *http.Request, via []*http.Request) error {
		u := r.URL
		if (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil {
			return errors.New("请输入不含账号密码的 HTTP(S) 公网网址")
		}
		if len(via) > 5 {
			return errors.New("网页重定向过多")
		}
		return nil
	}
	if err := check(req, nil); err != nil {
		return "", "", err
	}
	dialer := net.Dialer{Timeout: 5 * time.Second, Control: checkPublicAddress}
	client := http.Client{
		Timeout:       15 * time.Second,
		CheckRedirect: check,
		Transport: &http.Transport{
			DialContext:            dialer.DialContext, // 不经过环境代理
			DisableKeepAlives:      true,
			MaxResponseHeaderBytes: 128 << 10,
		},
	}
	resp, err := client.Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", "", fmt.Errorf("网页返回 %s", resp.Status)
	}
	const limit = 8 << 20
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return "", "", err
	}
	if len(data) > limit {
		return "", "", errors.New("网页超过 8 MiB")
	}
	contentType := resp.Header.Get("Content-Type")
	if contentType == "" {
		contentType = http.DetectContentType(data)
	}
	kind, _, _ := mime.ParseMediaType(contentType)
	switch kind {
	case "text/html", "application/xhtml+xml":
		title, text, err = htmlText(data, contentType)
	case "text/plain", "text/markdown":
		text, err = documentText(string(data))
	case "application/pdf":
		text, err = pdfText(data)
	default:
		err = errors.New("网址未返回 HTML、纯文本或 PDF")
	}
	if title == "" {
		title = resp.Request.URL.String()
	}
	return title, text, err
}
