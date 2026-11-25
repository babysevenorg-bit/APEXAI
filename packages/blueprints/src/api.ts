import type { AppSpec, GeneratedProject } from "@apex/core";
import { agentInstructions, file, jsonFile, project, readme, slugify } from "./shared";

export function generateApi(spec: AppSpec): GeneratedProject {
  const config = {
    name: spec.name,
    summary: spec.summary,
    entities: spec.entities.map((entity) => ({
      name: entity.name,
      slug: slugify(entity.name),
      fields: entity.fields
    }))
  };

  const mainPy = [
    "from __future__ import annotations",
    "",
    "import json",
    "import uuid",
    "from pathlib import Path",
    "",
    "from fastapi import Body, FastAPI, HTTPException",
    "from pydantic import create_model",
    "",
    "CONFIG = json.loads((Path(__file__).parent / \"config.json\").read_text())",
    "app = FastAPI(title=CONFIG[\"name\"], description=CONFIG[\"summary\"])",
    "",
    "TYPE_MAP = {",
    "    \"string\": str,",
    "    \"number\": float,",
    "    \"boolean\": bool,",
    "    \"date\": str,",
    "    \"email\": str,",
    "    \"uuid\": str,",
    "    \"text\": str,",
    "}",
    "",
    "",
    "def build_model(name: str, fields: list[dict]):",
    "    definitions = {}",
    "    for field in fields:",
    "        if field[\"name\"] == \"id\":",
    "            continue",
    "        field_type = TYPE_MAP.get(field[\"type\"], str)",
    "        if field.get(\"required\", True):",
    "            definitions[field[\"name\"]] = (field_type, ...)",
    "        else:",
    "            definitions[field[\"name\"]] = (field_type | None, None)",
    "    return create_model(name, **definitions)",
    "",
    "",
    "def register_entity(entity: dict):",
    "    slug = entity[\"slug\"]",
    "    model = build_model(entity[\"name\"].replace(\" \", \"\"), entity[\"fields\"])",
    "    store: dict[str, dict] = {}",
    "",
    "    @app.get(f\"/{slug}\", tags=[entity[\"name\"]])",
    "    def list_items():",
    "        return list(store.values())",
    "",
    "    @app.get(f\"/{slug}/{{item_id}}\", tags=[entity[\"name\"]])",
    "    def get_item(item_id: str):",
    "        if item_id not in store:",
    "            raise HTTPException(status_code=404, detail=\"Not found\")",
    "        return store[item_id]",
    "",
    "    @app.post(f\"/{slug}\", status_code=201, tags=[entity[\"name\"]])",
    "    def create_item(item: dict = Body(...)):",
    "        item_id = str(uuid.uuid4())",
    "        payload = model.model_validate(item).model_dump()",
    "        payload[\"id\"] = item_id",
    "        store[item_id] = payload",
    "        return payload",
    "",
    "    @app.delete(f\"/{slug}/{{item_id}}\", status_code=204, tags=[entity[\"name\"]])",
    "    def delete_item(item_id: str):",
    "        if store.pop(item_id, None) is None:",
    "            raise HTTPException(status_code=404, detail=\"Not found\")",
    "",
    "",
    "for entity in CONFIG[\"entities\"]:",
    "    register_entity(entity)",
    "",
    "",
    "@app.get(\"/health\")",
    "def health():",
    "    return {\"status\": \"ok\", \"app\": CONFIG[\"name\"]}",
    ""
  ].join("\n");

  const commands = [
    { label: "Install", command: "python -m pip install -r requirements.txt" },
    { label: "Develop", command: "python -m uvicorn app.main:app --reload" },
    { label: "Test", command: "python -m pytest" }
  ];

  return project(
    [
      file(
        "pyproject.toml",
        [
          "[project]",
          `name = "${slugify(spec.name)}"`,
          "version = \"0.1.0\"",
          "requires-python = \">=3.11\"",
          "",
          "[tool.pytest.ini_options]",
          "testpaths = [\"tests\"]",
          ""
        ].join("\n"),
        "toml"
      ),
      file(
        "requirements.txt",
        "fastapi>=0.115\nuvicorn[standard]>=0.34\npydantic>=2.10\npytest>=8.3\nhttpx2>=2.0\n",
        "text"
      ),
      jsonFile("app/config.json", config),
      file("app/__init__.py", "", "python"),
      file("app/main.py", mainPy, "python"),
      file(
        "tests/test_smoke.py",
        [
          "from fastapi.testclient import TestClient",
          "",
          "from app.main import app",
          "",
          "client = TestClient(app)",
          "",
          "",
          "def test_health():",
          "    response = client.get(\"/health\")",
          "    assert response.status_code == 200",
          "    assert response.json()[\"status\"] == \"ok\"",
          ""
        ].join("\n"),
        "python"
      ),
      readme(spec.name, "Python + FastAPI", commands.map((command) => command.command)),
      agentInstructions(spec.name, "Python + FastAPI", commands.map((command) => command.command))
    ],
    commands,
    ["Generic CRUD endpoints are generated from the entity schema in app/config.json."]
  );
}
