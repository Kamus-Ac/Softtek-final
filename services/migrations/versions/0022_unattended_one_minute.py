"""Alerta de mesa sin atender al minuto: los restaurantes que seguían con el
valor de fábrica (90 s) pasan a 60 s. Quien ya eligió otro umbral se respeta."""

from alembic import op

revision = "vision_0022"
down_revision = "publica_0021"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("UPDATE restaurants SET threshold_seconds = 60 WHERE threshold_seconds = 90")


def downgrade():
    op.execute("UPDATE restaurants SET threshold_seconds = 90 WHERE threshold_seconds = 60")
