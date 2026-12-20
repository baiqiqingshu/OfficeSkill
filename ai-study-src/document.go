package main

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"os"
	"reflect"
	"strings"
	"unicode/utf8"

	"gopkg.in/yaml.v3"
)

func marshalDocument(item any) ([]byte, error) {
	var body string
	switch v := item.(type) {
	case Topic:
		body = v.Description
	case Node:
		body = v.Notes
	case Summary:
		body = v.Content
	default:
		return nil, fmt.Errorf("不支持的文档类型: %T", item)
	}
	if !utf8.ValidString(body) {
		return nil, errors.New("正文必须为 UTF-8")
	}
	var meta yaml.Node
	if err := meta.Encode(item); err != nil {
		return nil, err
	}
	quoteMultiline(&meta)
	header, err := yaml.Marshal(&meta)
	if err != nil {
		return nil, err
	}
	data := make([]byte, 0, len(header)+len(body)+8)
	data = append(data, "---\n"...)
	data = append(data, header...)
	data = append(data, "---\n"...)
	return append(data, body...), nil
}

// Studio 去掉缩进后识别分隔行，块字符串里的独立 --- 也会截断头部。
func quoteMultiline(n *yaml.Node) {
	if n.Kind == yaml.ScalarNode && n.Tag == "!!str" && strings.ContainsAny(n.Value, "\r\n\v\f\x1c\x1d\x1e\u0085\u2028\u2029") {
		n.Style = yaml.DoubleQuotedStyle
	}
	for _, child := range n.Content {
		quoteMultiline(child)
	}
}

func readDocument(file string, dst any) error {
	if err := checkFile(file); err != nil {
		return err
	}
	data, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	if err := decodeDocument(data, dst); err != nil {
		return fmt.Errorf("%s: %w", file, err)
	}
	return nil
}

func decodeDocument(data []byte, dst any) error {
	if !utf8.Valid(data) {
		return errors.New("文档必须为 UTF-8")
	}
	data = bytes.TrimPrefix(data, []byte("\ufeff"))
	line, header, ok := bytes.Cut(data, []byte("\n"))
	if !ok || !bytes.Equal(bytes.TrimSuffix(line, []byte("\r")), []byte("---")) {
		return errors.New("缺少 YAML 头部")
	}
	// 只识别顶格分隔行，不改动正文或 YAML 多行字符串中的缩进。
	for rest := header; len(rest) > 0; {
		line, body, _ := bytes.Cut(rest, []byte("\n"))
		if bytes.Equal(bytes.TrimSuffix(line, []byte("\r")), []byte("---")) {
			return decodeHeader(header[:len(header)-len(rest)], string(body), dst)
		}
		rest = body
	}
	return errors.New("缺少 YAML 头部结束行")
}

func decodeHeader(header []byte, body string, dst any) error {
	switch v := dst.(type) {
	case *Topic:
		return parseHeader(header, v, Topic{Description: body})
	case *Node:
		return parseHeader(header, v, Node{Notes: body})
	case *Summary:
		return parseHeader(header, v, Summary{Content: body})
	default:
		return fmt.Errorf("无效的文档目标: %T", dst)
	}
}

func parseHeader[T any](header []byte, dst *T, item T) error {
	if dst == nil {
		return errors.New("文档目标不能为空")
	}
	// yaml.v3 会静默忽略 null（包括列表中的 null），先核对字段再解码。
	dec := yaml.NewDecoder(bytes.NewReader(header))
	var doc yaml.Node
	if err := dec.Decode(&doc); err != nil {
		return fmt.Errorf("YAML 头部格式错误: %w", err)
	}
	if dec.Decode(new(yaml.Node)) != io.EOF || doc.Content[0].Kind != yaml.MappingNode {
		return errors.New("只接受一个 YAML 对象")
	}
	required := make(map[string]bool)
	for _, field := range reflect.VisibleFields(reflect.TypeFor[T]()) {
		name, options, _ := strings.Cut(field.Tag.Get("yaml"), ",")
		if name != "" && name != "-" {
			required[name] = !strings.Contains(options, "omitempty")
		}
	}
	root := doc.Content[0]
	for i := 0; i < len(root.Content); i += 2 {
		key, value := root.Content[i], root.Content[i+1]
		if _, ok := required[key.Value]; !ok || key.Tag != "!!str" {
			return fmt.Errorf("未知或重复的 YAML 字段: %q", key.Value)
		}
		delete(required, key.Value)
		if value.Tag == "!!null" || value.Kind == yaml.AliasNode {
			return fmt.Errorf("无效的 YAML 字段: %s", key.Value)
		}
		for _, elem := range value.Content {
			if elem.Kind != yaml.ScalarNode || elem.Tag == "!!null" {
				return fmt.Errorf("无效的 YAML 列表项: %s", key.Value)
			}
		}
	}
	for key, needed := range required {
		if needed {
			return fmt.Errorf("YAML 头部缺少 %s", key)
		}
	}
	if err := root.Decode(&item); err != nil {
		return err
	}
	*dst = item
	return nil
}
