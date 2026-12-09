"""Extract the requested ERA5-Land fields without aggregating observations."""

from __future__ import annotations

import argparse
import csv
import io
from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any


FIELD_SPECS = (
    ("temperature_max_c", "Temperatura máxima", "AB", ("t2m_c_max",), "°C"),
    ("temperature_min_c", "Temperatura mínima", "AC", ("t2m_c_min",), "°C"),
    ("temperature_mean_c", "Temperatura média", "AA", ("t2m_c_mean",), "°C"),
    ("dew_point_c", "Ponto de orvalho", "V", ("d2m_c",), "°C"),
    ("relative_humidity_max", "Umidade relativa máxima", "AF", ("rh_max",), "Não informada no cabeçalho"),
    ("relative_humidity_mean", "Umidade relativa média", "AD", ("rh_mean",), "Não informada no cabeçalho"),
    ("relative_humidity_min", "Umidade relativa mínima", "AE", ("rh_min",), "Não informada no cabeçalho"),
    ("solar_radiation_total", "Radiação global", "AG", ("ssrd_mjm2_dia",), "MJ/m²/dia"),
    ("precipitation", "Chuva/precipitação", "AH", ("tp_mm_dia",), "mm/dia"),
    ("wind_speed_mean", "Velocidade média do vento", "AI", ("wind_speed_mean",), "Não informada no cabeçalho"),
    ("atmospheric_pressure_mean", "Pressão atmosférica média", "K", ("sp_hpa_mean",), "hPa"),
    ("soil_moisture_layer_1", "Umidade do solo — camada 1", "F", ("swvl1",), "Não informada no cabeçalho"),
    ("soil_moisture_layer_2", "Umidade do solo — camada 2", "G", ("swvl2",), "Não informada no cabeçalho"),
    ("soil_moisture_layer_3", "Umidade do solo — camada 3", "H", ("swvl3",), "Não informada no cabeçalho"),
    ("soil_moisture_layer_4", "Umidade do solo — camada 4", "I", ("swvl4",), "Não informada no cabeçalho"),
)

OUTPUT_PREFIX = ("locality", "latitude", "longitude", "date", "time", "timestamp_original")
TIMESTAMP_HEADERS = ("valid_time", "timestamp", "datetime", "data_hora", "data")
LATITUDE_HEADERS = ("latitude", "lat")
LONGITUDE_HEADERS = ("longitude", "lon", "lng")


def normalize_header(value: str) -> str:
    return value.strip().lstrip("\ufeff").lower()


def column_letter(index: int) -> str:
    result = ""
    while index:
        index, remainder = divmod(index - 1, 26)
        result = chr(65 + remainder) + result
    return result


def parse_timestamp(value: str | None) -> datetime | None:
    if not value:
        return None
    candidate = value.strip()
    for date_format in (
        "%d/%m/%Y %H:%M:%S",
        "%d/%m/%Y %H:%M",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%d",
    ):
        try:
            return datetime.strptime(candidate, date_format)
        except ValueError:
            pass
    try:
        return datetime.fromisoformat(candidate.replace("Z", "+00:00"))
    except ValueError:
        return None


def canonical_coordinate(value: str | None) -> str | None:
    if value is None or not value.strip():
        return None
    try:
        return format(Decimal(value.strip()).normalize(), "f")
    except InvalidOperation:
        return value.strip()


def infer_sampling_interval(values: list[datetime]) -> str:
    ordered = sorted(set(values))
    intervals = Counter(
        int((right - left).total_seconds())
        for left, right in zip(ordered, ordered[1:])
        if right > left
    )
    if not intervals:
        return "indeterminada"
    seconds = intervals.most_common(1)[0][0]
    if seconds % 86400 == 0:
        amount, unit = seconds // 86400, "dia"
    elif seconds % 3600 == 0:
        amount, unit = seconds // 3600, "hora"
    elif seconds % 60 == 0:
        amount, unit = seconds // 60, "minuto"
    else:
        amount, unit = seconds, "segundo"
    return f"{amount} {unit}{'' if amount == 1 else 's'} (intervalo modal)"


