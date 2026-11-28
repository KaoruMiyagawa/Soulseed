"""A Core delivery adapter around the existing contact and read-state stores."""

from datetime import UTC, datetime, timedelta
import logging
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from .contact import ContactService, contact_allowed
from .life import LifeRepository, _iso
from .ownership import character_scope

logger = logging.getLogger(__name__)

NOTICE_ROWS = """SELECT m.id,m.conversation_id,m.delivered_at,m.read_at,m.status,m.content,n.expires_at,
                        c.id AS character_id,p.name,s.notifications,cp.allowed,cp.quiet_start_minute,
                        cp.quiet_end_minute,cp.busy_until,cp.pause_until,ls.timezone_id
                 FROM core_contact_notices n JOIN proactive_messages m ON m.id=n.message_id
                 JOIN contact_intents i ON i.id=m.intent_id AND i.ownership_verified=1
                 JOIN characters c ON c.id=i.character_id
                 JOIN conversations v ON v.id=m.conversation_id AND v.character_id=c.id
                 JOIN core_role_profiles p ON p.character_id=c.id
                 JOIN core_contact_preferences s ON s.character_id=c.id
                 JOIN contact_preferences cp ON cp.character_id=c.id
                 JOIN life_states ls ON ls.character_id=c.id
                 WHERE c.owner_user_id=? AND c.ownership_status='owned' AND m.status IN ('delivered','read')"""


class ContactPreferences(BaseModel):
    model_config = ConfigDict(extra="forbid")

    allowed: bool
    notifications: bool
    quiet_start_minute: int = Field(ge=0, le=1439)
    quiet_end_minute: int = Field(ge=0, le=1439)
    interval_hours: Literal[24, 48, 72]


