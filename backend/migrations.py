from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine


def migrate_schema(engine: Engine) -> None:
    for table in ("lost_reports", "found_items"):
        inspector = inspect(engine)
        if table not in inspector.get_table_names():
            continue
        columns = {column["name"] for column in inspector.get_columns(table)}
        if "material" in columns:
            continue
        quote = engine.dialect.identifier_preparer.quote
        with engine.begin() as connection:
            connection.execute(
                text(
                    f"ALTER TABLE {quote(table)} "
                    f"ADD COLUMN {quote('material')} VARCHAR(120) NOT NULL DEFAULT ''"
                )
            )
