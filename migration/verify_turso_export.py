#!/usr/bin/env python3
"""Verify a Turso CLI export (including its WAL companion) and make a clean copy.

Usage:
  py -3 migration/verify_turso_export.py C:/V95-Migration/customerstudio-v95.db

The source is opened read-only. VACUUM INTO writes a separate verified database.
No source rows are modified.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote


def readonly_uri(path: Path) -> str:
    # SQLite URI paths use forward slashes; keep the Windows drive colon.
    normalized = path.resolve().as_posix()
    return path.resolve().as_uri() + "?mode=ro"


def quote_ident(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def open_readonly(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(readonly_uri(path), uri=True, timeout=30)
    connection.row_factory = sqlite3.Row
    return connection


def integrity(connection: sqlite3.Connection) -> list[str]:
    return [str(row[0]) for row in connection.execute("PRAGMA integrity_check")]


def inspect_database(path: Path) -> dict:
    connection = open_readonly(path)
    try:
        checks = integrity(connection)
        objects = connection.execute(
            "SELECT type, name, tbl_name, sql FROM sqlite_master "
            "WHERE name NOT LIKE 'sqlite_%' AND type IN ('table','view','index','trigger') "
            "ORDER BY type, name"
        ).fetchall()

        tables = []
        for obj in objects:
            if obj["type"] != "table":
                continue
            table = str(obj["name"])
            try:
                count = int(connection.execute(
                    "SELECT COUNT(*) FROM " + quote_ident(table)
                ).fetchone()[0])
                count_error = None
            except sqlite3.Error as error:
                count = None
                count_error = str(error)

            columns = [
                dict(row)
                for row in connection.execute(
                    "PRAGMA table_xinfo(" + quote_ident(table) + ")"
                ).fetchall()
            ]
            indexes = [
                dict(row)
                for row in connection.execute(
                    "PRAGMA index_list(" + quote_ident(table) + ")"
                ).fetchall()
            ]
            foreign_keys = [
                dict(row)
                for row in connection.execute(
                    "PRAGMA foreign_key_list(" + quote_ident(table) + ")"
                ).fetchall()
            ]
            tables.append({
                "table": table,
                "rows": count,
                "count_error": count_error,
                "columns": columns,
                "indexes": indexes,
                "foreign_keys": foreign_keys,
                "create_sql": obj["sql"],
            })

        return {
            "path": str(path.resolve()),
            "bytes": path.stat().st_size,
            "sqlite_version": connection.execute(
                "SELECT sqlite_version()"
            ).fetchone()[0],
            "journal_mode": connection.execute("PRAGMA journal_mode").fetchone()[0],
            "integrity_check": checks,
            "objects": [
                {"type": row["type"], "name": row["name"], "table": row["tbl_name"], "sql": row["sql"]}
                for row in objects
            ],
            "tables": tables,
        }
    finally:
        connection.close()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Turso CLI export .db file")
    parser.add_argument("--output", type=Path, help="clean single-file output (default: <source>-verified.db)")
    parser.add_argument("--report", type=Path, help="JSON schema/count report (default: <source>-manifest.json)")
    args = parser.parse_args()

    source = args.source.resolve()
    if not source.is_file():
        print(f"ERROR: File source tidak ditemukan: {source}", file=sys.stderr)
        return 2

    output = (args.output or source.with_name(source.stem + "-verified.db")).resolve()
    report_path = (args.report or source.with_name(source.stem + "-manifest.json")).resolve()
    wal_path = Path(str(source) + "-wal")
    shm_path = Path(str(source) + "-shm")

    report = {
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "source": str(source),
        "source_bytes": source.stat().st_size,
        "wal_file": str(wal_path),
        "wal_exists": wal_path.is_file(),
        "wal_bytes": wal_path.stat().st_size if wal_path.is_file() else 0,
        "shm_exists": shm_path.is_file(),
        "output": str(output),
        "status": "checking",
    }

    try:
        source_info = inspect_database(source)
        report["source_inspection"] = source_info
        if source_info["integrity_check"] != ["ok"]:
            report["status"] = "source_integrity_failed"
            raise RuntimeError(
                "SQLite integrity_check gagal: " +
                "; ".join(source_info["integrity_check"][:10])
            )
        if any(table["count_error"] for table in source_info["tables"]):
            report["status"] = "source_table_count_failed"
            raise RuntimeError("Ada tabel yang gagal dihitung; periksa manifest JSON.")

        if output == source:
            raise RuntimeError("File output tidak boleh sama dengan file sumber.")
        if output.exists():
            raise RuntimeError(
                f"File output sudah ada: {output}. Hapus/pindahkan file lama atau tentukan --output lain."
            )

        # The .db-wal sidecar, when present, stays next to the .db while SQLite
        # reads the source. VACUUM INTO folds the snapshot + WAL into one file.
        output.parent.mkdir(parents=True, exist_ok=True)
        source_connection = open_readonly(source)
        try:
            escaped_output = str(output).replace("'", "''")
            source_connection.execute("VACUUM INTO '" + escaped_output + "'")
        finally:
            source_connection.close()

        target_info = inspect_database(output)
        source_counts = {item["table"]: item["rows"] for item in source_info["tables"]}
        target_counts = {item["table"]: item["rows"] for item in target_info["tables"]}
        report["verified_output_inspection"] = target_info
        report["row_counts_match"] = source_counts == target_counts

        if target_info["integrity_check"] != ["ok"]:
            report["status"] = "output_integrity_failed"
            raise RuntimeError("File hasil VACUUM INTO gagal integrity_check.")
        if source_counts != target_counts:
            report["status"] = "row_counts_mismatch"
            raise RuntimeError("Jumlah baris file hasil tidak sama dengan sumber.")

        report["status"] = "verified"
        report["verified_output_bytes"] = output.stat().st_size
        print("STATUS: VERIFIED")
        print(f"Tabel: {len(source_info['tables'])}")
        print(f"Objek skema: {len(source_info['objects'])}")
        print(f"Source bytes: {source.stat().st_size:,}")
        print(f"WAL ditemukan: {'YA' if wal_path.is_file() else 'TIDAK'} ({report['wal_bytes']:,} bytes)")
        print(f"File bersih: {output}")
        print(f"Manifest: {report_path}")
    except Exception as error:
        if report.get("status") == "checking":
            report["status"] = "failed"
        report["error"] = str(error)
        print("STATUS: FAILED")
        print(str(error), file=sys.stderr)
    finally:
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(
            json.dumps(report, ensure_ascii=False, indent=2),
            encoding="utf-8"
        )

    return 0 if report["status"] == "verified" else 2


if __name__ == "__main__":
    raise SystemExit(main())
