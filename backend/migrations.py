from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine


def migrate_schema(engine: Engine) -> None:
    additions = {
        "lost_reports": {
            "material": "VARCHAR(120) NOT NULL DEFAULT ''",
            "claim_only": "BOOLEAN NOT NULL DEFAULT FALSE",
        },
        "found_items": {
            "material": "VARCHAR(120) NOT NULL DEFAULT ''",
        },
    }
    quote = engine.dialect.identifier_preparer.quote
    for table, columns_to_add in additions.items():
        inspector = inspect(engine)
        if table not in inspector.get_table_names():
            continue
        existing_columns = {column["name"] for column in inspector.get_columns(table)}
        for column, definition in columns_to_add.items():
            if column in existing_columns:
                continue
            with engine.begin() as connection:
                connection.execute(
                    text(
                        f"ALTER TABLE {quote(table)} "
                        f"ADD COLUMN {quote(column)} {definition}"
                    )
                )
