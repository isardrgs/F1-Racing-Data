from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import fastf1
import pandas as pd
import os
import tempfile
import traceback

app = FastAPI()

# allow_credentials=True é inválido junto com "*" (o navegador rejeita); a API não usa cookies.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

temp_dir = tempfile.gettempdir()
cache_path = os.path.join(temp_dir, 'f1_cache')
if not os.path.exists(cache_path):
    os.makedirs(cache_path)
fastf1.Cache.enable_cache(cache_path)

# Chaves mais específicas primeiro (a primeira que casar vence).
cores_manuais = {
    "red bull": "#3671C6", "racing bulls": "#6692FF", "ferrari": "#E80020",
    "mclaren": "#FF8000", "mercedes": "#27F4D2", "aston martin": "#229971",
    "haas": "#B6BABD", "williams": "#64C4FF", "sauber": "#52E252",
    "alpine": "#0093CC", "alphatauri": "#2B4562", "alfa romeo": "#900000",
    "racing point": "#F596C8", "renault": "#FFF500", "cadillac": "#AAAAAD",
    "audi": "#F50537",
}


def formatar_tempo(td):
    """Converte um Timedelta em 'M:SS.mmm'. Retorna None se for inválido/NaT."""
    if td is None or pd.isnull(td):
        return None
    total = round(td.total_seconds(), 3)
    minutos = int(total // 60)
    segundos = total - minutos * 60
    return f"{minutos}:{segundos:06.3f}"


def resolver_cor(team_color, team_name):
    """Cor da equipe (#RRGGBB): a da API ou, se faltar, a do dicionário manual."""
    if team_color is not None and pd.notnull(team_color):
        limpa = str(team_color).strip().lstrip("#")
        if limpa and limpa.lower() not in ("nan", "none"):
            return f"#{limpa}"
    nome = str(team_name).lower()
    for chave, valor in cores_manuais.items():
        if chave in nome:
            return valor
    return "#555555"


def _filtrar_corridas(schedule):
    return schedule[schedule['EventFormat'] != 'testing']


@app.get("/api/calendario/{ano}")
def obter_calendario(ano: int):
    try:
        schedule = _filtrar_corridas(fastf1.get_event_schedule(ano))
        calendario = []
        for _, ev in schedule.iterrows():
            data = ev.get('EventDate')
            data_str = data.strftime('%d/%m/%Y') if pd.notnull(data) else "A definir"
            partes = [str(x) for x in (ev.get('Location'), ev.get('Country')) if pd.notnull(x) and str(x)]
            calendario.append({
                "gp": str(ev.get('EventName')),
                "circuito": ", ".join(partes) or "A definir",
                "data": data_str,
            })
        return {"sucesso": True, "calendario": calendario}
    except Exception as e:
        traceback.print_exc()
        return {"sucesso": False, "erro": str(e), "calendario": []}


@app.get("/api/corridas/{ano}")
def listar_corridas(ano: int):
    try:
        schedule = _filtrar_corridas(fastf1.get_event_schedule(ano))
        return {"sucesso": True, "corridas": schedule['EventName'].tolist()}
    except Exception as e:
        traceback.print_exc()
        return {"sucesso": False, "erro": str(e), "corridas": []}


@app.get("/api/sessoes/{ano}/{gp}")
def listar_sessoes(ano: int, gp: str):
    try:
        event = fastf1.get_event(ano, gp)
        sessoes = []
        for i in range(1, 6):
            valor = event.get(f'Session{i}')
            if valor is None or pd.isnull(valor):
                continue
            nome = str(valor)
            # FILTRO: Aceita apenas Classificações, Sprints e Corridas
            if nome not in ['nan', 'None', ''] and any(x in nome for x in ['Qualifying', 'Race', 'Sprint']):
                sessoes.append(nome)
        return {"sucesso": True, "sessoes": sessoes}
    except Exception as e:
        return {"sucesso": False, "erro": str(e)}


def _melhor_volta(session_data, driver_id):
    try:
        laps = session_data.laps
        drv_laps = laps.pick_drivers(driver_id) if hasattr(laps, "pick_drivers") else laps.pick_driver(driver_id)
        if not drv_laps.empty:
            return formatar_tempo(drv_laps.pick_fastest().get('LapTime'))
    except Exception:
        pass
    return None


@app.get("/api/resultado/{ano}/{gp}/{sessao}")
def obter_resultado(ano: int, gp: str, sessao: str):
    try:
        session_data = fastf1.get_session(ano, gp, sessao)
        session_data.load(laps=True, telemetry=False, weather=False, messages=False)

        dados_tabela = []
        for posicao_real, (_, row) in enumerate(session_data.results.iterrows(), start=1):
            team_name = str(row.get('TeamName', 'Unknown'))
            driver_id = str(row.get('Abbreviation', 'UNK'))

            tempo = None
            # Classificação: melhor tempo da fase mais avançada alcançada (Q3 > Q2 > Q1)
            for q in ['Q3', 'Q2', 'Q1']:
                tempo = formatar_tempo(row.get(q))
                if tempo:
                    break
            # Corrida/Sprint: melhor volta do piloto
            if not tempo:
                tempo = _melhor_volta(session_data, driver_id)
            if not tempo:
                tempo = "N/A"

            try:
                pos = row.get('Position')
                posicao = int(float(pos)) if pd.notnull(pos) else posicao_real
            except (TypeError, ValueError):
                posicao = posicao_real

            dados_tabela.append({
                "pos": posicao, "driver": driver_id, "team": team_name,
                "time": tempo, "color": resolver_cor(row.get('TeamColor'), team_name),
            })

        dados_tabela.sort(key=lambda d: d["pos"])
        return {"sucesso": True, "resultados": dados_tabela}
    except Exception as e:
        traceback.print_exc()
        return {"sucesso": False, "erro": str(e)}
