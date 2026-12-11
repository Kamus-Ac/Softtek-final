"""Alerta de mesa sin atender a los 15 minutos: los restaurantes que seguían con
un valor de fábrica (60 s o 90 s) pasan a 900 s. Quien eligió otro umbral se respeta."""

from alembic import op

revision = "vision_0023"
down_revision = "vision_0022"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("UPDATE restaurants SET threshold_seconds = 900 WHERE threshold_seconds IN (60, 90)")


def downgrade():
    op.execute("UPDATE restaurants SET threshold_seconds = 60 WHERE threshold_seconds = 900")
