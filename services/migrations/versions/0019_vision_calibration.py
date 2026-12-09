"""Foto de referencia y encendido del análisis de mesas, elegidos desde Gestión."""

import sqlalchemy as sa
from alembic import op

revision = "vision_0019"
down_revision = "integration_0018"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("vision_sources") as batch:
        batch.add_column(sa.Column("reference_jpeg", sa.LargeBinary(), nullable=True))
        batch.add_column(sa.Column("reference_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(
            sa.Column("analysis_active", sa.Boolean(), nullable=False, server_default=sa.text("false"))
        )


def downgrade():
    with op.batch_alter_table("vision_sources") as batch:
        batch.drop_column("analysis_active")
        batch.drop_column("reference_at")
        batch.drop_column("reference_jpeg")