class CoreContacts:
    def __init__(self, life: LifeRepository, *, enabled: bool):
        self.life = life
        self.database = life.database
        self.enabled = enabled
        self.contact = ContactService(life, enabled=enabled, conversation_only=True)

    def preferences(self, character: str) -> dict:
        prefs = self.contact.preferences(character)
        with self.database.connection() as db:
            saved = db.execute("SELECT notifications,interval_hours FROM core_contact_preferences WHERE character_id=?",
                               (character,)).fetchone()
        return {"allowed": bool(saved and prefs["allowed"]), "notifications": bool(saved and saved["notifications"]),
                "quiet_start_minute": prefs["quiet_start_minute"], "quiet_end_minute": prefs["quiet_end_minute"],
                "interval_hours": saved["interval_hours"] if saved else 24,
                "timezone": self.life.timezone(character).key, "service_enabled": self.enabled}

    def set_preferences(self, character: str, prefs: ContactPreferences) -> dict:
        with self.database.atomic() as db:
            self.contact.set_preferences(character, allowed=prefs.allowed, quiet_start_minute=prefs.quiet_start_minute,
                                         quiet_end_minute=prefs.quiet_end_minute)
            db.execute("""INSERT INTO core_contact_preferences VALUES(?,?,?) ON CONFLICT(character_id) DO UPDATE
                          SET notifications=excluded.notifications, interval_hours=excluded.interval_hours""",
                       (character, prefs.notifications, prefs.interval_hours))
        return self.preferences(character)

    async def tick(self, *, now: datetime | None = None) -> None:
        if not self.enabled:
            return
        now = now or datetime.now(UTC)
        with self.database.connection() as db:
            characters = db.execute("""SELECT s.character_id FROM core_contact_preferences s
                       JOIN characters c ON c.id=s.character_id AND c.ownership_status='owned'
                       JOIN core_accounts a ON a.user_id=c.owner_user_id
                       JOIN contact_preferences p ON p.character_id=s.character_id AND p.allowed=1""").fetchall()
        for row in characters:
            character = row[0]
            try:
                with character_scope(character):
                    await self._tick_role(character, now)
            except Exception:
                logger.exception("Core contact cycle could not complete for a role")

    @staticmethod
    def _due(db, character: str, now: datetime) -> bool:
        row = db.execute("""SELECT s.interval_hours,MAX(m.delivered_at) AS last_delivery
                             FROM core_contact_preferences s JOIN characters c ON c.id=s.character_id
                             JOIN core_accounts a ON a.user_id=c.owner_user_id
                             JOIN contact_preferences p ON p.character_id=c.id AND p.allowed=1
                             LEFT JOIN contact_intents i ON i.character_id=c.id AND i.ownership_verified=1
                             LEFT JOIN proactive_messages m ON m.intent_id=i.id
                             WHERE c.id=? AND c.ownership_status='owned' GROUP BY s.character_id""", (character,)).fetchone()
        return bool(row and (not row["last_delivery"] or row["last_delivery"] <= _iso(now - timedelta(hours=row["interval_hours"]))))

    async def _tick_role(self, character: str, now: datetime) -> None:
        with self.database.connection() as db:
            if not self._due(db, character, now):
                return
        await self.contact.tick(character, now=now)
        with self.database.atomic() as db:
            if not self._due(db, character, now) or not self.contact._allowed_now(character, now):
                return
            ready = db.execute("""SELECT p.id,v.id AS conversation_id FROM proactive_messages p
                     JOIN contact_intents i ON i.id=p.intent_id AND i.ownership_verified=1
                     JOIN messages src ON src.id=i.source_id AND src.role='user'
                     JOIN conversations v ON v.id=src.conversation_id AND v.character_id=i.character_id
                     WHERE i.character_id=? AND i.source IN ('smalltalk','conversation_followup')
                       AND i.status='ready' AND p.status='ready' AND i.expires_at>?
                     ORDER BY p.created_at,p.id LIMIT 1""", (character, _iso(now))).fetchone()
            if not ready:
                return
            self.contact.deliver(ready["id"], ready["conversation_id"], character_id=character, now=now)
            db.execute("UPDATE conversations SET updated_at=? WHERE id=?", (_iso(now), ready["conversation_id"]))
            db.execute("INSERT INTO core_contact_notices VALUES(?,?)", (ready["id"], _iso(now + timedelta(hours=24))))

    @staticmethod
    def _authorize_device(db, account: dict, now: datetime) -> None:
        if not db.execute("SELECT 1 FROM core_devices WHERE id=? AND user_id=? AND expires_at>?",
                          (account["device_id"], account["user_id"], _iso(now))).fetchone():
            raise HTTPException(401, "设备会话已过期或撤销")

    def _can_notify(self, row, now: datetime) -> bool:
        return bool(self.enabled and row["notifications"] and row["status"] == "delivered"
                    and row["expires_at"] > _iso(now) and contact_allowed(row, ZoneInfo(row["timezone_id"]), now))

    @staticmethod
    def _public(row) -> dict:
        return {key: row[key] for key in ("id", "character_id", "name", "conversation_id", "delivered_at", "read_at", "content")}

    def inbox(self, account: dict) -> dict:
        now = datetime.now(UTC)
        user, device = account["user_id"], account["device_id"]
        with self.database.connection() as db:
            db.execute("BEGIN")
            self._authorize_device(db, account, now)
            rows = db.execute(NOTICE_ROWS + " ORDER BY m.status='delivered' DESC,m.delivered_at DESC,m.id LIMIT 50", (user,)).fetchall()
            count = db.execute("SELECT COUNT(*) FROM (" + NOTICE_ROWS + " AND m.status='delivered')", (user,)).fetchone()[0]
            claimed = {row[0]: row[1] for row in db.execute("SELECT message_id,id FROM core_contact_attempts WHERE device_id=?", (device,))}
        return {"unread": count, "items": [{**self._public(row), "notify": self._can_notify(row, now), "native_id": claimed.get(row["id"])} for row in rows]}

    def _notice(self, db, account: dict, message: str, now: datetime):
        self._authorize_device(db, account, now)
        row = db.execute(NOTICE_ROWS + " AND m.id=?", (account["user_id"], message)).fetchone()
        if not row:
            raise HTTPException(404, "没有可查看的陪伴消息")
        return row

    def open(self, account: dict, message: str) -> dict:
        with self.database.connection() as db:
            return self._public(self._notice(db, account, message, datetime.now(UTC)))

    def claim(self, account: dict, message: str) -> dict:
        now = datetime.now(UTC)
        with self.database.atomic() as db:
            row = self._notice(db, account, message, now)
            if not self._can_notify(row, now):
                return {"native_id": None}
            claimed = db.execute("INSERT INTO core_contact_attempts(device_id,message_id,claimed_at) VALUES(?,?,?) "
                                 "ON CONFLICT(device_id,message_id) DO NOTHING RETURNING id",
                                 (account["device_id"], message, _iso(now))).fetchone()
            return {"native_id": claimed[0] if claimed else None}

    def read(self, account: dict, message: str) -> dict:
        now = datetime.now(UTC)
        with self.database.atomic() as db:
            row = self._notice(db, account, message, now)
            result = self.contact.mark_read(message, character_id=row["character_id"], now=now)
            return {"read_at": result["read_at"]}
