"""Nullable completion timestamps; historical unknowns remain unknown."""

import sqlalchemy as sa
from alembic import op

revision = "kitchen_0014"
down_revision = "kitchen_0013"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("kitchen_line_state") as batch:
        batch.add_column(sa.Column("ready_at", sa.DateTime(timezone=True)))
        batch.add_column(sa.Column("served_at", sa.DateTime(timezone=True)))


def downgrade():
    with op.batch_alter_table("kitchen_line_state") as batch:
        batch.drop_column("served_at")
        batch.drop_column("ready_at")
