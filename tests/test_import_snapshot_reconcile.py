import sqlite3
import unittest

KEY_FIELDS = ("customer_code", "depo", "da_code", "hp", "minggu")
FIELDS = ("customer_code", "customer_label", "da_code", "hp", "minggu", "depo", "lk", "tipe_rute", "nuk")


def key_expr(alias):
    return " || char(31) || ".join(
        f"upper(trim(COALESCE({alias}.{field},'')))" for field in KEY_FIELDS
    )


class SnapshotReconcileTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            CREATE TABLE assignments (
                assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_code TEXT NOT NULL, customer_label TEXT NOT NULL,
                da_code TEXT NOT NULL, hp TEXT, minggu TEXT, depo TEXT,
                lk TEXT, tipe_rute TEXT, nuk TEXT
            );
            CREATE TABLE write_log(kind TEXT NOT NULL);
            CREATE TRIGGER log_insert AFTER INSERT ON assignments
              BEGIN INSERT INTO write_log VALUES ('insert'); END;
            CREATE TRIGGER log_update AFTER UPDATE ON assignments
              BEGIN INSERT INTO write_log VALUES ('update'); END;
            CREATE TRIGGER log_delete AFTER DELETE ON assignments
              BEGIN INSERT INTO write_log VALUES ('delete'); END;
        """)

    def add_assignment(self, row):
        self.db.execute(
            "INSERT INTO assignments (" + ",".join(FIELDS) + ") VALUES (" +
            ",".join("?" for _ in FIELDS) + ")", row
        )

    def reconcile(self, snapshot):
        self.db.execute("DELETE FROM write_log")
        self.db.execute("CREATE TEMP TABLE stage (" + ",".join(
            f'"{field}" TEXT' for field in FIELDS
        ) + ")")
        self.db.executemany(
            "INSERT INTO stage VALUES (" + ",".join("?" for _ in FIELDS) + ")",
            snapshot
        )
        old_key, new_key = key_expr("assignments"), key_expr("s")
        changed = " OR ".join(
            f'assignments."{field}" IS NOT s."{field}"' for field in FIELDS
        )
        self.db.execute(
            "UPDATE assignments SET " + ",".join(
                f'"{field}"=(SELECT s."{field}" FROM stage s WHERE {new_key}={old_key})'
                for field in FIELDS
            ) + f" WHERE EXISTS (SELECT 1 FROM stage s WHERE {new_key}={old_key} AND ({changed}))"
        )
        self.db.execute(
            "INSERT INTO assignments (" + ",".join(FIELDS) + ") SELECT " +
            ",".join(f's."{field}"' for field in FIELDS) +
            f" FROM stage s WHERE NOT EXISTS (SELECT 1 FROM assignments WHERE {old_key}={new_key})"
        )
        self.db.execute(
            f"DELETE FROM assignments WHERE NOT EXISTS (SELECT 1 FROM stage s WHERE {new_key}={old_key})"
        )
        self.db.execute("DROP TABLE stage")
        return self.db.execute("SELECT COUNT(*) FROM write_log").fetchone()[0]

    def test_same_customer_in_two_depots_is_preserved(self):
        rows = [
            ("22022842", "22022842-KIOS APRI 2", "22121B", "7", "2", "2612-CLC", "0", "1-DA", "0"),
            ("22022842", "22022842-KIOS APRI 2", "22131A", "7", "1-2-3-4", "2613-PWK", "0", "1-DA", "0-0-0-0"),
        ]
        self.assertEqual(self.reconcile(rows), 2)
        saved = self.db.execute("SELECT depo,da_code,nuk FROM assignments ORDER BY depo").fetchall()
        self.assertEqual(len(saved), 2)
        self.assertEqual({r[0] for r in saved}, {"2612-CLC", "2613-PWK"})
        self.assertEqual({r[2] for r in saved}, {"0", "0-0-0-0"})

    def test_nuk_change_updates_assignment_without_changing_id(self):
        original = ("22003521", "22003521-BU YATIMAN", "221211", "1", "1-3", "2612-CLC", "2500000", "1-DA", "1-1")
        self.add_assignment(original)
        assignment_id = self.db.execute("SELECT assignment_id FROM assignments").fetchone()[0]
        changed = original[:-1] + ("2-2",)
        self.assertEqual(self.reconcile([changed]), 1)
        self.assertEqual(
            self.db.execute("SELECT assignment_id,nuk FROM assignments").fetchone(),
            (assignment_id, "2-2")
        )

    def test_identical_snapshot_generates_zero_writes(self):
        row = ("22003521", "22003521-BU YATIMAN", "221211", "1", "1-3", "2612-CLC", "2500000", "1-DA", "1-1")
        self.add_assignment(row)
        self.assertEqual(self.reconcile([row]), 0)

    def test_duplicate_identity_within_one_depot_is_detected(self):
        self.add_assignment(("22000001", "NAME", "221211", "1", "1-3", "2612-CLC", "0", "1-DA", "1-1"))
        self.add_assignment(("22000001", "NAME", "221211", "1", "1-3", "2612-CLC", "0", "1-DA", "2-2"))
        count = self.db.execute(
            "SELECT COUNT(*) FROM (SELECT 1 FROM assignments GROUP BY " +
            ",".join(f"upper(trim(COALESCE({field},'')))" for field in KEY_FIELDS) +
            " HAVING COUNT(*)>1)"
        ).fetchone()[0]
        self.assertEqual(count, 1)

    def test_removed_and_new_rows_are_applied_as_delta(self):
        old = ("22000001", "OLD", "221211", "1", "1-3", "2612-CLC", "0", "1-DA", "1-1")
        new = ("22000002", "NEW", "221211", "1", "1-3", "2612-CLC", "0", "1-DA", "1-1")
        self.add_assignment(old)
        self.assertEqual(self.reconcile([new]), 2)
        self.assertEqual(self.db.execute("SELECT customer_code FROM assignments").fetchone()[0], "22000002")


if __name__ == "__main__":
    unittest.main(verbosity=2)


class TemporaryTestModeSafetyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from pathlib import Path
        root = Path(__file__).resolve().parents[1]
        cls.integration = (root / "v95-integration-mymaps-lazy-open-filters-fix-20261205.js").read_text(encoding="utf-8")
        cls.html = (root / "index.html").read_text(encoding="utf-8")
        start = cls.integration.index("async function v95StartDeveloperMode()")
        end = cls.integration.index("\n}\n", start) + 3
        cls.test_mode = cls.integration[start:end]
        startup = cls.integration.index("window.v95OpenSelectedOfflineMode=async function(){")
        startup_end = cls.integration.index("\n    };", startup) + 7
        cls.startup_mode = cls.integration[startup:startup_end]

    def test_test_mode_uses_existing_snapshot_as_memory_copy(self):
        self.assertIn("window.CDS_V95_TEST_MODE=true", self.test_mode)
        self.assertIn("let saved=await idbGet()", self.test_mode)
        self.assertIn("db=new SQL.Database(bytes)", self.test_mode)
        self.assertIn("bytes=null;saved=null", self.test_mode)
        self.assertNotIn("idbSet(", self.test_mode)
        self.assertNotIn("localStorage.setItem", self.test_mode)
        self.assertNotIn("sessionStorage.setItem", self.test_mode)

    def test_permanent_indexeddb_write_is_blocked_during_test_mode(self):
        self.assertIn(
            "async function idbSet(bytes,name){if(window.CDS_V95_TEST_MODE)throw new Error",
            self.html
        )

    def test_test_mode_blocks_browser_network_entry_points(self):
        for guard in (
            "window.fetch=function",
            "XMLHttpRequest.prototype.send=function",
            "window.WebSocket=new Proxy",
            "window.EventSource=new Proxy",
            "navigator.sendBeacon=function",
        ):
            with self.subTest(guard=guard):
                self.assertIn(guard, self.test_mode)

    def test_test_mode_blocks_all_browser_storage_write_apis(self):
        for guard in (
            "Storage.prototype[method]=function",
            "Penyimpanan browser dinonaktifkan selama Mode Uji Coba.",
            "IDBDatabase.prototype.transaction=function",
            "Penulisan IndexedDB dinonaktifkan selama Mode Uji Coba.",
            "mode==='readwrite'||mode==='versionchange'",
        ):
            with self.subTest(guard=guard):
                self.assertIn(guard, self.test_mode)

    def test_startup_button_is_reenabled_after_success_or_failure(self):
        self.assertIn("finally{", self.startup_mode)
        self.assertIn("button.disabled=false", self.startup_mode)
        self.assertIn("Mode Offline Normal gagal dibuka", self.startup_mode)
