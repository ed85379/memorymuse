

TOOL_REGISTRY = {
    "linear": {
        "schema": {
            "type": "mcp",
            "server_label": "linear",
            "server_description": (
                "Access Ed's Linear workspace for MemoryMuse planning, "
                "issues, projects, and updates."
            ),
            "require_approval": "never",
            "allowed_tools": [
                "list_issues",
                "get_issue",
                "list_issue_labels",
                "list_projects",
                "get_project",
                "list_documents",
                "get_document",
            ],
        },
        "connection": {
            "server_url_setting": "LINEAR_MCP_URL",
            "bearer_token_setting": "LINEAR_MCP_API_KEY",
        },
    },
}

def register_tools(registry):
    for name, handler in TOOL_REGISTRY.items():
        print(f"Registering MCP Tool: {name}")
        registry.register(name, handler)
