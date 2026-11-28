"""Account-owned birth records for the existing character and life repositories."""

from datetime import UTC, datetime
import json
from pathlib import Path
from typing import Literal
import unicodedata
from uuid import UUID, uuid4

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .core_state import connect, owned_character
from .life import LifeRepository
from .life_engine import ACTIVITIES

TRAITS = {"curious": "好奇", "gentle": "温和", "reflective": "沉思", "playful": "俏皮", "steady": "沉稳", "bold": "大胆"}
INTERESTS = {"reading": "阅读", "music": "音乐", "plants": "植物", "cooking": "料理", "stars": "星空",
             "drawing": "绘画", "stories": "故事", "collecting": "收集"}
SPACES = {"shore": "海岸书屋", "greenhouse": "玻璃温室", "observatory": "星空观测台"}


class RoleSeed(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=32)
    appearance: Literal["pearl", "mist", "starlight"]
    traits: list[Literal["curious", "gentle", "reflective", "playful", "steady", "bold"]] = Field(min_length=1, max_length=3)
    interests: list[Literal["reading", "music", "plants", "cooking", "stars", "drawing", "stories", "collecting"]] = Field(min_length=1, max_length=5)
    space: Literal["shore", "greenhouse", "observatory"]

    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, value):
        if isinstance(value, str):
            value = unicodedata.normalize("NFC", value.strip())
            if any(unicodedata.category(char) in {"Cc", "Cf", "Cs"} for char in value):
                raise ValueError("Invalid character name")
        return value

    @field_validator("traits", "interests")
    @classmethod
    def distinct(cls, values):
        if len(set(values)) != len(values):
            raise ValueError("Selections must be distinct")
        return values


class CreateRole(RoleSeed):
    request_id: UUID


def profile(path: Path, user: str, role: str, life: LifeRepository) -> dict:
    with connect(path) as db:
        state = owned_character(db, user, role)
        identity = db.execute("""SELECT p.name,s.seed_json FROM core_role_profiles p
                                 LEFT JOIN core_role_seeds s ON s.character_id=p.character_id WHERE p.character_id=?""",
                              (role,)).fetchone()
        if not state or not identity:
            raise HTTPException(404, "没有可查看的角色资料")
    return {"character_id": role, "name": identity["name"], "created_at": state["created_at"],
            "current_activity": state["current_activity"], "updated_at": state["updated_at"],
            "seed": json.loads(identity["seed_json"]) if identity["seed_json"] else None,
            "growth": life.preference_growth(role)}


def list_roles(path: Path, user: str) -> list[dict]:
    with connect(path) as db:
        return [{"character_id": row["character_id"], "name": row["name"],
                 "seed": json.loads(row["seed_json"]) if row["seed_json"] else None}
                for row in db.execute("""SELECT c.id AS character_id,p.name,s.seed_json
                    FROM characters c JOIN core_role_profiles p ON c.id=p.character_id
                    LEFT JOIN core_role_seeds s ON c.id=s.character_id
                    WHERE c.owner_user_id=? AND c.ownership_status='owned' ORDER BY c.created_at,c.id""", (user,))]


def create_role(path: Path, user: str, request: CreateRole, life: LifeRepository) -> dict:
    data = RoleSeed.model_validate(request.model_dump(exclude={"request_id"}))
    record = data.model_dump_json()
    identifier = str(request.request_id)
    with connect(path, write=True) as db:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute("""SELECT character_id,seed_json FROM core_role_seeds
                                  WHERE owner_user_id=? AND request_id=?""", (user, identifier)).fetchone()
        if existing:
            if record != existing["seed_json"]:
                raise HTTPException(409, "这次创建请求已使用其他种子资料")
            role = existing["character_id"]
        else:
            role = "seed_" + uuid4().hex
            now = datetime.now(UTC).isoformat()
            db.execute("INSERT INTO characters VALUES(?,?,'owned',?)", (role, user, now))
            db.execute("INSERT INTO core_role_profiles VALUES(?,?,?)", (role, data.name, starting_persona(data)))
            db.execute("INSERT INTO core_role_seeds VALUES(?,?,?,?)", (role, user, identifier, record))
            life.initialize_state(db, role, now)
            db.executemany("INSERT INTO life_preferences(character_id,event_type,weight,updated_at) VALUES(?,?,?,?)",
                           ((role, kind, initial + 0.15, now) for kind, (_, _, initial) in ACTIVITIES.items()
                            if kind in data.interests))
    return profile(path, user, role, life)


def starting_persona(seed: RoleSeed) -> str:
    traits = "、".join(TRAITS[item] for item in seed.traits)
    interests = "、".join(INTERESTS[item] for item in seed.interests)
    return ("你是 Soulseed 的数字个体。用自己逐渐形成的语气回应，尊重用户边界，诚实区分已有记忆、已发生的经历和想象。\n"
            f"以下是出生时的资料。名字为 {json.dumps(seed.name, ensure_ascii=False)}，初始空间为{SPACES[seed.space]}。\n"
            f"最初倾向为{traits}，初始兴趣为{interests}。这是成长起点。以之后真实发生的经历、当前状态和已确认的记忆更新判断，"
            "允许兴趣和表达自然改变。不要虚构自己做过的事、感受或共同经历。")


def persona_for(path: Path, character: str) -> str:
    with connect(path) as db:
        row = db.execute("SELECT persona FROM core_role_profiles WHERE character_id=?", (character,)).fetchone()
    if not row:
        raise RuntimeError("Role is missing its provisioned persona")
    return row["persona"]
