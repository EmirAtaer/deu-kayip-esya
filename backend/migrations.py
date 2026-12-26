from sqlalchemy import MetaData, inspect, text
from sqlalchemy.engine import Engine


def migrate_schema(engine: Engine, metadata: MetaData | None = None) -> None:
    tables = set(inspect(engine).get_table_names())
    if "yoneticiler" in tables:
        if metadata is None:
            raise RuntimeError("Eski yönetici şemasını yenilemek için model metadatası gereklidir.")

        managed_tables = set(metadata.tables) | {"yoneticiler"}
        unexpected_tables = tables - managed_tables
        if unexpected_tables:
            names = ", ".join(sorted(unexpected_tables))
            raise RuntimeError(f"Şema yenilenmedi; tanınmayan tablolar bulundu: {names}.")

        quote = engine.dialect.identifier_preparer.quote
        with engine.connect() as connection:
            populated_tables = [
                table
                for table in tables
                if connection.scalar(text(f"SELECT COUNT(*) FROM {quote(table)}"))
            ]
        if populated_tables:
            names = ", ".join(sorted(populated_tables))
            raise RuntimeError(
                f"Şema yenilenmedi; veri içeren tablolar var: {names}. "
                "Veri kaybını önlemek için bu kayıtları önce taşıyın."
            )

        with engine.connect() as connection:
            if engine.dialect.name == "mysql":
                connection.exec_driver_sql("SET FOREIGN_KEY_CHECKS=0")
            elif engine.dialect.name == "sqlite":
                connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
            try:
                drop_order = [
                    table.name
                    for table in reversed(metadata.sorted_tables)
                    if table.name in tables
                ]
                if "yoneticiler" in tables:
                    drop_order.append("yoneticiler")
                for table in drop_order:
                    connection.exec_driver_sql(f"DROP TABLE {quote(table)}")
                connection.commit()
            finally:
                connection.commit()
                if engine.dialect.name == "mysql":
                    connection.exec_driver_sql("SET FOREIGN_KEY_CHECKS=1")
                    connection.commit()
                elif engine.dialect.name == "sqlite":
                    connection.exec_driver_sql("PRAGMA foreign_keys=ON")

        metadata.create_all(engine)
        return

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
