import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


SCRIPT = Path(__file__).with_name("verify_turso_export.py")


class TursoExportVerifierTests(unittest.TestCase):
    def run_verifier(self, source: Path):
        return subprocess.run(
            [sys.executable, str(SCRIPT), str(source)],
            capture_output=True,
            text=True,
            check=False,
        )

    def test_single_file_export_is_verified_and_row_counts_match(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "turso.db"
            connection = sqlite3.connect(source)
            try:
                connection.executescript(
                    "CREATE TABLE customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL);"
                    "INSERT INTO customers VALUES (1, 'A'), (2, 'B');"
                )
                connection.commit()
            finally:
                connection.close()

            result = self.run_verifier(source)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            manifest = json.loads((Path(temp) / "turso-manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(manifest["status"], "verified")
            self.assertTrue(manifest["row_counts_match"])
            self.assertEqual(manifest["source_inspection"]["tables"][0]["rows"], 2)
            self.assertEqual(manifest["verified_output_inspection"]["integrity_check"], ["ok"])

    def test_wal_companion_rows_are_included_in_verified_copy(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "turso-wal.db"
            writer = sqlite3.connect(source)
            try:
                writer.execute("PRAGMA journal_mode=WAL")
                writer.execute("CREATE TABLE customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL)")
                writer.commit()
                writer.execute("INSERT INTO customers VALUES (1, 'before export'), (2, 'still in WAL')")
                writer.commit()

                wal = Path(str(source) + "-wal")
                self.assertTrue(wal.exists(), "test fixture must keep a WAL companion")

                result = self.run_verifier(source)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                manifest = json.loads(
                    (Path(temp) / "turso-wal-manifest.json").read_text(encoding="utf-8")
                )
                self.assertEqual(manifest["status"], "verified")
                self.assertTrue(manifest["wal_exists"])
                self.assertGreater(manifest["wal_bytes"], 0)
                self.assertEqual(
                    manifest["verified_output_inspection"]["tables"][0]["rows"], 2
                )
            finally:
                writer.close()

    def test_corrupt_source_fails_without_creating_verified_copy(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "broken.db"
            source.write_bytes(b"this is not a SQLite database")
            result = self.run_verifier(source)
            self.assertEqual(result.returncode, 2)
            manifest = json.loads((Path(temp) / "broken-manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(manifest["status"], "failed")
            self.assertFalse((Path(temp) / "broken-verified.db").exists())


if __name__ == "__main__":
    unittest.main()