def read_source(path: Path) -> tuple[list[str], list[list[str]], str]:
    text = path.read_text(encoding="utf-8-sig")
    sample = text[:8192]
    try:
        delimiter = csv.Sniffer().sniff(sample, delimiters=",;\t").delimiter
    except csv.Error:
        first_line = text.splitlines()[0] if text.splitlines() else ""
        delimiter = ";" if first_line.count(";") > first_line.count(",") else ","

    records = list(csv.reader(io.StringIO(text), delimiter=delimiter))
    if not records:
        raise ValueError(f"Arquivo vazio: {path}")
    headers = [header.strip().lstrip("\ufeff") for header in records[0]]
    width = len(headers)
    rows = [row + [""] * max(0, width - len(row)) for row in records[1:] if row]
    return headers, rows, delimiter


def find_header_index(headers: list[str], names: tuple[str, ...]) -> int | None:
    normalized = [normalize_header(header) for header in headers]
    for name in names:
        matches = [index for index, header in enumerate(normalized) if header == name]
        if len(matches) == 1:
            return matches[0]
        if len(matches) > 1:
            return None
    return None


def deduplicate_rows(
    headers: list[str], rows: list[list[str]]
) -> tuple[list[tuple[int, list[str]]], int, list[dict[str, Any]]]:
    seen: set[tuple[str, ...]] = set()
    unique_rows: list[tuple[int, list[str]]] = []
    duplicate_count = 0
    timestamp_index = find_header_index(headers, TIMESTAMP_HEADERS)
    latitude_index = find_header_index(headers, LATITUDE_HEADERS)
    longitude_index = find_header_index(headers, LONGITUDE_HEADERS)
    keyed_rows: dict[tuple[str, ...], list[tuple[int, list[str]]]] = defaultdict(list)

    for source_line, row in enumerate(rows, start=2):
        fingerprint = tuple(row)
        if fingerprint in seen:
            duplicate_count += 1
            continue
        seen.add(fingerprint)
        unique_rows.append((source_line, row))

        if timestamp_index is None:
            continue
        timestamp_raw = row[timestamp_index] if timestamp_index < len(row) else ""
        timestamp = parse_timestamp(timestamp_raw)
        if timestamp is None:
            continue
        key_parts = [timestamp.isoformat()]
        if latitude_index is not None and longitude_index is not None:
            latitude = canonical_coordinate(row[latitude_index] if latitude_index < len(row) else None)
            longitude = canonical_coordinate(row[longitude_index] if longitude_index < len(row) else None)
            if latitude is not None and longitude is not None:
                key_parts.extend((latitude, longitude))
        keyed_rows[tuple(key_parts)].append((source_line, row))

    conflicts = []
    for key, group in keyed_rows.items():
        if len(group) < 2:
            continue
        differing_headers = [
            headers[index]
            for index in range(len(headers))
            if len({row[index] if index < len(row) else "" for _, row in group}) > 1
        ]
        conflicts.append({
            "key": key,
            "source_lines": [line for line, _ in group],
            "differing_headers": differing_headers,
        })
    return unique_rows, duplicate_count, conflicts


