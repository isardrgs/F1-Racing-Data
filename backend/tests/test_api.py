"""Testes básicos do backend (sem rede: fastf1 é simulado)."""
import os
import sys
from unittest.mock import MagicMock, patch

import pandas as pd
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import main  # noqa: E402

client = TestClient(main.app)


def test_formatar_tempo():
    assert main.formatar_tempo(pd.Timedelta(seconds=83.456)) == "1:23.456"
    assert main.formatar_tempo(pd.Timedelta(seconds=59.9996)) == "1:00.000"  # não pode virar 0:60.000
    assert main.formatar_tempo(pd.NaT) is None
    assert main.formatar_tempo(None) is None


def test_resolver_cor():
    assert main.resolver_cor("3671C6", "Red Bull Racing") == "#3671C6"
    assert main.resolver_cor("##3671C6", "x") == "#3671C6"
    assert main.resolver_cor(float("nan"), "Scuderia Ferrari") == "#E80020"
    assert main.resolver_cor("", "Red Bull Racing") == "#3671C6"
    assert main.resolver_cor(None, "Equipe Desconhecida") == "#555555"


def _schedule():
    return pd.DataFrame({
        "EventName": ["Pre-Season Testing", "Australian Grand Prix"],
        "EventFormat": ["testing", "conventional"],
        "EventDate": [pd.Timestamp("2026-02-20"), pd.Timestamp("2026-03-08")],
        "Location": ["Sakhir", "Melbourne"],
        "Country": ["Bahrain", "Australia"],
    })


def test_calendario_ok_e_ignora_testes():
    with patch.object(main.fastf1, "get_event_schedule", return_value=_schedule()):
        r = client.get("/api/calendario/2026").json()
    assert r["sucesso"] is True
    assert r["calendario"] == [{"gp": "Australian Grand Prix", "circuito": "Melbourne, Australia", "data": "08/03/2026"}]


def test_calendario_erro():
    with patch.object(main.fastf1, "get_event_schedule", side_effect=RuntimeError("falhou")):
        r = client.get("/api/calendario/2026").json()
    assert r["sucesso"] is False and r["calendario"] == []


def test_corridas_erro_sinaliza_falha():
    with patch.object(main.fastf1, "get_event_schedule", side_effect=RuntimeError("falhou")):
        r = client.get("/api/corridas/2026").json()
    assert r["sucesso"] is False and r["corridas"] == []


def test_corridas_ok():
    with patch.object(main.fastf1, "get_event_schedule", return_value=_schedule()):
        r = client.get("/api/corridas/2026").json()
    assert r == {"sucesso": True, "corridas": ["Australian Grand Prix"]}


def test_sessoes_filtra():
    event = {"Session1": "Practice 1", "Session2": "Sprint Qualifying", "Session3": "Sprint",
             "Session4": "Qualifying", "Session5": "Race"}
    ev = MagicMock()
    ev.get.side_effect = lambda k: event.get(k)
    with patch.object(main.fastf1, "get_event", return_value=ev):
        r = client.get("/api/sessoes/2024/Miami Grand Prix").json()
    assert r["sessoes"] == ["Practice 1", "Sprint Qualifying", "Sprint", "Qualifying", "Race"]


def test_sessoes_ignora_nan():
    event = {"Session1": "Race", "Session2": float("nan"), "Session3": None}
    ev = MagicMock()
    ev.get.side_effect = lambda k: event.get(k)
    with patch.object(main.fastf1, "get_event", return_value=ev):
        r = client.get("/api/sessoes/2024/X").json()
    assert r["sessoes"] == ["Race"]


def test_resultado_qualificacao_ordenado():
    results = pd.DataFrame({
        "Abbreviation": ["HAM", "VER"], "TeamName": ["Ferrari", "Red Bull Racing"],
        "TeamColor": ["", "3671C6"], "Position": [2.0, 1.0],
        "Q1": [pd.Timedelta(seconds=90), pd.NaT], "Q2": [pd.NaT, pd.NaT],
        "Q3": [pd.Timedelta(seconds=80.5), pd.Timedelta(seconds=79.25)],
    })
    sess = MagicMock(results=results)
    with patch.object(main.fastf1, "get_session", return_value=sess):
        r = client.get("/api/resultado/2024/Monaco Grand Prix/Qualifying").json()
    assert r["sucesso"] is True
    assert [d["driver"] for d in r["resultados"]] == ["VER", "HAM"]
    assert r["resultados"][0]["time"] == "1:19.250"
    assert r["resultados"][1]["color"] == "#E80020"


def test_resultado_erro():
    with patch.object(main.fastf1, "get_session", side_effect=ValueError("sem dados")):
        r = client.get("/api/resultado/1900/X/Race").json()
    assert r["sucesso"] is False and "sem dados" in r["erro"]


def test_cors_sem_credentials_com_wildcard():
    r = client.get("/api/corridas/2026", headers={"Origin": "https://x.github.io"})
    assert r.headers.get("access-control-allow-origin") == "*"
    assert "access-control-allow-credentials" not in r.headers


def _race_session(laps_error=True):
    results = pd.DataFrame({
        "Abbreviation": ["LEC", "NOR"], "TeamName": ["Ferrari", "McLaren"], "TeamColor": ["", ""],
        "Position": [1.0, 2.0], "Time": [pd.Timedelta(seconds=5000.5), pd.Timedelta(seconds=7.25)],
    })
    sess = MagicMock(results=results)
    sess.event = {"RoundNumber": 8}
    type(sess).laps = property(lambda self: (_ for _ in ()).throw(RuntimeError("DataNotLoaded")))
    return sess


def test_resultado_corrida_sem_voltas_usa_jolpica_e_tempo_de_corrida():
    main._voltas_rapidas_jolpica.cache_clear()
    with patch.object(main.fastf1, "get_session", return_value=_race_session()), \
         patch.object(main, "_voltas_rapidas_jolpica", return_value={"LEC": "1:15.162"}):
        r = client.get("/api/resultado/2024/Monaco Grand Prix/Race").json()
    assert r["sucesso"] is True
    assert r["resultados"][0]["time"] == "1:15.162"      # melhor volta oficial
    assert r["resultados"][1]["time"] == "+0:07.250"     # sem melhor volta: mostra a diferença


def test_resultado_treino_sem_dados_retorna_erro_claro():
    sess = MagicMock(results=pd.DataFrame())
    type(sess).laps = property(lambda self: (_ for _ in ()).throw(RuntimeError("x")))
    with patch.object(main.fastf1, "get_session", return_value=sess):
        r = client.get("/api/resultado/2024/Monaco Grand Prix/Practice 1").json()
    assert r["sucesso"] is False and "F1_USERNAME" in r["erro"]


def test_resultado_treino_ranking_por_voltas():
    laps = pd.DataFrame({
        "Driver": ["VER", "VER", "HAM"], "Team": ["Red Bull Racing"] * 2 + ["Mercedes"],
        "LapTime": [pd.Timedelta(seconds=80), pd.Timedelta(seconds=79), pd.Timedelta(seconds=78)],
    })
    sess = MagicMock(results=pd.DataFrame(), laps=laps)
    with patch.object(main.fastf1, "get_session", return_value=sess):
        r = client.get("/api/resultado/2024/Monaco Grand Prix/Practice 1").json()
    assert [d["driver"] for d in r["resultados"]] == ["HAM", "VER"]
    assert r["resultados"][1]["time"] == "1:19.000"
