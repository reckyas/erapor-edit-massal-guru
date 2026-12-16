import html
import uuid
from pathlib import Path
from urllib.parse import parse_qs

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
BASE = "https://rapor.smkn1badegan.sch.id/"


def uid(n):
    return str(uuid.UUID(int=n + (0xABC << 100)))


class Server:
    """Tiruan e-Rapor: 5 kelas x 11 mapel, semua data fiktif."""

    def __init__(self):
        self.guru = {uid(i): f"Guru {i:02d}" for i in range(1, 84)}
        self.guru[uid(83)] = "Guru 82"  # nama kembar
        self.rows = [
            dict(id=uid(1000 + i), guru=uid(1 + i % 40), kode=100 + i % 11, mapel=f"Mapel {i % 11}", kelas=f"X TKJ {i // 11 + 1}")
            for i in range(55)
        ]
        self.kepsek = dict(nama="Kepala Contoh, S.Pd.", nip="1234")
        self.sekolah = uid(7777)
        self.tolak = set()
        self.habis_sesi = False
        self.simpan = []

    def tabel(self):
        e = html.escape
        tr = "".join(
            f"<tr><td>1</td><td>{r['kode']}</td><td>{r['mapel']}</td><td>10 / {r['kelas']}</td><td>Reguler</td><td>{e(self.guru[r['guru']])}</td>"
            f"<td><a onclick=\"tambah_subpembelajaran('{uid(5000)}','{r['guru']}','{r['id']}','{r['kelas']}')\">T</a></td>"
            f"<td><a onclick=\"edit_pembelajaran('{r['id']}')\">E</a></td></tr>"
            for r in self.rows
        )
        return f"<script src='/jq.js'></script><p>2026/2027 Ganjil</p><table id=tbl_data><tbody>{tr}</tbody></table>"

    def tangani(self, route):
        q = route.request
        path = q.url.removeprefix(BASE)
        d = {k: v[0] for k, v in parse_qs(q.post_data or "").items()}
        halaman = lambda b: route.fulfill(body=b, content_type="text/html")
        sukses = lambda: route.fulfill(json=dict(type="success", message="ok"))
        if path == "jq.js":
            return route.fulfill(body=(ROOT / "tests/jquery_mini.js").read_text(), content_type="text/javascript")
        if path == "data_pembelajaran":
            return halaman(self.tabel())
        if path == "data_sekolah":
            return halaman(f"<script src='/jq.js'></script><a onclick=\"ubah_kepsek('{self.sekolah}')\">Edit KS</a>")
        if path == "edit_pembelajaran":
            return halaman("<select id=idguru><option value=''></option>" + "".join(f"<option value='{i}'>{html.escape(n)}</option>" for i, n in self.guru.items()) + "</select>")
        if path == "editkepsek/" + self.sekolah:
            k = self.kepsek
            return halaman(f"<input id=id_sekolah value='{self.sekolah}'><input id=nm_kepsek value=\"{html.escape(k['nama'])}\"><input id=nip_kepsek value='{k['nip']}'>")
        if path == "simpan_ks":
            self.kepsek = dict(nama=d["nm_kepsek"], nip=d.get("nip_kepsek", ""))
            return sukses()
        if path == "simpan_editpembelajaran":
            self.simpan.append(d)
            if self.habis_sesi:
                return halaman("<html>login</html>")
            if d["pembelajaran_id"] in self.tolak:
                return route.fulfill(json=dict(type="error", message="ditolak"))
            next(r for r in self.rows if r["id"] == d["pembelajaran_id"])["guru"] = d["idguru"]
            return sukses()
        return route.fulfill(status=404)


@pytest.fixture
def server():
    return Server()


@pytest.fixture
def page(server):
    ext = str(ROOT / "extension")
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            "", channel="chromium", headless=True, accept_downloads=True,
            args=[f"--disable-extensions-except={ext}", f"--load-extension={ext}"],
        )
        ctx.route(BASE + "**", server.tangani)
        pg = ctx.new_page()
        galat = []
        pg.on("pageerror", lambda e: galat.append(str(e)))
        yield pg
        ctx.close()
        assert not galat
