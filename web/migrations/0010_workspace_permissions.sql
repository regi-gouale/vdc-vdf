ALTER TABLE member ADD COLUMN workspace_permissions TEXT CHECK(workspace_permissions IS NULL OR json_valid(workspace_permissions));
