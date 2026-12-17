from conftest import entrar


def paciente(client, auth):
    return client.post("/pacientes", json={"nome": "João Pereira"}, headers=auth).json()["id"]


def exame(client, auth, pid, **kw):
    r = client.post(f"/pacientes/{pid}/periodontogramas", headers=auth, json=kw)
    assert r.status_code == 201, r.text
    return r.json()


def test_novo_exame_traz_ausentes_e_implantes_do_odontograma(client, auth):
    pid = paciente(client, auth)
    client.put(f"/pacientes/{pid}/odontograma/18", headers=auth, json={"situacao": "ausente"})
    client.put(f"/pacientes/{pid}/odontograma/36", headers=auth, json={"situacao": "implante"})
    client.put(f"/pacientes/{pid}/odontograma/55", headers=auth, json={"situacao": "ausente"})  # decíduo fica de fora
    e = exame(client, auth, pid, data="2026-12-01")
    assert e["data"] == "2026-12-01" and e["autor"] == "Dra. Ana"
    assert e["dentes"]["18"]["ausente"] is True
    assert e["dentes"]["36"]["implante"] is True
    assert "55" not in e["dentes"]
    assert e["resumo"]["dentes_presentes"] == 31 and e["resumo"]["sitios"] == 31 * 6


def test_salva_medidas_e_calcula_resumo(client, auth):
    pid = paciente(client, auth)
    e = exame(client, auth, pid)
    corpo = {
        "data": "2026-11-30",
        "observacao": "Reavaliar em 3 meses",
        "dentes": {
            "16": {
                "mobilidade": 1,
                "furca": {"V": 2},
                "sitios": {
                    "MV": {"ps": 6, "mg": 2, "sangramento": True, "supuracao": True},
                    "V": {"ps": 4, "mg": 0, "placa": True},
                    "DV": {"ps": 2, "mg": -1},
                },
            },
            "11": {"sitios": {"V": {"ps": 3, "sangramento": True}}},
            "48": {"ausente": True, "sitios": {"V": {"ps": 9}}},  # ausente: medida é descartada
        },
    }
    r = client.put(f"/periodontogramas/{e['id']}", headers=auth, json=corpo)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["observacao"] == "Reavaliar em 3 meses" and out["data"] == "2026-11-30"
    assert out["dentes"]["48"] == {"ausente": True, "implante": False, "mobilidade": None, "furca": {}, "sitios": {}}
    assert out["dentes"]["16"]["sitios"]["MV"]["supuracao"] is True
    res = out["resumo"]
    assert res["dentes_presentes"] == 31
    assert res["sangramento_pct"] == round(100 * 2 / 186, 1)
    assert res["placa_pct"] == round(100 / 186, 1)
    assert res["supuracao"] == 1
    assert res["ps_4_5"] == 1 and res["ps_6_mais"] == 1
    assert res["ps_media"] == round((6 + 4 + 2 + 3) / 4, 1)
    assert res["nic_medio"] == round((8 + 4 + 1 + 3) / 4, 1)  # NIC = PS + MG
    assert client.get(f"/periodontogramas/{e['id']}", headers=auth).json()["dentes"]["16"]["furca"] == {"V": 2}


def test_recusa_valores_invalidos(client, auth):
    pid = paciente(client, auth)
    e = exame(client, auth, pid)
    url = f"/periodontogramas/{e['id']}"
    ruins = [
        {"55": {}},  # decíduo
        {"16": {"sitios": {"X": {"ps": 3}}}},
        {"16": {"sitios": {"V": {"ps": 25}}}},
        {"16": {"mobilidade": 4}},
        {"16": {"furca": {"O": 1}}},
    ]
    for dentes in ruins:
        assert client.put(url, headers=auth, json={"data": "2026-12-01", "dentes": dentes}).status_code == 422, dentes


def test_lista_mais_recente_primeiro_e_arquiva(client, auth):
    pid = paciente(client, auth)
    a = exame(client, auth, pid, data="2026-06-01")
    b = exame(client, auth, pid, data="2026-12-01")
    assert [x["id"] for x in client.get(f"/pacientes/{pid}/periodontogramas", headers=auth).json()] == [b["id"], a["id"]]
    assert client.post(f"/periodontogramas/{a['id']}/arquivar", headers=auth).status_code == 204
    assert [x["id"] for x in client.get(f"/pacientes/{pid}/periodontogramas", headers=auth).json()] == [b["id"]]
    assert client.get(f"/periodontogramas/{a['id']}", headers=auth).status_code == 404


def test_outro_consultorio_nao_ve_nem_altera(client, auth):
    pid = paciente(client, auth)
    e = exame(client, auth, pid)
    outro = entrar(client, email="bia@outro.com", clinica="Outro Consultório")
    assert client.get(f"/pacientes/{pid}/periodontogramas", headers=outro).status_code == 404
    assert client.post(f"/pacientes/{pid}/periodontogramas", headers=outro, json={}).status_code == 404
    assert client.get(f"/periodontogramas/{e['id']}", headers=outro).status_code == 404
    assert client.put(f"/periodontogramas/{e['id']}", headers=outro, json={"data": "2026-12-01"}).status_code == 404
    assert client.post(f"/periodontogramas/{e['id']}/arquivar", headers=outro).status_code == 404


def test_exige_login(client):
    assert client.get("/periodontogramas/1").status_code == 401
