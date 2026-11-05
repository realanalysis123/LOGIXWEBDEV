def jumlah_materi_paket(mode: str, jumlah_sesi: int) -> int:
    if mode == "reguler":
        try:
            return {1: 2, 2: 4, 3: 7}[jumlah_sesi]
        except KeyError as exc:
            raise ValueError(
                f"Jumlah sesi paket reguler tidak didukung: {jumlah_sesi}"
            ) from exc
    if mode == "paham" and 1 <= jumlah_sesi <= 7:
        return jumlah_sesi
    raise ValueError(f"Paket sesi tidak didukung: mode={mode}, jumlah_sesi={jumlah_sesi}")
