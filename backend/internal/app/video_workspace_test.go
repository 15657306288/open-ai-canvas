package app

import (
	"encoding/json"
	"testing"
	"yingce/backend/internal/model"
)

func TestVideoWorkspacePersistenceAndHistory(t *testing.T) {
	svc, project, _ := videoReplicationAcceptanceProject(t, VideoReplicationParameters{Workspace: "home"}, 1)
	projects, err := svc.VideoReplicationProjects(project.UserID, 100, false)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, p := range projects {
		if p.ID == project.ID {
			found = true
			if p.Workspace != "home" {
				t.Fatalf("workspace=%q", p.Workspace)
			}
		}
	}
	if !found {
		t.Fatal("project missing from history")
	}
	view, err := svc.VideoReplicationProject(project.UserID, project.ID)
	if err != nil {
		t.Fatal(err)
	}
	if view.Parameters.Workspace != "home" {
		t.Fatal("workspace lost in full view")
	}
}

func TestVideoWorkspaceLegacyAndWorkerRoundTrip(t *testing.T) {
	for _, tc := range []struct {
		params VideoReplicationParameters
		want   string
	}{
		{VideoReplicationParameters{}, "video"},
		{VideoReplicationParameters{Viral: &ViralPlanOptions{}}, "script"},
		{VideoReplicationParameters{ViralSource: "draft"}, "script"},
		{VideoReplicationParameters{Workspace: "canvas:project:node", ViralSource: "draft"}, "canvas:project:node"},
		{VideoReplicationParameters{Workspace: "home", Viral: &ViralPlanOptions{}}, "home"},
	} {
		raw, err := json.Marshal(tc.params)
		if err != nil {
			t.Fatal(err)
		}
		decoded := videoReplicationParameters(&model.VideoReplicationProject{ParametersJSON: string(raw)})
		if got := videoReplicationWorkspace(decoded); got != tc.want {
			t.Fatalf("got=%q want=%q", got, tc.want)
		}
	}
}