def process_dataset(path: Path, locality: str, output_path: Path) -> dict[str, Any]:
    headers, rows, delimiter = read_source(path)
    normalized_headers = [normalize_header(header) for header in headers]
    unique_rows, duplicate_count, conflicts = deduplicate_rows(headers, rows)
    mapping: dict[str, dict[str, Any]] = {}

    for output_name, label, expected_letter, aliases, unit in FIELD_SPECS:
        matches = [
            index for index, header in enumerate(normalized_headers)
            if header in aliases
        ]
        source_index = matches[0] if len(matches) == 1 else None
        mapping[output_name] = {
            "label": label,
            "expected_letter": expected_letter,
            "source_letter": column_letter(source_index + 1) if source_index is not None else None,
            "source_header": headers[source_index] if source_index is not None else None,
            "unit": unit,
            "status": "ok" if source_index is not None else "indisponível: cabeçalho ausente ou ambíguo",
            "index": source_index,
        }

    timestamp_index = find_header_index(headers, TIMESTAMP_HEADERS)
    latitude_index = find_header_index(headers, LATITUDE_HEADERS)
    longitude_index = find_header_index(headers, LONGITUDE_HEADERS)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_headers = [*OUTPUT_PREFIX, *(spec[0] for spec in FIELD_SPECS)]
    missing_counts = Counter()
    date_values: list[datetime] = []
    output_rows = 0

    with output_path.open("w", newline="", encoding="utf-8") as output_file:
        writer = csv.DictWriter(output_file, fieldnames=output_headers)
        writer.writeheader()
        for _, row in unique_rows:
            raw_timestamp = row[timestamp_index].strip() if timestamp_index is not None and timestamp_index < len(row) else ""
            parsed_timestamp = parse_timestamp(raw_timestamp)
            if parsed_timestamp is not None:
                date_value = parsed_timestamp.date().isoformat()
                time_value = parsed_timestamp.time().isoformat()
                date_values.append(parsed_timestamp)
            else:
                date_value = raw_timestamp
                time_value = ""

            record: dict[str, Any] = {
                "locality": locality,
                "latitude": row[latitude_index].strip() if latitude_index is not None and latitude_index < len(row) else "",
                "longitude": row[longitude_index].strip() if longitude_index is not None and longitude_index < len(row) else "",
                "date": date_value,
                "time": time_value,
                "timestamp_original": raw_timestamp,
            }
            for output_name, *_ in FIELD_SPECS:
                source_index = mapping[output_name]["index"]
                value = row[source_index].strip() if source_index is not None and source_index < len(row) else ""
                record[output_name] = value
                if not value:
                    missing_counts[output_name] += 1
            writer.writerow(record)
            output_rows += 1

    for output_name, *_ in FIELD_SPECS:
        if output_name not in missing_counts:
            missing_counts[output_name] = 0
        mapping[output_name].pop("index")

    return {
        "source_file": path.name,
        "source_path": str(path),
        "delimiter": delimiter,
        "input_rows": len(rows),
        "identical_duplicates_identified": duplicate_count,
        "records_removed": duplicate_count,
        "unique_rows": len(unique_rows),
        "output_rows": output_rows,
        "date_min": min(date_values).isoformat(sep=" ") if date_values else None,
        "date_max": max(date_values).isoformat(sep=" ") if date_values else None,
        "sampling_interval": infer_sampling_interval(date_values),
        "timestamp_header": headers[timestamp_index] if timestamp_index is not None else None,
        "latitude_header": headers[latitude_index] if latitude_index is not None else None,
        "longitude_header": headers[longitude_index] if longitude_index is not None else None,
        "missing_values": dict(missing_counts),
        "mapping": mapping,
        "conflicts": conflicts,
        "output_file": str(output_path),
    }


