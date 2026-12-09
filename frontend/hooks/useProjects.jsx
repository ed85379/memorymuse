"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

function getProjectId(project) {
  return project?._id ?? project?.id ?? "";
}

export function useProjects({
  initialProjectId = "",
  ready = false,
} = {}) {
  const [projects, setProjects] = useState([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState(null);

  // This is deliberately local UI selection state.
  // The backend's persisted project cursor moves when a message is sent.
  const [selectedProjectId, setSelectedProjectId] = useState("");

  const hasHydratedSelection = useRef(false);

  const fetchProjects = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError(null);

    try {
      const response = await fetch("/api/projects");

      if (!response.ok) {
        throw new Error(
          `Failed to load projects: HTTP ${response.status}`
        );
      }

      const data = await response.json();

      const nextProjects = Array.isArray(data)
        ? data
        : Array.isArray(data.projects)
        ? data.projects
        : [];

      setProjects(nextProjects);

      return nextProjects;
    } catch (error) {
      console.error("Failed to load projects:", error);
      setProjectsError(error.message || "Failed to load projects.");
      setProjects([]);

      return [];
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchProjects();
  }, [fetchProjects]);

  // Hydrate only once, after ConfigContext has finished loading.
  // From then on, selection belongs to this live mobile session.
  useEffect(() => {
    if (!ready || hasHydratedSelection.current) {
      return;
    }

    setSelectedProjectId(initialProjectId || "");
    hasHydratedSelection.current = true;
  }, [initialProjectId, ready]);

  const activeProject = useMemo(
    () =>
      projects.find(
        (project) => getProjectId(project) === selectedProjectId
      ) ?? null,
    [projects, selectedProjectId]
  );

  const projectMap = useMemo(
    () => ({
      projects: Object.fromEntries(
        projects
          .map((project) => [getProjectId(project), project])
          .filter(([projectId]) => Boolean(projectId))
      ),
    }),
    [projects]
  );

  const selectProject = useCallback((projectId) => {
    setSelectedProjectId(projectId || "");
  }, []);

  const clearProject = useCallback(() => {
    setSelectedProjectId("");
  }, []);

  return {
    projects,
    projectsLoading,
    projectsError,
    fetchProjects,

    selectedProjectId,
    activeProject,
    selectProject,
    clearProject,

    projectMap,
  };
}