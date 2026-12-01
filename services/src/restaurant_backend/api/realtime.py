from fastapi import WebSocket

from restaurant_backend.core.security import timestamp, utcnow
from restaurant_backend.services.auth import authenticate


class Hub:
    def __init__(self, database):
        self.database = database
        self.connections: dict[WebSocket, tuple[str, str]] = {}

    async def broadcast(self, rid, entity):
        for socket, (token, tenant) in list(self.connections.items()):
            try:
                with self.database.sessions() as db:
                    user = authenticate(db, "Bearer " + token)
                    allowed = (
                        user
                        and user.role != "customer"
                        and (user.role == "platform_admin" or user.restaurant_id == tenant)
                    )
                if not allowed:
                    await socket.close(1008, "Sesión expirada")
                    self.connections.pop(socket, None)
                elif tenant == rid:
                    await socket.send_json(
                        {"type": "changed", "restaurantId": rid, "entity": entity, "at": timestamp(utcnow())}
                    )
            except Exception:
                self.connections.pop(socket, None)

    async def close(self):
        for socket in list(self.connections):
            try:
                await socket.close(1001)
            except Exception:
                pass
        self.connections.clear()
