import csv
import tempfile
import unittest
from pathlib import Path

from extract_era5_land import process_dataset, resolve_default_sources


class ExtractEra5LandTests(unittest.TestCase):
    def test_removes_exact_duplicates_and_keeps_conflicting_observations(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "input.csv"
            output = root / "output.csv"
            headers = ["valid_time", "latitude", "longitude", "t2m_c_max", "t2m_c_min"]
            rows = [
                ["2026-01-01 00:00:00", "-9", "-40.2", "31", "20"],
                ["2026-01-01 00:00:00", "-9", "-40.2", "31", "20"],
                ["2026-01-01 00:00:00", "-9", "-40.2", "32", "20"],
            ]
            with source.open("w", newline="", encoding="utf-8") as file:
                writer = csv.writer(file)
                writer.writerow(headers)
                writer.writerows(rows)

            summary = process_dataset(source, "Localidade de teste", output)
            with output.open(newline="", encoding="utf-8") as file:
                extracted = list(csv.DictReader(file))

            self.assertEqual(summary["input_rows"], 3)
            self.assertEqual(summary["records_removed"], 1)
            self.assertEqual(summary["unique_rows"], 2)
            self.assertEqual(len(summary["conflicts"]), 1)
            self.assertEqual(summary["conflicts"][0]["differing_headers"], ["t2m_c_max"])
            self.assertEqual(summary["missing_values"]["temperature_max_c"], 0)
            self.assertEqual([row["temperature_max_c"] for row in extracted], ["31", "32"])
            self.assertEqual(extracted[0]["temperature_min_c"], "20")

    def test_default_sources_do_not_select_removed_locality(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            removed_source = root / "era5_land_Petrolina_completo.csv"
            pacajus_source = root / "era5_land_Pacajus_diario.csv"
            removed_source.touch()
            pacajus_source.touch()

            source, missing = resolve_default_sources(root)

            self.assertEqual(source, pacajus_source)
            self.assertEqual(len(missing), 1)
            self.assertIn("Pacajus", missing[0])
            self.assertNotIn("Petrolina", " ".join(missing))

    def test_missing_fields_remain_empty_and_reported(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "input.csv"
            output = root / "output.csv"
            source.write_text(
                "valid_time,latitude,longitude,t2m_c_mean\n"
                "2026-01-01,-9,-40.2,\n",
                encoding="utf-8",
            )

            summary = process_dataset(source, "Pacajus", output)
            with output.open(newline="", encoding="utf-8") as file:
                extracted = next(csv.DictReader(file))

            self.assertEqual(extracted["temperature_mean_c"], "")
            self.assertEqual(summary["missing_values"]["temperature_mean_c"], 1)
            self.assertEqual(summary["mapping"]["temperature_max_c"]["status"], "indisponível: cabeçalho ausente ou ambíguo")


if __name__ == "__main__":
    unittest.main()