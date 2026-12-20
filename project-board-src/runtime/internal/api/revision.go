package api

import "net/http"

func (s *Server) revision(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	OK(w, map[string]int64{"revision": s.Store.Revision()})
}