def render_report(summaries: list[dict[str, Any]], report_path: Path, missing_sources: list[str]) -> None:
    lines = [
        "# Relatório de extração ERA5-Land",
        "",
        "Rotina: `data_processing/extract_era5_land.py`. Nenhum cálculo de período ou agregação foi executado.",
        "Os valores foram mantidos como texto de origem; campos vazios continuam vazios, sem substituição por zero.",
        "",
        "## Fontes e deduplicação",
        "",
        "| Localidade | Arquivo | Linhas de dados | Duplicatas idênticas | Removidas | Únicas | Intervalo temporal | Resolução |",
        "|---|---|---:|---:|---:|---:|---|---|",
    ]
    for summary in summaries:
        interval = f"{summary['date_min'] or 'não identificado'} a {summary['date_max'] or 'não identificado'}"
        locality = Path(summary["output_file"]).stem.replace("era5_land_", "").replace("_extraido", "")
        lines.append(
            f"| {locality} | `{summary['source_file']}` | {summary['input_rows']} | "
            f"{summary['identical_duplicates_identified']} | {summary['records_removed']} | "
            f"{summary['unique_rows']} | {interval} | {summary['sampling_interval']} |"
        )
    if missing_sources:
        lines.extend(("", "Fontes esperadas não encontradas: " + ", ".join(missing_sources) + "."))

    lines.extend((
        "",
        "A rotina remove somente linhas de dados completamente idênticas. Linhas distintas com a mesma data/hora e coordenadas são mantidas e listadas como conflitos para conferência.",
        "A rotina extrai as 15 variáveis especificadas no pedido.",
        "",
        "## Mapeamento e ausências",
    ))
    for summary in summaries:
        locality = Path(summary["output_file"]).stem.replace("era5_land_", "").replace("_extraido", "")
        lines.extend(("", f"### {locality} — `{summary['source_file']}`", "", f"Separador: `{summary['delimiter']}`. Cabeçalho temporal: `{summary['timestamp_header'] or 'não encontrado'}`."))
        lines.extend(("", "| Variável | Letra solicitada | Letra real | Cabeçalho usado | Unidade identificada | Valores ausentes após deduplicação | Situação |", "|---|---|---|---|---|---:|---|"))
        for output_name, label, *_ in FIELD_SPECS:
            item = summary["mapping"][output_name]
            real_header = item["source_header"] or "—"
            real_letter = item["source_letter"] or "—"
            status = item["status"]
            if item["source_letter"] and item["source_letter"] != item["expected_letter"]:
                status = f"{status}; posição divergente"
            lines.append(
                f"| {label} | {item['expected_letter']} | {real_letter} | `{real_header}` | {item['unit']} | "
                f"{summary['missing_values'][output_name]} | {status} |"
            )
        if summary["conflicts"]:
            lines.extend(("", "Conflitos mantidos (linha física do arquivo e campos divergentes):"))
            for conflict in summary["conflicts"]:
                lines.append(
                    f"- Chave `{conflict['key']}`; linhas {conflict['source_lines']}; "
                    f"campos: {', '.join(conflict['differing_headers']) or 'não identificado'}."
                )
        else:
            lines.extend(("", "Conflitos por data/hora e coordenadas: nenhum identificado."))
        lines.append(f"Arquivo extraído: `{summary['output_file']}`.")

    lines.extend((
        "",
        "## Observações de validação",
        "",
        "- O mapeamento de saída foi feito pelo nome do cabeçalho, não pela posição presumida.",
        "- Qualquer diferença entre a letra solicitada e a posição real está marcada acima; o cabeçalho semântico correspondente foi usado para evitar associar uma variável incorreta.",
        "- Unidades que não constam explicitamente nos cabeçalhos foram reportadas como não informadas; nenhuma conversão ou preenchimento foi aplicado.",
        "- As localidades foram gravadas em arquivos independentes; nenhuma linha entre fontes foi combinada.",
        "- Nenhuma reamostragem ou agregação foi feita. A resolução indicada é o intervalo modal entre timestamps únicos; valores diários repetidos em linhas horárias não foram somados.",
        "- A coluna `timestamp_original` preserva o texto temporal da fonte; `date` e `time` são campos separados para uso posterior.",
    ))
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def resolve_default_sources(input_dir: Path) -> tuple[Path | None, list[str]]:
    pacajus_complete = input_dir / "era5_land_Pacajus_completo.csv"
    pacajus_daily = input_dir / "era5_land_Pacajus_diario.csv"
    missing = []
    if pacajus_complete.is_file():
        pacajus = pacajus_complete
    elif pacajus_daily.is_file():
        pacajus = pacajus_daily
        missing.append(f"{pacajus_complete.name} (usado `{pacajus_daily.name}` disponível)")
    else:
        pacajus = None
        missing.append(pacajus_complete.name)
    return pacajus, missing


def main() -> None:
    project_dir = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, default=project_dir)
    parser.add_argument("--output-dir", type=Path, default=project_dir)
    args = parser.parse_args()

    pacajus, missing_sources = resolve_default_sources(args.input_dir)
    summaries = []
    if pacajus is not None:
        output_path = args.output_dir / "era5_land_pacajus_extraido.csv"
        summaries.append(process_dataset(pacajus, "Pacajus", output_path))

    report_path = args.output_dir / "relatorio_processamento.md"
    render_report(summaries, report_path, missing_sources)
    print(f"Relatório: {report_path}")
    for summary in summaries:
        print(
            f"{summary['source_file']}: {summary['input_rows']} linhas, "
            f"{summary['records_removed']} removidas, {summary['unique_rows']} únicas -> {summary['output_file']}"
        )


if __name__ == "__main__":
    main()