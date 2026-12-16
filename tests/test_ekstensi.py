from playwright.sync_api import expect

from conftest import BASE, uid

MAPEL = BASE + "data_pembelajaran"
SEKOLAH = BASE + "data_sekolah"


def simpan_peta(pg):
    pg.goto(MAPEL)
    expect(pg.locator("#nt")).to_contain_text("Belum ada peta")
    pg.click("#ngo")
    expect(pg.locator("#msg")).to_contain_text("tersimpan")


def ganti_mapel(pg, mapel, guru):
    pg.select_option("#fM", mapel)
    pg.click("#all")
    pg.fill("#bulk", guru)
    pg.click("#apply")


def simpan(pg):
    pg.click("#save")
    pg.click("#cyes")
    expect(pg.locator("#stop")).to_be_hidden(timeout=30000)


def test_edit_massal_dan_baris_bermasalah(page, server):
    page.goto(MAPEL)
    page.click("#open")
    expect(page.locator("#tb tr")).to_have_count(55)
    ganti_mapel(page, "Mapel 3", "Guru 70")
    server.tolak = {server.rows[3]["id"]}
    server.rows[14]["guru"] = uid(60)  # diubah pihak lain
    simpan(page)
    expect(page.locator("#msg")).to_contain_text("3 tersimpan dan terverifikasi. 2 belum")
    assert server.rows[14]["guru"] == uid(60)
    assert len(server.simpan) == 4


def test_sesi_habis_berhenti_setelah_tiga(page, server):
    page.goto(MAPEL)
    page.click("#open")
    ganti_mapel(page, "Mapel 3", "Guru 70")
    server.habis_sesi = True
    simpan(page)
    expect(page.locator("#msg")).to_contain_text("3 kegagalan beruntun")
    assert len(server.simpan) == 3


def test_kembalikan_simpanan(page, server):
    awal = [r["guru"] for r in server.rows]
    page.goto(MAPEL)
    page.click("#open")
    ganti_mapel(page, "Mapel 3", "Guru 70")
    simpan(page)
    page.click("#undo")
    simpan(page)
    assert [r["guru"] for r in server.rows] == awal


def test_csv(page, server, tmp_path):
    page.goto(MAPEL)
    page.click("#open")
    with page.expect_download() as dl:
        page.click("#exp")
    baris = dl.value.path().read_bytes().decode("utf-8-sig").split("\r\n")
    # Guru 82 adalah nama kembar, jadi harus ditolak
    for i, nama in enumerate(["Guru 71", "Tidak Ada", "Guru 82"], 1):
        baris[i] = baris[i][:-2] + f'"{nama}"'
    f = tmp_path / "i.csv"
    f.write_bytes("\r\n".join(baris).encode())
    page.set_input_files("#file", f)
    expect(page.locator("#msg")).to_contain_text("1 perubahan disiapkan dari CSV. 2 dilewati")


def test_pulih_setelah_dapodik_walau_id_berubah(page, server):
    dapodik = [r["guru"] for r in server.rows]
    simpan_peta(page)
    ganti_mapel(page, "Mapel 3", "Guru 70")
    simpan(page)
    benar = [r["guru"] for r in server.rows]
    for i, (r, g) in enumerate(zip(server.rows, dapodik)):
        r["guru"] = g
        if i % 2:
            r["id"] = uid(90000 + i)
    page.goto(MAPEL)
    expect(page.locator("#nt")).to_contain_text("5 guru mapel berbeda")
    page.click("#ngo")
    page.click("#cyes")
    expect(page.locator("#msg")).to_contain_text("5 tersimpan dan terverifikasi")
    assert [r["guru"] for r in server.rows] == benar


def test_edit_setelah_dapodik_tidak_merusak_peta(page, server):
    simpan_peta(page)
    for r in server.rows[:4]:
        r["guru"] = uid(50)
    page.goto(MAPEL)
    expect(page.locator("#nt")).to_contain_text("4 guru mapel berbeda")
    page.click("#open")
    ganti_mapel(page, "Mapel 10", "Guru 70")
    simpan(page)
    expect(page.locator("#pinfo")).to_contain_text("4 guru berbeda")
    page.click("#psave")
    expect(page.locator("#msg")).to_contain_text("sekali lagi")


def test_edit_form_asli_masuk_peta(page, server):
    simpan_peta(page)
    page.evaluate("([i, g]) => new Promise(r => jQuery.post('/simpan_editpembelajaran', { pembelajaran_id: i, idguru: g }, r))", [server.rows[0]["id"], uid(44)])
    peta = page.evaluate("JSON.parse(localStorage.erapor_massal_peta)[0].baris[0].g")
    # URL relatif tetap cocok karena yang dicek hanya akhir URL
    assert peta == uid(44)


def test_kepala_sekolah(page, server):
    benar = dict(server.kepsek)
    page.goto(SEKOLAH)
    page.get_by_role("button", name="Catat", exact=True).click()
    expect(page.locator("#t")).to_contain_text("Tercatat")
    server.kepsek = dict(nama="Nama Lama", nip="")
    page.goto(MAPEL)
    expect(page.locator("#t")).to_contain_text("Sekarang: Nama Lama")
    page.locator("#b").get_by_role("button", name="Pulihkan").click()
    expect(page.locator("#t")).to_contain_text("sudah dipulihkan")
    assert server.kepsek == benar
