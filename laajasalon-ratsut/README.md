# Laajasalon Ratsut

Selaimessa pyörivä 3D-ratsastuspeli, joka sijoittuu oikeaan Laajasaloon (Helsinki). Alkuperäinen peli: omat nimet, mallit ja mekaniikat.

## Käynnistys

Ei palvelinpuolta eikä build-vaihetta. Tarvitaan vain staattinen web-palvelin:

```bash
cd laajasalon-ratsut
python3 -m http.server 8000
# avaa http://localhost:8000
```

`?demo=1` osoitteen perässä käyttää keksittyä demoaluetta (ei verkkoyhteyttä tarvita).

## Miten maailma syntyy

- Selain hakee Laajasalon tiet, rakennukset, metsät, vedet, rantaviivan ja kioskit OpenStreetMapista (Overpass API).
- Data jäsennetään ja renderöidään selaimessa Three.js:llä. Haku tehdään kerran, ja tulos välimuistitetaan `localStorage`en 7 päiväksi.
- Pelitila (hevonen, kolikot, koti, ystävät) tallentuu `localStorage`en. Mitään ei lähetetä palvelimelle.
- Valo seuraa Helsingin oikeaa auringon asemaa (`L` = aina päivä).

## Pelaaminen

| Näppäin | Toiminto |
|---|---|
| W A S D / nuolet | ratsasta |
| X | kävely |
| Shift | laukka (omat jalkojen liikkeet; ravi on oletus) |
| E | talli / kioski |
| H | aseta koti ja kotitalli tähän |
| T | valikko (pikamatka, kotiosoite, hevosen nimi/väri) |
| M / minikartan painallus | iso kartta: kaikki maamerkit, vedä, zoomaa, napauta paikkaa pikamatkaa varten |
| L | päivä/oikea valo |
| T > Varjot | varjot päälle/pois (oletuksena päällä vain tietokoneella) |
| hiiri (vedä) / rulla | kamera |

Kosketuslaitteella: ruudun joystick, Laukka-, E- ja valikkopainikkeet.

- **Maamerkit:** koulut, kirkot, kauppakeskus, uimarannat, venesatamat, kirjasto sekä oikeat kioskit, kaupat ja pizzeriat haetaan OpenStreetMapista. Majakat näkyvät kauas, ja uuden paikan löytäminen antaa kolikoita.
- **Hoitotallit:** ruoki, juota, harjaa, lepuuta. Kotitalli on ilmainen.
- **Kioskit:** kaverit saapuvat, voit tarjota jäätelöä tai kahvit, jutella ja kutsua heidät mukaan ratsastamaan.
- **Koti:** H-näppäimellä paikan päällä tai osoitehaulla (Nominatim).
- **Kolikot** tulevat ratsastamisesta ja 24 kultaisesta hevosenkengästä.

## Kaverit (valinnainen)

Peli toimii yksin ilman palvelua. Oikeiden kavereiden löytämiseen tarvitaan ohut Google Sheets -pohjainen palvelu, joka on aina käytössä vain, jos pelaaja antaa sen osoitteen.

**Käyttöönotto (noin 5 min):**
1. Luo uusi Google Sheets -taulukko, avaa Laajennukset > Apps Script ja liitä `apps-script/Code.gs`.
2. Deploy > New deployment > Web app (Execute as: Me, Access: Anyone). Kopioi `/exec`-osoite.
3. Peli: `T` > Kaverit > Yhteysosoite. Taulukkoon syntyvät välilehdet `players` ja `friends`.

**Tietosuojan ja lasten turvallisuuden periaatteet:**
- Pelissä näkyy vain **satunnainen alias** (adjektiivi + eläin, esim. "Tuulinen Hylje"). Palvelin hylkää kaiken muun nimen.
- Oikea henkilö tunnistetaan vain pelin ulkopuolella: kaverit vaihtavat kaverikoodin ja aliaksen siellä, missä he muutenkin viestivät tai soittavat.
- Kaveruus vaatii molemminpuolisen lisäyksen. Pelaajia ei voi hakea eikä selata, ja palvelin vastaa kaveripyyntöön aina samalla tavalla, joten se ei paljasta koodin olemassaoloa.
- Chattiä ei ole, vain valmiita pikaviestejä (`C`), joissa ei ole numeroita. Verkon yli kulkee vain viestin järjestysnumero 0–13 (palvelin hylkää muut), ei tekstiä. Myös kutsu kulkee pelkkinä koordinaatteina, ja vastaanottaja päättelee kohteen nimen omasta datastaan.
- Sijainti on pelimaailman sijainti (ei GPS) ja näkyy vain molemminpuolisille kavereille. Sijainnin jaon voi kytkeä pois.
- Kotiosoitteen koordinaatit pysyvät omassa selaimessa eikä niitä jaeta.

Paikallinen testipalvelin: `node dev/mock-api.js` (osoite `http://localhost:8790`).

## Puhelimella

Kosketusohjaus: joystick, Laukka- ja E-painikkeet sekä valikko. Kameraa käännetään vetämällä näytöstä. Pikselitiheys ja näkyvyysetäisyys on kevennetty kosketuslaitteilla.

## Lähteet ja lisenssit

- Karttadata © OpenStreetMapin tekijät (ODbL).
- Three.js (MIT) on kopioitu kansioon `vendor/`.

## Valmiiksi haettu karttadata (suositus julkaisuun)

Jotta jokaisen pelaajan selaimen ei tarvitse kutsua Overpassia, hae data kerran ja tallenna se pelin mukaan:

```bash
node tools/fetch-osm.mjs   # luo data/laajasalo.json (tarvitsee verkkoyhteyden, Node 18+)
```

Peli lataa `data/laajasalo.json`-tiedoston ensisijaisesti ja käyttää Overpassia vain, jos tiedostoa ei ole.

## Julkaisu GitHub Pagesiin

1. Luo oma (julkinen) repo ja vie `laajasalon-ratsut/`-kansion sisältö repon juureen.
2. Settings > Pages > Source: **GitHub Actions**.
3. Työnkulku `.github/workflows/pages.yml` julkaisee sivun ja hakee OSM-datan GitHubin omalta palvelimelta viikoittain (`tools/fetch-osm.mjs`). Jos Overpass rajoittaa pyyntöjä, käytetään repoon tallennettua `data/laajasalo.json`-tiedostoa tai pelaajan selain hakee datan itse ensimmäisellä käynnillä ja välimuistittaa sen.
4. Kehitystiedostot (`dev/`, `tools/`, `apps-script/`) poistetaan julkaisusta.

Osoite on muotoa `https://<käyttäjä>.github.io/<repo>/`.

## Maasto ja talojen muodot

- **Korkeuserot:** `data/elevation.bin` (10 m ruudukko, leivottu avoimista Terrarium-laatoista; `python3 tools/bake-elevation.py` uusii sen). Maasto on tekstuuroitu heightfield; tiet, talot, puut, radat ja kamera seuraavat maanpintaa (`world.heightAt`). Debug: `?demo=1&elev=1`.
- **Kalliot:** OSM `natural=bare_rock`, `cliff`, `stone` + satunnaisia lohkareita metsissä.
- **Talot:** OSM-tunnisteet `roof:shape`, `roof:height`, `building:colour`, `roof:colour`, `building:material`, `min_height`, `building:part` ohjaavat muotoa ja väriä.
