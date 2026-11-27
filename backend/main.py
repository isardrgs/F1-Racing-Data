from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import fastf1
import pandas as pd
import os
import tempfile
import traceback
from functools import lru_cache
import requests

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
            if nome not in ['nan', 'None', '']:
                sessoes.append(nome)
        return {"sucesso": True, "sessoes": sessoes}
    except Exception as e:
        return {"sucesso": False, "erro": str(e)}


JOLPICA_URL = "https://api.jolpi.ca/ergast/f1"


@lru_cache(maxsize=64)
def _voltas_rapidas_jolpica(ano, rodada, tipo):
    """Melhor volta oficial por piloto ({'VER': '1:15.162'}) via Jolpica/Ergast. tipo: 'results' ou 'sprint'."""
    try:
        r = requests.get(f"{JOLPICA_URL}/{ano}/{rodada}/{tipo}.json?limit=40", timeout=15)
        r.raise_for_status()
        corridas = r.json()["MRData"]["RaceTable"]["Races"]
        if not corridas:
            return {}
        chave = "Results" if tipo == "results" else "SprintResults"
        saida = {}
        for res in corridas[0].get(chave, []):
            tempo = res.get("FastestLap", {}).get("Time", {}).get("time")
            if tempo:
                saida[res["Driver"]["code"]] = tempo
        return saida
    except Exception:
        return {}


def _melhor_volta(session_data, driver_id):
    """Melhor volta a partir dos dados de voltas (precisam estar carregados)."""
    try:
        laps = session_data.laps
        drv_laps = laps.pick_drivers(driver_id) if hasattr(laps, "pick_drivers") else laps.pick_driver(driver_id)
        if drv_laps.empty:
            return None
        rapida = drv_laps.pick_fastest()
        tempo = formatar_tempo(rapida.get('LapTime')) if rapida is not None else None
        if tempo:
            return tempo
        # pick_fastest ignora voltas "não precisas"; usa a menor volta existente
        validas = drv_laps['LapTime'].dropna()
        return formatar_tempo(validas.min()) if not validas.empty else None
    except Exception:
        return None


def _tempo_corrida(row, posicao):
    """Tempo total (vencedor) ou diferença (+) para quem não tem melhor volta."""
    td = row.get('Time')
    if td is None or pd.isnull(td):
        return None
    total = round(td.total_seconds(), 3)
    h, resto = divmod(total, 3600)
    m, s = divmod(resto, 60)
    txt = f"{int(h)}:{int(m):02d}:{s:06.3f}" if h else f"{int(m)}:{s:06.3f}"
    return txt if posicao == 1 else f"+{txt}"


def _linhas_por_voltas(session_data):
    """Treinos: sem resultados oficiais, monta o ranking pela melhor volta de cada piloto."""
    laps = session_data.laps
    linhas = []
    for drv in laps['Driver'].dropna().unique():
        drv_laps = laps[laps['Driver'] == drv]
        validas = drv_laps['LapTime'].dropna()
        if validas.empty:
            continue
        equipe = str(drv_laps['Team'].iloc[0]) if 'Team' in drv_laps else 'Unknown'
        linhas.append((validas.min(), str(drv), equipe))
    linhas.sort(key=lambda x: x[0])
    return [{"pos": i, "driver": d, "team": e, "time": formatar_tempo(t), "color": resolver_cor(None, e)}
            for i, (t, d, e) in enumerate(linhas, start=1)]


@app.get("/api/resultado/{ano}/{gp}/{sessao}")
def obter_resultado(ano: int, gp: str, sessao: str):
    try:
        session_data = fastf1.get_session(ano, gp, sessao)
        session_data.load(laps=True, telemetry=False, weather=False, messages=False)

        eh_treino = sessao.lower().startswith("practice")
        eh_classificacao = "qualifying" in sessao.lower()
        resultados = None
        try:
            resultados = session_data.results
        except Exception:
            pass

        if eh_treino or resultados is None or len(resultados) == 0 or resultados['Abbreviation'].isnull().all():
            try:
                linhas = _linhas_por_voltas(session_data)
            except Exception:
                linhas = []
            if not linhas:
                return {"sucesso": False, "erro": "Sem dados de voltas para esta sessão. A F1 passou a exigir login "
                        "para a cronometragem: defina F1_USERNAME e F1_PASSWORD no servidor."}
            return {"sucesso": True, "resultados": linhas}

        rodada = None
        try:
            rodada = int(session_data.event['RoundNumber'])
        except Exception:
            pass
        jolpica = {}
        if not eh_classificacao and rodada:
            jolpica = _voltas_rapidas_jolpica(ano, rodada, "sprint" if "sprint" in sessao.lower() else "results")

        dados_tabela = []
        for posicao_real, (_, row) in enumerate(resultados.iterrows(), start=1):
            team_name = str(row.get('TeamName', 'Unknown'))
            driver_id = str(row.get('Abbreviation', 'UNK'))

            try:
                pos = row.get('Position')
                posicao = int(float(pos)) if pd.notnull(pos) else posicao_real
            except (TypeError, ValueError):
                posicao = posicao_real

            tempo = None
            if eh_classificacao:
                # melhor tempo da fase mais avançada alcançada (Q3 > Q2 > Q1)
                for q in ['Q3', 'Q2', 'Q1']:
                    tempo = formatar_tempo(row.get(q))
                    if tempo:
                        break
            if not tempo:
                tempo = _melhor_volta(session_data, driver_id)
            if not tempo:
                tempo = jolpica.get(driver_id)
            if not tempo and not eh_classificacao:
                tempo = _tempo_corrida(row, posicao)
            if not tempo:
                tempo = "N/A"

            dados_tabela.append({
                "pos": posicao, "driver": driver_id, "team": team_name,
                "time": tempo, "color": resolver_cor(row.get('TeamColor'), team_name),
            })

        dados_tabela.sort(key=lambda d: d["pos"])
        return {"sucesso": True, "resultados": dados_tabela}
    except Exception as e:
        traceback.print_exc()
        return {"sucesso": False, "erro": str(e)}
